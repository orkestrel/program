import type { AuditFault, FieldPath, OptionFieldsFor } from '@orkestrel/contract'
import type { ReasonRefusal, Subject, SubjectAdmission } from '@orkestrel/reason'
import type {
	AggregateGroup,
	AggregateSummary,
	ProgramBatchGate,
	ProgramBatchInterface,
	ProgramBatchOptions,
	ProgramBatchSlot,
	ProgramDefinition,
	ProgramResult,
	Status,
	Tally,
} from '../types.js'
import {
	defaultOption,
	isBoolean,
	isFiniteNumber,
	isString,
	resolveField,
	resolveOptions,
} from '@orkestrel/contract'
import { formatField } from '@orkestrel/reason'
import { copyFault, copyRefusal } from '../cloners.js'
import { assertProgramSubject, formatGroupKey } from '../helpers.js'

/**
 * Holds the per-call accumulation, partitioning, and deduplicated audit logs of
 * one batch or stream execution on a compiled program.
 *
 * @remarks
 * Every mutable counter, sum buffer, slot list, and log of one `execute(subjects)`
 * or `stream(subjects)` invocation lives in `#` fields of this per-call entity
 * so yielding generators carry no loose mutable records or array cells across steps.
 * `record(...)` copies inbound refusals, faults, repairs, and defaulted paths on intake,
 * and `summary()` and the snapshot accessors return fresh arrays and records, so a returned
 * value never changes after a later `record(...)` or `prepare(...)`.
 *
 * @example
 * ```ts
 * import { ProgramBatch } from '@orkestrel/program'
 *
 * const batch = new ProgramBatch(definition, { results: true })
 * batch.advance()
 * batch.count // 1
 * ```
 */
export class ProgramBatch implements ProgramBatchInterface {
	readonly #id: string
	readonly #name: string
	readonly #hasAggregate: boolean
	readonly #partition: FieldPath | undefined
	readonly #includeTrace: boolean
	readonly #sumFields: ReadonlyArray<readonly [string, FieldPath]>
	readonly #results: ProgramResult[] | undefined
	readonly #slots: Array<
		{ readonly admission: SubjectAdmission; readonly groupKey: string | undefined } | undefined
	> = []
	readonly #batchSums: Float64Array
	readonly #ineligibleSums: Float64Array
	readonly #referralSums: Float64Array
	readonly #incompleteSums: Float64Array
	readonly #conditionalSums: Float64Array
	readonly #unratedSums: Float64Array
	readonly #eligibleSums: Float64Array
	readonly #groupsByKey = new Map<string, AggregateGroup>()
	readonly #groupList: AggregateGroup[] = []
	readonly #refusals: ReasonRefusal[] = []
	readonly #faults: AuditFault[] = []
	readonly #repairs: AuditFault[] = []
	readonly #defaulted: FieldPath[] = []
	readonly #seenFaults = new Set<string>()
	readonly #seenRepairs = new Set<string>()
	readonly #seenDefaulted = new Set<string>()
	readonly #trace: string[] = []
	#sums: Readonly<Record<string, number>> = {}
	#count = 0
	#admitted = 0
	#silent = false
	#ineligibleCount = 0
	#referralCount = 0
	#incompleteCount = 0
	#conditionalCount = 0
	#unratedCount = 0
	#eligibleCount = 0

	/**
	 * Creates one per-call batch accumulator for a program definition.
	 *
	 * @param definition - The program definition executed by the batch
	 * @param options - Optional switches for retaining subject traces and subject results
	 */
	constructor(definition: ProgramDefinition, options?: ProgramBatchOptions) {
		const resolved = resolveOptions(
			options,
			{
				trace: defaultOption(isBoolean, false),
				results: defaultOption(isBoolean, false),
			} satisfies OptionFieldsFor<ProgramBatchOptions>,
			{ door: 'ProgramBatch' },
		)
		this.#id = definition.id
		this.#name = definition.name
		const aggregate = definition.aggregate
		this.#hasAggregate = aggregate !== undefined
		this.#partition = aggregate?.partition
		this.#includeTrace = resolved.trace
		this.#results = resolved.results ? [] : undefined
		this.#sumFields = (aggregate?.fields ?? []).map((field): readonly [string, FieldPath] => [
			formatField(field),
			field,
		])
		const fieldCount = this.#sumFields.length
		const empty = fieldCount === 0 ? new Float64Array(0) : undefined
		this.#batchSums = empty ?? new Float64Array(fieldCount)
		this.#ineligibleSums = empty ?? new Float64Array(fieldCount)
		this.#referralSums = empty ?? new Float64Array(fieldCount)
		this.#incompleteSums = empty ?? new Float64Array(fieldCount)
		this.#conditionalSums = empty ?? new Float64Array(fieldCount)
		this.#unratedSums = empty ?? new Float64Array(fieldCount)
		this.#eligibleSums = empty ?? new Float64Array(fieldCount)
	}

	/**
	 * Holds how many subjects the batch has recorded or prepared.
	 *
	 * @returns The total subject count
	 *
	 * @example
	 * ```ts
	 * import { ProgramBatch } from '@orkestrel/program'
	 *
	 * const batch = new ProgramBatch(definition)
	 * batch.advance()
	 * batch.count // 1
	 * ```
	 */
	get count(): number {
		return this.#count
	}

	/**
	 * Holds whether every counted subject passed `prepare()` through the subject door.
	 *
	 * @remarks
	 * `advance()` counts a subject without admitting it, so `whole` is `false` after any `advance()`.
	 * Do not mix `advance()` and `prepare()` on one batch.
	 *
	 * @returns True only when every counted subject passed `prepare()`; false otherwise
	 *
	 * @example
	 * ```ts
	 * import { ProgramBatch } from '@orkestrel/program'
	 *
	 * const batch = new ProgramBatch(definition)
	 * batch.whole // true
	 * ```
	 */
	get whole(): boolean {
		return this.#admitted === this.#count
	}

	/**
	 * Increments the subject count for one streamed or unaggregated subject.
	 *
	 * @example
	 * ```ts
	 * import { ProgramBatch } from '@orkestrel/program'
	 *
	 * const batch = new ProgramBatch(definition)
	 * batch.advance()
	 * batch.count // 1
	 * ```
	 */
	advance(): void {
		this.#count += 1
	}

	/**
	 * Returns the batch-wide summed aggregate fields.
	 *
	 * @returns A fresh record of dot-joined field path to summed finite value
	 *
	 * @example
	 * ```ts
	 * import { ProgramBatch } from '@orkestrel/program'
	 *
	 * const batch = new ProgramBatch(definition)
	 * batch.sums() // {}
	 * ```
	 */
	sums(): Readonly<Record<string, number>> {
		return { ...this.#sums }
	}

	/**
	 * Returns the insertion-ordered partition groups accumulated during preparation.
	 *
	 * @returns A fresh array of fresh aggregate partition groups
	 *
	 * @example
	 * ```ts
	 * import { ProgramBatch } from '@orkestrel/program'
	 *
	 * const batch = new ProgramBatch(definition)
	 * batch.groups() // []
	 * ```
	 */
	groups(): readonly AggregateGroup[] {
		return this.#groupList.map((group) => ({
			key: group.key,
			count: group.count,
			sums: { ...group.sums },
		}))
	}

	/**
	 * Returns the recorded per-subject results when the batch retains them.
	 *
	 * @returns A fresh array of retained subject results, or an empty array when `results` is `false`
	 *
	 * @example
	 * ```ts
	 * import { ProgramBatch } from '@orkestrel/program'
	 *
	 * const batch = new ProgramBatch(definition, { results: true })
	 * batch.results() // []
	 * ```
	 */
	results(): readonly ProgramResult[] {
		return this.#results === undefined ? [] : [...this.#results]
	}

	/**
	 * Asserts every subject, admits each through the door, and prepares batch sums and partitions.
	 *
	 * @remarks
	 * A repeated call adds to the existing sums and partition groups, and a partition key keeps the
	 * one group it first created, in first-seen order.
	 *
	 * @param subjects - The input subjects to assert and admit
	 * @param admit - Admits one caller subject through the door
	 * @param check - Optional callback invoked before each raw subject is inspected; it may throw to stop preparation
	 *
	 * @example
	 * ```ts
	 * import { ProgramBatch } from '@orkestrel/program'
	 * import { createSubjectDoor } from '@orkestrel/reason'
	 *
	 * const batch = new ProgramBatch(definition)
	 * const door = createSubjectDoor()
	 * batch.prepare(subjects, (subject) => door.admit(subject, definition.shape))
	 * batch.count // subjects.length
	 * ```
	 */
	prepare(
		subjects: Iterable<Subject>,
		admit: (subject: Subject) => SubjectAdmission,
		check?: () => void,
	): void {
		const asserted: Subject[] = []
		for (const rawSubject of subjects) {
			if (check !== undefined) check()
			assertProgramSubject(rawSubject)
			asserted.push(rawSubject)
		}
		const fieldCount = this.#sumFields.length
		// Stage every count, sum, slot, and group delta in locals; commit only after `admit` returns
		// for every subject, so a throw leaves the batch exactly as it was.
		const stagedGroups = new Map<string, Float64Array>()
		for (const [key, group] of this.#groupsByKey) {
			const data = new Float64Array(fieldCount + 1)
			data[fieldCount] = group.count
			for (let index = 0; index < fieldCount; index += 1) {
				const entry = this.#sumFields[index]
				if (entry !== undefined) data[index] = group.sums[entry[0]] ?? 0
			}
			stagedGroups.set(key, data)
		}
		const stagedSums = new Float64Array(this.#batchSums)
		const stagedSlots: Array<{
			readonly admission: SubjectAdmission
			readonly groupKey: string | undefined
		}> = []
		for (const subject of asserted) {
			const admission = admit(subject)
			const admitted = admission.subject
			if (admitted === undefined) {
				stagedSlots.push({ admission, groupKey: undefined })
				continue
			}
			if (fieldCount > 0) this.#addSubjectSums(stagedSums, admitted)
			if (this.#partition === undefined) {
				stagedSlots.push({ admission, groupKey: undefined })
				continue
			}
			const groupKey = formatGroupKey(admitted, this.#partition)
			const existing = stagedGroups.get(groupKey)
			const data = existing ?? new Float64Array(fieldCount + 1)
			if (existing === undefined) stagedGroups.set(groupKey, data)
			data[fieldCount] = (data[fieldCount] ?? 0) + 1
			if (fieldCount > 0) this.#addSubjectSums(data, admitted)
			stagedSlots.push({ admission, groupKey })
		}
		const stagedList: AggregateGroup[] = []
		for (const [key, data] of stagedGroups) {
			stagedList.push({
				key,
				count: data[fieldCount] ?? 0,
				sums: this.#buildSums(data),
			})
		}

		this.#count += stagedSlots.length
		this.#admitted += stagedSlots.filter((slot) => slot.admission.subject !== undefined).length
		this.#batchSums.set(stagedSums)
		for (const slot of stagedSlots) this.#slots.push(slot)
		this.#sums = this.#buildSums(this.#batchSums)
		this.#groupList.length = 0
		this.#groupsByKey.clear()
		for (const group of stagedList) {
			this.#groupList.push(group)
			this.#groupsByKey.set(group.key, group)
		}
	}

	/**
	 * Consumes and releases the prepared slot at `index`.
	 *
	 * @param index - The zero-based subject slot index
	 * @returns The slot, or `undefined` when it was already taken
	 *
	 * @example
	 * ```ts
	 * import { ProgramBatch } from '@orkestrel/program'
	 *
	 * const batch = new ProgramBatch(definition)
	 * batch.take(0) // undefined
	 * ```
	 */
	take(index: number): ProgramBatchSlot | undefined {
		if (!Number.isInteger(index) || index < 0 || index >= this.#slots.length) return undefined
		const slot = this.#slots[index]
		this.#slots[index] = undefined
		if (slot === undefined) return undefined
		const admitted = slot.admission.subject
		if (!this.#hasAggregate || admitted === undefined || this.#admitted !== this.#count) {
			return { admission: slot.admission, projection: undefined }
		}
		const group = slot.groupKey === undefined ? undefined : this.#groupsByKey.get(slot.groupKey)
		return {
			admission: slot.admission,
			projection: {
				count: this.#count,
				sums: { ...this.#sums },
				...(group === undefined
					? {}
					: { group: { key: group.key, count: group.count, sums: { ...group.sums } } }),
			},
		}
	}

	/**
	 * Folds one settled subject result into tallies, sums, audit logs, and the optional logs.
	 *
	 * @param result - The subject's program result
	 * @param admitted - The door-admitted subject record, or `undefined` when refused
	 *
	 * @example
	 * ```ts
	 * import { ProgramBatch } from '@orkestrel/program'
	 *
	 * const batch = new ProgramBatch(definition)
	 * batch.advance()
	 * batch.record(result, subject)
	 * batch.summary().tallies.eligible.count // 1
	 * ```
	 */
	record(result: ProgramResult, admitted: Subject | undefined): void {
		this.#incrementStatus(result.status)
		if (admitted !== undefined && this.#sumFields.length > 0) {
			this.#addSubjectSums(this.#statusSums(result.status), admitted)
		}
		if (!result.success && result.refusals.length === 0 && result.faults.length === 0) {
			this.#silent = true
		}
		for (const refusal of result.refusals) this.#refusals.push(copyRefusal(refusal))
		this.#appendUniqueFaults(this.#faults, this.#seenFaults, result.faults)
		this.#appendUniqueFaults(this.#repairs, this.#seenRepairs, result.repairs)
		this.#appendUniqueFields(this.#defaulted, this.#seenDefaulted, result.defaulted)
		if (this.#includeTrace) {
			for (const entry of result.trace) this.#trace.push(entry)
		}
		if (this.#results !== undefined) this.#results.push(result)
	}

	/**
	 * Projects the batch and an optional gate outcome into an {@link AggregateSummary}.
	 *
	 * @remarks
	 * A pure, repeatable projection: it changes no batch state, and each call returns fresh arrays
	 * and records that later `record(...)` calls do not alter.
	 *
	 * @param gate - Optional batch-level gate outcome
	 * @returns A summary covering every processed subject and the batch gate
	 *
	 * @example
	 * ```ts
	 * import { ProgramBatch } from '@orkestrel/program'
	 *
	 * const batch = new ProgramBatch(definition)
	 * batch.advance()
	 * batch.summary().count // 1
	 * ```
	 */
	summary(gate?: ProgramBatchGate): AggregateSummary {
		const refusals: ReasonRefusal[] = this.#refusals.map((refusal) => copyRefusal(refusal))
		const trace: string[] = [...this.#trace]
		if (gate !== undefined) {
			for (const refusal of gate.refusals) refusals.push(copyRefusal(refusal))
			if (gate.trace && gate.resolved !== undefined) {
				for (const entry of gate.resolved.trace) trace.push(entry)
			}
		}
		if (this.#silent) refusals.push({ cause: 'silent', path: ['aggregate'] })
		return {
			id: this.#id,
			name: this.#name,
			determinations: gate === undefined ? [] : [...gate.determinations],
			groups: this.groups(),
			tallies: this.#buildTallies(),
			count: this.#count,
			sums: { ...this.#sums },
			success: refusals.length === 0 && this.#faults.length === 0,
			trace,
			refusals,
			faults: this.#faults.map((fault) => copyFault(fault)),
			repairs: this.#repairs.map((repair) => copyFault(repair)),
			defaulted: this.#defaulted.map((path) => (isString(path) ? path : [...path])),
		}
	}

	#incrementStatus(status: Status): void {
		switch (status) {
			case 'ineligible':
				this.#ineligibleCount += 1
				break
			case 'referral':
				this.#referralCount += 1
				break
			case 'incomplete':
				this.#incompleteCount += 1
				break
			case 'conditional':
				this.#conditionalCount += 1
				break
			case 'unrated':
				this.#unratedCount += 1
				break
			case 'eligible':
				this.#eligibleCount += 1
				break
		}
	}

	#statusSums(status: Status): Float64Array {
		switch (status) {
			case 'ineligible':
				return this.#ineligibleSums
			case 'referral':
				return this.#referralSums
			case 'incomplete':
				return this.#incompleteSums
			case 'conditional':
				return this.#conditionalSums
			case 'unrated':
				return this.#unratedSums
			case 'eligible':
				return this.#eligibleSums
		}
	}

	#addSubjectSums(target: Float64Array, subject: Subject): void {
		const length = this.#sumFields.length
		for (let index = 0; index < length; index += 1) {
			const entry = this.#sumFields[index]
			if (entry === undefined) continue
			const value = resolveField(subject, entry[1])
			if (isFiniteNumber(value)) target[index] = (target[index] ?? 0) + value
		}
	}

	#buildSums(values: Float64Array): Readonly<Record<string, number>> {
		if (this.#sumFields.length === 0) return {}
		return Object.fromEntries(
			this.#sumFields.map(([key], index): readonly [string, number] => [key, values[index] ?? 0]),
		)
	}

	#buildTallies(): Readonly<Record<Status, Tally>> {
		return {
			ineligible: {
				count: this.#ineligibleCount,
				sums: this.#buildSums(this.#ineligibleSums),
			},
			referral: {
				count: this.#referralCount,
				sums: this.#buildSums(this.#referralSums),
			},
			incomplete: {
				count: this.#incompleteCount,
				sums: this.#buildSums(this.#incompleteSums),
			},
			conditional: {
				count: this.#conditionalCount,
				sums: this.#buildSums(this.#conditionalSums),
			},
			unrated: {
				count: this.#unratedCount,
				sums: this.#buildSums(this.#unratedSums),
			},
			eligible: {
				count: this.#eligibleCount,
				sums: this.#buildSums(this.#eligibleSums),
			},
		}
	}

	#appendUniqueFaults(target: AuditFault[], seen: Set<string>, items: readonly AuditFault[]): void {
		for (const item of items) {
			const path = formatField(item.path)
			if (!seen.has(path)) {
				seen.add(path)
				target.push(copyFault(item))
			}
		}
	}

	#appendUniqueFields(target: FieldPath[], seen: Set<string>, items: readonly FieldPath[]): void {
		for (const item of items) {
			const path = formatField(item)
			if (!seen.has(path)) {
				seen.add(path)
				target.push(isString(item) ? item : [...item])
			}
		}
	}
}

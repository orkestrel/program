import type { AuditFault, FieldPath } from '@orkestrel/contract'
import type { LogicalResult, ReasonRefusal, Subject, SubjectAdmission } from '@orkestrel/reason'
import type {
	AggregateGroup,
	AggregateProjection,
	AggregateSummary,
	Determination,
	ProgramDefinition,
	ProgramResult,
	Status,
	Tally,
} from '../types.js'
import { isFiniteNumber, resolveField } from '@orkestrel/contract'
import { formatField } from '@orkestrel/reason'
import { assertProgramSubject, formatGroupKey } from '../helpers.js'

/**
 * Holds the per-call accumulation, partitioning, and deduplicated audit logs of
 * one batch or stream execution on a compiled program.
 *
 * @remarks
 * Every mutable counter, sum buffer, slot list, and log of one `execute(subjects)`
 * or `stream(subjects)` invocation lives in `#` fields of this per-call entity
 * so yielding generators carry no loose mutable records or array cells across steps.
 */
export class ProgramBatch {
	readonly #id: string
	readonly #name: string
	readonly #hasAggregate: boolean
	readonly #partition: FieldPath | undefined
	readonly #collectSubjectTraces: boolean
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
	readonly #groupData = new Map<string, Float64Array>()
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
	 * @param options - Controls whether subject results and subject traces are retained
	 */
	constructor(
		definition: ProgramDefinition,
		options: { readonly collectSubjectTraces: boolean; readonly collectResults: boolean },
	) {
		this.#id = definition.id
		this.#name = definition.name
		const aggregate = definition.aggregate
		this.#hasAggregate = aggregate !== undefined
		this.#partition = aggregate?.partition
		this.#collectSubjectTraces = options.collectSubjectTraces
		this.#results = options.collectResults ? [] : undefined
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
	 * Returns the number of subjects recorded or prepared in this batch.
	 *
	 * @returns The total subject count
	 */
	size(): number {
		return this.#count
	}

	/**
	 * Increments the batch subject count for one streamed or unaggregated subject.
	 */
	advance(): void {
		this.#count += 1
	}

	/**
	 * Reports whether every subject in the batch passed the subject door.
	 *
	 * @returns True when no subject was refused by the door
	 */
	whole(): boolean {
		return this.#admitted === this.#count
	}

	/**
	 * Returns the batch-wide summed aggregate fields for this batch.
	 *
	 * @returns A record of dot-joined field path to summed finite value
	 */
	sums(): Readonly<Record<string, number>> {
		return this.#sums
	}

	/**
	 * Returns the insertion-ordered partition groups accumulated during preparation.
	 *
	 * @returns The aggregate partition groups
	 */
	groups(): readonly AggregateGroup[] {
		return this.#groupList
	}

	/**
	 * Returns the collected per-subject execution results when configured to retain them.
	 *
	 * @returns The collected subject results
	 */
	results(): readonly ProgramResult[] {
		return this.#results ?? []
	}

	/**
	 * Validates all subjects, admits them at the door, and prepares batch sums and partitions.
	 *
	 * @param subjects - The input subjects to assert and admit
	 * @param admit - Function admitting a single caller subject through the door
	 * @param onSubject - Optional callback invoked before each raw subject is inspected
	 */
	prepare(
		subjects: Iterable<Subject>,
		admit: (subject: Subject) => SubjectAdmission,
		onSubject?: () => void,
	): void {
		const asserted: Subject[] = []
		for (const rawSubject of subjects) {
			if (onSubject !== undefined) onSubject()
			assertProgramSubject(rawSubject)
			asserted.push(rawSubject)
		}
		const fieldCount = this.#sumFields.length
		for (const subject of asserted) {
			const admission = admit(subject)
			this.#count += 1
			const admitted = admission.subject
			if (admitted === undefined) {
				this.#slots.push({ admission, groupKey: undefined })
				continue
			}
			this.#admitted += 1
			if (fieldCount > 0) this.#addSubjectSums(this.#batchSums, admitted)
			if (this.#partition === undefined) {
				this.#slots.push({ admission, groupKey: undefined })
				continue
			}
			const groupKey = formatGroupKey(admitted, this.#partition)
			const existing = this.#groupData.get(groupKey)
			const data = existing ?? new Float64Array(fieldCount + 1)
			if (existing === undefined) this.#groupData.set(groupKey, data)
			data[fieldCount] = (data[fieldCount] ?? 0) + 1
			if (fieldCount > 0) this.#addSubjectSums(data, admitted)
			this.#slots.push({ admission, groupKey })
		}

		this.#sums = this.#buildSums(this.#batchSums)
		for (const [key, data] of this.#groupData) {
			const group: AggregateGroup = {
				key,
				count: data[fieldCount] ?? 0,
				sums: this.#buildSums(data),
			}
			this.#groupList.push(group)
			this.#groupsByKey.set(key, group)
		}
		this.#groupData.clear()
	}

	/**
	 * Consumes and releases the prepared admission and private aggregate projection at `index`.
	 *
	 * @param index - The zero-based subject slot index
	 * @returns The admitted slot and projection, or `undefined` if already taken
	 */
	take(
		index: number,
	):
		| { readonly admission: SubjectAdmission; readonly projection: AggregateProjection | undefined }
		| undefined {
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
	 * Folds one settled per-subject result into tallies, sums, audit logs, and optional output logs.
	 *
	 * @param result - The subject's program result
	 * @param admitted - The door-admitted subject record, or `undefined` when refused
	 */
	record(result: ProgramResult, admitted: Subject | undefined): void {
		this.#incrementStatus(result.status)
		if (admitted !== undefined && this.#sumFields.length > 0) {
			this.#addSubjectSums(this.#statusSums(result.status), admitted)
		}
		if (!result.success && result.refusals.length === 0 && result.faults.length === 0) {
			this.#silent = true
		}
		for (const refusal of result.refusals) this.#refusals.push(refusal)
		this.#appendUniqueFaults(this.#faults, this.#seenFaults, result.faults)
		this.#appendUniqueFaults(this.#repairs, this.#seenRepairs, result.repairs)
		this.#appendUniqueFields(this.#defaulted, this.#seenDefaulted, result.defaulted)
		if (this.#collectSubjectTraces) {
			for (const entry of result.trace) this.#trace.push(entry)
		}
		if (this.#results !== undefined) this.#results.push(result)
	}

	/**
	 * Finalizes the batch and builds its immutable {@link AggregateSummary}.
	 *
	 * @param gates - Optional batch-level gate determinations, refusals, and resolved gate trace
	 * @returns A fresh aggregate summary covering every processed subject and batch gate
	 */
	summary(gates?: {
		readonly determinations: readonly Determination[]
		readonly refusals: readonly ReasonRefusal[]
		readonly resolved: LogicalResult | undefined
		readonly includeTrace: boolean
	}): AggregateSummary {
		if (gates !== undefined) {
			for (const refusal of gates.refusals) this.#refusals.push(refusal)
			if (gates.includeTrace && gates.resolved !== undefined) {
				for (const entry of gates.resolved.trace) this.#trace.push(entry)
			}
		}
		if (this.#silent) {
			this.#refusals.push({ cause: 'silent', path: ['aggregate'] })
		}
		return {
			id: this.#id,
			name: this.#name,
			determinations: gates?.determinations ?? [],
			groups: this.#groupList,
			tallies: this.#buildTallies(),
			count: this.#count,
			sums: this.#sums,
			success: this.#refusals.length === 0 && this.#faults.length === 0,
			trace: this.#trace,
			refusals: this.#refusals,
			faults: this.#faults,
			repairs: this.#repairs,
			defaulted: this.#defaulted,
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
				target.push(item)
			}
		}
	}

	#appendUniqueFields(target: FieldPath[], seen: Set<string>, items: readonly FieldPath[]): void {
		for (const item of items) {
			const path = formatField(item)
			if (!seen.has(path)) {
				seen.add(path)
				target.push(item)
			}
		}
	}
}

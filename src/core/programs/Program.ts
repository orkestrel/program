import type { EmitterInterface } from '@orkestrel/emitter'
import type { QualificationResult, QualifierInterface } from '@orkestrel/qualifier'
import type { RaterInterface, RatingResult } from '@orkestrel/rater'
import type {
	LogicalResult,
	ReasonInterface,
	ReasonValidationResult,
	Subject,
	SubjectAdmission,
} from '@orkestrel/reason'
import type {
	AggregateGroup,
	AggregateProjection,
	AggregateResult,
	Determination,
	ProgramDefinition,
	ProgramEventMap,
	ProgramInterface,
	ProgramOptions,
	ProgramResult,
	Status,
	Tally,
} from '../types.js'
import { Emitter } from '@orkestrel/emitter'
import { attempt, errorToMessage, isArray, isObject } from '@orkestrel/contract'
import { cloneReasonResult, createQualifier } from '@orkestrel/qualifier'
import { createRater } from '@orkestrel/rater'
import {
	createLogicalReasoner,
	createQuantitativeReasoner,
	createReason,
	createSubjectDoor,
} from '@orkestrel/reason'
import { cloneQualificationResult, cloneRatingResult } from '../cloners.js'
import { DEFAULT_PROGRAM_VALIDATE, OUTCOME_KEY } from '../constants.js'
import { ProgramError } from '../errors.js'
import {
	aggregateGroups,
	aggregateSums,
	assertProgramDefinition,
	assertProgramSubject,
	buildAggregateProjection,
	buildAggregateRecord,
	buildAggregateResult,
	buildEmptyTallies,
	buildLimitDeterminations,
	buildNoticeDeterminations,
	buildOutcomeProjection,
	buildProgramResult,
	buildQualificationSubject,
	buildRefusedQualification,
	deriveStatus,
	isDefinitionRefusal,
	selectProgramLines,
	settleQualification,
	settleRating,
	tallySubject,
	validateProgramDefinition,
} from '../helpers.js'

/**
 * Composes one qualifier and one rater over a shared reason engine, compiling one
 * authored definition and executing single subjects or aggregate-aware batches.
 *
 * @remarks
 * A definition's `shape` is read at the door first: a subject it refuses reads `incomplete` and
 * runs nothing, and a batch reads it per subject before anything is summed. Qualification decides
 * whether rating happens: a globally ineligible, referred,
 * or failed subject never reaches the rater, and a scoped ineligibility removes
 * only its line before the first rating call. The rater always receives what the door
 * admitted; the qualifier's aggregate projection stays private. When no
 * qualifier, rater, or engine is injected the program creates one shared
 * quantitative-plus-logical engine, injects it into the qualifier and rater it
 * creates, and destroys only what it owns. A definition failure during
 * construction (an invalid definition under `options.validate`) tears down
 * whatever the constructor had already allocated before throwing. Construction
 * snapshots the caller's definition once, runs the always-on assertions against
 * that snapshot, and seals its plain-object graph before exposure. A `Map`, `Set`,
 * or `Date` reached through a reason `Check.value` is cloned but remains mutable
 * because its contents live in internal slots. Uncloneable values and non-empty
 * typed arrays are refused with `ProgramError('DEFINITION')` and the host error
 * as its cause. `destroy()` is idempotent and reentrancy-safe — the destroyed
 * flag is set before any teardown or the `destroy` event fires, so a listener
 * that re-enters `destroy()` is a no-op — and tears the emitter down last.
 */
export class Program implements ProgramInterface {
	readonly #emitter: Emitter<ProgramEventMap>
	readonly #qualifier: QualifierInterface
	readonly #rater: RaterInterface
	readonly #engine: ReasonInterface
	readonly #door = createSubjectDoor()
	readonly #qualifierOwned: boolean
	readonly #raterOwned: boolean
	readonly #engineOwned: boolean
	readonly #validate: boolean
	#destroyed = false

	/** Holds the authored id of the definition this program compiled. */
	readonly id: string
	/** Holds the authored display name of the definition this program compiled. */
	readonly name: string
	/** Holds the sealed snapshot of the authored definition this program compiled. */
	readonly definition: ProgramDefinition

	/**
	 * Compiles one program from an authored definition.
	 *
	 * @param definition - The authored program definition
	 * @param options - Optional injected qualifier, rater, engine, validation, and emitter hooks
	 * @throws {@link ProgramError} Thrown when the definition cannot be cloned or
	 * sealed, or when validation is enabled and the definition fails
	 * (`'DEFINITION'`).
	 * @throws {@link ProgramError} Thrown when a ruling or notice scope names no
	 * rating line (`'MISSING'`).
	 * @throws {@link ProgramError} Thrown when the definition repeats a rating-line
	 * or notice id (`'DUPLICATE'`).
	 */
	constructor(definition: ProgramDefinition, options?: ProgramOptions) {
		const cloned = attempt(() => structuredClone(definition))
		if (!cloned.success) {
			throw new ProgramError(
				'DEFINITION',
				'Program definition could not be cloned',
				undefined,
				cloned.error,
			)
		}
		const snapshot = cloned.value
		assertProgramDefinition(snapshot)
		this.id = snapshot.id
		this.name = snapshot.name
		this.definition = snapshot
		try {
			this.#seal()
		} catch (cause) {
			throw new ProgramError(
				'DEFINITION',
				'Program definition could not be sealed',
				snapshot.id,
				cause,
			)
		}
		this.#emitter = new Emitter({
			...(options?.on === undefined ? {} : { on: options.on }),
			...(options?.error === undefined ? {} : { error: options.error }),
		})
		this.#validate = options?.validate ?? DEFAULT_PROGRAM_VALIDATE
		this.#engineOwned = options?.engine === undefined
		this.#qualifierOwned = options?.qualifier === undefined
		this.#raterOwned = options?.rater === undefined
		this.#engine =
			options?.engine ??
			createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
				validate: this.#validate,
			})
		this.#qualifier =
			options?.qualifier ?? createQualifier({ engine: this.#engine, validate: this.#validate })
		this.#rater = options?.rater ?? createRater({ engine: this.#engine })

		if (this.#validate) {
			const validation = this.validate()
			if (!validation.valid) {
				this.destroy()
				throw new ProgramError('DEFINITION', validation.errors.join('; '), snapshot.id)
			}
		}
	}

	/**
	 * Holds the typed observation surface carrying `qualify`, `rate`, `determine`,
	 * `decide`, `execute`, `aggregate`, and `destroy`.
	 *
	 * @returns The emitter this program owns
	 *
	 * @example
	 * ```ts
	 * import { createProgram } from '@orkestrel/program'
	 *
	 * const program = createProgram(definition)
	 * program.emitter.on('execute', (result) => result.status)
	 * program.destroy()
	 * ```
	 */
	get emitter(): EmitterInterface<ProgramEventMap> {
		return this.#emitter
	}

	// Array overload first so a subject list resolves to the batch form.
	/**
	 * Executes a subject list as one aggregate-aware batch.
	 *
	 * @remarks
	 * Every subject is asserted before any work runs, so a reserved key in the last
	 * subject rejects the batch before the first one qualifies. Each is then read at the door. The
	 * batch sums, partitions, and per-subject aggregate projections are computed from what it
	 * admitted, each subject executes in input order, every result tallies by status, and optional
	 * aggregate gates run last against the batch aggregate record. While any subject is refused the
	 * sums are not the batch's, so no subject reads the projection and no gate runs.
	 *
	 * @param subjects - The subjects to execute, in input order
	 * @returns A fresh aggregate result carrying every subject result, the batch
	 * determinations, partitions, tallies, and sums
	 * @throws {@link ProgramError} Thrown when the program has been destroyed
	 * (`'DESTROYED'`).
	 * @throws {@link ProgramError} Thrown when a subject is not a record, or when a
	 * borrowed qualifier, rater, or reason engine returns an off-contract result
	 * (`'MISMATCH'`).
	 * @throws {@link ProgramError} Thrown when a subject already carries the
	 * `aggregate` or `outcome` key (`'RESERVED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgram } from '@orkestrel/program'
	 *
	 * const program = createProgram(definition)
	 * program.execute([{ id: 'risk-1', licensed: true }]).count // 1
	 * program.destroy()
	 * ```
	 */
	execute(subjects: readonly Subject[]): AggregateResult
	/**
	 * Executes one subject through the composed qualify-rate-determine workflow.
	 *
	 * @remarks
	 * The door reads the subject first, and one it refuses reads `incomplete` and runs nothing.
	 * Qualification decides whether rating happens: a globally ineligible, referred,
	 * or failed subject never reaches the rater, and a scoped ineligibility removes
	 * only its line before the first rating call. The rater always receives what the door
	 * admitted. Notices, status, optional authority, and the optional
	 * disposition follow, in that order. No authority reads an `incomplete` outcome, because it holds
	 * no answer to read.
	 *
	 * @param subject - The subject to execute
	 * @returns A fresh program result carrying the nested qualification and rating
	 * evidence, determinations, status, and optional disposition
	 * @throws {@link ProgramError} Thrown when the program has been destroyed
	 * (`'DESTROYED'`).
	 * @throws {@link ProgramError} Thrown when the subject is not a record, or when a
	 * borrowed qualifier, rater, or reason engine returns an off-contract result
	 * (`'MISMATCH'`).
	 * @throws {@link ProgramError} Thrown when the subject already carries the
	 * `aggregate` or `outcome` key (`'RESERVED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgram } from '@orkestrel/program'
	 *
	 * const program = createProgram(definition)
	 * program.execute({ id: 'risk-1', licensed: true }).status // 'eligible'
	 * program.destroy()
	 * ```
	 */
	execute(subject: Subject): ProgramResult
	execute(input: Subject | readonly Subject[]): ProgramResult | AggregateResult {
		this.#alive()
		if (isArray<Subject>(input)) return this.#aggregate(input)
		assertProgramSubject(input)
		return this.#subject(this.#door.admit(input, this.definition.shape))
	}

	/**
	 * Validates this program's definition and every nested definition.
	 *
	 * @remarks
	 * Exact shape — including non-empty `id`, `name`, `notice.id`, `notice.message`,
	 * and `aggregate.fields` as structural contract invariants — is
	 * `isProgramDefinition`'s job (together with `isNotice` and
	 * `isAggregateDefinition`). This checks the meaning: every ruling and notice
	 * scope naming a rating line, unique non-empty aggregate-field paths, and a
	 * non-empty partition field when present. Nested qualification validation is
	 * delegated to the injected qualifier, and authority and aggregate-gate
	 * validation to the shared reason engine.
	 *
	 * @returns A fresh validation result carrying `valid`, `errors`, and `warnings`
	 * @throws {@link ProgramError} Thrown when the program has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgram } from '@orkestrel/program'
	 *
	 * const program = createProgram(definition, { validate: false })
	 * program.validate().valid // true
	 * program.destroy()
	 * ```
	 */
	validate(): ReasonValidationResult {
		this.#alive()
		return validateProgramDefinition(this.definition, this.#qualifier, this.#engine)
	}

	/**
	 * Destroys this program, idempotently.
	 *
	 * @remarks
	 * The destroyed flag is set before any teardown or the `destroy` event, so a
	 * listener re-entering `destroy` is a no-op. An owned qualifier, rater, and reason
	 * engine are destroyed; an injected one stays caller-owned. The emitter is torn
	 * down last, and stays reachable afterwards.
	 *
	 * @example
	 * ```ts
	 * import { createProgram } from '@orkestrel/program'
	 *
	 * const program = createProgram(definition)
	 * program.destroy()
	 * program.destroy() // a second call is a no-op
	 * ```
	 */
	destroy(): void {
		if (this.#destroyed) return
		this.#destroyed = true
		if (this.#qualifierOwned) this.#qualifier.destroy()
		if (this.#raterOwned) this.#rater.destroy()
		if (this.#engineOwned) this.#engine.destroy()
		this.#emitter.emit('destroy')
		this.#emitter.destroy()
	}

	#subject(admission: SubjectAdmission, aggregate?: AggregateProjection): ProgramResult {
		const admitted = admission.subject
		if (admitted === undefined) {
			const refused = buildRefusedQualification(this.definition.qualification, admission)
			this.#emitter.emit('qualify', refused)
			const result = buildProgramResult(this.definition, refused, undefined, [], 'incomplete', {
				admission,
			})
			this.#emitter.emit('execute', result)
			return result
		}
		const qualified = buildQualificationSubject(admitted, aggregate)
		// A borrowed part can answer differently on a second read, so each answer is read once here.
		const answered = cloneQualificationResult(
			this.#read(this.definition.qualification.id, () =>
				this.#qualifier.qualify(qualified, this.definition.qualification),
			),
		)
		if (answered === undefined) {
			throw new ProgramError(
				'MISMATCH',
				'Qualifier returned invalid qualification result',
				this.definition.qualification.id,
			)
		}
		const qualification = settleQualification(answered, this.definition.qualification)
		this.#emitter.emit('qualify', qualification)

		if (!qualification.success || qualification.eligibility !== 'eligible') {
			return this.#finish(admitted, qualification, undefined, admission)
		}

		const lines = selectProgramLines(this.definition.rating?.lines ?? [], qualification.scopes)
		if (lines.length === 0) return this.#finish(admitted, qualification, undefined, admission)
		const rated = cloneRatingResult(
			this.#read(this.definition.rating?.id, () => this.#rater.rate(lines, admitted)),
		)
		if (rated === undefined) {
			throw new ProgramError(
				'MISMATCH',
				'Rater returned invalid rating result',
				this.definition.rating?.id,
			)
		}
		const rating = settleRating(rated, lines)
		this.#emitter.emit('rate', rating)
		return this.#finish(admitted, qualification, rating, admission)
	}

	#finish(
		subject: Subject,
		qualification: QualificationResult,
		rating: RatingResult | undefined,
		admission: SubjectAdmission,
	): ProgramResult {
		const notices = buildNoticeDeterminations(this.definition.notices ?? [], subject)
		for (const notice of notices) this.#emitter.emit('determine', notice)

		const status = deriveStatus(this.definition, qualification, rating)
		const initial = buildProgramResult(this.definition, qualification, rating, notices, status, {
			admission,
		})

		const authority = this.definition.authority
		// An incomplete outcome holds no answer an authority could read.
		if (authority === undefined || status === 'incomplete') {
			this.#emitter.emit('execute', initial)
			return initial
		}

		const outcome = { [OUTCOME_KEY]: buildOutcomeProjection(initial) }
		const resolved = cloneReasonResult(
			this.#read(authority.id, () => this.#engine.reason(outcome, authority)),
		)
		if (resolved?.reasoning !== 'logical') {
			throw new ProgramError('MISMATCH', 'Authority returned invalid logical result', authority.id)
		}

		const limits = buildLimitDeterminations(authority, resolved, outcome)
		for (const limit of limits) this.#emitter.emit('determine', limit)

		const result = buildProgramResult(
			this.definition,
			qualification,
			rating,
			[...notices, ...limits],
			status,
			{ authority: resolved, admission },
		)

		if (result.disposition !== undefined) this.#emitter.emit('decide', result.disposition, result)
		this.#emitter.emit('execute', result)
		return result
	}

	#aggregate(subjects: readonly Subject[]): AggregateResult {
		for (const subject of subjects) assertProgramSubject(subject)
		const admissions = subjects.map((subject) => this.#door.admit(subject, this.definition.shape))
		const admitted = admissions.flatMap(({ subject }) => (subject === undefined ? [] : [subject]))
		// While any subject is refused the sums are not the batch's, so nothing reads them.
		const whole = admitted.length === subjects.length

		const definition = this.definition.aggregate
		const fields = [...(definition?.fields ?? [])]
		const sums = aggregateSums(admitted, fields)
		const groups = aggregateGroups(admitted, fields, definition?.partition)
		const initial = buildEmptyTallies(fields)
		const entries: Array<{
			readonly index: number
			readonly result: ProgramResult
			readonly tallies: Readonly<Record<Status, Tally>>
		}> = []
		const length = subjects.length
		admissions.forEach((admission, index) => {
			const read = admission.subject
			const projection =
				definition === undefined || read === undefined || !whole
					? undefined
					: buildAggregateProjection(read, subjects.length, sums, groups, definition.partition)
			const result = this.#subject(admission, projection)
			const tallies = tallySubject(entries.at(-1)?.tallies ?? initial, result, read ?? {}, fields)
			entries.push({ index, result, tallies })
		})
		const results = Object.assign(
			new Array<ProgramResult>(length),
			Object.fromEntries(entries.map((entry) => [entry.index, entry.result])),
		)
		const tallies = entries.at(-1)?.tallies ?? initial

		const gates = whole ? this.#aggregateLimits(subjects.length, sums, groups) : undefined
		const result = buildAggregateResult(
			this.definition,
			results,
			gates?.determinations ?? [],
			groups,
			tallies,
			sums,
			gates?.resolved === undefined ? undefined : { gates: gates.resolved },
		)
		this.#emitter.emit('aggregate', result)
		return result
	}

	#aggregateLimits(
		count: number,
		sums: Readonly<Record<string, number>>,
		groups: readonly AggregateGroup[],
	): { readonly determinations: readonly Determination[]; readonly resolved?: LogicalResult } {
		const gates = this.definition.aggregate?.gates
		if (gates === undefined) return { determinations: [] }

		const record = buildAggregateRecord(count, sums, groups)
		const resolved = cloneReasonResult(
			this.#read(gates.id, () => this.#engine.reason(record, gates)),
		)
		if (resolved?.reasoning !== 'logical') {
			throw new ProgramError(
				'MISMATCH',
				'Aggregate gates returned invalid logical result',
				gates.id,
			)
		}

		const determinations = buildLimitDeterminations(gates, resolved, record)
		for (const determination of determinations) this.#emitter.emit('determine', determination)
		return { determinations, resolved }
	}

	// A definition a borrowed part refuses is an authoring error, so it reaches the caller as one.
	#read<T>(id: string | undefined, read: () => T): T {
		const outcome = attempt(read)
		if (outcome.success) return outcome.value
		if (isDefinitionRefusal(outcome.error)) {
			throw new ProgramError('DEFINITION', errorToMessage(outcome.error), id, outcome.error)
		}
		throw outcome.error
	}

	#alive(): void {
		if (this.#destroyed) {
			throw new ProgramError('DESTROYED', 'Program has been destroyed', this.id)
		}
	}

	#seal(): void {
		const pending: object[] = [this.definition]
		while (pending.length > 0) {
			const value = pending.pop()
			if (value === undefined || Object.isFrozen(value)) continue
			Object.freeze(value)
			for (const child of Object.values(value)) {
				if (isObject(child)) pending.push(child)
			}
		}
	}
}

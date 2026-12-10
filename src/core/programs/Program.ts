import type { OptionFieldsFor } from '@orkestrel/contract'
import type { EmitterErrorHandler, EmitterHooks, EmitterInterface } from '@orkestrel/emitter'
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
	AggregateSummary,
	Determination,
	ProgramBatchGate,
	ProgramDefinition,
	ProgramEventMap,
	ProgramInterface,
	ProgramOptions,
	ProgramPart,
	ProgramResult,
	Status,
} from '../types.js'
import { Emitter } from '@orkestrel/emitter'
import {
	attempt,
	defaultOption,
	errorToMessage,
	isArray,
	isBoolean,
	isFunction,
	isObject,
	isRecord,
	isString,
	optionalOption,
	pickDefined,
	resolveOptions,
} from '@orkestrel/contract'
import { cloneReasonResult, createQualifier } from '@orkestrel/qualifier'
import { createRater } from '@orkestrel/rater'
import {
	createDeductiveReasoner,
	createLogicalReasoner,
	createQuantitativeReasoner,
	createReason,
	createSubjectDoor,
	createSymbolicReasoner,
	DEFAULT_TRACE,
	filterUniqueFaults,
	filterUniqueFields,
} from '@orkestrel/reason'
import { cloneQualificationResult, cloneRatingResult } from '../cloners.js'
import { DEFAULT_PROGRAM_VALIDATE, OUTCOME_KEY } from '../constants.js'
import { ProgramError } from '../errors.js'
import {
	assertProgramDefinition,
	assertProgramSubject,
	buildAggregateRecord,
	buildLimitDeterminations,
	buildNoticeDeterminations,
	buildQualificationSubject,
	buildRefusedQualification,
	collectLogicalRefusals,
	collectQualificationRefusals,
	collectRatingRefusals,
	deriveStatus,
	eligibilityToDisposition,
	isDefinitionRefusal,
	isInputFault,
	isSettledResult,
	selectProgramLines,
	settleQualification,
	settleRating,
	validateProgramDefinition,
} from '../helpers.js'
import { ProgramBatch } from './ProgramBatch.js'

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
 * qualifier, rater, or engine is injected the program creates one 4-reasoner
 * engine for authority and aggregate gates and lets the qualifier and rater use
 * their own owned engines under default validated construction, destroying only
 * what it owns. When a custom `engine` is injected or `validate` is `false`, owned
 * qualifier and rater instances share that engine. A definition failure during
 * construction (an invalid definition under `options.validate`) tears down
 * whatever the constructor had already allocated before throwing. Construction
 * refuses a non-object first, clones the caller's definition before reading or
 * inspecting it (so a `Proxy` fails before any trap runs), verifies the original
 * definition is a plain record, runs the always-on assertions against the cloned
 * snapshot, and seals its plain-object graph before exposure. A `Map`, `Set`,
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
	readonly #qualifierTrusted: boolean
	readonly #raterTrusted: boolean
	readonly #engineTrusted: boolean
	readonly #validate: boolean
	readonly #trace: boolean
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
	 * @param options - Optional injected qualifier, rater, engine, validation, trace, and emitter hooks
	 * @throws {@link ProgramError} Thrown when the definition is no object, cannot
	 * be cloned (a `Proxy` fails here before any trap runs), is no plain record, or
	 * cannot be sealed, or when validation is enabled and the definition fails
	 * (`'DEFINITION'`).
	 * @throws {@link ProgramError} Thrown when a ruling or notice scope names no
	 * rating line (`'MISSING'`).
	 * @throws {@link ProgramError} Thrown when the definition repeats a rating-line
	 * or notice id (`'DUPLICATE'`).
	 */
	constructor(definition: ProgramDefinition, options?: ProgramOptions) {
		const resolved = resolveOptions(
			options,
			{
				on: optionalOption((value): value is EmitterHooks<ProgramEventMap> => {
					if (!isRecord(value)) return false
					for (const key of Object.keys(value)) {
						const hook = Reflect.get(value, key)
						if (hook !== undefined && !isFunction(hook)) return false
					}
					return true
				}),
				error: optionalOption((value): value is EmitterErrorHandler => isFunction(value)),
				qualifier: optionalOption(
					(value): value is QualifierInterface =>
						(isObject(value) || isFunction(value)) &&
						!isArray(value) &&
						isFunction(Reflect.get(value, 'qualify')) &&
						isFunction(Reflect.get(value, 'validate')),
				),
				rater: optionalOption(
					(value): value is RaterInterface =>
						(isObject(value) || isFunction(value)) &&
						!isArray(value) &&
						isFunction(Reflect.get(value, 'rate')),
				),
				engine: optionalOption(
					(value): value is ReasonInterface =>
						(isObject(value) || isFunction(value)) &&
						!isArray(value) &&
						isFunction(Reflect.get(value, 'reason')) &&
						isFunction(Reflect.get(value, 'validate')),
				),
				validate: defaultOption(isBoolean, DEFAULT_PROGRAM_VALIDATE),
				trace: defaultOption(isBoolean, DEFAULT_TRACE),
			} satisfies OptionFieldsFor<ProgramOptions>,
			{ door: 'Program' },
		)
		this.#emitter = new Emitter(pickDefined({ on: resolved.on, error: resolved.error }))
		const prepared = attempt(() => {
			if (!isObject(definition)) {
				throw new ProgramError('DEFINITION', 'Program definition must be a record')
			}
			const cloned = attempt(() => structuredClone(definition))
			if (!cloned.success) {
				throw new ProgramError(
					'DEFINITION',
					'Program definition could not be cloned',
					undefined,
					cloned.error,
				)
			}
			if (!isRecord(definition)) {
				throw new ProgramError('DEFINITION', 'Program definition must be a record')
			}
			const candidate = cloned.value
			if (
				!isString(candidate.id) ||
				!isString(candidate.name) ||
				!isRecord(candidate.qualification)
			) {
				throw new ProgramError(
					'DEFINITION',
					'Program definition is missing required identity or qualification fields',
					isString(candidate.id) ? candidate.id : undefined,
				)
			}
			assertProgramDefinition(candidate)
			const sealed = attempt(() => this.#sealValue(candidate))
			if (!sealed.success) {
				throw new ProgramError(
					'DEFINITION',
					'Program definition could not be sealed',
					candidate.id,
					sealed.error,
				)
			}
			return candidate
		})
		if (!prepared.success) {
			this.#destroyed = true
			this.#emitter.emit('destroy')
			this.#emitter.destroy()
			throw prepared.error
		}
		const snapshot = prepared.value
		this.id = snapshot.id
		this.name = snapshot.name
		this.definition = snapshot
		this.#validate = resolved.validate
		this.#trace = resolved.trace
		this.#engineOwned = resolved.engine === undefined
		this.#qualifierOwned = resolved.qualifier === undefined
		this.#raterOwned = resolved.rater === undefined
		this.#qualifierTrusted = this.#qualifierOwned && this.#engineOwned && this.#validate
		this.#raterTrusted = this.#raterOwned && this.#engineOwned && this.#validate
		this.#engineTrusted = this.#engineOwned && this.#validate
		this.#engine =
			resolved.engine ??
			createReason({
				reasoners: [
					createQuantitativeReasoner({ trace: resolved.trace }),
					createLogicalReasoner({ trace: resolved.trace }),
					createSymbolicReasoner({ trace: resolved.trace }),
					createDeductiveReasoner({ trace: resolved.trace }),
				],
				bail: false,
				validate: resolved.validate,
			})
		this.#qualifier =
			resolved.qualifier ??
			(this.#engineOwned && this.#validate
				? createQualifier({ validate: true, trace: resolved.trace })
				: createQualifier({
						engine: this.#engine,
						validate: resolved.validate,
						trace: resolved.trace,
					}))
		this.#rater =
			resolved.rater ??
			(this.#engineOwned && this.#validate
				? createRater({ trace: resolved.trace })
				: createRater({ engine: this.#engine, trace: resolved.trace }))

		try {
			if (this.#validate) {
				const validation = this.validate()
				if (!validation.valid) {
					throw new ProgramError('DEFINITION', validation.errors.join('; '), snapshot.id)
				}
			}
		} catch (error) {
			this.destroy()
			throw error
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
	 * Streams per-subject execution results one by one, returning an
	 * {@link AggregateSummary} when iteration completes.
	 *
	 * @remarks
	 * Validates liveliness and `Iterable` shape synchronously before returning the
	 * generator. When the definition declares no `aggregate`, subjects stream in
	 * one pass with `O(1)` memory overhead; when `aggregate` is present, input
	 * subjects are buffered, asserted, and summed in a first pass before yielding
	 * results and running batch aggregate gates in a second pass. Emits
	 * per-subject events (`qualify`, `rate`, `determine`, `decide`, `execute`) and
	 * batch gate `determine`, without emitting `aggregate`. `AggregateSummary.trace`
	 * carries batch-level aggregate gate trace entries only so default `trace: true`
	 * never retains `O(N)` per-subject trace arrays.
	 *
	 * @param subjects - The subjects to execute, in iteration order
	 * @returns A generator yielding each {@link ProgramResult} and returning the batch {@link AggregateSummary}
	 * @throws {@link ProgramError} Thrown when the program has been destroyed (`'DESTROYED'`).
	 * @throws {@link ProgramError} Thrown when `subjects` is not an iterable object,
	 * a subject is not a record, or a borrowed qualifier, rater, or reason engine
	 * returns an off-contract result (`'MISMATCH'`).
	 * @throws {@link ProgramError} Thrown when a subject carries the reserved `aggregate` or `outcome` key (`'RESERVED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgram } from '@orkestrel/program'
	 *
	 * const program = createProgram(definition)
	 * const stream = program.stream([{ id: 'risk-1', licensed: true }])
	 * stream.next() // { done: false, value: ProgramResult }
	 * stream.next() // { done: true, value: AggregateSummary }
	 * program.destroy()
	 * ```
	 */
	stream(subjects: Iterable<Subject>): Generator<ProgramResult, AggregateSummary, void> {
		this.#alive()
		if (!isObject(subjects) || subjects instanceof String) {
			throw new ProgramError('MISMATCH', 'Program batch subjects must be iterable', this.id)
		}
		const iterator = attempt(() => Reflect.get(subjects, Symbol.iterator))
		if (!iterator.success || !isFunction(iterator.value)) {
			throw new ProgramError(
				'MISMATCH',
				'Program batch subjects must be iterable',
				this.id,
				iterator.success ? undefined : iterator.error,
			)
		}
		return this.#streamBatch(subjects)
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

	*#streamBatch(subjects: Iterable<Subject>): Generator<ProgramResult, AggregateSummary, void> {
		this.#alive()
		const batch = new ProgramBatch(this.definition)
		if (this.definition.aggregate === undefined) {
			for (const rawSubject of subjects) {
				this.#alive()
				assertProgramSubject(rawSubject)
				batch.advance()
				const admission = this.#door.admit(rawSubject, this.definition.shape)
				const result = this.#subject(admission)
				batch.record(result, admission.subject)
				yield result
			}
			this.#alive()
			return batch.summary()
		}

		batch.prepare(
			subjects,
			(subject) => this.#door.admit(subject, this.definition.shape),
			() => this.#alive(),
		)
		const length = batch.count
		for (let index = 0; index < length; index += 1) {
			this.#alive()
			const slot = batch.take(index)
			if (slot === undefined) continue
			const result = this.#subject(slot.admission, slot.projection)
			batch.record(result, slot.admission.subject)
			yield result
		}
		this.#alive()
		const gates = batch.whole
			? this.#aggregateLimits(batch.count, batch.sums(), batch.groups())
			: undefined
		return batch.summary(this.#collectGateOutcome(gates))
	}

	#subject(admission: SubjectAdmission, aggregate?: AggregateProjection): ProgramResult {
		const admitted = admission.subject
		if (admitted === undefined) {
			const refused = buildRefusedQualification(this.definition.qualification, admission)
			this.#emitter.emit('qualify', refused)
			const result = this.#assembleProgramResult(
				refused,
				undefined,
				[],
				'incomplete',
				undefined,
				admission,
			)
			this.#emitter.emit('execute', result)
			return result
		}
		const qualified = buildQualificationSubject(admitted, aggregate)
		const qualification = this.#qualifierTrusted
			? this.#read(this.definition.qualification.id, () =>
					this.#qualifier.qualify(qualified, this.definition.qualification),
				)
			: this.#settleBorrowedQualification(qualified)
		this.#emitter.emit('qualify', qualification)

		if (!qualification.success || qualification.eligibility !== 'eligible') {
			return this.#finish(admitted, qualification, undefined, admission)
		}

		const lines = selectProgramLines(this.definition.rating?.lines ?? [], qualification.scopes)
		if (lines.length === 0) return this.#finish(admitted, qualification, undefined, admission)
		const rating = this.#raterTrusted
			? this.#read(this.definition.rating?.id, () => this.#rater.rate(lines, admitted))
			: this.#settleBorrowedRating(lines, admitted)
		this.#emitter.emit('rate', rating)
		return this.#finish(admitted, qualification, rating, admission)
	}

	#settleBorrowedQualification(subject: Subject): QualificationResult {
		// A borrowed part can answer differently on a second read, so each answer is read once here.
		const answered = cloneQualificationResult(
			this.#read(this.definition.qualification.id, () =>
				this.#qualifier.qualify(subject, this.definition.qualification),
			),
		)
		if (answered === undefined) {
			throw new ProgramError(
				'MISMATCH',
				'Qualifier returned invalid qualification result',
				this.definition.qualification.id,
			)
		}
		const settled = settleQualification(answered, this.definition.qualification)
		return this.#trace ? settled : this.#stripQualificationTrace(settled)
	}

	#settleBorrowedRating(
		lines: ReturnType<typeof selectProgramLines>,
		subject: Subject,
	): RatingResult {
		const rated = cloneRatingResult(
			this.#read(this.definition.rating?.id, () => this.#rater.rate(lines, subject)),
		)
		if (rated === undefined) {
			throw new ProgramError(
				'MISMATCH',
				'Rater returned invalid rating result',
				this.definition.rating?.id,
			)
		}
		const settled = settleRating(rated, lines)
		return this.#trace ? settled : this.#stripRatingTrace(settled)
	}

	#stripQualificationTrace(qualification: QualificationResult): QualificationResult {
		if (
			qualification.trace.length === 0 &&
			qualification.derivations.every((entry) => entry.trace.length === 0)
		) {
			return qualification
		}
		return {
			...qualification,
			trace: [],
			derivations: qualification.derivations.map((entry) =>
				entry.trace.length === 0 ? entry : { ...entry, trace: [] },
			),
		}
	}

	#stripRatingTrace(rating: RatingResult): RatingResult {
		if (rating.lines.every((line) => line.worksheet.trace.length === 0)) return rating
		return {
			...rating,
			lines: rating.lines.map((line) =>
				line.worksheet.trace.length === 0
					? line
					: { ...line, worksheet: { ...line.worksheet, trace: [] } },
			),
		}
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
		const authority = this.definition.authority
		// An incomplete outcome holds no answer an authority could read.
		if (authority === undefined || status === 'incomplete') {
			const result = this.#assembleProgramResult(
				qualification,
				rating,
				notices,
				status,
				undefined,
				admission,
			)
			this.#emitter.emit('execute', result)
			return result
		}

		const total = rating?.total
		const outcome: Readonly<Record<string, unknown>> = {
			[OUTCOME_KEY]: {
				id: this.definition.id,
				eligibility: qualification.eligibility,
				status,
				rated: rating !== undefined,
				...(total === undefined ? {} : { total }),
				scopes: { ...qualification.scopes },
			},
		}
		const rawResolved = this.#read(authority.id, () => this.#engine.reason(outcome, authority))
		const resolved = this.#engineTrusted ? rawResolved : cloneReasonResult(rawResolved)
		if (resolved?.reasoning !== 'logical') {
			throw new ProgramError('MISMATCH', 'Authority returned invalid logical result', authority.id)
		}

		const limits = buildLimitDeterminations(authority, resolved, outcome)
		for (const limit of limits) this.#emitter.emit('determine', limit)

		const determinations =
			notices.length === 0 ? limits : limits.length === 0 ? notices : [...notices, ...limits]
		const result = this.#assembleProgramResult(
			qualification,
			rating,
			determinations,
			status,
			resolved,
			admission,
		)

		if (result.disposition !== undefined) this.#emitter.emit('decide', result.disposition, result)
		this.#emitter.emit('execute', result)
		return result
	}

	#assembleProgramResult(
		qualification: QualificationResult,
		rating: RatingResult | undefined,
		determinations: readonly Determination[],
		status: Status,
		authority: LogicalResult | undefined,
		admission: SubjectAdmission,
	): ProgramResult {
		const qualRefusals =
			this.#qualifierTrusted &&
			qualification.success &&
			qualification.refusals.length === 0 &&
			qualification.faults.length === 0
				? []
				: collectQualificationRefusals(qualification)
		const rateRefusals =
			rating === undefined ||
			(this.#raterTrusted &&
				rating.success &&
				rating.refusals.length === 0 &&
				rating.faults.length === 0)
				? []
				: collectRatingRefusals(rating, this.definition.rating)
		const authRefusals =
			authority === undefined ||
			(this.#engineTrusted &&
				authority.success &&
				authority.refusals.length === 0 &&
				authority.faults.length === 0 &&
				isSettledResult(authority))
				? []
				: collectLogicalRefusals('authority', authority, this.definition.authority)
		const refusals =
			qualRefusals.length === 0 && rateRefusals.length === 0 && authRefusals.length === 0
				? []
				: [...qualRefusals, ...rateRefusals, ...authRefusals]

		const faults =
			qualification.faults.length === 0 && (rating === undefined || rating.faults.length === 0)
				? []
				: filterUniqueFaults(
						[...qualification.faults, ...(rating?.faults ?? [])].filter((fault) =>
							isInputFault(fault),
						),
					)
		const repairs =
			admission.repairs.length === 0 &&
			qualification.repairs.length === 0 &&
			(rating === undefined || rating.repairs.length === 0)
				? []
				: filterUniqueFaults([
						...admission.repairs,
						...qualification.repairs,
						...(rating?.repairs ?? []),
					])
		const defaulted =
			admission.defaulted.length === 0 &&
			qualification.defaulted.length === 0 &&
			(rating === undefined || rating.defaulted.length === 0)
				? []
				: filterUniqueFields([
						...admission.defaulted,
						...qualification.defaulted,
						...(rating?.defaulted ?? []),
					])

		const trace = this.#collectSubjectTrace(qualification, rating, authority)
		const success = refusals.length === 0 && faults.length === 0
		const limited = determinations.some(
			(entry) => entry.effect === 'limit' && entry.state === 'met',
		)
		const disposition =
			authority !== undefined && success && !limited && status !== 'unrated'
				? eligibilityToDisposition(qualification.eligibility)
				: undefined

		return {
			id: this.definition.id,
			name: this.definition.name,
			eligibility: status === 'incomplete' ? 'referral' : qualification.eligibility,
			status,
			...(disposition === undefined ? {} : { disposition }),
			qualification,
			...(rating === undefined ? {} : { rating }),
			determinations,
			success,
			trace,
			refusals,
			faults,
			repairs,
			defaulted,
		}
	}

	#collectSubjectTrace(
		qualification: QualificationResult,
		rating: RatingResult | undefined,
		authority: LogicalResult | undefined,
	): readonly string[] {
		if (!this.#trace) return []
		const trace: string[] = [...qualification.trace]
		if (rating !== undefined) {
			for (const line of rating.lines) trace.push(...line.worksheet.trace)
		}
		if (authority !== undefined) trace.push(...authority.trace)
		return trace
	}

	#aggregate(subjects: readonly Subject[]): AggregateResult {
		const batch = new ProgramBatch(this.definition, { trace: this.#trace, results: true })
		if (this.definition.aggregate === undefined) {
			for (const rawSubject of subjects) assertProgramSubject(rawSubject)
			for (const rawSubject of subjects) {
				batch.advance()
				const admission = this.#door.admit(rawSubject, this.definition.shape)
				const result = this.#subject(admission)
				batch.record(result, admission.subject)
			}
			const summary = batch.summary()
			const aggregateResult: AggregateResult = {
				id: summary.id,
				name: summary.name,
				subjects: batch.results(),
				determinations: summary.determinations,
				groups: summary.groups,
				tallies: summary.tallies,
				count: summary.count,
				sums: summary.sums,
				success: summary.success,
				trace: summary.trace,
				refusals: summary.refusals,
				faults: summary.faults,
				repairs: summary.repairs,
				defaulted: summary.defaulted,
			}
			this.#emitter.emit('aggregate', aggregateResult)
			return aggregateResult
		}

		batch.prepare(subjects, (subject) => this.#door.admit(subject, this.definition.shape))
		const length = batch.count
		for (let index = 0; index < length; index += 1) {
			const slot = batch.take(index)
			if (slot === undefined) continue
			const result = this.#subject(slot.admission, slot.projection)
			batch.record(result, slot.admission.subject)
		}
		const gates = batch.whole
			? this.#aggregateLimits(batch.count, batch.sums(), batch.groups())
			: undefined
		const summary = batch.summary(this.#collectGateOutcome(gates))
		const aggregateResult: AggregateResult = {
			id: summary.id,
			name: summary.name,
			subjects: batch.results(),
			determinations: summary.determinations,
			groups: summary.groups,
			tallies: summary.tallies,
			count: summary.count,
			sums: summary.sums,
			success: summary.success,
			trace: summary.trace,
			refusals: summary.refusals,
			faults: summary.faults,
			repairs: summary.repairs,
			defaulted: summary.defaulted,
		}
		this.#emitter.emit('aggregate', aggregateResult)
		return aggregateResult
	}

	#collectGateOutcome(
		gates:
			| { readonly determinations: readonly Determination[]; readonly resolved?: LogicalResult }
			| undefined,
	): ProgramBatchGate | undefined {
		if (gates === undefined) return undefined
		const resolved = gates.resolved
		const part: ProgramPart = 'aggregate'
		const refusals =
			resolved === undefined ||
			(this.#engineTrusted &&
				resolved.success &&
				resolved.refusals.length === 0 &&
				resolved.faults.length === 0 &&
				isSettledResult(resolved))
				? []
				: collectLogicalRefusals(part, resolved, this.definition.aggregate?.gates)
		return {
			determinations: gates.determinations,
			refusals,
			resolved,
			trace: this.#trace,
		}
	}

	#aggregateLimits(
		count: number,
		sums: Readonly<Record<string, number>>,
		groups: readonly AggregateGroup[],
	): { readonly determinations: readonly Determination[]; readonly resolved?: LogicalResult } {
		const gates = this.definition.aggregate?.gates
		if (gates === undefined) return { determinations: [] }

		const record = buildAggregateRecord(count, sums, groups)
		const rawResolved = this.#read(gates.id, () => this.#engine.reason(record, gates))
		const resolved = this.#engineTrusted ? rawResolved : cloneReasonResult(rawResolved)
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

	#sealValue(root: object): void {
		const pending: object[] = [root]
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

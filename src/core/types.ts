import type { AuditFault, ContractShape, FieldPath, JSONValue } from '@orkestrel/contract'
import type { EmitterErrorHandler, EmitterHooks, EmitterInterface } from '@orkestrel/emitter'
import type {
	Eligibility,
	MessageSlot,
	QualificationDefinition,
	QualificationResult,
	QualifierInterface,
} from '@orkestrel/qualifier'
import type { RatingDefinition, RatingResult, RaterInterface } from '@orkestrel/rater'
import type {
	CheckResult,
	CheckState,
	LogicalDefinition,
	LogicalResult,
	ReasonInterface,
	ReasonRefusal,
	ReasonValidationResult,
	Subject,
	SubjectAdmission,
} from '@orkestrel/reason'
import type { PROGRAM_PARTS, STATUSES } from './constants.js'

/** Identifies a final authority outcome, derived from global eligibility. */
export type Disposition = 'approved' | 'denied' | 'submitted'

/**
 * Identifies the presentation and tally status derived from eligibility, conditions, and rating success.
 *
 * @remarks
 * `incomplete` means an input the answer needs is missing or unreadable: the door refused the
 * subject, or a rule or a factor could not read one. It carries eligibility `referral` and no
 * disposition, and `faults` names what to ask for. `referral` stays what a rule refers.
 */
export type Status = (typeof STATUSES)[number]

/** Identifies a post-qualification program determination effect. */
export type ProgramEffect = 'notice' | 'limit'

/**
 * Identifies the part of a run that opens a refusal's `path`.
 *
 * @remarks
 * `qualification` — the program's own door included, because the qualification stands in for a
 * subject it refused. `rating` — the rated lines. `authority` — the final authority. `aggregate` —
 * the batch and its gates.
 */
export type ProgramPart = (typeof PROGRAM_PARTS)[number]

/** Identifies a coded {@link ProgramError} programmer-error code. */
export type ProgramErrorCode =
	| 'DUPLICATE'
	| 'MISSING'
	| 'DEFINITION'
	| 'MISMATCH'
	| 'RESERVED'
	| 'DESTROYED'

/**
 * Describes the optional fields accepted by `buildNotice`.
 *
 * @remarks
 * `scope` — the rating-line id the notice presents against; omitted for an
 * unscoped, program-wide notice.
 */
export interface NoticeInput {
	readonly scope?: string
}

/**
 * Describes the optional fields accepted by `buildAggregateDefinition`.
 *
 * @remarks
 * `partition` — the field a batch partitions on; omitted skips partitioning.
 * `gates` — a logical definition evaluated once over the whole batch to derive
 * `limit` determinations.
 */
export interface AggregateInput {
	readonly partition?: FieldPath
	readonly gates?: LogicalDefinition
}

/**
 * Describes the optional fields accepted by `buildProgramDefinition`.
 *
 * @remarks
 * `description` — a free-text summary. `notices` — authored unconditional
 * notices. `authority` — a logical definition evaluated per subject to derive
 * limit determinations and the disposition. `aggregate` — batch aggregate fields,
 * partition field, and gates. `metadata` — opaque caller data, copied fresh. `shape` —
 * the subject's shape, read at the door before anything else reads the subject.
 */
export interface ProgramInput {
	readonly description?: string
	readonly notices?: readonly Notice[]
	readonly authority?: LogicalDefinition
	readonly aggregate?: AggregateDefinition
	readonly metadata?: JSONValue
	readonly shape?: ContractShape
}

/**
 * Describes an authored, unconditional program notice.
 *
 * @remarks
 * Non-empty `id` and `message` strings are structural contract invariants
 * enforced by {@link isNotice} and {@link noticeShape}.
 */
export interface Notice {
	readonly id: string
	readonly message: string
	readonly scope?: string
}

/**
 * Describes one resolved notice or authority-limit outcome.
 *
 * @remarks
 * `state` is `met` for a notice and for a limit that fired. A limit that did not fire produces no
 * determination. `message` is the authored text split at its tokens, with no part empty: a notice's
 * slots hold what the door admitted, and a limit's hold the record its rule read, so their fields
 * open with `outcome` or `aggregate`. `checks` is the rule result's own, empty for a notice.
 */
export interface Determination {
	readonly id: string
	readonly effect: ProgramEffect
	readonly state: CheckState
	readonly scope?: string
	readonly message?: ReadonlyArray<string | MessageSlot>
	readonly checks: readonly CheckResult[]
}

/**
 * Describes batch aggregate fields, an optional partition field, and optional gates.
 *
 * @remarks
 * A non-empty `fields` list is a structural contract invariant enforced by
 * {@link isAggregateDefinition} and {@link createProgramDefinitionShape}.
 */
export interface AggregateDefinition {
	readonly fields: readonly FieldPath[]
	readonly partition?: FieldPath
	readonly gates?: LogicalDefinition
}

/** Describes one subject's private aggregate working projection. */
export interface AggregateProjection {
	readonly count: number
	readonly sums: Readonly<Record<string, number>>
	readonly group?: AggregateGroup
}

/** Describes one batch aggregate partition. */
export interface AggregateGroup {
	readonly key: string
	readonly count: number
	readonly sums: Readonly<Record<string, number>>
}

/** Describes a status tally — a count plus summed aggregate fields. */
export interface Tally {
	readonly count: number
	readonly sums: Readonly<Record<string, number>>
}

/**
 * Describes a pure authored program definition.
 *
 * @remarks
 * Non-empty `id`, `name`, `notice.id`, `notice.message`, and `aggregate.fields`
 * are structural contract invariants enforced by {@link isProgramDefinition},
 * {@link isNotice}, and {@link isAggregateDefinition} (and in lockstep by
 * {@link createProgramDefinitionShape} and {@link noticeShape}).
 * `qualification` runs first through `@orkestrel/qualifier`; `rating` runs only
 * over the lines scoped eligibility left standing, through `@orkestrel/rater`.
 * `authority` (a logical definition) runs last, over the assembled result
 * extended with an outcome projection, to derive limit determinations and the
 * final disposition. `shape` is the subject's shape, and a program is its one root: a batch reads
 * it per subject before anything is summed, and `qualification` and `rating` carry none of their
 * own. `authority` and an aggregate's `gates` keep theirs, because they read a projection. An
 * omitted `rating` authors an eligibility-only program — the
 * rater is never invoked, an eligible subject resolves to `'eligible'` (or
 * `'conditional'` under an applied condition or scoped restriction), status is
 * never `'unrated'`, and dispositions remain reachable through `authority`. Program
 * construction clones the definition and seals its plain-object graph. A `Map`,
 * `Set`, or `Date` reached through a reason `Check.value` is cloned, but its
 * contents remain mutable because the seal cannot reach its internal slots. A
 * value that structured cloning cannot copy, or a non-empty typed array that
 * cannot be frozen, is refused with `ProgramError('DEFINITION')` and the host
 * error attached as its cause.
 */
export interface ProgramDefinition {
	readonly id: string
	readonly name: string
	readonly description?: string
	readonly qualification: QualificationDefinition
	readonly rating?: RatingDefinition
	readonly notices?: readonly Notice[]
	readonly authority?: LogicalDefinition
	readonly aggregate?: AggregateDefinition
	readonly metadata?: JSONValue
	readonly shape?: ContractShape
}

/** Carries optional overrides merged over a {@link ProgramDefinition}. */
export interface ProgramExtension {
	readonly id?: string
	readonly name?: string
	readonly description?: string
	readonly qualification?: QualificationDefinition
	readonly rating?: RatingDefinition
	readonly notices?: readonly Notice[]
	readonly authority?: LogicalDefinition
	readonly aggregate?: AggregateDefinition
	readonly metadata?: JSONValue
	readonly shape?: ContractShape
}

/**
 * Describes one subject's complete program outcome.
 *
 * @remarks
 * `faults` names the inputs a question can be asked about, from the door, the qualification, and
 * the rating. `refusals` says why else the run refused, each `path` opened by its
 * {@link ProgramPart} and then the part's own. A read of the `aggregate` projection is no input, so
 * it is an `unread` refusal, and so is anything an authority could not read. `success` is false
 * exactly when `refusals` or `faults` holds an entry. `repairs` and `defaulted` are what the doors
 * accepted and filled.
 */
export interface ProgramResult {
	readonly id: string
	readonly name: string
	readonly eligibility: Eligibility
	readonly status: Status
	/**
	 * Holds the final authority outcome.
	 *
	 * @remarks
	 * Present only when the program has an `authority`, the execution succeeded
	 * (no refusal and no fault), no `limit` determination applied, and status is
	 * not `unrated`.
	 */
	readonly disposition?: Disposition
	readonly qualification: QualificationResult
	readonly rating?: RatingResult
	readonly determinations: readonly Determination[]
	readonly success: boolean
	readonly trace: readonly string[]
	readonly refusals: readonly ReasonRefusal[]
	readonly faults: readonly AuditFault[]
	readonly repairs: readonly AuditFault[]
	readonly defaulted: readonly FieldPath[]
}

/**
 * Describes a batch program summary across every subject without retaining per-subject results.
 *
 * @remarks
 * Carries batch determinations, partition groups, status tallies, counts, sums,
 * and aggregated `refusals`, `faults`, `repairs`, and `defaulted` fields. In
 * `Program.execute(subjects[])`, `trace` concatenates every subject trace followed
 * by aggregate gate trace; in `Program.stream(subjects)`, each yielded
 * {@link ProgramResult} carries its own `trace`, so `AggregateSummary.trace` holds
 * batch-level aggregate gate trace entries only (or `[]` when tracing is disabled
 * or no aggregate gates ran).
 */
export interface AggregateSummary {
	readonly id: string
	readonly name: string
	readonly determinations: readonly Determination[]
	readonly groups: readonly AggregateGroup[]
	readonly tallies: Readonly<Record<Status, Tally>>
	readonly count: number
	readonly sums: Readonly<Record<string, number>>
	readonly success: boolean
	readonly trace: readonly string[]
	readonly refusals: readonly ReasonRefusal[]
	readonly faults: readonly AuditFault[]
	readonly repairs: readonly AuditFault[]
	readonly defaulted: readonly FieldPath[]
}

/**
 * Describes a batch program outcome across every subject.
 *
 * @remarks
 * `faults`, `repairs`, and `defaulted` gather every subject's, each once by path, and each
 * subject keeps its own. `refusals` lists every subject's in order, then the gates', whose `path`
 * opens with `aggregate`. `success` is false exactly when `refusals` or `faults` holds an entry.
 * `sums` and `groups` read only subjects the door admitted. While any subject is refused the sums
 * are not the batch's, so no subject reads the `aggregate` projection and no gate runs.
 */
export interface AggregateResult extends AggregateSummary {
	readonly subjects: readonly ProgramResult[]
}

/**
 * Describes the options for the `ProgramBatch` constructor.
 *
 * @remarks
 * `trace` — if `true`, the batch folds every recorded subject's trace entries into its
 * summary trace; if `false`, only batch gate trace is kept. Default: `false`. `results` — if
 * `true`, the batch retains every recorded {@link ProgramResult} for `results()`; if `false`, it
 * retains none, so a stream stays `O(1)` in retained results. Default: `false`.
 */
export interface ProgramBatchOptions {
	readonly trace?: boolean
	readonly results?: boolean
}

/**
 * Describes one prepared batch slot, consumed once by {@link ProgramBatchInterface.take}.
 *
 * @remarks
 * `admission` is what the subject door admitted or refused. `projection` is the subject's private
 * aggregate projection, and is `undefined` for a refused subject, an unaggregated program, or a
 * batch the door refused any subject of.
 */
export interface ProgramBatchSlot {
	readonly admission: SubjectAdmission
	readonly projection: AggregateProjection | undefined
}

/**
 * Describes the batch-level gate outcome folded into {@link ProgramBatchInterface.summary}.
 *
 * @remarks
 * `resolved` is the gate evaluation, absent when the definition declares no gates. `trace` — if
 * `true`, the resolved gate trace joins the summary trace; if `false`, it does not.
 */
export interface ProgramBatchGate {
	readonly determinations: readonly Determination[]
	readonly refusals: readonly ReasonRefusal[]
	readonly resolved: LogicalResult | undefined
	readonly trace: boolean
}

/**
 * Defines the per-call accumulator of one batch or stream execution on a compiled program.
 *
 * @remarks
 * One batch lives for one `execute(subjects)` or `stream(subjects)` call. It holds every
 * counter, sum buffer, partition group, slot, and deduplicated audit log of that call, so no
 * generator step carries loose mutable state. `count` is the lone tally the batch exposes, so it
 * keeps the bare name, and `whole` is the one derived scalar fact beside it.
 *
 * The lifecycle runs in this order. `advance()` increments `count` for a streamed or
 * unaggregated subject when `prepare()` is not used. `prepare()` validates, admits, and
 * partitions subjects for `take(index)` and `record(...)`, and repeating it adds no duplicate
 * partition key. `summary(gate?)` is a pure, repeatable projection. `whole`, `sums()`,
 * `groups()`, and `results()` return snapshots.
 *
 * `whole` is `true` only when every counted subject passed `prepare()`. `advance()` and
 * `prepare()` must not be mixed on one batch: `advance()` counts a subject without admitting it,
 * so `whole` turns `false` and `take(index)` returns no projection.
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
export interface ProgramBatchInterface {
	/**
	 * Holds how many subjects the batch has recorded or prepared.
	 *
	 * @returns The total subject count
	 */
	readonly count: number
	/** Increments the subject count for one streamed or unaggregated subject. */
	advance(): void
	/** Holds whether every counted subject passed `prepare()` through the subject door; true only then, and false after any `advance()`. Do not mix `advance()` and `prepare()` on one batch. */
	readonly whole: boolean
	/**
	 * Returns the batch-wide summed aggregate fields.
	 *
	 * @returns A record of dot-joined field path to summed finite value
	 */
	sums(): Readonly<Record<string, number>>
	/**
	 * Returns the insertion-ordered partition groups accumulated during preparation.
	 *
	 * @returns The aggregate partition groups
	 */
	groups(): readonly AggregateGroup[]
	/**
	 * Returns the recorded per-subject results when the batch retains them.
	 *
	 * @returns The retained subject results, or an empty list when `results` is `false`
	 */
	results(): readonly ProgramResult[]
	/**
	 * Asserts every subject, admits each through the door, and prepares batch sums and partitions.
	 *
	 * @param subjects - The input subjects to assert and admit
	 * @param admit - Admits one caller subject through the door
	 * @param check - Optional callback invoked before each raw subject is inspected; it may throw to stop preparation
	 */
	prepare(
		subjects: Iterable<Subject>,
		admit: (subject: Subject) => SubjectAdmission,
		check?: () => void,
	): void
	/**
	 * Consumes and releases the prepared slot at `index`.
	 *
	 * @param index - The zero-based subject slot index
	 * @returns The slot, or `undefined` when it was already taken
	 */
	take(index: number): ProgramBatchSlot | undefined
	/**
	 * Folds one settled subject result into tallies, sums, audit logs, and the optional logs.
	 *
	 * @param result - The subject's program result
	 * @param admitted - The door-admitted subject record, or `undefined` when refused
	 */
	record(result: ProgramResult, admitted: Subject | undefined): void
	/**
	 * Projects the batch and an optional gate outcome into an {@link AggregateSummary}.
	 *
	 * @remarks
	 * A pure, repeatable projection: it changes no batch state, and each call returns fresh arrays
	 * and records that later `record(...)` calls do not alter.
	 *
	 * @param gate - Optional batch-level gate outcome
	 * @returns A summary covering every processed subject and the batch gate
	 */
	summary(gate?: ProgramBatchGate): AggregateSummary
}

/**
 * Describes the push observation surface of a {@link ProgramInterface}.
 *
 * @remarks
 * `rate` fires only when at least one line was selected. `determine` fires once
 * per notice, then once per applied limit. `decide` fires only when a disposition
 * was reached. `aggregate` fires at completion of `Program.execute(subjects[])`;
 * `Program.stream(subjects)` emits per-subject events and batch gate `determine`
 * events, without emitting `aggregate` (which carries {@link AggregateResult}).
 */
export type ProgramEventMap = {
	readonly qualify: readonly [result: QualificationResult]
	readonly rate: readonly [result: RatingResult]
	readonly determine: readonly [result: Determination]
	readonly decide: readonly [disposition: Disposition, result: ProgramResult]
	readonly execute: readonly [result: ProgramResult]
	readonly aggregate: readonly [result: AggregateResult]
	readonly destroy: readonly []
}

/**
 * Describes the options for `createProgram` / the `Program` constructor.
 *
 * @remarks
 * `qualifier` — an injected, caller-owned qualifier; created and owned by the
 * program when omitted. `rater` — an injected, caller-owned rater; created and
 * owned when omitted. `engine` — an injected, caller-owned reason engine;
 * created and owned when omitted. `validate` — if `true`, the program validates
 * the definition at construction; if `false`, it compiles the definition
 * unvalidated. Default: {@link DEFAULT_PROGRAM_VALIDATE}. `trace` — if `true`,
 * records reasoning trace entries; if `false`, suppresses trace output across
 * owned and borrowed parts. Default: `DEFAULT_TRACE` (`true`). `on` — initial
 * emitter hooks. `error` — the emitter's listener-error handler.
 */
export interface ProgramOptions {
	readonly qualifier?: QualifierInterface
	readonly rater?: RaterInterface
	readonly engine?: ReasonInterface
	readonly validate?: boolean
	readonly trace?: boolean
	readonly on?: EmitterHooks<ProgramEventMap>
	readonly error?: EmitterErrorHandler
}

/**
 * Defines one compiled program that composes one qualifier and one rater over a
 * shared reason engine.
 */
export interface ProgramInterface {
	/** Holds the authored id of the definition this program compiled. */
	readonly id: string
	/** Holds the authored display name of the definition this program compiled. */
	readonly name: string
	/** Holds the sealed snapshot of the authored definition this program compiled. */
	readonly definition: ProgramDefinition
	/**
	 * Holds the typed observation surface carrying `qualify`, `rate`, `determine`,
	 * `decide`, `execute`, `aggregate`, and `destroy`.
	 */
	readonly emitter: EmitterInterface<ProgramEventMap>
	// Array overload first so a subject list resolves to the batch form.
	/**
	 * Executes a subject list as one aggregate-aware batch.
	 *
	 * @remarks
	 * Every subject is asserted before any work runs, so a reserved key in the last
	 * subject rejects the batch before the first one qualifies. The batch sums,
	 * partitions, and per-subject aggregate projections are computed next, each
	 * subject executes in input order, every result tallies by status, and optional
	 * aggregate gates run last against the batch aggregate record.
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
	 * Qualification decides whether rating happens: a globally ineligible, referred,
	 * or failed subject never reaches the rater, and a scoped ineligibility removes
	 * only its line before the first rating call. The rater always receives the
	 * original subject. Notices, status, optional authority, and the optional
	 * disposition follow, in that order.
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
	stream(subjects: Iterable<Subject>): Generator<ProgramResult, AggregateSummary, void>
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
	validate(): ReasonValidationResult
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
	destroy(): void
}

/** Describes the push observation surface of a {@link ProgramManagerInterface}. */
export type ProgramManagerEventMap = {
	readonly add: readonly [id: string]
	readonly remove: readonly [id: string]
	readonly destroy: readonly []
}

/** Describes a serializable snapshot of a {@link ProgramManagerInterface}. */
export interface ProgramManagerSnapshot {
	readonly programs: readonly ProgramDefinition[]
	readonly validate: boolean
	readonly trace: boolean
}

/**
 * Describes the options for `createProgramManager` / the `ProgramManager` constructor.
 *
 * @remarks
 * `qualifier` — an injected, caller-owned qualifier; created and owned when
 * omitted. `rater` — an injected, caller-owned rater; created and owned when
 * omitted. `engine` — an injected, caller-owned reason engine; created and
 * owned when omitted. `snapshot` — an optional serialized snapshot to restore
 * compiled programs and default flags from before appending `programs`.
 * `programs` — seed definitions compiled in order.
 * `validate` — if `true`, the manager validates each seeded and added
 * definition; if `false`, it compiles each definition unvalidated.
 * Default: `snapshot.validate` or {@link DEFAULT_PROGRAM_VALIDATE}. `trace` — if `true`, owned
 * components and compiled programs record reasoning traces; if `false`, traces
 * are suppressed. Default: `snapshot.trace` or `DEFAULT_TRACE` (`true`). `on` — initial emitter hooks.
 * `error` — the emitter's listener-error handler.
 */
export interface ProgramManagerOptions {
	readonly qualifier?: QualifierInterface
	readonly rater?: RaterInterface
	readonly engine?: ReasonInterface
	readonly snapshot?: ProgramManagerSnapshot
	readonly programs?: readonly ProgramDefinition[]
	readonly validate?: boolean
	readonly trace?: boolean
	readonly on?: EmitterHooks<ProgramManagerEventMap>
	readonly error?: EmitterErrorHandler
}

/** Defines an ordered manager over compiled programs, sharing one qualifier and rater. */
export interface ProgramManagerInterface {
	/**
	 * Holds the typed observation surface carrying `add`, `remove`, and `destroy`.
	 */
	readonly emitter: EmitterInterface<ProgramManagerEventMap>
	/**
	 * Holds how many programs the manager has compiled.
	 *
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 */
	readonly count: number
	/**
	 * Reports whether an id names a compiled program.
	 *
	 * @param id - The program id to look for
	 * @returns True if a compiled program carries the id; false otherwise
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.has('standard') // true
	 * manager.destroy()
	 * ```
	 */
	has(id: string): boolean
	/**
	 * Looks one compiled program up by id.
	 *
	 * @param id - The program id to look up
	 * @returns The compiled program, or `undefined` when no program carries the id
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.program('standard')?.execute({ id: 'risk-1', licensed: true })
	 * manager.destroy()
	 * ```
	 */
	program(id: string): ProgramInterface | undefined
	/**
	 * Returns every compiled program, in insertion order.
	 *
	 * @remarks
	 * The returned array is a fresh copy, so mutating it never reaches the manager's
	 * own collection.
	 *
	 * @returns A fresh array of compiled programs, in insertion order
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.programs().map((program) => program.id) // ['standard']
	 * manager.destroy()
	 * ```
	 */
	programs(): readonly ProgramInterface[]
	/**
	 * Compiles one definition and appends it to the collection.
	 *
	 * @remarks
	 * The compiled program borrows the manager's shared qualifier, rater, and reason
	 * engine, and inherits the manager's `validate` and `trace` options. After
	 * appending the program, the `add` event fires with its id.
	 *
	 * @param definition - The authored program definition to compile
	 * @returns The compiled program
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 * @throws {@link ProgramError} Thrown when the manager already carries the
	 * definition's id, or the definition repeats a rating-line or notice id
	 * (`'DUPLICATE'`).
	 * @throws {@link ProgramError} Thrown when a ruling or notice scope names no
	 * rating line (`'MISSING'`).
	 * @throws {@link ProgramError} Thrown when validation is enabled and the
	 * definition fails (`'DEFINITION'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager()
	 * manager.add(definition).id // 'standard'
	 * manager.destroy()
	 * ```
	 */
	add(definition: ProgramDefinition): ProgramInterface
	// Array overload first so an id list resolves to the batch form.
	/**
	 * Removes every listed id, destroying each removed program.
	 *
	 * @remarks
	 * Every id is attempted, so one absent id does not stop the rest. Each removal
	 * destroys its program and fires `remove` with that id. An empty list succeeds
	 * vacuously.
	 *
	 * @param ids - The program ids to remove
	 * @returns True if every listed id named a compiled program; false otherwise
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.remove(['standard', 'absent']) // false
	 * manager.destroy()
	 * ```
	 */
	remove(ids: readonly string[]): boolean
	/**
	 * Removes one id, destroying the program it named.
	 *
	 * @param id - The program id to remove
	 * @returns True if the id named a compiled program; false otherwise
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.remove('standard') // true
	 * manager.destroy()
	 * ```
	 */
	remove(id: string): boolean
	/**
	 * Removes every compiled program, destroying each one.
	 *
	 * @remarks
	 * Each removal fires `remove` with that program's id. The manager itself stays
	 * usable, so a later `add` compiles into the drained collection.
	 *
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.remove()
	 * manager.destroy()
	 * ```
	 */
	remove(): void
	/**
	 * Returns a serializable snapshot of the manager's programs and configuration.
	 *
	 * @returns A fresh {@link ProgramManagerSnapshot}
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.snapshot().programs.length // 1
	 * manager.destroy()
	 * ```
	 */
	snapshot(): ProgramManagerSnapshot
	/**
	 * Destroys this manager, idempotently.
	 *
	 * @remarks
	 * The destroyed flag is set before any teardown or the `remove` and `destroy`
	 * events, so a `remove` listener re-entering `destroy` is a no-op. Compiled
	 * programs are destroyed first, then an owned qualifier, rater, and reason engine;
	 * an injected one stays caller-owned. The emitter is torn down last, and stays
	 * reachable afterwards.
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.destroy()
	 * manager.destroy() // a second call is a no-op
	 * ```
	 */
	destroy(): void
}

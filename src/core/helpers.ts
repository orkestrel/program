import type { AuditFault, ContractShape, FieldPath, JSONValue } from '@orkestrel/contract'
import type {
	Eligibility,
	QualificationDefinition,
	QualificationResult,
	QualifierInterface,
} from '@orkestrel/qualifier'
import type { LineDefinition, RatingDefinition, RatingResult } from '@orkestrel/rater'
import type {
	LogicalDefinition,
	LogicalResult,
	ReasonInterface,
	ReasonValidationResult,
	ShapeScan,
	Subject,
	SubjectAdmission,
} from '@orkestrel/reason'
import type {
	AggregateDefinition,
	AggregateGroup,
	AggregateInput,
	AggregateProjection,
	AggregateResult,
	Determination,
	Disposition,
	Notice,
	NoticeInput,
	ProgramDefinition,
	ProgramInput,
	ProgramResult,
	Status,
	Tally,
} from './types.js'
import {
	booleanShape,
	describeFaults,
	isFiniteNumber,
	isRecord,
	isString,
	numberShape,
	objectShape,
	preview,
	resolveField,
	stringShape,
} from '@orkestrel/contract'
import {
	describeUnknownTokens,
	findMessageTokens,
	findRule,
	interpolateMessage,
	isQualifierError,
	projectQualificationResult,
	ruleToPremises,
	scanDefinitionShape,
} from '@orkestrel/qualifier'
import { isRaterError, projectRatingResult } from '@orkestrel/rater'
import {
	collectConcluders,
	extractAtoms,
	filterUniqueFaults,
	filterUniqueFields,
	findDuplicates,
	findFieldShape,
	formatField,
	isReasonError,
	isReasonValidationResult,
	projectValue,
	scanShape,
	scanShapeConclusions,
	scanShapeReads,
} from '@orkestrel/reason'
import { AGGREGATE_KEY, ELIGIBILITY_DISPOSITIONS, OUTCOME_KEY, STATUSES } from './constants.js'
import { ProgramError } from './errors.js'
import { isProgramDefinition } from './validators.js'

/**
 * Determines whether a caller subject already carries a reserved program key.
 *
 * @remarks
 * `aggregate` and `outcome` are program-private working-subject namespaces — the
 * batch aggregate projection and the authority outcome projection are written
 * under them. A caller subject that already owns either key would silently
 * collide with a projection, so it is rejected before qualification.
 *
 * @param subject - The caller subject to check
 * @returns True if the subject owns `aggregate` or `outcome`; false otherwise
 *
 * @example
 * ```ts
 * import { hasProgramKey } from '@orkestrel/program'
 *
 * hasProgramKey({ id: 'r1' }) // false
 * hasProgramKey({ id: 'r1', aggregate: {} }) // true
 * ```
 */
export function hasProgramKey(subject: Readonly<Record<string, unknown>>): boolean {
	return Object.hasOwn(subject, AGGREGATE_KEY) || Object.hasOwn(subject, OUTCOME_KEY)
}

/**
 * Asserts a value is a valid program {@link Subject}, narrowing it in place.
 *
 * @param subject - The candidate subject to validate
 * @throws {@link ProgramError} Thrown when the value is not a record (`'MISMATCH'`).
 * @throws {@link ProgramError} Thrown when the value already carries the `aggregate`
 * or `outcome` key (`'RESERVED'`).
 *
 * @example
 * ```ts
 * import { assertProgramSubject } from '@orkestrel/program'
 *
 * assertProgramSubject({ id: 'r1' }) // does not throw
 * ```
 */
export function assertProgramSubject(subject: unknown): asserts subject is Subject {
	if (!isRecord(subject)) {
		throw new ProgramError('MISMATCH', 'Program subject must be a record')
	}
	if (hasProgramKey(subject)) {
		const key = Object.hasOwn(subject, AGGREGATE_KEY) ? AGGREGATE_KEY : OUTCOME_KEY
		throw new ProgramError('RESERVED', `Subject contains a reserved program key '${key}'`, key)
	}
}

/**
 * Selects the rating lines a subject may be rated on from scoped eligibility.
 *
 * @remarks
 * A scope names a rating-line id. A line survives when its scope is absent
 * (eligible by default), `eligible`, or a `condition` (which is not an
 * eligibility value and never appears here). A scoped `ineligible` or `referral`
 * removes the line before the rater is invoked — the excluded line is never
 * evaluated merely to discard its amount.
 *
 * @param lines - The program's authored rating lines
 * @param scopes - The qualification's per-scope eligibility
 * @returns The surviving line definitions, in authored order
 *
 * @example
 * ```ts
 * import { selectProgramLines } from '@orkestrel/program'
 *
 * selectProgramLines(lines, { wind: 'ineligible' }) // every line except 'wind'
 * ```
 */
export function selectProgramLines(
	lines: readonly LineDefinition[],
	scopes: Readonly<Record<string, Eligibility>>,
): readonly LineDefinition[] {
	return lines.filter((line) => {
		const eligibility = scopes[line.id]
		return eligibility !== 'ineligible' && eligibility !== 'referral'
	})
}

/**
 * Derives the final program {@link Status} from a definition's rating policy and
 * qualification/rating evidence.
 *
 * @remarks
 * Explicit policy, not an opaque precedence reduce: global
 * ineligibility is terminal; a fault on an input the answer needs yields `incomplete`;
 * global referral is terminal; a scoped referral yields `referral`;
 * an applied `condition` or an applied scoped `restriction` (a line was
 * removed but others rated) is `conditional`. When the definition omits
 * `rating` the program is eligibility-only — status resolves to `conditional`
 * or `eligible` and is never `unrated`. Otherwise a subject with no successful
 * rating is `unrated`.
 *
 * @param definition - The authored program definition
 * @param qualification - The subject's qualification result
 * @param rating - The subject's rating result, when rating occurred
 * @returns The derived status
 *
 * @example
 * ```ts
 * import { deriveStatus } from '@orkestrel/program'
 *
 * deriveStatus(definition, qualification, rating) // 'eligible'
 * ```
 */
export function deriveStatus(
	definition: ProgramDefinition,
	qualification: QualificationResult,
	rating?: RatingResult,
): Status {
	if (qualification.eligibility === 'ineligible') return 'ineligible'
	const faults = [...qualification.faults, ...(rating?.faults ?? [])]
	if (faults.some((fault) => isInputFault(fault))) return 'incomplete'
	if (qualification.eligibility === 'referral') return 'referral'
	if (Object.values(qualification.scopes).includes('referral')) return 'referral'
	const conditional = qualification.findings.some(
		(finding) =>
			finding.state === 'met' &&
			(finding.effect === 'condition' ||
				(finding.scope !== undefined && finding.effect === 'restriction')),
	)
	if (definition.rating === undefined) return conditional ? 'conditional' : 'eligible'
	if (rating === undefined || rating.lines.length === 0 || !rating.success) return 'unrated'
	return conditional ? 'conditional' : 'eligible'
}

/**
 * Maps a global {@link Eligibility} to its deterministic authority {@link Disposition}.
 *
 * @param eligibility - The global eligibility
 * @returns The matching disposition
 *
 * @example
 * ```ts
 * import { eligibilityToDisposition } from '@orkestrel/program'
 *
 * eligibilityToDisposition('eligible') // 'approved'
 * eligibilityToDisposition('referral') // 'submitted'
 * ```
 */
export function eligibilityToDisposition(eligibility: Eligibility): Disposition {
	return ELIGIBILITY_DISPOSITIONS[eligibility]
}

/**
 * Resolves authored {@link Notice} values into unconditionally-applied `notice`
 * {@link Determination} values.
 *
 * @remarks
 * Notices are program output only — they never affect eligibility, status, line
 * selection, or the disposition. Each message interpolates against the original
 * subject.
 *
 * @param notices - The authored notices
 * @param subject - The original subject notices interpolate against
 * @returns A fresh list of notice determinations
 *
 * @example
 * ```ts
 * import { buildNoticeDeterminations } from '@orkestrel/program'
 *
 * buildNoticeDeterminations([{ id: 'min', message: 'Minimum applies' }], { id: 'r1' })
 * ```
 */
export function buildNoticeDeterminations(
	notices: readonly Notice[],
	subject: Readonly<Record<string, unknown>>,
): readonly Determination[] {
	return notices.map((notice) => ({
		id: notice.id,
		effect: 'notice',
		state: 'met',
		...(notice.scope === undefined ? {} : { scope: notice.scope }),
		message: interpolateMessage(notice.message, subject),
		premises: [],
	}))
}

/**
 * Converts a logical result's applied rules into `limit` {@link Determination} values.
 *
 * @remarks
 * Fires for both the per-subject authority and the batch aggregate gates — both
 * are plain {@link LogicalDefinition} definitions with no program-authored ruling map, so a
 * fired rule's own `description` (from `@orkestrel/reason`) is the message
 * template, interpolated against the working record the definition ran against.
 * Rich premises reuse the qualifier's {@link ruleToPremises}. A rule that never
 * fires produces no determination — program has no authored ruling map to keep
 * evidence for.
 *
 * @param definition - The authority or aggregate-gate logical definition
 * @param result - The evaluated logical result
 * @param working - The working record the definition ran against
 * @param labels - Optional field-to-label overrides, keyed by dot-joined field
 * @returns A fresh list of `limit` determinations
 *
 * @example
 * ```ts
 * import { buildLimitDeterminations } from '@orkestrel/program'
 *
 * buildLimitDeterminations(authority, resolved, outcome)
 * ```
 */
export function buildLimitDeterminations(
	definition: LogicalDefinition,
	result: LogicalResult,
	working: Readonly<Record<string, unknown>>,
	labels?: Readonly<Record<string, string>>,
): readonly Determination[] {
	const output: Determination[] = []
	for (const entry of result.rules) {
		if (entry.state !== 'met') continue
		const rule = findRule(definition, entry.id)
		if (rule === undefined) continue
		output.push({
			id: entry.id,
			effect: 'limit',
			state: 'met',
			...(rule.description === undefined
				? {}
				: { message: interpolateMessage(rule.description, working) }),
			premises: ruleToPremises(rule, entry, labels),
		})
	}
	return output
}

/**
 * Builds the private authority outcome projection from an assembled program result.
 *
 * @remarks
 * The authority reads this record under {@link OUTCOME_KEY}; it never receives
 * the mutable internal state of either sibling engine. `total` is carried from
 * the nested rating result when rating occurred.
 *
 * @param result - The preliminary program result computed before authority runs
 * @returns A record shaped for the authority's `outcome` projection
 *
 * @example
 * ```ts
 * import { buildOutcomeProjection } from '@orkestrel/program'
 *
 * buildOutcomeProjection(result) // { id, eligibility, status, rated, scopes }
 * ```
 */
export function buildOutcomeProjection(result: ProgramResult): Readonly<Record<string, unknown>> {
	const total = result.rating?.total
	return {
		id: result.id,
		eligibility: result.eligibility,
		status: result.status,
		rated: result.rating !== undefined,
		...(total === undefined ? {} : { total }),
		scopes: { ...result.qualification.scopes },
	}
}

/**
 * Assembles a {@link ProgramResult} from its qualification, rating, and
 * determination parts — before or after authority.
 *
 * @remarks
 * `eligibility` mirrors the qualification, except that `incomplete` reads `referral` whatever
 * the rating refused on. `success` is execution integrity: the
 * qualification succeeded, rating (when it ran) succeeded, and authority (when it
 * ran) produced no errors — a valid ineligible or referral outcome still
 * succeeds. `trace` and `errors` accumulate the qualification's, the rating's, and the
 * authority's. `faults` names the inputs a question can be asked about, and `repairs` and
 * `defaulted` gather what every door accepted and filled. A `disposition` is present only when
 * an authority ran (`options.authority`), the execution succeeded (`success`),
 * no `limit` determination applied, and status is not `unrated`.
 *
 * @param definition - The authored program definition
 * @param qualification - The subject's qualification result
 * @param rating - The subject's rating result, when rating occurred
 * @param determinations - The program-scoped determinations (notices, then limits)
 * @param status - The already-derived status
 * @param options - Optional authority result driving the disposition projection, and what the
 * program's own door admitted
 * @returns A fresh program result
 *
 * @example
 * ```ts
 * import { buildProgramResult } from '@orkestrel/program'
 *
 * buildProgramResult(definition, qualification, rating, [], 'eligible')
 * ```
 */
export function buildProgramResult(
	definition: ProgramDefinition,
	qualification: QualificationResult,
	rating: RatingResult | undefined,
	determinations: readonly Determination[],
	status: Status,
	options?: { readonly authority?: LogicalResult; readonly admission?: SubjectAdmission },
): ProgramResult {
	const authority = options?.authority
	const ratingTrace =
		rating === undefined ? [] : rating.lines.flatMap((line) => line.worksheet.trace)
	const authorityTrace = authority === undefined ? [] : [...authority.trace]
	const authorityErrors = authority === undefined ? [] : [...authority.errors]
	const trace = [...qualification.trace, ...ratingTrace, ...authorityTrace]
	const faults = filterUniqueFaults(
		[...qualification.faults, ...(rating?.faults ?? [])].filter((fault) => isInputFault(fault)),
	)
	const said = [...qualification.errors, ...(rating?.errors ?? []), ...authorityErrors]
	const named = said.length === 0 ? faults.map((fault) => describeFaults([fault])) : said
	const held =
		qualification.success &&
		(rating === undefined || rating.success) &&
		(authority === undefined || isSettledResult(authority))
	// `errors` is the verdict, so a borrowed part that failed and said nothing still has to say so,
	// and one that says something has failed, whatever it calls success.
	const errors = !held && named.length === 0 ? ['The program failed and said nothing'] : named
	const success = errors.length === 0
	const limited = determinations.some((entry) => entry.effect === 'limit' && entry.state === 'met')
	const disposition =
		authority !== undefined && success && !limited && status !== 'unrated'
			? eligibilityToDisposition(qualification.eligibility)
			: undefined
	return {
		id: definition.id,
		name: definition.name,
		eligibility: status === 'incomplete' ? 'referral' : qualification.eligibility,
		status,
		...(disposition === undefined ? {} : { disposition }),
		qualification,
		...(rating === undefined ? {} : { rating }),
		determinations,
		success,
		trace,
		errors,
		faults,
		repairs: filterUniqueFaults([
			...(options?.admission?.repairs ?? []),
			...qualification.repairs,
			...(rating?.repairs ?? []),
		]),
		defaulted: filterUniqueFields([
			...(options?.admission?.defaulted ?? []),
			...qualification.defaulted,
			...(rating?.defaulted ?? []),
		]),
	}
}

/**
 * Determines whether a fault names an input a question can be asked about.
 *
 * @remarks
 * A read of the `aggregate` projection is the program's own, so no one can answer it. It stays an
 * error.
 *
 * @param fault - The fault
 * @returns True if the fault names an input
 *
 * @example
 * ```ts
 * import { isInputFault } from '@orkestrel/program'
 *
 * isInputFault({ reason: 'missing', path: 'age', expected: 'number' }) // true
 * isInputFault({ reason: 'missing', path: ['aggregate', 'count'], expected: 'number' }) // false
 * ```
 */
export function isInputFault(fault: AuditFault): boolean {
	const key = isString(fault.path) ? fault.path : fault.path[0]
	return key !== AGGREGATE_KEY
}

/**
 * Determines whether a borrowed authority or gate read everything it needed.
 *
 * @param result - The logical result
 * @returns True if it succeeded with no unread conclusion or rule; false otherwise
 *
 * @example
 * ```ts
 * import { isSettledResult } from '@orkestrel/program'
 *
 * isSettledResult(resolved) // false when any rule reads unread
 * ```
 */
export function isSettledResult(result: LogicalResult): boolean {
	return (
		result.success &&
		result.conclusion !== 'unread' &&
		result.rules.every((rule) => rule.state !== 'unread')
	)
}

/**
 * Determines whether an error says a borrowed part refused a definition.
 *
 * @param error - The error
 * @returns True for the refusal each part names for an authoring error; false otherwise
 *
 * @example
 * ```ts
 * import { isDefinitionRefusal } from '@orkestrel/program'
 * import { ReasonError } from '@orkestrel/reason'
 *
 * isDefinitionRefusal(new ReasonError('INVALID', 'No rules')) // true
 * isDefinitionRefusal(new ReasonError('MISSING', 'No reasoner')) // false
 * ```
 */
export function isDefinitionRefusal(error: unknown): boolean {
	return (
		(isReasonError(error) && error.code === 'INVALID') ||
		(isQualifierError(error) && error.code === 'DEFINITION') ||
		(isRaterError(error) && error.code === 'DEFINITION')
	)
}

/**
 * Builds the qualification a subject refused at the program's door stands in for.
 *
 * @remarks
 * Nothing qualified, so it reads `referral` with nothing found, and carries the door's refusal.
 *
 * @param definition - The authored qualification definition
 * @param admission - What the door said
 * @returns A fresh qualification result
 *
 * @example
 * ```ts
 * import { buildRefusedQualification } from '@orkestrel/program'
 *
 * buildRefusedQualification(definition.qualification, admission).eligibility // 'referral'
 * ```
 */
export function buildRefusedQualification(
	definition: QualificationDefinition,
	admission: SubjectAdmission,
): QualificationResult {
	return {
		id: definition.id,
		name: definition.name,
		eligibility: 'referral',
		scopes: {},
		findings: [],
		derivations: [],
		success: false,
		trace: [],
		errors: admission.errors,
		faults: admission.faults,
		repairs: [],
		defaulted: [],
	}
}

/**
 * Reads what a shape says about an aggregate field or the partition.
 *
 * @remarks
 * A sum skips a field that is absent or `null`, and a partition pools it into `''`, so a shape
 * that admits either with no default would let a batch answer without it. A `json` or `raw` shape
 * admits `null`, and a path past a value's own shape may be absent.
 *
 * @param shape - The program's shape
 * @param field - The aggregate field or partition
 * @returns The problem, or `undefined` when the field always holds a value
 *
 * @example
 * ```ts
 * import { numberShape, objectShape, optionalShape } from '@orkestrel/contract'
 * import { findAggregateGap } from '@orkestrel/program'
 *
 * const shape = objectShape({ a: numberShape(), b: optionalShape(numberShape()) })
 * findAggregateGap(shape, 'a') // undefined
 * findAggregateGap(shape, 'b') // 'may be absent'
 * ```
 */
export function findAggregateGap(shape: ContractShape, field: FieldPath): string | undefined {
	const [key, ...rest] = isString(field) ? [field] : field
	switch (shape.category) {
		case 'optional':
			return shape.default === undefined ? 'may be absent' : findAggregateGap(shape.inner, field)
		case 'nullable':
		case 'null':
		case 'json':
		case 'raw':
			return 'may be null'
		case 'union':
			return shape.variants
				.map((variant) => findAggregateGap(variant, field))
				.find((gap) => gap !== undefined)
		case 'object': {
			if (key === undefined) return undefined
			const property = Object.hasOwn(shape.properties, key) ? shape.properties[key] : undefined
			return property === undefined ? 'may be absent' : findAggregateGap(property, rest)
		}
		case 'array': {
			if (key === undefined) return undefined
			const held = /^\d+$/.test(key) && Number(key) < (shape.min ?? 0)
			return held ? findAggregateGap(shape.items, rest) : 'may be absent'
		}
		default:
			return key === undefined ? undefined : 'may be absent'
	}
}

/**
 * Determines whether a field a shape declares can only hold a number a sum can read.
 *
 * @remarks
 * A sum counts only finite numbers, so a field that may hold anything else would sum to zero. A
 * `json` or `raw` field answers true, because `findAggregateGap` already refuses it.
 *
 * @param shape - The program's shape
 * @param field - The aggregate field
 * @returns True if every value the shape admits at that field is a number; false otherwise
 *
 * @example
 * ```ts
 * import { literalShape, numberShape, objectShape } from '@orkestrel/contract'
 * import { matchesNumberField } from '@orkestrel/program'
 *
 * const shape = objectShape({ a: numberShape(), b: literalShape(['x']) })
 * matchesNumberField(shape, 'a') // true
 * matchesNumberField(shape, 'b') // false
 * ```
 */
export function matchesNumberField(shape: ContractShape, field: FieldPath): boolean {
	const [key, ...rest] = isString(field) ? [field] : field
	switch (shape.category) {
		case 'optional':
		case 'nullable':
			return matchesNumberField(shape.inner, field)
		case 'union':
			return shape.variants.every((variant) => matchesNumberField(variant, field))
		case 'object': {
			const property =
				key !== undefined && Object.hasOwn(shape.properties, key)
					? shape.properties[key]
					: undefined
			return property !== undefined && matchesNumberField(property, rest)
		}
		case 'array':
			return key !== undefined && matchesNumberField(shape.items, rest)
		case 'number':
			return key === undefined
		case 'literal':
			return key === undefined && shape.values.every((value) => isFiniteNumber(value))
		case 'json':
		case 'raw':
			return true
		default:
			return false
	}
}

/**
 * Describes what is wrong with a program's shape, against the program itself.
 *
 * @remarks
 * A program is its one root, so its qualification, rating, and lines carry no shape of their own.
 * Every field a pass, a line, or a notice reads has to be declared, and an aggregate field or the
 * partition always has to hold a value.
 *
 * @param definition - The program definition
 * @returns The errors and warnings found, empty when there is no shape to read
 *
 * @example
 * ```ts
 * import { scanProgramShape } from '@orkestrel/program'
 *
 * scanProgramShape(definition) // { errors: [], warnings: [] }
 * ```
 */
export function scanProgramShape(definition: ProgramDefinition): ShapeScan {
	const nested = [
		...(definition.qualification.shape === undefined
			? []
			: ['Qualification may not carry a shape: a program reads its subject once, at its own door']),
		...(definition.rating?.shape === undefined
			? []
			: ['Rating may not carry a shape: a program reads its subject once, at its own door']),
		...(definition.rating?.lines ?? []).flatMap((line) =>
			line.rate.shape === undefined
				? []
				: [
						`Line "${line.id}" may not carry a shape: a program reads its subject once, at its own door`,
					],
		),
	]
	const { shape } = definition
	if (shape === undefined) return { errors: nested, warnings: [] }
	// A read of the aggregate projection is the program's own, so no shape of the subject holds it.
	const passes = scanDefinitionShape({ ...definition.qualification, shape }, [AGGREGATE_KEY])
	const lines = definition.rating?.lines ?? []
	const factors = lines.flatMap((line) => line.rate.groups.flatMap((group) => group.factors))
	const reads = scanShapeReads(
		shape,
		factors.flatMap((factor) => factor.checks ?? []),
		factors.flatMap((factor) => (factor.source.origin === 'static' ? [] : [factor.source.field])),
		new Set(),
	)
	const tokens = (definition.notices ?? []).flatMap((notice) =>
		findMessageTokens(notice.message).flatMap((token) =>
			findFieldShape(shape, token.split('.')).declared
				? []
				: [`Notice "${notice.id}" reads "${token}", and the shape does not declare it`],
		),
	)
	const aggregate = definition.aggregate
	const held = [
		...(aggregate?.fields ?? []),
		...(aggregate?.partition === undefined ? [] : [aggregate.partition]),
	]
	const gaps = held.flatMap((field) => {
		const gap = findAggregateGap(shape, field)
		return gap === undefined ? [] : [`Aggregate field "${formatField(field)}" ${gap}`]
	})
	const unsummed = (aggregate?.fields ?? []).flatMap((field) =>
		findAggregateGap(shape, field) !== undefined || matchesNumberField(shape, field)
			? []
			: [`Aggregate field "${formatField(field)}" may hold no number`],
	)
	return {
		errors: [
			...nested,
			...scanShape(shape),
			...[OUTCOME_KEY, AGGREGATE_KEY].flatMap((key) =>
				findFieldShape(shape, key).shape === undefined
					? []
					: [`Shape declares the reserved key '${key}'`],
			),
			...definition.qualification.passes.flatMap((pass) =>
				pass.reasoning === 'logical' ? scanShapeConclusions(shape, pass.rules) : [],
			),
			...describeUnknownTokens({ ...definition.qualification, shape }),
			...passes.errors,
			...reads.errors,
			...tokens,
			...gaps,
			...unsummed,
		],
		warnings: [...passes.warnings, ...reads.warnings],
	}
}

/**
 * Projects a result to the JSON its contract reads.
 *
 * @remarks
 * A rating holds `NaN` by design and a premise holds whatever a subject held, so a result crosses a
 * boundary as this projection: non-finite as `null`, `undefined` omitted.
 *
 * @param result - The program result
 * @returns Its JSON projection, which `programResultContract` admits
 *
 * @example
 * ```ts
 * import { programResultContract, projectProgramResult } from '@orkestrel/program'
 *
 * programResultContract.is(projectProgramResult(program.execute(subject))) // true
 * ```
 */
export function projectProgramResult(result: ProgramResult): JSONValue | undefined {
	return projectValue(
		{
			...result,
			qualification: projectQualificationResult(result.qualification),
			...(result.rating === undefined ? {} : { rating: projectRatingResult(result.rating) }),
			determinations: result.determinations.map((entry) => ({
				...entry,
				premises: entry.premises.map((premise) => ({
					...premise,
					...(premise.actual === undefined ? {} : { actual: projectValue(premise.actual) }),
				})),
			})),
		},
		new Set(),
		{ left: Number.POSITIVE_INFINITY },
	)
}

/**
 * Projects a batch result to the JSON its contract reads.
 *
 * @param result - The aggregate result
 * @returns Its JSON projection, which `aggregateResultContract` admits
 *
 * @example
 * ```ts
 * import { aggregateResultContract, projectAggregateResult } from '@orkestrel/program'
 *
 * aggregateResultContract.is(projectAggregateResult(program.execute([subject]))) // true
 * ```
 */
export function projectAggregateResult(result: AggregateResult): JSONValue | undefined {
	return projectValue(
		{ ...result, subjects: result.subjects.map((entry) => projectProgramResult(entry)) },
		new Set(),
		{ left: Number.POSITIVE_INFINITY },
	)
}

/**
 * Adds optional aggregate context to a private subject copy for qualification.
 *
 * @remarks
 * The original subject is returned unchanged when no aggregate context exists.
 * When context exists the helper creates a private copy under {@link AGGREGATE_KEY}
 * and defensively copies every nested record — the rater still receives the
 * original subject, never this copy.
 *
 * @param subject - The original caller subject
 * @param aggregate - The subject's aggregate projection, when a batch supplies one
 * @returns The subject, or a private copy carrying the aggregate projection
 *
 * @example
 * ```ts
 * import { buildQualificationSubject } from '@orkestrel/program'
 *
 * buildQualificationSubject({ id: 'r1' }) // { id: 'r1' }
 * ```
 */
export function buildQualificationSubject(
	subject: Subject,
	aggregate?: AggregateProjection,
): Subject {
	if (aggregate === undefined) return subject
	return {
		...subject,
		[AGGREGATE_KEY]: {
			count: aggregate.count,
			sums: { ...aggregate.sums },
			...(aggregate.group === undefined
				? {}
				: {
						group: {
							key: aggregate.group.key,
							count: aggregate.group.count,
							sums: { ...aggregate.group.sums },
						},
					}),
		},
	}
}

/**
 * Returns authored scopes (qualification ruling scopes or notice scopes) that
 * name no rating line on the program.
 *
 * @remarks
 * A scope is an opaque string to the qualifier — program alone matches it to a
 * rating-line id. A scope naming no line is a hard authoring error surfaced as
 * {@link ProgramError} `'MISSING'` at construction, regardless of the validate
 * option.
 *
 * @param definition - The program definition to check
 * @returns A fresh, deduped list of missing scope references
 *
 * @example
 * ```ts
 * import { findMissingScopes } from '@orkestrel/program'
 *
 * findMissingScopes(definition) // []
 * ```
 */
export function findMissingScopes(definition: ProgramDefinition): readonly string[] {
	const ids = new Set((definition.rating?.lines ?? []).map((line) => line.id))
	const missing = new Set<string>()
	for (const ruling of definition.qualification.rulings ?? []) {
		if (ruling.scope !== undefined && !ids.has(ruling.scope)) missing.add(ruling.scope)
	}
	for (const notice of definition.notices ?? []) {
		if (notice.scope !== undefined && !ids.has(notice.scope)) missing.add(notice.scope)
	}
	return [...missing]
}

/**
 * Asserts a program definition's always-on construction invariants — missing
 * scope references and duplicate rating-line or notice ids.
 *
 * @remarks
 * These checks run at construction regardless of `options.validate` (unlike
 * {@link validateProgramDefinition}, the standalone report-shaped validator) —
 * an authoring mistake this severe cannot silently compile.
 *
 * @param definition - The program definition to assert
 * @throws {@link ProgramError} Thrown when a ruling or notice scope names no
 * rating line (`'MISSING'`).
 * @throws {@link ProgramError} Thrown when two rating lines or two notices share
 * an id (`'DUPLICATE'`).
 *
 * @example
 * ```ts
 * import { assertProgramDefinition } from '@orkestrel/program'
 *
 * assertProgramDefinition(definition) // does not throw
 * ```
 */
export function assertProgramDefinition(definition: ProgramDefinition): void {
	const missing = findMissingScopes(definition)
	if (missing.length > 0) {
		throw new ProgramError(
			'MISSING',
			`Unknown rating line reference: ${missing.join(', ')}`,
			definition.id,
		)
	}
	const duplicateLines = findDuplicates(definition.rating?.lines ?? [])
	if (duplicateLines.length > 0) {
		throw new ProgramError(
			'DUPLICATE',
			`Duplicate rating line id: ${duplicateLines.join(', ')}`,
			definition.id,
		)
	}
	const duplicateNotices = findDuplicates(definition.notices ?? [])
	if (duplicateNotices.length > 0) {
		throw new ProgramError(
			'DUPLICATE',
			`Duplicate notice id: ${duplicateNotices.join(', ')}`,
			definition.id,
		)
	}
}

/**
 * Validates a program definition's shape, references, and nested definitions.
 *
 * @remarks
 * The single semantic-validation implementation used by `Program.validate`. It
 * establishes exact shape through {@link isProgramDefinition}, validates the
 * rating structurally through the rater's {@link isRatingDefinition} guard (the
 * rater exposes no `validate`), delegates qualification validation to the
 * injected qualifier and authority / aggregate-gate validation to the shared
 * reason engine, and checks scope, notice, and aggregate-field references here.
 *
 * @param definition - The program definition to validate
 * @param qualifier - The qualifier that validates the nested qualification
 * @param engine - The reason engine that validates authority and aggregate gates
 * @returns A structured validation result
 *
 * @example
 * ```ts
 * import { validateProgramDefinition } from '@orkestrel/program'
 *
 * validateProgramDefinition(definition, qualifier, engine) // { valid: true, ... }
 * ```
 */
export function validateProgramDefinition(
	definition: ProgramDefinition,
	qualifier: QualifierInterface,
	engine: ReasonInterface,
): ReasonValidationResult {
	if (!isProgramDefinition(definition)) {
		return { valid: false, errors: ['Program definition has an invalid shape'], warnings: [] }
	}

	const errors: string[] = []
	const warnings: string[] = []

	if (definition.id.length === 0) errors.push('Program id must not be empty')
	if (definition.name.length === 0) errors.push('Program name must not be empty')

	const shaped = scanProgramShape(definition)
	errors.push(...shaped.errors)
	warnings.push(...shaped.warnings)

	// An authority decides on what qualification found, and with no passes it found nothing.
	if (definition.authority !== undefined && definition.qualification.passes.length === 0) {
		errors.push('An authority cannot decide: the qualification has no passes')
	}

	const qualification = qualifier.validate(definition.qualification)
	if (isReasonValidationResult(qualification)) {
		errors.push(...qualification.errors.map((error) => `qualification: ${error}`))
		warnings.push(...qualification.warnings.map((warning) => `qualification: ${warning}`))
	} else {
		errors.push('qualification: Qualifier returned invalid validation result')
	}

	const lines = new Set((definition.rating?.lines ?? []).map((line) => line.id))
	if (definition.rating !== undefined && lines.size !== definition.rating.lines.length) {
		errors.push('rating: duplicate line id')
	}
	for (const ruling of definition.qualification.rulings ?? []) {
		if (ruling.scope !== undefined && !lines.has(ruling.scope)) {
			errors.push(`Qualification ruling "${ruling.id}" references missing line "${ruling.scope}"`)
		}
	}

	const notices = new Set<string>()
	for (const notice of definition.notices ?? []) {
		if (notices.has(notice.id)) errors.push(`Duplicate notice id "${notice.id}"`)
		notices.add(notice.id)
		if (notice.scope !== undefined && !lines.has(notice.scope)) {
			errors.push(`Notice "${notice.id}" references missing line "${notice.scope}"`)
		}
	}

	const authority = definition.authority
	if (authority !== undefined) {
		const projection = objectShape({
			[OUTCOME_KEY]: objectShape({
				id: stringShape(),
				eligibility: stringShape(),
				status: stringShape(),
				rated: booleanShape(),
				total: numberShape(),
				scopes: objectShape(Object.fromEntries([...lines].map((line) => [line, stringShape()]))),
			}),
		})
		const enabled = authority.rules.filter((rule) => rule.enabled !== false)
		const conclusions = collectConcluders(enabled)
		errors.push(
			...enabled.flatMap((rule) =>
				rule.premises.flatMap((premise) =>
					extractAtoms(premise).flatMap(({ check }) =>
						conclusions.has(formatField(check.field)) ||
						findFieldShape(projection, check.field).declared
							? []
							: [
									`Authority reads ${preview(formatField(check.field))}, which its outcome projection does not declare`,
								],
					),
				),
			),
		)
		const validation = engine.validate(authority)
		if (isReasonValidationResult(validation)) {
			errors.push(...validation.errors.map((error) => `authority: ${error}`))
			warnings.push(...validation.warnings.map((warning) => `authority: ${warning}`))
		} else {
			errors.push('authority: Reason engine returned invalid validation result')
		}
	}

	const aggregate = definition.aggregate
	if (aggregate !== undefined) {
		const fields = new Set<string>()
		for (const field of aggregate.fields) {
			const key = formatField(field)
			if (key.length === 0) errors.push('Aggregate fields must be non-empty')
			if (fields.has(key)) errors.push(`Duplicate aggregate field "${key}"`)
			fields.add(key)
		}
		if (aggregate.partition !== undefined && formatField(aggregate.partition).length === 0) {
			errors.push('Aggregate partition field must be non-empty')
		}
		if (aggregate.gates !== undefined) {
			const validation = engine.validate(aggregate.gates)
			if (isReasonValidationResult(validation)) {
				errors.push(...validation.errors.map((error) => `aggregate: ${error}`))
				warnings.push(...validation.warnings.map((warning) => `aggregate: ${warning}`))
			} else {
				errors.push('aggregate: Reason engine returned invalid validation result')
			}
			if (aggregate.fields.length === 0) {
				warnings.push('Aggregate gates are defined without aggregate fields')
			}
		}
	}

	if (definition.rating !== undefined && definition.rating.lines.length === 0) {
		warnings.push('Program rating has no lines')
	}

	return { valid: errors.length === 0, errors, warnings }
}

/**
 * Coerces a subject's partition-key field to its group-key string.
 *
 * @remarks
 * The key is the resolved field coerced with `String` — `undefined` collapses
 * to the empty string, so a subject missing the field and a subject whose
 * field is literally `''` land in the same partition, and a numeric `1`
 * collides with the string `'1'`.
 *
 * @param subject - The subject to key
 * @param partition - The field the batch partitions on
 * @returns The subject's group key
 *
 * @example
 * ```ts
 * import { formatGroupKey } from '@orkestrel/program'
 *
 * formatGroupKey({ location: 'east' }, 'location') // 'east'
 * ```
 */
export function formatGroupKey(subject: Subject, partition: FieldPath): string {
	return String(resolveField(subject, partition) ?? '')
}

/**
 * Folds one subject's finite aggregate field values into a sums record.
 *
 * @remarks
 * Returns a fresh record — `sums` is never mutated. Only finite numbers
 * contribute; a non-numeric or absent value contributes zero (never a
 * coercion). A {@link FieldPath} may be nested — `formatField` renders the
 * dot-joined key the returned record is keyed by.
 *
 * @param sums - The sums record to fold into
 * @param subject - The subject to fold in
 * @param fields - The fields to sum
 * @returns A fresh sums record with `subject`'s contribution added
 *
 * @example
 * ```ts
 * import { sumFields } from '@orkestrel/program'
 *
 * sumFields({ amount: 0 }, { amount: 5 }, ['amount']) // { amount: 5 }
 * ```
 */
export function sumFields(
	sums: Readonly<Record<string, number>>,
	subject: Subject,
	fields: readonly FieldPath[],
): Readonly<Record<string, number>> {
	const next: Record<string, number> = { ...sums }
	for (const field of fields) {
		const key = formatField(field)
		const value = resolveField(subject, field)
		if (isFiniteNumber(value)) next[key] = (next[key] ?? 0) + value
	}
	return next
}

/**
 * Sums aggregate fields across a batch of subjects.
 *
 * @remarks
 * A {@link FieldPath} may be nested — a nested path sums a nested subject field
 * exactly like a top-level one, and `formatField` renders the dot-joined key the
 * returned record is keyed by. Only finite numbers contribute; a non-numeric or
 * absent value contributes zero (never a coercion).
 *
 * @param subjects - The batch of subjects
 * @param fields - The fields to sum
 * @returns A fresh record of dot-joined field to summed finite value
 *
 * @example
 * ```ts
 * import { aggregateSums } from '@orkestrel/program'
 *
 * aggregateSums([{ amount: 5 }, { amount: 3 }], ['amount']) // { amount: 8 }
 * ```
 */
export function aggregateSums(
	subjects: readonly Subject[],
	fields: readonly FieldPath[],
): Readonly<Record<string, number>> {
	const initial = buildEmptySums(fields)
	return Iterator.from(subjects).reduce<Readonly<Record<string, number>>>(
		(sums, subject) => sumFields(sums, subject, fields),
		initial,
	)
}

/**
 * Partitions a batch of subjects by a field, summing aggregate fields per key.
 *
 * @remarks
 * The partition key is derived by {@link formatGroupKey}. Group order follows
 * first appearance in the subject array.
 *
 * @param subjects - The batch of subjects
 * @param fields - The fields to sum within each partition
 * @param partition - The field the batch partitions on; no partition is built when absent
 * @returns A fresh list of aggregate groups, or an empty list when `partition` is absent
 *
 * @example
 * ```ts
 * import { aggregateGroups } from '@orkestrel/program'
 *
 * aggregateGroups([{ location: 'east', amount: 5 }], ['amount'], 'location')
 * ```
 */
export function aggregateGroups(
	subjects: readonly Subject[],
	fields: readonly FieldPath[],
	partition?: FieldPath,
): readonly AggregateGroup[] {
	if (partition === undefined) return []
	const records = new Map<string, Subject[]>()
	for (const subject of subjects) {
		const key = formatGroupKey(subject, partition)
		const group = records.get(key)
		if (group === undefined) records.set(key, [subject])
		else group.push(subject)
	}
	return [...records.entries()].map(([key, entries]) => ({
		key,
		count: entries.length,
		sums: aggregateSums(entries, fields),
	}))
}

/**
 * Builds one subject's overall and optional group aggregate projection.
 *
 * @remarks
 * The projection carries the whole-batch `count` and `sums` plus the subject's
 * own partition, located by the same {@link formatGroupKey} key
 * {@link aggregateGroups} partitions under.
 *
 * @param subject - The subject to project for
 * @param count - The whole-batch subject count
 * @param sums - The whole-batch summed aggregate fields
 * @param groups - The batch partitions
 * @param partition - The field the batch partitions on; no group is attached when absent
 * @returns A fresh aggregate projection
 *
 * @example
 * ```ts
 * import { buildAggregateProjection } from '@orkestrel/program'
 *
 * buildAggregateProjection(subject, 2, { amount: 8 }, groups, 'location')
 * ```
 */
export function buildAggregateProjection(
	subject: Subject,
	count: number,
	sums: Readonly<Record<string, number>>,
	groups: readonly AggregateGroup[],
	partition?: FieldPath,
): AggregateProjection {
	const group =
		partition === undefined
			? undefined
			: groups.find((entry) => entry.key === formatGroupKey(subject, partition))
	return { count, sums: { ...sums }, ...(group === undefined ? {} : { group }) }
}

/**
 * Builds the reserved-key record a batch aggregate-gate definition runs against.
 *
 * @remarks
 * Unlike a per-subject {@link buildAggregateProjection}, the batch record carries
 * every `group` (a `groups` array) under {@link AGGREGATE_KEY} so a gate rule can
 * read `aggregate.sums.<field>` (overall) or a partition inside `aggregate.groups`.
 *
 * @param count - The whole-batch subject count
 * @param sums - The whole-batch summed aggregate fields
 * @param groups - The batch partitions
 * @returns A fresh record carrying the batch aggregate under {@link AGGREGATE_KEY}
 *
 * @example
 * ```ts
 * import { buildAggregateRecord } from '@orkestrel/program'
 *
 * buildAggregateRecord(2, { amount: 8 }, [])
 * ```
 */
export function buildAggregateRecord(
	count: number,
	sums: Readonly<Record<string, number>>,
	groups: readonly AggregateGroup[],
): Readonly<Record<string, unknown>> {
	return { [AGGREGATE_KEY]: { count, sums, groups } }
}

/**
 * Builds a zero-sum record for a set of aggregate fields.
 *
 * @param fields - The fields to zero
 * @returns A fresh record of dot-joined field to `0`
 *
 * @example
 * ```ts
 * import { buildEmptySums } from '@orkestrel/program'
 *
 * buildEmptySums(['amount']) // { amount: 0 }
 * ```
 */
export function buildEmptySums(fields: readonly FieldPath[]): Readonly<Record<string, number>> {
	const sums: Record<string, number> = {}
	for (const field of fields) sums[formatField(field)] = 0
	return sums
}

/**
 * Completes a partial status tally record with zero entries for every missing
 * {@link Status}.
 *
 * @param entries - The partial tally entries to complete
 * @returns A record carrying every {@link Status}
 *
 * @example
 * ```ts
 * import { completeTallies } from '@orkestrel/program'
 *
 * completeTallies({ eligible: { count: 1, sums: {} } })
 * ```
 */
export function completeTallies(
	entries: Partial<Record<Status, Tally>>,
): Readonly<Record<Status, Tally>> {
	return {
		ineligible: entries.ineligible ?? { count: 0, sums: {} },
		referral: entries.referral ?? { count: 0, sums: {} },
		incomplete: entries.incomplete ?? { count: 0, sums: {} },
		conditional: entries.conditional ?? { count: 0, sums: {} },
		unrated: entries.unrated ?? { count: 0, sums: {} },
		eligible: entries.eligible ?? { count: 0, sums: {} },
	}
}

/**
 * Builds complete zero status tallies in {@link STATUSES} order.
 *
 * @param fields - The fields each tally's sums are zeroed for
 * @returns A fresh, complete tally record
 *
 * @example
 * ```ts
 * import { buildEmptyTallies } from '@orkestrel/program'
 *
 * buildEmptyTallies(['amount'])
 * ```
 */
export function buildEmptyTallies(fields: readonly FieldPath[]): Readonly<Record<Status, Tally>> {
	const entries: Partial<Record<Status, Tally>> = {}
	for (const status of STATUSES) entries[status] = { count: 0, sums: buildEmptySums(fields) }
	return completeTallies(entries)
}

/**
 * Adds one subject's aggregate contribution to a status tally record.
 *
 * @param tallies - The tallies to update
 * @param result - The subject's program result (its `status` selects the tally)
 * @param subject - The subject to fold in
 * @param fields - The fields to sum
 * @returns A fresh, complete tally record with the subject folded in
 *
 * @example
 * ```ts
 * import { tallySubject } from '@orkestrel/program'
 *
 * tallySubject(tallies, result, { id: 'r1', amount: 5 }, ['amount'])
 * ```
 */
export function tallySubject(
	tallies: Readonly<Record<Status, Tally>>,
	result: ProgramResult,
	subject: Subject,
	fields: readonly FieldPath[],
): Readonly<Record<Status, Tally>> {
	const status = result.status
	const current = tallies[status]
	const sums = sumFields(current.sums, subject, fields)
	return completeTallies({ ...tallies, [status]: { count: current.count + 1, sums } })
}

/**
 * Assembles one batch {@link AggregateResult} from its per-subject and aggregate
 * parts.
 *
 * @remarks
 * `count` is the subject count, `trace` / `errors` accumulate every subject's
 * plus the batch aggregate-gate evaluation's (`options.gates`), and `success`
 * requires every subject execution to succeed and the gate evaluation to have
 * produced no errors. A fired aggregate gate contributes a `limit`
 * determination, never a technical failure (a non-logical gate result is a
 * caller-facing `MISMATCH` thrown by `Program` before this assembles).
 *
 * @param definition - The authored program definition
 * @param subjects - The per-subject program results, in input order
 * @param determinations - The batch aggregate-gate `limit` determinations
 * @param groups - The batch partitions
 * @param tallies - The completed status tallies
 * @param sums - The whole-batch summed aggregate fields
 * @param options - Optional resolved aggregate-gate result
 * @returns A fresh aggregate result, with each subject's faults, repairs, and fills gathered once
 *
 * @example
 * ```ts
 * import { buildAggregateResult } from '@orkestrel/program'
 *
 * buildAggregateResult(definition, subjects, [], [], tallies, { amount: 8 })
 * ```
 */
export function buildAggregateResult(
	definition: ProgramDefinition,
	subjects: readonly ProgramResult[],
	determinations: readonly Determination[],
	groups: readonly AggregateGroup[],
	tallies: Readonly<Record<Status, Tally>>,
	sums: Readonly<Record<string, number>>,
	options?: { readonly gates?: LogicalResult },
): AggregateResult {
	const gates = options?.gates
	const gateTrace = gates === undefined ? [] : [...gates.trace]
	const said = [...subjects.flatMap((entry) => entry.errors), ...(gates?.errors ?? [])]
	const held =
		subjects.every((entry) => entry.success) && (gates === undefined || isSettledResult(gates))
	// As for one subject, `errors` is the verdict, and a part that failed silently still says so.
	const errors = !held && said.length === 0 ? ['The batch failed and said nothing'] : said
	return {
		id: definition.id,
		name: definition.name,
		subjects,
		determinations,
		groups,
		tallies,
		count: subjects.length,
		sums,
		success: errors.length === 0,
		trace: [...subjects.flatMap((entry) => entry.trace), ...gateTrace],
		errors,
		faults: filterUniqueFaults(subjects.flatMap((entry) => entry.faults)),
		repairs: filterUniqueFaults(subjects.flatMap((entry) => entry.repairs)),
		defaulted: filterUniqueFields(subjects.flatMap((entry) => entry.defaulted)),
	}
}

/**
 * Builds a fresh {@link ProgramDefinition}.
 *
 * @remarks
 * Omits absent optional keys. `metadata` is deep-copied with `structuredClone`.
 * `notices` is copied as a fresh array whose elements are shared with the
 * input. `qualification`, `rating`, `authority`, and `aggregate` are stored
 * by reference. The {@link Program} constructor later snapshots and seals
 * the whole graph.
 *
 * @param id - The program id
 * @param name - The display name
 * @param qualification - The nested qualification definition
 * @param rating - The nested rating definition; omit for an eligibility-only program
 * @param input - Optional description, notices, authority, aggregate, and metadata
 * @returns A fresh program definition
 *
 * @example
 * ```ts
 * import { buildProgramDefinition } from '@orkestrel/program'
 *
 * buildProgramDefinition('standard', 'Standard', qualification, rating, { notices: [notice] })
 * ```
 */
export function buildProgramDefinition(
	id: string,
	name: string,
	qualification: QualificationDefinition,
	rating?: RatingDefinition,
	input?: ProgramInput,
): ProgramDefinition {
	return {
		id,
		name,
		qualification,
		...(rating === undefined ? {} : { rating }),
		...(input?.description === undefined ? {} : { description: input.description }),
		...(input?.notices === undefined ? {} : { notices: [...input.notices] }),
		...(input?.authority === undefined ? {} : { authority: input.authority }),
		...(input?.aggregate === undefined ? {} : { aggregate: input.aggregate }),
		...(input?.metadata === undefined ? {} : { metadata: structuredClone(input.metadata) }),
		...(input?.shape === undefined ? {} : { shape: input.shape }),
	}
}

/**
 * Builds a fresh {@link Notice}.
 *
 * @remarks
 * An absent `scope` is omitted entirely rather than stored as `undefined`.
 *
 * @param id - The notice id
 * @param message - The message template, carrying optional `{{token}}` placeholders
 * @param input - Optional presentation scope
 * @returns A fresh notice
 *
 * @example
 * ```ts
 * import { buildNotice } from '@orkestrel/program'
 *
 * buildNotice('minimum', 'Minimum earned premium applies')
 * ```
 */
export function buildNotice(id: string, message: string, input?: NoticeInput): Notice {
	return {
		id,
		message,
		...(input?.scope === undefined ? {} : { scope: input.scope }),
	}
}

/**
 * Builds a fresh {@link AggregateDefinition}.
 *
 * @remarks
 * `fields` is copied into a fresh array; an absent `partition` or `gates` is
 * omitted entirely rather than stored as `undefined`.
 *
 * @param fields - The aggregate fields to sum across a batch
 * @param input - Optional partition field and aggregate gates
 * @returns A fresh aggregate definition
 *
 * @example
 * ```ts
 * import { buildAggregateDefinition } from '@orkestrel/program'
 *
 * buildAggregateDefinition(['amount'], { partition: 'location' })
 * ```
 */
export function buildAggregateDefinition(
	fields: readonly FieldPath[],
	input?: AggregateInput,
): AggregateDefinition {
	return {
		fields: [...fields],
		...(input?.partition === undefined ? {} : { partition: input.partition }),
		...(input?.gates === undefined ? {} : { gates: input.gates }),
	}
}

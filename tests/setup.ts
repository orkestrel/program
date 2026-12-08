import type { RecorderInterface } from '@orkestrel/test'
import type {
	LineDefinition,
	LineResult,
	RatingDefinition,
	RatingResult,
	RaterInterface,
	RaterOptions,
	Worksheet,
} from '@orkestrel/rater'
import type {
	QualificationDefinition,
	QualificationResult,
	QualifierInterface,
} from '@orkestrel/qualifier'
import type {
	Definition,
	Factor,
	LogicalDefinition,
	LogicalResult,
	ReasonInterface,
	ReasonOptions,
	ReasonRefusal,
	ReasonRefusalCause,
	ReasonResult,
	ReasonValidationResult,
	ReasonerInterface,
	Reasoning,
	Rule,
	Subject,
} from '@orkestrel/reason'
import type {
	AggregateResult,
	AggregateSummary,
	Determination,
	ProgramDefinition,
	ProgramEventMap,
	ProgramInterface,
	ProgramOptions,
	ProgramResult,
	Status,
} from '@src/core'
import {
	booleanShape,
	createContract,
	isArray,
	isObject,
	isRecord,
	isString,
	numberShape,
	objectShape,
	optionalShape,
	stringShape,
} from '@orkestrel/contract'
import {
	AGGREGATE_KEY,
	aggregateResultContract,
	aggregateSummaryContract,
	createProgram,
	createProgramDefinitionContract,
	determinationShape,
	DISPOSITIONS,
	isAggregateResult,
	isAggregateSummary,
	isDetermination,
	isNotice,
	isProgramDefinition,
	isProgramResult,
	isProgramSums,
	isTally,
	noticeShape,
	OUTCOME_KEY,
	PROGRAM_EFFECTS,
	PROGRAM_PARTS,
	programResultContract,
	programSumsShape,
	projectAggregateResult,
	projectAggregateSummary,
	projectDetermination,
	projectProgramResult,
	STATUSES,
	tallyShape,
} from '@src/core'
import {
	createQualificationDefinition,
	createQualifier,
	createRuling,
	ELIGIBILITIES,
	QUALIFICATION_EFFECTS,
} from '@orkestrel/qualifier'
import {
	buildLineDefinition,
	buildRatingDefinition,
	createRater,
	isRatingDefinition,
	WORKSHEET_STAGES,
} from '@orkestrel/rater'
import {
	CHECK_STATES,
	createAtom,
	createCheck,
	createCompound,
	createFactorGroup,
	createFieldFactor,
	createLogicalDefinition,
	createLogicalReasoner,
	createLookupFactor,
	createQuantitativeDefinition,
	createQuantitativeReasoner,
	createReason,
	createRule,
	createStaticFactor,
	createTransform,
	projectValue,
	REASON_REFUSAL_CAUSES,
} from '@orkestrel/reason'
import { createRecorder } from '@orkestrel/test'
import { buildAggregateDefinition, buildNotice, buildProgramDefinition } from '@src/core'

class FixedReason implements ReasonInterface {
	readonly #inner: ReasonInterface
	readonly #result: ReasonResult

	constructor(result: ReasonResult) {
		this.#inner = createReason()
		this.#result = result
	}

	get emitter() {
		return this.#inner.emitter
	}

	reason(subjects: readonly Subject[], definition: Definition): readonly ReasonResult[]
	reason(subject: Subject, definition: Definition): ReasonResult
	reason(
		subjectsOrSubject: readonly Subject[] | Subject,
		_definition: Definition,
	): readonly ReasonResult[] | ReasonResult {
		if (isSubjectArray(subjectsOrSubject)) {
			return subjectsOrSubject.map(() => this.#result)
		}
		return this.#result
	}

	register(reasoner: ReasonerInterface): void {
		this.#inner.register(reasoner)
	}

	reasoner(reasoning: Reasoning): ReasonerInterface | undefined {
		return this.#inner.reasoner(reasoning)
	}

	reasoners(): readonly ReasonerInterface[] {
		return this.#inner.reasoners()
	}

	supports(reasoning: Reasoning): boolean {
		return this.#inner.supports(reasoning)
	}

	validate(definition: Definition) {
		return this.#inner.validate(definition)
	}

	destroy(): void {
		this.#inner.destroy()
	}
}

class RecordingReason implements RecordingEngineInterface {
	readonly #inner: ReasonInterface
	readonly #calls: RecordedReasonCall[] = []
	#destroyCount = 0

	constructor(options?: ReasonOptions) {
		this.#inner = createReason({
			reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
			bail: false,
			...options,
		})
	}

	get emitter() {
		return this.#inner.emitter
	}

	get destroyCount(): number {
		return this.#destroyCount
	}

	get calls(): readonly RecordedReasonCall[] {
		return this.#calls
	}

	reason(subjects: readonly Subject[], definition: Definition): readonly ReasonResult[]
	reason(subject: Subject, definition: Definition): ReasonResult
	reason(
		subjectsOrSubject: readonly Subject[] | Subject,
		definition: Definition,
	): readonly ReasonResult[] | ReasonResult {
		this.#calls.push({ definition })
		if (isArray<Subject>(subjectsOrSubject)) {
			return this.#inner.reason(subjectsOrSubject, definition)
		}
		return this.#inner.reason(subjectsOrSubject, definition)
	}

	register(reasoner: ReasonerInterface): void {
		this.#inner.register(reasoner)
	}

	reasoner(reasoning: Reasoning): ReasonerInterface | undefined {
		return this.#inner.reasoner(reasoning)
	}

	reasoners(): readonly ReasonerInterface[] {
		return this.#inner.reasoners()
	}

	supports(reasoning: Reasoning): boolean {
		return this.#inner.supports(reasoning)
	}

	validate(definition: Definition) {
		return this.#inner.validate(definition)
	}

	destroy(): void {
		this.#destroyCount += 1
		this.#inner.destroy()
	}
}

class QualificationResultClass implements QualificationResult {
	readonly #result: QualificationResult

	constructor(result: QualificationResult) {
		this.#result = result
	}

	get id() {
		return this.#result.id
	}

	get name() {
		return this.#result.name
	}

	get eligibility() {
		return this.#result.eligibility
	}

	get scopes() {
		return this.#result.scopes
	}

	get findings() {
		return this.#result.findings
	}

	get derivations() {
		return this.#result.derivations
	}

	get success() {
		return this.#result.success
	}

	get trace() {
		return this.#result.trace
	}

	get refusals() {
		return this.#result.refusals
	}

	get faults() {
		return this.#result.faults
	}

	get repairs() {
		return this.#result.repairs
	}

	get defaulted() {
		return this.#result.defaulted
	}

	get extension(): boolean {
		return true
	}
}

class MalformedQualificationResult implements QualificationResult {
	get id(): string {
		return 'malformed-qualification'
	}

	get name(): string {
		return 'Malformed qualification'
	}

	get eligibility(): 'eligible' {
		return 'eligible'
	}

	get scopes(): QualificationResult['scopes'] {
		return structuredClone(this).scopes
	}

	get findings(): QualificationResult['findings'] {
		return []
	}

	get derivations(): QualificationResult['derivations'] {
		return []
	}

	get success(): boolean {
		return true
	}

	get trace(): readonly string[] {
		return []
	}

	get refusals(): QualificationResult['refusals'] {
		return []
	}

	get faults(): QualificationResult['faults'] {
		return []
	}

	get repairs(): QualificationResult['repairs'] {
		return []
	}

	get defaulted(): QualificationResult['defaulted'] {
		return []
	}
}

class MalformedRatingResult implements RatingResult {
	get lines(): RatingResult['lines'] {
		return structuredClone(this).lines
	}

	get success(): boolean {
		return true
	}

	get refusals(): RatingResult['refusals'] {
		return []
	}

	get faults(): RatingResult['faults'] {
		return []
	}

	get repairs(): RatingResult['repairs'] {
		return []
	}

	get defaulted(): RatingResult['defaulted'] {
		return []
	}
}

class MalformedLogicalResult implements LogicalResult {
	get reasoning(): 'logical' {
		return 'logical'
	}

	get conclusion(): 'unmet' {
		return 'unmet'
	}

	get faults(): LogicalResult['faults'] {
		return []
	}

	get repairs(): LogicalResult['repairs'] {
		return []
	}

	get defaulted(): LogicalResult['defaulted'] {
		return []
	}

	get rules(): LogicalResult['rules'] {
		return structuredClone(this).rules
	}

	get count(): number {
		return 0
	}

	get success(): boolean {
		return true
	}

	get trace(): readonly string[] {
		return []
	}

	get refusals(): LogicalResult['refusals'] {
		return []
	}
}

class ResultClass {
	readonly #record: object

	constructor(record: object) {
		this.#record = record
	}

	get id(): unknown {
		return Reflect.get(this.#record, 'id')
	}

	get name(): unknown {
		return Reflect.get(this.#record, 'name')
	}

	get key(): unknown {
		return Reflect.get(this.#record, 'key')
	}

	get count(): unknown {
		return Reflect.get(this.#record, 'count')
	}

	get sums(): unknown {
		return Reflect.get(this.#record, 'sums')
	}

	get effect(): unknown {
		return Reflect.get(this.#record, 'effect')
	}

	get state(): unknown {
		return Reflect.get(this.#record, 'state')
	}

	get scope(): unknown {
		return Reflect.get(this.#record, 'scope')
	}

	get message(): unknown {
		return Reflect.get(this.#record, 'message')
	}

	get checks(): unknown {
		return Reflect.get(this.#record, 'checks')
	}

	get eligibility(): unknown {
		return Reflect.get(this.#record, 'eligibility')
	}

	get status(): unknown {
		return Reflect.get(this.#record, 'status')
	}

	get ineligible(): unknown {
		return Reflect.get(this.#record, 'ineligible')
	}

	get referral(): unknown {
		return Reflect.get(this.#record, 'referral')
	}

	get incomplete(): unknown {
		return Reflect.get(this.#record, 'incomplete')
	}

	get conditional(): unknown {
		return Reflect.get(this.#record, 'conditional')
	}

	get unrated(): unknown {
		return Reflect.get(this.#record, 'unrated')
	}

	get eligible(): unknown {
		return Reflect.get(this.#record, 'eligible')
	}

	get disposition(): unknown {
		return Reflect.get(this.#record, 'disposition')
	}

	get qualification(): unknown {
		return Reflect.get(this.#record, 'qualification')
	}

	get rating(): unknown {
		return Reflect.get(this.#record, 'rating')
	}

	get determinations(): unknown {
		return Reflect.get(this.#record, 'determinations')
	}

	get success(): unknown {
		return Reflect.get(this.#record, 'success')
	}

	get trace(): unknown {
		return Reflect.get(this.#record, 'trace')
	}

	get refusals(): unknown {
		return Reflect.get(this.#record, 'refusals')
	}

	get faults(): unknown {
		return Reflect.get(this.#record, 'faults')
	}

	get repairs(): unknown {
		return Reflect.get(this.#record, 'repairs')
	}

	get defaulted(): unknown {
		return Reflect.get(this.#record, 'defaulted')
	}

	get subjects(): unknown {
		return Reflect.get(this.#record, 'subjects')
	}

	get groups(): unknown {
		return Reflect.get(this.#record, 'groups')
	}

	get tallies(): unknown {
		return Reflect.get(this.#record, 'tallies')
	}

	get valid(): unknown {
		return Reflect.get(this.#record, 'valid')
	}

	get warnings(): unknown {
		return Reflect.get(this.#record, 'warnings')
	}
}

class OffContractValidationResult implements ReasonValidationResult {
	get valid(): boolean {
		return true
	}

	get errors(): readonly string[] {
		return structuredClone(this).errors
	}

	get warnings(): readonly string[] {
		return []
	}
}

class OffContractQualifier implements QualifierInterface {
	readonly #inner = createQualifier()

	get emitter() {
		return this.#inner.emitter
	}

	qualify(_subject: Subject, _definition: QualificationDefinition): QualificationResult {
		throw new Error('Unexpected qualification')
	}

	validate(_definition: QualificationDefinition): ReasonValidationResult {
		return new OffContractValidationResult()
	}

	destroy(): void {
		this.#inner.destroy()
	}
}

class OffContractReason implements ReasonInterface {
	readonly #inner = createReason()

	get emitter() {
		return this.#inner.emitter
	}

	reason(subjects: readonly Subject[], definition: Definition): readonly ReasonResult[]
	reason(subject: Subject, definition: Definition): ReasonResult
	reason(
		_subjectsOrSubject: readonly Subject[] | Subject,
		_definition: Definition,
	): readonly ReasonResult[] | ReasonResult {
		throw new Error('Unexpected reasoning')
	}

	register(_reasoner: ReasonerInterface): void {
		throw new Error('Unexpected reasoner registration')
	}

	reasoner(_reasoning: Reasoning): ReasonerInterface | undefined {
		return undefined
	}

	reasoners(): readonly ReasonerInterface[] {
		return []
	}

	supports(_reasoning: Reasoning): boolean {
		return false
	}

	validate(_definition: Definition): ReasonValidationResult {
		return new OffContractValidationResult()
	}

	destroy(): void {
		this.#inner.destroy()
	}
}

export function createFixedQualifier(result: QualificationResult): QualifierInterface {
	const inner = createQualifier()
	return {
		get emitter() {
			return inner.emitter
		},
		qualify() {
			return result
		},
		validate(definition) {
			return inner.validate(definition)
		},
		destroy() {
			inner.destroy()
		},
	}
}

export function createFixedRater(result: RatingResult): RaterInterface {
	const inner = createRater()
	return {
		get emitter() {
			return inner.emitter
		},
		rate() {
			return result
		},
		destroy() {
			inner.destroy()
		},
	}
}

export function createFixedEngine(result: ReasonResult): ReasonInterface {
	return new FixedReason(result)
}

export function createQualificationResultClass(result: QualificationResult): QualificationResult {
	return new QualificationResultClass(result)
}

export function createMalformedQualificationResult(): QualificationResult {
	return new MalformedQualificationResult()
}

export function createMalformedRatingResult(): RatingResult {
	return new MalformedRatingResult()
}

export function createMalformedLogicalResult(): LogicalResult {
	return new MalformedLogicalResult()
}

export function createResultClass(record: object): object {
	return new ResultClass(record)
}

export function createOffContractValidationResult(): ReasonValidationResult {
	return new OffContractValidationResult()
}

export function createOffContractQualifier(): QualifierInterface {
	return new OffContractQualifier()
}

export function createOffContractReason(): ReasonInterface {
	return new OffContractReason()
}

export function buildQualificationResult(
	overrides: Partial<QualificationResult> & Pick<QualificationResult, 'eligibility'>,
): QualificationResult {
	return {
		id: 'qualification',
		name: 'Qualification',
		scopes: {},
		findings: [],
		derivations: [],
		success: true,
		trace: [],
		refusals: [],
		faults: [],
		repairs: [],
		defaulted: [],
		...overrides,
	}
}

/** Builds a settled, successful rating of no line, with the members a case gives. */
export function buildRatingResult(overrides: Partial<RatingResult> = {}): RatingResult {
	return {
		lines: [],
		success: true,
		refusals: [],
		faults: [],
		repairs: [],
		defaulted: [],
		...overrides,
	}
}

/** Builds one rated line whose worksheet settled at 1, with the worksheet members a case gives. */
export function buildRatedLine(id: string, overrides: Partial<Worksheet> = {}): LineResult {
	return {
		id,
		name: id,
		worksheet: {
			id,
			name: id,
			aggregation: 'sum',
			value: 1,
			groups: [],
			steps: [],
			trace: [],
			refusals: [],
			success: true,
			faults: [],
			repairs: [],
			defaulted: [],
			...overrides,
		},
	}
}

/** Builds a settled, eligible answer to a qualification, each ruling unmet, with the members a case gives. */
export function buildQualificationAnswer(
	definition: QualificationDefinition,
	overrides: Partial<QualificationResult> = {},
): QualificationResult {
	const { id, name, passes, rulings } = definition
	return buildQualificationResult({
		id,
		name,
		eligibility: 'eligible',
		findings: (rulings ?? []).map((ruling) => ({
			id: ruling.id,
			pass: ruling.pass,
			rule: ruling.rule,
			effect: ruling.effect,
			state: 'unmet',
			checks: [],
		})),
		derivations: passes
			.filter((pass) => pass.reasoning === 'quantitative')
			.map((pass) => ({
				id: pass.id,
				value: 1,
				success: true,
				trace: [],
				refusals: [],
				faults: [],
			})),
		...overrides,
	})
}

/** Builds a settled answer to one line, each group and factor applied at 1, with the worksheet members a case gives. */
export function buildLineAnswer(
	line: LineDefinition,
	overrides: Partial<Worksheet> = {},
): LineResult {
	const { worksheet } = buildRatedLine(line.id, {
		groups: line.rate.groups.map((group) => ({
			id: group.id,
			name: group.name,
			applied: true,
			value: 1,
			factors: group.factors.map((factor) => ({
				id: factor.id,
				applied: true,
				value: 1,
				fallback: false,
				checks: [],
			})),
		})),
		...overrides,
	})
	return { id: line.id, name: line.name, amount: 1, worksheet }
}

/**
 * Creates a view of an answer whose member reads one value the first time and another after, as an
 * untrusted part's can.
 */
export function createShiftingAnswer<T extends object>(
	answer: T,
	member: keyof T,
	later: unknown,
): T {
	const reads = createRecorder<readonly []>()
	return new Proxy(answer, {
		get(target, key) {
			if (key !== member) return Reflect.get(target, key)
			reads.handler()
			return reads.count === 1 ? Reflect.get(target, key) : later
		},
	})
}

/** Creates a view of an answer that records the path of each read of it, at every depth. */
export function createCountedAnswer<T extends object>(
	answer: T,
	reads: RecorderInterface<readonly [path: string]>,
	path = '',
): T {
	return new Proxy(answer, {
		get(target, key) {
			const value: unknown = Reflect.get(target, key)
			const place = `${path}.${String(key)}`
			reads.handler(place)
			return isObject(value) && Object.hasOwn(target, key)
				? createCountedAnswer(value, reads, place)
				: value
		},
	})
}

/** Wraps an option bag in a Proxy that counts single-read accesses per own string key. */
export function createCountedOptions(
	target: Record<string, unknown>,
	counts: Record<string, number>,
): Record<string, unknown> {
	return new Proxy(target, {
		get(obj, key) {
			if (typeof key === 'string' && Object.hasOwn(counts, key)) {
				counts[key] = (counts[key] ?? 0) + 1
			}
			return Reflect.get(obj, key)
		},
	})
}

/** Builds a settled logical answer whose rules are unmet, with the members a case gives. */
export function buildLogicalAnswer(
	definition: LogicalDefinition,
	overrides: Partial<LogicalResult> = {},
): LogicalResult {
	return {
		reasoning: 'logical',
		conclusion: 'unmet',
		rules: definition.rules.map((rule) => ({
			id: rule.id,
			state: 'unmet',
			premises: rule.premises.map(() => 'unmet'),
			checks: [],
		})),
		count: 0,
		success: true,
		trace: [],
		refusals: [],
		faults: [],
		repairs: [],
		defaulted: [],
		...overrides,
	}
}

export interface RecordingRaterCall {
	readonly lines: readonly LineDefinition[]
	readonly subject: Subject
}

export interface RecordingRaterInterface extends RaterInterface {
	readonly calls: readonly RecordingRaterCall[]
	readonly count: number
	clear(): void
}

export function createRecordingRater(options?: RaterOptions): RecordingRaterInterface {
	const inner = createRater(options)
	const calls: RecordingRaterCall[] = []
	return {
		get emitter() {
			return inner.emitter
		},
		get calls() {
			return calls
		},
		get count() {
			return calls.length
		},
		clear() {
			calls.length = 0
		},
		rate(linesOrDefinition, subject) {
			if (isRatingDefinition(linesOrDefinition)) {
				calls.push({ lines: linesOrDefinition.lines, subject })
				return inner.rate(linesOrDefinition, subject)
			}
			calls.push({ lines: linesOrDefinition, subject })
			return inner.rate(linesOrDefinition, subject)
		},
		destroy() {
			inner.destroy()
		},
	}
}

export function isSubjectArray(value: unknown): value is readonly Subject[] {
	return Array.isArray(value)
}

export interface RecordedReasonCall {
	readonly definition: Definition
}

export interface RecordingEngineInterface extends ReasonInterface {
	readonly destroyCount: number
	readonly calls: readonly RecordedReasonCall[]
}

export function createRecordingEngine(options?: ReasonOptions): RecordingEngineInterface {
	return new RecordingReason(options)
}

export interface EventRecorderInterface {
	readonly names: ReadonlyArray<keyof ProgramEventMap>
	clear(): void
}

export function recordEvents(program: ProgramInterface): EventRecorderInterface {
	const names: Array<keyof ProgramEventMap> = []
	program.emitter.on('qualify', () => {
		names.push('qualify')
	})
	program.emitter.on('rate', () => {
		names.push('rate')
	})
	program.emitter.on('determine', () => {
		names.push('determine')
	})
	program.emitter.on('decide', () => {
		names.push('decide')
	})
	program.emitter.on('execute', () => {
		names.push('execute')
	})
	program.emitter.on('aggregate', () => {
		names.push('aggregate')
	})
	program.emitter.on('destroy', () => {
		names.push('destroy')
	})
	return {
		get names() {
			return names
		},
		clear() {
			names.length = 0
		},
	}
}

const licensedGates = createLogicalDefinition('gates', 'Eligibility gates', [
	createRule(
		'licensed',
		[createAtom('licensed', 'equals', false)],
		createAtom('blocked', 'equals', true),
	),
])

export const baseRate = createQuantitativeDefinition('base-rate', 'Base rate', [
	createFactorGroup('amount', 'sum', [createStaticFactor('minimum', 100)]),
])

export const baseLine = buildLineDefinition('base', 'Base premium', baseRate)

export const standardRating = buildRatingDefinition('standard-rating', 'Standard rating', [
	baseLine,
])

export const standardQualification = createQualificationDefinition(
	'standard-qualification',
	'Standard qualification',
	[licensedGates],
	{
		rulings: [
			createRuling('license', 'gates', 'licensed', 'restriction', {
				message: 'A license is required',
			}),
		],
	},
)

export const standardProgramDefinition = buildProgramDefinition(
	'standard',
	'Standard program',
	standardQualification,
	standardRating,
)

/** Builds a distinctly-identified program over the standard qualification and rating pair. */
export function buildStandardProgramDefinition(id: string): ProgramDefinition {
	return buildProgramDefinition(id, `Program ${id}`, standardQualification, standardRating)
}

export const eligibleSubject: Subject = { id: 'risk-eligible', licensed: true }

export const ineligibleSubject: Subject = { id: 'risk-ineligible', licensed: false }

const referralQualification = createQualificationDefinition(
	'referral-qualification',
	'Referral qualification',
	[licensedGates],
	{
		rulings: [
			createRuling('review', 'gates', 'licensed', 'referral', {
				message: 'Underwriter review required',
			}),
		],
	},
)

export const referralProgramDefinition = buildProgramDefinition(
	'referral',
	'Referral program',
	referralQualification,
	standardRating,
)

export const referralSubject: Subject = { id: 'risk-referral', licensed: false }

const windGates = createLogicalDefinition('wind-gates', 'Wind gates', [
	createRule(
		'frame',
		[createAtom('construction', 'equals', 'Frame')],
		createAtom('frame', 'equals', true),
	),
])

const windRate = createQuantitativeDefinition('wind-rate', 'Wind rate', [
	createFactorGroup('wind', 'sum', [createStaticFactor('flat', 50)]),
])

const exWindRate = createQuantitativeDefinition('ex-wind-rate', 'Ex-wind rate', [
	createFactorGroup('ex-wind', 'sum', [createStaticFactor('flat', 75)]),
])

export const scopedProgramDefinition = buildProgramDefinition(
	'property',
	'Property program',
	createQualificationDefinition('property-qualification', 'Property qualification', [windGates], {
		rulings: [
			createRuling('frame', 'wind-gates', 'frame', 'restriction', {
				scope: 'wind',
				message: 'Wind is unavailable for Frame construction',
			}),
		],
	}),
	buildRatingDefinition('property-rating', 'Property rating', [
		buildLineDefinition('wind', 'Wind', windRate),
		buildLineDefinition('exWind', 'Ex-Wind', exWindRate),
	]),
)

export const frameSubject: Subject = { id: 'risk-frame', construction: 'Frame' }

const coastalGates = createLogicalDefinition('coastal-gates', 'Coastal gates', [
	createRule(
		'coastal',
		[createAtom('location', 'equals', 'coastal')],
		createAtom('coastal', 'equals', true),
	),
])

export const coastalReferralSubject: Subject = { id: 'risk-coastal', location: 'coastal' }

const failingPass = createQuantitativeDefinition('failing-pass', 'Failing pass', [
	createFactorGroup('g', 'sum', [createFieldFactor('req', ['missing'], { required: true })], {
		strict: true,
	}),
])

export const failedQualificationProgramDefinition = buildProgramDefinition(
	'failed-qualification',
	'Failed qualification program',
	createQualificationDefinition('failed-qualification', 'Failed qualification', [failingPass]),
	standardRating,
)

const conditionalGates = createLogicalDefinition('conditional-gates', 'Conditional gates', [
	createRule(
		'present',
		[createAtom('id', 'equals', 'risk-conditional')],
		createAtom('flag', 'equals', true),
	),
])

const conditionalQualification = createQualificationDefinition(
	'conditional-qualification',
	'Conditional qualification',
	[conditionalGates],
	{
		rulings: [
			createRuling('protective-device', 'conditional-gates', 'present', 'condition', {
				message: 'Install an approved protective device',
			}),
		],
	},
)

export const conditionalProgramDefinition = buildProgramDefinition(
	'conditional',
	'Conditional program',
	conditionalQualification,
	standardRating,
)

export const conditionalSubject: Subject = { id: 'risk-conditional' }

export const passThroughPass = createQuantitativeDefinition('pass-through', 'Pass-through', [
	createFactorGroup('base', 'sum', [createStaticFactor('flat', 0)]),
])

export const passThroughQualification = createQualificationDefinition(
	'pass-through-qualification',
	'Pass-through qualification',
	[passThroughPass],
)

export const emptyCollectionsProgramDefinition = buildProgramDefinition(
	'empty-collections',
	'Empty collections program',
	createQualificationDefinition('bare-qualification', 'Bare qualification', [passThroughPass]),
	standardRating,
)

export const noticeProgramDefinition = buildProgramDefinition(
	'noticed',
	'Noticed program',
	standardQualification,
	standardRating,
	{
		notices: [buildNotice('rated', 'Program {{id}} executed for {{licensed}}')],
	},
)

export function buildAuthorityProgram(authority: LogicalDefinition): ProgramDefinition {
	return buildProgramDefinition(
		'authority',
		'Authority program',
		standardQualification,
		standardRating,
		{
			authority,
		},
	)
}

export const conditionalAuthority = createLogicalDefinition('authority', 'Final authority', [
	createRule(
		'manual',
		[createAtom(['outcome', 'status'], 'equals', 'conditional')],
		createAtom('limited', 'equals', true),
		{
			name: 'Manual authority required',
			description: 'Conditional outcomes require manual authority',
		},
	),
])

export const cleanAuthority = createLogicalDefinition('authority', 'Clean authority', [
	createRule(
		'never',
		[createAtom(['outcome', 'status'], 'equals', 'never')],
		createAtom('limited', 'equals', true),
	),
])

export const scopedReferralProgramDefinition = buildProgramDefinition(
	'scoped-referral',
	'Scoped referral program',
	createQualificationDefinition(
		'scoped-referral-qualification',
		'Scoped referral qualification',
		[coastalGates],
		{
			rulings: [
				createRuling('coastal-review', 'coastal-gates', 'coastal', 'referral', {
					scope: 'wind',
					message: 'Wind requires underwriter review',
				}),
			],
		},
	),
	buildRatingDefinition('scoped-referral-rating', 'Scoped referral rating', [
		buildLineDefinition('wind', 'Wind', windRate),
		buildLineDefinition('exWind', 'Ex-Wind', exWindRate),
	]),
	{ authority: cleanAuthority },
)

export const unratedAuthority = createLogicalDefinition('authority', 'Unrated authority', [
	createRule(
		'unrated-cap',
		[createAtom(['outcome', 'status'], 'equals', 'unrated')],
		createAtom('limited', 'equals', true),
		{ description: 'Unrated outcomes require manual review' },
	),
])

export const batchAggregateProgramDefinition = buildProgramDefinition(
	'batch',
	'Batch program',
	standardQualification,
	standardRating,
	{
		aggregate: buildAggregateDefinition(['amount'], { partition: 'location' }),
	},
)

export const batchSubjects: Subject[] = [
	{ id: 'a', licensed: true, amount: 10, location: 'east' },
	{ id: 'b', licensed: false, amount: 20, location: 'west' },
	{ id: 'c', licensed: true, amount: 30, location: 'east' },
]

export function buildAggregateGateProgram(threshold: number): ProgramDefinition {
	const gates = createLogicalDefinition('batch-gates', 'Batch gates', [
		createRule(
			'portfolio-cap',
			[createAtom(['aggregate', 'sums', 'amount'], 'above', threshold)],
			createAtom('limited', 'equals', true),
			{ description: 'Portfolio cap exceeded' },
		),
	])
	return buildProgramDefinition(
		'aggregate-gate',
		'Aggregate gate program',
		standardQualification,
		standardRating,
		{
			aggregate: buildAggregateDefinition(['amount'], { gates }),
		},
	)
}

export function buildCarrierProgram(): ProgramDefinition {
	const gates = createLogicalDefinition('carrier-gates', 'Carrier gates', [
		createRule(
			'licensed',
			[createAtom('licensed', 'equals', false)],
			createAtom('blocked', 'equals', true),
		),
	])

	const amountRate = createQuantitativeDefinition('amount-rate', 'Amount rate', [
		createFactorGroup('amount', 'sum', [createStaticFactor('flat', 10)]),
	])

	const qualification = createQualificationDefinition(
		'carrier-qualification',
		'Carrier qualification',
		[gates],
		{
			rulings: [
				createRuling('license', 'carrier-gates', 'licensed', 'restriction', {
					message: 'License required',
				}),
			],
		},
	)

	const rating = buildRatingDefinition('carrier-rating', 'Carrier rating', [
		buildLineDefinition('premium', 'Premium', amountRate),
	])

	return buildProgramDefinition('carrier', 'Carrier program', qualification, rating, {
		notices: [buildNotice('audit', 'Carrier audit for {{id}}')],
		authority: cleanAuthority,
	})
}

export function cloneSubject(subject: Subject): Subject {
	return { ...subject }
}

/**
 * Creates a reason engine registering ONLY the quantitative reasoner — used to
 * exercise a `'logical'`-reasoning validation path with no logical reasoner
 * registered (a safe, non-throwing `engine.validate()` miss).
 */
export function createQuantOnlyEngine(options?: ReasonOptions): ReasonInterface {
	return createReason({ reasoners: [createQuantitativeReasoner()], ...options, bail: false })
}

/**
 * Builds a logical definition with a single premise-less rule.
 *
 * @remarks
 * A premise-less rule never applies but is a genuine, non-throwing
 * `LogicalReasoner` execution failure — `reason()` returns
 * `success: false` with a `definition` refusal naming the rule. Used to
 * exercise gate/authority refusal propagation without a technical (thrown)
 * failure.
 */
export function buildBrokenLogicalDefinition(id: string): LogicalDefinition {
	return createLogicalDefinition(id, 'Broken definition', [
		createRule(`${id}-rule`, [], createAtom('limited', 'equals', true)),
	])
}

export const brokenAggregateGateProgramDefinition = buildProgramDefinition(
	'broken-aggregate-gate',
	'Broken aggregate gate program',
	passThroughQualification,
	undefined,
	{
		aggregate: buildAggregateDefinition(['amount'], {
			gates: buildBrokenLogicalDefinition('broken-aggregate-gates'),
		}),
	},
)

export const brokenAuthorityProgramDefinition = buildProgramDefinition(
	'broken-authority',
	'Broken authority program',
	passThroughQualification,
	undefined,
	{ authority: buildBrokenLogicalDefinition('broken-authority-gates') },
)

/** Reuses the standard qualification for an eligibility-only definition with no `rating`. */
/** Defines a logical result a borrowed engine could return, which could not read its rule. */
export const unreadLogicalResult: LogicalResult = {
	reasoning: 'logical',
	conclusion: 'unread',
	rules: [],
	count: 0,
	success: false,
	trace: [],
	refusals: [],
	faults: [],
	repairs: [],
	defaulted: [],
}

export const eligibilityOnlyProgramDefinition = buildProgramDefinition(
	'eligibility-only',
	'Eligibility-only program',
	standardQualification,
)

/** Reuses the conditional qualification for an eligibility-only definition. */
export const eligibilityOnlyConditionalProgramDefinition = buildProgramDefinition(
	'eligibility-only-conditional',
	'Eligibility-only conditional program',
	conditionalProgramDefinition.qualification,
)

/** Reuses the referral qualification for an eligibility-only definition. */
export const eligibilityOnlyReferralProgramDefinition = buildProgramDefinition(
	'eligibility-only-referral',
	'Eligibility-only referral program',
	referralProgramDefinition.qualification,
)

/** Adds a clean authority to an eligibility-only definition. */
export const eligibilityOnlyWithAuthorityProgramDefinition = buildProgramDefinition(
	'eligibility-only-authority',
	'Eligibility-only authority program',
	standardQualification,
	undefined,
	{ authority: cleanAuthority },
)

/** Scopes a notice to a non-existent rating line in an eligibility-only definition. */
export function buildEligibilityOnlyNoticeMissingScopeDefinition(): ProgramDefinition {
	return buildProgramDefinition(
		'eligibility-only-notice-missing',
		'Eligibility-only notice missing scope program',
		standardQualification,
		undefined,
		{ notices: [buildNotice('scoped', 'Scoped notice', { scope: 'base' })] },
	)
}

export const eligibilityOnlyBatchSubjects: Subject[] = [eligibleSubject, ineligibleSubject]

/** Attaches a clean authority to a program failing qualification (referral). */
export const failedQualificationWithAuthorityProgramDefinition = buildProgramDefinition(
	failedQualificationProgramDefinition.id,
	failedQualificationProgramDefinition.name,
	failedQualificationProgramDefinition.qualification,
	failedQualificationProgramDefinition.rating,
	{ authority: cleanAuthority },
)

const allScopedGates = createLogicalDefinition('all-scoped-gates', 'All scoped gates', [
	createRule(
		'frame',
		[createAtom('construction', 'equals', 'Frame')],
		createAtom('frame', 'equals', true),
	),
])

export const allLinesScopedOutProgramDefinition = buildProgramDefinition(
	'all-scoped',
	'All lines scoped out program',
	createQualificationDefinition(
		'all-scoped-qualification',
		'All scoped qualification',
		[allScopedGates],
		{
			rulings: [
				createRuling('frame-wind', 'all-scoped-gates', 'frame', 'restriction', {
					scope: 'wind',
					message: 'Wind is unavailable for Frame construction',
				}),
				createRuling('frame-exwind', 'all-scoped-gates', 'frame', 'restriction', {
					scope: 'exWind',
					message: 'Ex-wind is unavailable for Frame construction',
				}),
			],
		},
	),
	buildRatingDefinition('all-scoped-rating', 'All scoped rating', [
		buildLineDefinition('wind', 'Wind', windRate),
		buildLineDefinition('exWind', 'Ex-Wind', exWindRate),
	]),
)

/** Builds `count` distinct eligible/ineligible-alternating batch subjects. */
export function buildLargeBatch(count: number): Subject[] {
	return Array.from({ length: count }, (_, index) => ({
		id: `bulk-${index}`,
		licensed: index % 2 === 0,
		amount: index,
		location: index % 3 === 0 ? 'east' : 'west',
	}))
}

/** Shares one `id` across batch subjects distinguished by `licensed`. */
export const sharedIdBatchSubjects: Subject[] = [
	{ id: 'shared', licensed: true, amount: 5, location: 'east' },
	{ id: 'shared', licensed: false, amount: 7, location: 'west' },
]

/** Builds a subject carrying its own `__proto__` / `constructor` OWN keys through JSON parsing. */
export function buildHostileSubject(): Subject {
	return JSON.parse(
		'{"id":"hostile","licensed":true,"__proto__":{"polluted":true},"constructor":{"polluted":true}}',
	)
}

/** Lists every `Status` the program layer can reach, written out rather than derived from the union. */
export const CORPUS_STATUSES: readonly Status[] = [
	'ineligible',
	'referral',
	'conditional',
	'unrated',
	'eligible',
]

/** Qualifies one subject through a real, owned qualifier — the second route to a fixture's claim. */
export function qualifyCase(
	subject: Subject,
	definition: QualificationDefinition,
): QualificationResult {
	const qualifier = createQualifier()
	try {
		return qualifier.qualify(subject, definition)
	} finally {
		qualifier.destroy()
	}
}

/** Rates one subject through a real, owned rater — the second route to a rating fixture's claim. */
export function rateCase(definition: RatingDefinition, subject: Subject): RatingResult {
	const rater = createRater()
	try {
		return rater.rate(definition, subject)
	} finally {
		rater.destroy()
	}
}

/** Runs one logical definition through the real logical reasoner, narrowed without a cast. */
export function concludeCase(subject: Subject, definition: LogicalDefinition): LogicalResult {
	const result: ReasonResult = createLogicalReasoner().reason(subject, definition)
	if (result.reasoning !== 'logical') {
		throw new Error(`Expected a logical result, got "${result.reasoning}"`)
	}
	return result
}

/** Reads an authority's verdict for one program outcome status. */
export function checkStatus(definition: LogicalDefinition, status: Status): boolean {
	return concludeCase({ outcome: { status } }, definition).conclusion === 'met'
}

/** Reads an aggregate gate's verdict for one summed portfolio amount. */
export function checkAmount(definition: LogicalDefinition, amount: number): boolean {
	return concludeCase({ aggregate: { sums: { amount } } }, definition).conclusion === 'met'
}

/** Collects the `{{token}}` names one notice message reads. */
export function collectTokens(message: string): readonly string[] {
	return [...message.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1] ?? '')
}

/** Lists every program definition the corpus exports as a value, for the corpus-wide invariants. */
export function collectCorpusDefinitions(): readonly ProgramDefinition[] {
	return [
		allLinesScopedOutProgramDefinition,
		batchAggregateProgramDefinition,
		brokenAggregateGateProgramDefinition,
		brokenAuthorityProgramDefinition,
		conditionalProgramDefinition,
		eligibilityOnlyConditionalProgramDefinition,
		eligibilityOnlyProgramDefinition,
		eligibilityOnlyReferralProgramDefinition,
		eligibilityOnlyWithAuthorityProgramDefinition,
		emptyCollectionsProgramDefinition,
		failedQualificationProgramDefinition,
		failedQualificationWithAuthorityProgramDefinition,
		noticeProgramDefinition,
		referralProgramDefinition,
		scopedProgramDefinition,
		scopedReferralProgramDefinition,
		standardProgramDefinition,
		buildAggregateGateProgram(100),
		buildAuthorityProgram(cleanAuthority),
		buildCarrierProgram(),
		buildEligibilityOnlyNoticeMissingScopeDefinition(),
	]
}

/** Holds a limit whose slot and check read values with no JSON form. */
export const DETERMINATION: Determination = Object.freeze({
	id: 'limit',
	effect: 'limit',
	state: 'met',
	message: Object.freeze(['Total ', { field: ['outcome', 'total'], actual: Number.NaN }]),
	checks: Object.freeze([
		{ check: createCheck(['outcome', 'total'], 'above', 1n), state: 'met', actual: undefined },
	] as const),
})

/** Builds the standing shape/guard table from real program outcomes. */
export function buildProgramContractCases() {
	const program = createProgram(standardProgramDefinition)
	try {
		const single = program.execute({})
		const batch = program.execute([{}])
		return {
			definitions: [
				{
					name: 'program definition',
					wire: createProgramDefinitionContract(),
					guard: isProgramDefinition,
					positive: standardProgramDefinition,
					negative: {},
				},
				{
					name: 'notice',
					wire: createContract(noticeShape),
					guard: isNotice,
					positive: { id: 'notice', message: 'Read this' },
					negative: {},
				},
			].map((row) => ({ ...row, direction: 'is implies guard', project: undefined })),
			results: [
				{
					direction: 'producer implies wire after projection',
					name: 'program result',
					wire: programResultContract,
					guard: isProgramResult,
					positive: single,
					negative: {},
					project: () => projectProgramResult(single),
				},
				{
					direction: 'producer implies wire after projection',
					name: 'aggregate summary',
					wire: aggregateSummaryContract,
					guard: isAggregateSummary,
					positive: batch,
					negative: {},
					project: () => projectAggregateSummary(batch),
				},
				{
					direction: 'producer implies wire after projection',
					name: 'aggregate result',
					wire: aggregateResultContract,
					guard: isAggregateResult,
					positive: batch,
					negative: {},
					project: () => projectAggregateResult(batch),
				},
				{
					direction: 'producer implies wire after projection',
					name: 'determination',
					wire: createContract(determinationShape),
					guard: isDetermination,
					positive: DETERMINATION,
					negative: {},
					project: () => projectValue(projectDetermination(DETERMINATION)),
				},
				{
					direction: 'producer implies wire after projection',
					name: 'sums',
					wire: createContract(programSumsShape),
					guard: isProgramSums,
					positive: { amount: 1 },
					negative: null,
					project: () => ({ amount: 1 }),
				},
				{
					direction: 'producer implies wire after projection',
					name: 'tally',
					wire: createContract(tallyShape),
					guard: isTally,
					positive: { count: 1, sums: {} },
					negative: {},
					project: () => ({ count: 1, sums: {} }),
				},
			],
		}
	} finally {
		program.destroy()
	}
}

/** Builds a nested record with the requested depth and optional level markers. */
export function buildProgramDepth(depth: number, levels: boolean): Record<string, unknown> {
	if (depth === 0) return {}
	return {
		...(levels ? { level: 200 - depth } : {}),
		...(depth === 1 ? {} : { nested: buildProgramDepth(depth - 1, levels) }),
	}
}

/** Yields items lazily as a single-use generator. */
export function* yieldSubjects(items: readonly Subject[]): Generator<Subject> {
	for (const item of items) yield item
}

/** Drains a `Program.stream` generator cleanly and returns both yielded results and final summary. */
export function drainStream(stream: Generator<ProgramResult, AggregateSummary, void>): {
	readonly results: readonly ProgramResult[]
	readonly summary: AggregateSummary
} {
	const results: ProgramResult[] = []
	for (let step = stream.next(); ; step = stream.next()) {
		if (step.done) return { results, summary: step.value }
		results.push(step.value)
	}
}

/** Represents one program run beside what it read. */
export interface OwnedProgramRun {
	readonly definition: ProgramDefinition
	readonly subject: Subject | readonly Subject[]
	readonly result: ProgramResult | AggregateResult
	/** Holds the message of the error the run was made to throw. */
	readonly thrown?: string
}

/**
 * Requires a result's `success`, and each of its parts', to be false exactly when it refuses or
 * faults, so every result a run gives proves it.
 *
 * @param result - The result
 * @returns The same result
 */
export function requireVerdict<T extends ProgramResult | AggregateResult>(result: T): T {
	const singles: readonly ProgramResult[] = 'subjects' in result ? result.subjects : [result]
	const parts = [
		result,
		...singles.flatMap(({ qualification, rating, ...single }) => [
			single,
			qualification,
			...qualification.derivations,
			...(rating === undefined ? [] : [rating, ...rating.lines.map((line) => line.worksheet)]),
		]),
	]
	const held = parts.find(
		({ faults, refusals, success }) => success !== (refusals.length === 0 && faults.length === 0),
	)
	if (held === undefined) return result
	throw new Error(
		`success is ${String(held.success)} beside ${held.refusals.length} refusals and ${held.faults.length} faults`,
	)
}

/** Executes one subject, or a batch, with no validation, the engine's own included, and keeps what the run read. */
export function runProgram(
	subject: Subject | readonly Subject[],
	definition: ProgramDefinition,
	options: ProgramOptions = {},
	thrown?: string,
): OwnedProgramRun {
	const program = createProgram(definition, { validate: false, ...options })
	const result = requireVerdict(
		isSubjectArray(subject) ? program.execute(subject) : program.execute(subject),
	)
	program.destroy()
	return { definition, subject, result, ...(thrown === undefined ? {} : { thrown }) }
}

/** Builds an eligibility-only program over an authority of the given rules. */
export function buildRuledProgram(rules: readonly Rule[], depth = 10): ProgramDefinition {
	return buildProgramDefinition('ruled', 'Ruled program', passThroughQualification, undefined, {
		authority: createLogicalDefinition('authority', 'Authority', rules, { depth }),
	})
}

/** Builds a program that rates one line of one group of the given factors. */
export function buildFactorProgram(factors: readonly Factor[]): ProgramDefinition {
	const rate = createQuantitativeDefinition('rate', 'Rate', [
		createFactorGroup('drivers', 'sum', factors),
	])
	return buildProgramDefinition(
		'factored',
		'Factored program',
		passThroughQualification,
		buildRatingDefinition('rating', 'Rating', [buildLineDefinition('line', 'Line', rate)]),
	)
}

/** Builds a program that rates one line of a group that runs and one that is disabled. */
export function buildGroupedProgram(): ProgramDefinition {
	const rate = createQuantitativeDefinition('rate', 'Rate', [
		createFactorGroup('drivers', 'sum', [createStaticFactor('flat', 5)]),
		createFactorGroup('spare', 'sum', [createStaticFactor('other', 7)], { enabled: false }),
	])
	return buildProgramDefinition(
		'grouped',
		'Grouped program',
		passThroughQualification,
		buildRatingDefinition('rating', 'Rating', [buildLineDefinition('line', 'Line', rate)]),
	)
}

/** Builds a rule concluding `adult` from the outcome's eligibility, and one that reads `adult`. */
export function buildAdultRules(operator: 'above' | 'equals', value: unknown): readonly Rule[] {
	return [
		createRule(
			'adult',
			[createAtom([OUTCOME_KEY, 'eligibility'], 'equals', 'eligible')],
			createAtom('adult', 'equals', true),
		),
		createRule('ok', [createAtom('adult', operator, value)], createAtom('ok', 'equals', true)),
	]
}

/** Builds a program whose authority reads a total that only a rated outcome holds. */
export function buildTotalProgram(): ProgramDefinition {
	return buildRuledProgram([
		createRule(
			'high',
			[createAtom([OUTCOME_KEY, 'total'], 'above', 100)],
			createAtom('reviewed', 'equals', true),
			{ description: 'Total {{outcome.total}} is high' },
		),
	])
}

/** Builds a program whose one pass reads the batch count, with a ruling when asked. */
export function buildCountProgram(ruled: boolean): ProgramDefinition {
	return buildProgramDefinition(
		'counted',
		'Counted program',
		createQualificationDefinition(
			'counted-qualification',
			'Counted qualification',
			[
				createLogicalDefinition('gates', 'Gates', [
					createRule(
						'big',
						[createAtom([AGGREGATE_KEY, 'count'], 'above', 0)],
						createAtom('big', 'equals', true),
					),
				]),
			],
			ruled ? { rulings: [createRuling('big', 'gates', 'big', 'referral')] } : {},
		),
	)
}

/** Builds a program whose one gate reads the given aggregate field. */
export function buildGateProgram(field: readonly string[]): ProgramDefinition {
	return buildProgramDefinition('gated', 'Gated program', passThroughQualification, undefined, {
		aggregate: buildAggregateDefinition(['amount'], {
			partition: 'location',
			gates: createLogicalDefinition('batch-gates', 'Batch gates', [
				createRule('over', [createAtom(field, 'above', 5)], createAtom('over', 'equals', true), {
					description: 'Sum {{ aggregate.sums.amount }} over',
				}),
			]),
		}),
	})
}

/** Runs one authority through an engine that answers it with the given members. */
export function runAuthorityAnswer(
	overrides: Partial<LogicalResult>,
	definition: ProgramDefinition = buildTotalProgram(),
): OwnedProgramRun {
	const { authority, qualification } = definition
	if (authority === undefined) throw new Error('The program must declare an authority')
	return runProgram({ id: 'risk' }, definition, {
		qualifier: createFixedQualifier(buildQualificationAnswer(qualification)),
		engine: createFixedEngine(buildLogicalAnswer(authority, overrides)),
	})
}

/** Runs one authority through an engine that answers it with one refusal and no more. */
export function runForeignRefusal(cause: ReasonRefusalCause): OwnedProgramRun {
	const refusal: ReasonRefusal = {
		cause,
		rule: 'high',
		field: [OUTCOME_KEY, 'total'],
		operator: 'above',
		actual: 100,
	}
	return runAuthorityAnswer({ success: false, rules: [], refusals: [refusal] })
}

/** Holds a run no part refuses, with slots, limits, repairs, defaults, scopes, and groups among them. */
export const PASSED_PROGRAMS: ReadonlyArray<() => OwnedProgramRun> = Object.freeze([
	() => runProgram(eligibleSubject, noticeProgramDefinition),
	() => runProgram(frameSubject, scopedProgramDefinition),
	() => runProgram(coastalReferralSubject, scopedReferralProgramDefinition),
	() =>
		runProgram(
			conditionalSubject,
			buildProgramDefinition(
				'conditional-authority',
				'Conditional authority',
				conditionalProgramDefinition.qualification,
				conditionalProgramDefinition.rating,
				{ authority: conditionalAuthority },
			),
		),
	() =>
		runProgram(
			{ id: 'risk', licensed: 'true' },
			buildProgramDefinition('total', 'Total', passThroughQualification, standardRating, {
				authority: createLogicalDefinition('authority', 'Authority', [
					createRule(
						'high',
						[createAtom([OUTCOME_KEY, 'total'], 'from', 100)],
						createAtom('reviewed', 'equals', true),
						{ description: '{{outcome.total}} is {{ outcome.status }}{{outcome.gone}}' },
					),
				]),
				notices: [buildNotice('note', 'Note: {{note}} for {{id}}', { scope: 'base' })],
				shape: objectShape({
					id: stringShape(),
					licensed: booleanShape(),
					note: optionalShape(stringShape(), { default: 'none' }),
				}),
			}),
		),
	() => runProgram(batchSubjects, buildGateProgram([AGGREGATE_KEY, 'sums', 'amount'])),
	() => runProgram({ id: 'risk' }, buildGroupedProgram()),
])

/** Holds a run that reads an input it cannot: at the door, in a pass, and in a line, single and batch. */
export const FAULTED_PROGRAMS: ReadonlyArray<() => OwnedProgramRun> = Object.freeze([
	() =>
		runProgram(
			{ id: 'risk' },
			buildProgramDefinition('shaped', 'Shaped', passThroughQualification, undefined, {
				shape: objectShape({ id: stringShape(), licensed: booleanShape() }),
			}),
		),
	() => runProgram({ id: 'risk' }, standardProgramDefinition),
	() => runProgram({ id: 'risk' }, buildFactorProgram([createFieldFactor('seats', 'seats')])),
	() => runProgram([{ id: 'risk' }, eligibleSubject], standardProgramDefinition),
])

/** Holds each run that reads the run's own projection and finds nothing, beside its refusals. */
export const UNREAD_PROGRAMS: ReadonlyArray<{
	readonly name: string
	readonly run: () => OwnedProgramRun
	readonly refusals: readonly ReasonRefusal[]
}> = Object.freeze([
	{
		name: 'an authority that reads an absent total',
		run: () => runProgram({ id: 'risk' }, buildTotalProgram()),
		refusals: [
			{
				cause: 'unread',
				path: ['authority'],
				rule: 'high',
				field: [OUTCOME_KEY, 'total'],
				operator: 'above',
			},
		],
	},
	{
		name: 'an authority that reads a total it cannot compare',
		run: () =>
			runProgram(
				{ id: 'risk' },
				buildRuledProgram([
					createRule(
						'high',
						[createAtom([OUTCOME_KEY, 'eligibility'], 'above', 100)],
						createAtom('reviewed', 'equals', true),
					),
				]),
			),
		refusals: [
			{
				cause: 'unread',
				path: ['authority'],
				rule: 'high',
				field: [OUTCOME_KEY, 'eligibility'],
				operator: 'above',
				actual: 'eligible',
			},
		],
	},
	{
		name: 'an authority whose own shape refuses its projection',
		run: () =>
			runProgram(
				{ id: 'risk' },
				buildProgramDefinition('door', 'Door', passThroughQualification, undefined, {
					authority: createLogicalDefinition(
						'authority',
						'Authority',
						[
							createRule(
								'high',
								[createAtom([OUTCOME_KEY, 'id'], 'equals', 'door')],
								createAtom('reviewed', 'equals', true),
							),
						],
						{
							shape: objectShape({
								[OUTCOME_KEY]: objectShape({
									id: stringShape(),
									eligibility: stringShape(),
									status: stringShape(),
									rated: booleanShape(),
									total: numberShape(),
									scopes: objectShape({}),
								}),
							}),
						},
					),
				}),
			),
		refusals: [{ cause: 'unread', path: ['authority'], field: [OUTCOME_KEY, 'total'] }],
	},
	{
		name: 'a ruled pass that reads the batch in a single run',
		run: () => runProgram({ id: 'risk' }, buildCountProgram(true)),
		refusals: [
			{
				cause: 'unread',
				path: ['qualification', 'gates'],
				rule: 'big',
				field: [AGGREGATE_KEY, 'count'],
				operator: 'above',
			},
		],
	},
	{
		name: 'a pass with no ruling that reads the batch in a single run',
		run: () => runProgram({ id: 'risk' }, buildCountProgram(false)),
		refusals: [{ cause: 'unread', path: ['qualification'], field: [AGGREGATE_KEY, 'count'] }],
	},
	{
		name: 'a deriving pass that reads the batch in a single run',
		run: () =>
			runProgram(
				{ id: 'risk' },
				buildProgramDefinition(
					'derived',
					'Derived',
					createQualificationDefinition('derived-qualification', 'Derived qualification', [
						createQuantitativeDefinition('size', 'Size', [
							createFactorGroup('g', 'sum', [createFieldFactor('count', [AGGREGATE_KEY, 'count'])]),
						]),
					]),
				),
			),
		refusals: [
			{ cause: 'unread', path: ['qualification', 'size'], field: [AGGREGATE_KEY, 'count'] },
		],
	},
	{
		name: 'a factor whose source reads the batch',
		run: () =>
			runProgram(
				{ id: 'risk' },
				buildFactorProgram([createFieldFactor('size', [AGGREGATE_KEY, 'count'])]),
			),
		refusals: [
			{
				cause: 'unread',
				path: ['rating', 'line'],
				group: 'drivers',
				factor: 'size',
				field: [AGGREGATE_KEY, 'count'],
			},
		],
	},
	{
		name: 'a factor whose check reads the batch',
		run: () =>
			runProgram(
				{ id: 'risk' },
				buildFactorProgram([
					createStaticFactor('flat', 1, {
						checks: [createCheck([AGGREGATE_KEY, 'count'], 'above', 1)],
					}),
				]),
			),
		refusals: [
			{
				cause: 'unread',
				path: ['rating', 'line'],
				group: 'drivers',
				factor: 'flat',
				field: [AGGREGATE_KEY, 'count'],
				operator: 'above',
			},
		],
	},
	{
		name: 'a gate that cannot read the batch record',
		run: () => runProgram(batchSubjects, buildGateProgram([AGGREGATE_KEY, 'sums', 'premium'])),
		refusals: [
			{
				cause: 'unread',
				path: ['aggregate'],
				rule: 'over',
				field: [AGGREGATE_KEY, 'sums', 'premium'],
				operator: 'above',
			},
		],
	},
])

/** Holds a run that refuses for each cause, through a real engine wherever one can give it. */
export const REFUSED_PROGRAMS: Readonly<Record<ReasonRefusalCause, () => OwnedProgramRun>> =
	Object.freeze({
		definition: () => runProgram({ id: 'risk' }, brokenAuthorityProgramDefinition),
		required: () =>
			runProgram(
				{ age: 10 },
				buildFactorProgram([
					createStaticFactor('flat', 1, {
						required: true,
						checks: [createCheck('age', 'from', 18)],
					}),
				]),
			),
		source: () =>
			runProgram(
				{ state: 'NY' },
				buildFactorProgram([createLookupFactor('state', 'state', { CA: 5 })]),
			),
		value: () =>
			runProgram(
				{},
				buildFactorProgram([
					createStaticFactor('flat', 1, { transforms: [createTransform('divide', 0)] }),
				]),
			),
		// A definition naming an unknown operator reaches the caller as `DEFINITION`.
		operator: () => runForeignRefusal('operator'),
		supplied: () =>
			runProgram(
				{ licensed: false, blocked: true },
				buildProgramDefinition('supplied', 'Supplied', standardQualification),
			),
		conflict: () =>
			runProgram(
				{ id: 'risk' },
				buildRuledProgram([
					createRule(
						'low',
						[createAtom([OUTCOME_KEY, 'rated'], 'equals', false)],
						createAtom('tier', 'equals', 'a'),
					),
					createRule(
						'top',
						[createAtom([OUTCOME_KEY, 'rated'], 'equals', false)],
						createAtom('tier', 'equals', 'b'),
					),
				]),
			),
		order: () =>
			runProgram(
				{ id: 'risk' },
				buildRuledProgram([
					createRule(
						'self',
						[createCompound('not', [createAtom('a', 'equals', true)])],
						createAtom('a', 'equals', true),
					),
				]),
			),
		comparison: () => runProgram({ id: 'risk' }, buildRuledProgram(buildAdultRules('above', 5))),
		depth: () => runProgram({ id: 'risk' }, buildRuledProgram(buildAdultRules('equals', true), 1)),
		// A symbolic reasoner's, which no part reaches.
		unsolved: () => runForeignRefusal('unsolved'),
		thrown: () =>
			runProgram(
				{ id: 'risk' },
				buildRuledProgram(buildAdultRules('equals', true)),
				{
					engine: createReason({
						bail: false,
						reasoners: [
							createQuantitativeReasoner(),
							createLogicalReasoner({
								evaluator: {
									id: 'throwing',
									evaluate: () => {
										throw new Error('evaluator read failed')
									},
									batch: () => [],
								},
							}),
						],
					}),
				},
				'evaluator read failed',
			),
		malformed: () =>
			runAuthorityAnswer({
				rules: [
					{ id: 'high', state: 'unmet', premises: ['unmet'], checks: [] },
					{ id: 'reviewed', state: 'met', premises: ['met'], checks: [] },
				],
			}),
		unread: () => runProgram({ id: 'risk' }, buildTotalProgram()),
		silent: () => runAuthorityAnswer({ success: false, conclusion: 'unread', rules: [] }),
	})

/** Collects every string a value holds, the keys of its records included when asked. */
export function collectTexts(
	value: unknown,
	keyed: boolean,
	omitted: readonly string[] = [],
): readonly string[] {
	if (isString(value)) return [value]
	if (isArray<unknown>(value)) {
		return value.flatMap((entry) => collectTexts(entry, keyed, omitted))
	}
	if (!isRecord(value)) return []
	return Object.entries(value).flatMap(([key, entry]) =>
		omitted.includes(key) ? [] : [...(keyed ? [key] : []), ...collectTexts(entry, keyed, omitted)],
	)
}

/** Collects every message text a program authors, each token trimmed. */
export function collectTemplates(definition: ProgramDefinition): readonly string[] {
	const { qualification, notices, authority, aggregate } = definition
	return [
		...(qualification.rulings ?? []).map((ruling) => ruling.message),
		...(notices ?? []).map((notice) => notice.message),
		...[authority, aggregate?.gates].flatMap((logical) =>
			(logical?.rules ?? []).map((rule) => rule.description),
		),
	].flatMap((text) =>
		text === undefined
			? []
			: [text.replace(/\{\{([^{}]+)\}\}/g, (_token, path: string) => `{{${path.trim()}}}`)],
	)
}

/** Collects every refusal a result holds, its parts' own included. */
export function collectResultRefusals(
	result: ProgramResult | AggregateResult,
): readonly ReasonRefusal[] {
	if ('subjects' in result) {
		return [
			...result.refusals,
			...result.subjects.flatMap((subject) => collectResultRefusals(subject)),
		]
	}
	const { qualification, rating } = result
	return [
		...result.refusals,
		...qualification.refusals,
		...qualification.derivations.flatMap((derivation) => derivation.refusals),
		...(rating?.refusals ?? []),
		...(rating?.lines ?? []).flatMap((line) => line.worksheet.refusals),
	]
}

/**
 * Scans a program run for a text nothing it read holds.
 *
 * @remarks
 * `trace`, `faults`, and `repairs` are left out, because the first is narration and the others are
 * `contract`'s own entries. A message must rebuild an authored text. Any other text must sit in the
 * definition, the subject, a message token's path, a closed vocabulary, the projection's own keys,
 * or the message of the error the run was made to throw.
 *
 * @param run - The run
 * @returns The texts nothing holds
 */
export function scanOwnedTexts(run: OwnedProgramRun): readonly string[] {
	const { definition, result } = run
	const templates = collectTemplates(definition)
	const held = new Set([
		...collectTexts(definition, true),
		...collectTexts(run.subject, true),
		...templates.flatMap((text) =>
			[...text.matchAll(/\{\{([^{}]+)\}\}/g)].flatMap((match) => (match[1] ?? '').split('.')),
		),
		...ELIGIBILITIES,
		...QUALIFICATION_EFFECTS,
		...CHECK_STATES,
		...REASON_REFUSAL_CAUSES,
		...WORKSHEET_STAGES,
		...PROGRAM_PARTS,
		...PROGRAM_EFFECTS,
		...STATUSES,
		...DISPOSITIONS,
		AGGREGATE_KEY,
		OUTCOME_KEY,
		...(run.thrown === undefined ? [] : [run.thrown]),
	])
	const singles = 'subjects' in result ? result.subjects : [result]
	const messages = [
		...result.determinations,
		...singles.flatMap((single) => [...single.determinations, ...single.qualification.findings]),
	].flatMap(({ message }) => (message === undefined ? [] : [message]))
	const rebuilt = messages.map((message) =>
		message
			.map((part) => (isString(part) ? part : `{{${collectTexts(part.field, false).join('.')}}}`))
			.join(''),
	)
	const texts = [
		...collectTexts(result, false, ['trace', 'faults', 'repairs', 'message']),
		// A refusal's `message` is text, and a determination's is its parts.
		...collectTexts(
			collectResultRefusals(result).map((refusal) => refusal.message),
			false,
		),
		...collectTexts(
			messages.flatMap((message) => message.filter((part) => !isString(part))),
			false,
		),
		...singles.flatMap((single) => Object.keys(single.qualification.scopes)),
	]
	return [
		...rebuilt.filter((text) => !templates.includes(text)),
		...texts.filter((text) => !held.has(text)),
	]
}

/** Tracks the position of an event assertion within one program execution. */
export class ProgramEventCursor {
	#position = 0
	readonly #names: readonly string[]

	constructor(names: readonly string[]) {
		this.#names = names
	}

	get position(): number {
		return this.#position
	}

	get value(): string | undefined {
		return this.#names[this.#position]
	}

	take(): string | undefined {
		return this.#names[this.#position++]
	}
}

/** Captures one reentrant execution from a program's execute event. */
export class ProgramReentry {
	#entered = false
	#result: ProgramResult | undefined

	constructor(program: ProgramInterface, id: string, subject: Subject) {
		program.emitter.on('execute', (result) => {
			if (!this.#entered && result.id === id) {
				this.#entered = true
				this.#result = program.execute(subject)
			}
		})
	}

	get result(): ProgramResult | undefined {
		return this.#result
	}
}

import type {
	LineDefinition,
	RatingDefinition,
	RatingResult,
	RaterInterface,
	RaterOptions,
} from '@orkestrel/rater'
import type {
	QualificationDefinition,
	QualificationResult,
	QualifierInterface,
} from '@orkestrel/qualifier'
import type {
	Definition,
	LogicalDefinition,
	LogicalResult,
	ReasonInterface,
	ReasonOptions,
	ReasonResult,
	ReasonValidationResult,
	ReasonerInterface,
	Reasoning,
	Subject,
} from '@orkestrel/reason'
import type {
	ProgramDefinition,
	ProgramEventMap,
	ProgramInterface,
	ProgramResult,
	Status,
} from '@src/core'
import { createContract, isArray } from '@orkestrel/contract'
import {
	aggregateResultContract,
	createProgram,
	createProgramDefinitionContract,
	determinationShape,
	isAggregateResult,
	isDetermination,
	isNotice,
	isProgramDefinition,
	isProgramResult,
	isProgramSums,
	isTally,
	noticeShape,
	programResultContract,
	programSumsShape,
	projectAggregateResult,
	projectProgramResult,
	tallyShape,
} from '@src/core'
import { createQualificationDefinition, createQualifier, createRuling } from '@orkestrel/qualifier'
import {
	buildLineDefinition,
	buildRatingDefinition,
	createRater,
	isRatingDefinition,
} from '@orkestrel/rater'
import {
	createAtom,
	createFactorGroup,
	createFieldFactor,
	createLogicalDefinition,
	createLogicalReasoner,
	createQuantitativeDefinition,
	createQuantitativeReasoner,
	createReason,
	createRule,
	createStaticFactor,
} from '@orkestrel/reason'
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

	get errors() {
		return this.#result.errors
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

	get errors(): readonly string[] {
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

	get errors(): readonly string[] {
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

	get errors(): readonly string[] {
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

	get premises(): unknown {
		return Reflect.get(this.#record, 'premises')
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

	get errors(): unknown {
		return Reflect.get(this.#record, 'errors')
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
		errors: [],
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

export const emptyLinesProgramDefinition = buildProgramDefinition(
	'empty-lines',
	'Empty lines program',
	createQualificationDefinition('empty-qualification', 'Empty qualification', []),
	buildRatingDefinition('empty-rating', 'Empty rating', []),
)

export const emptyCollectionsProgramDefinition = buildProgramDefinition(
	'empty-collections',
	'Empty collections program',
	createQualificationDefinition('bare-qualification', 'Bare qualification', []),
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
 * `success: false` with a `"has no premises — skipped"` error entry. Used to
 * exercise gate/authority error propagation without a technical (thrown)
 * failure.
 */
export function buildBrokenLogicalDefinition(id: string): LogicalDefinition {
	return createLogicalDefinition(id, 'Broken definition', [
		createRule(`${id}-rule`, [], createAtom('limited', 'equals', true)),
	])
}

export const zeroPassQualification = createQualificationDefinition(
	'zero-pass-qualification',
	'Zero pass qualification',
	[],
)

export const brokenAggregateGateProgramDefinition = buildProgramDefinition(
	'broken-aggregate-gate',
	'Broken aggregate gate program',
	zeroPassQualification,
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
	zeroPassQualification,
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
	errors: [],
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

/** Collects the `{{token}}` names one notice message interpolates. */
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
		emptyLinesProgramDefinition,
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
					positive: { id: 'notice', effect: 'notice', state: 'met', premises: [] },
					negative: {},
					project: () => ({ id: 'notice', effect: 'notice', state: 'met', premises: [] }),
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

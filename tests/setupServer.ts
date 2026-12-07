import type {
	ProgramInterface,
	ProgramManagerInterface,
	ProgramOptions,
	ProgramResult,
} from '@src/core'
import type { MatrixCase, MatrixSubject, StateScenario } from '@orkestrel/test'
import assert from 'node:assert/strict'
import { objectShape, stringShape, booleanShape } from '@orkestrel/contract'
import { createLogicalDefinition, createRule, createAtom } from '@orkestrel/reason'
import { captureError } from '@orkestrel/test'
import {
	buildProgramDefinition,
	createProgram,
	createProgramManager,
	isProgramError,
} from '@src/core'
import {
	allLinesScopedOutProgramDefinition,
	buildAuthorityProgram,
	buildRatingResult,
	buildStandardProgramDefinition,
	cleanAuthority,
	coastalReferralSubject,
	conditionalAuthority,
	conditionalProgramDefinition,
	conditionalSubject,
	createFixedRater,
	eligibilityOnlyConditionalProgramDefinition,
	eligibilityOnlyWithAuthorityProgramDefinition,
	eligibleSubject,
	failedQualificationWithAuthorityProgramDefinition,
	frameSubject,
	ineligibleSubject,
	passThroughQualification,
	referralProgramDefinition,
	referralSubject,
	scopedReferralProgramDefinition,
	standardProgramDefinition,
	standardQualification,
	standardRating,
} from './setup.js'

/** Lists every lifecycle state of a `Program` instance. */
export const PROGRAM_LIFECYCLE_STATES = Object.freeze(['uncreated', 'active', 'destroyed'] as const)

/** Lists every lifecycle event of a `Program` instance. */
export const PROGRAM_LIFECYCLE_EVENTS = Object.freeze([
	'create-valid',
	'create-invalid',
	'execute',
	'validate',
	'destroy',
] as const)

/** Lists every lifecycle state of a `ProgramManager` instance. */
export const MANAGER_LIFECYCLE_STATES = Object.freeze(['empty', 'populated', 'destroyed'] as const)

/** Lists every lifecycle event of a `ProgramManager` instance. */
export const MANAGER_LIFECYCLE_EVENTS = Object.freeze([
	'add-new',
	'add-duplicate',
	'remove-hit',
	'remove-miss',
	'remove-all',
	'destroy',
] as const)

/** Lists the remaining-count guard values for `ProgramManager` removal transitions. */
export const MANAGER_REMAINING_GUARDS = Object.freeze(['zero', 'positive'] as const)

/** Lists every subject door admission outcome value in `execution.md`. */
export const EXECUTION_DOOR_VALUES = Object.freeze(['admitted', 'refused'] as const)

/** Lists every qualification eligibility value in `execution.md`. */
export const EXECUTION_ELIGIBILITIES = Object.freeze([
	'eligible',
	'ineligible',
	'referral',
] as const)

/** Lists the binary flag values used by decision matrix columns. */
export const EXECUTION_BINARY_VALUES = Object.freeze(['yes', 'no'] as const)

/** Lists every rating outcome value in `execution.md`. */
export const EXECUTION_RATING_OUTCOMES = Object.freeze([
	'skipped',
	'empty',
	'failed',
	'rated',
] as const)

/** Maps rationale prose concepts to condition columns for `program.md`. */
export const PROGRAM_SPOKEN_PATTERNS: ReadonlyArray<readonly [RegExp, readonly string[]]> =
	Object.freeze([
		[/\bdestroyed\b/i, ['from', 'event']],
		[/\bdefinition\b/i, ['event']],
	])

/** Maps rationale prose concepts to condition columns for `manager.md`. */
export const MANAGER_SPOKEN_PATTERNS: ReadonlyArray<readonly [RegExp, readonly string[]]> =
	Object.freeze([
		[/\bempty\b/i, ['from', 'remaining']],
		[/\bduplicate\b/i, ['event']],
		[/\bdestroyed\b/i, ['from', 'event']],
	])

/** Maps rationale prose concepts to condition columns for `execution.md`. */
export const EXECUTION_SPOKEN_PATTERNS: ReadonlyArray<readonly [RegExp, readonly string[]]> =
	Object.freeze([
		[/\bdoor\b/i, ['door']],
		[/\bfault\b/i, ['inputFault', 'door', 'execSuccess']],
		[/\blimit\b/i, ['limitApplied']],
		[/\bauthority\b/i, ['hasAuthority', 'door']],
	])

/** Names one lifecycle state of a `Program`. */
export type ProgramLifecycleState = (typeof PROGRAM_LIFECYCLE_STATES)[number]

/** Names one lifecycle event of a `Program`. */
export type ProgramLifecycleEvent = (typeof PROGRAM_LIFECYCLE_EVENTS)[number]

/** Names one lifecycle state of a `ProgramManager`. */
export type ManagerLifecycleState = (typeof MANAGER_LIFECYCLE_STATES)[number]

/** Names one lifecycle event of a `ProgramManager`. */
export type ManagerLifecycleEvent = (typeof MANAGER_LIFECYCLE_EVENTS)[number]

/** Holds mutable test context for sequential `Program` lifecycle scenarios. */
export interface ProgramLifecycleContext {
	readonly current: () => ProgramInterface | undefined
	readonly assign: (program: ProgramInterface | undefined) => void
	readonly recordOutcome: (outcome: string) => void
	readonly readOutcome: () => string
	readonly cleanup: () => void
}

/** Holds mutable test context for sequential `ProgramManager` lifecycle scenarios. */
export interface ManagerLifecycleContext {
	readonly manager: ProgramManagerInterface
	readonly recordOutcome: (outcome: string) => void
	readonly readOutcome: () => string
}

/** Creates an isolated mutable context for one `Program` lifecycle scenario. */
export function createProgramScenarioContext(): ProgramLifecycleContext {
	const holder: { program: ProgramInterface | undefined; outcome: string } = {
		program: undefined,
		outcome: 'none',
	}
	return {
		current: () => holder.program,
		assign: (program) => {
			holder.program = program
		},
		recordOutcome: (outcome) => {
			holder.outcome = outcome
		},
		readOutcome: () => holder.outcome,
		cleanup: () => {
			holder.program?.destroy()
		},
	}
}

/** Creates an isolated mutable context for one `ProgramManager` lifecycle scenario. */
export function createManagerScenarioContext(): ManagerLifecycleContext {
	const holder: { outcome: string } = { outcome: 'none' }
	return {
		manager: createProgramManager(),
		recordOutcome: (outcome) => {
			holder.outcome = outcome
		},
		readOutcome: () => holder.outcome,
	}
}

/** Builds the invalid program definition used to verify constructor rollback. */
export function buildInvalidProgramDefinition() {
	return buildProgramDefinition('invalid', '', standardQualification, standardRating)
}

/** Lists sequential `StateScenario` transitions proving the `Program` lifecycle. */
export const PROGRAM_SCENARIOS: ReadonlyArray<
	StateScenario<ProgramLifecycleState, ProgramLifecycleEvent, ProgramLifecycleContext>
> = Object.freeze([
	{
		transition: {
			name: 'create valid program',
			from: 'uncreated',
			event: 'create-valid',
			to: 'active',
		},
		arrange: () => {},
		act: (context) => {
			context.assign(createProgram(standardProgramDefinition))
			context.recordOutcome('compiled')
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'compiled')
			assert.equal(context.current()?.id, standardProgramDefinition.id)
			context.cleanup()
		},
	},
	{
		transition: {
			name: 'reject invalid program construction',
			from: 'uncreated',
			event: 'create-invalid',
			to: 'uncreated',
		},
		arrange: () => {},
		act: (context) => {
			const error = captureError(() => createProgram(buildInvalidProgramDefinition()))
			context.recordOutcome(
				isProgramError(error) && error.code === 'DEFINITION' ? 'rejected' : 'unexpected',
			)
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'rejected')
			assert.equal(context.current(), undefined)
		},
	},
	{
		transition: { name: 'execute active program', from: 'active', event: 'execute', to: 'active' },
		arrange: (context) => {
			context.assign(createProgram(standardProgramDefinition))
		},
		act: (context) => {
			const result = context.current()?.execute(eligibleSubject)
			context.recordOutcome(
				result !== undefined && result.status === 'eligible' ? 'returned' : 'unexpected',
			)
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'returned')
			context.cleanup()
		},
	},
	{
		transition: {
			name: 'validate active program',
			from: 'active',
			event: 'validate',
			to: 'active',
		},
		arrange: (context) => {
			context.assign(createProgram(standardProgramDefinition))
		},
		act: (context) => {
			const validation = context.current()?.validate()
			context.recordOutcome(validation?.valid === true ? 'returned' : 'unexpected')
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'returned')
			context.cleanup()
		},
	},
	{
		transition: {
			name: 'destroy active program',
			from: 'active',
			event: 'destroy',
			to: 'destroyed',
		},
		arrange: (context) => {
			context.assign(createProgram(standardProgramDefinition))
		},
		act: (context) => {
			context.current()?.destroy()
			context.recordOutcome('disposed')
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'disposed')
			const error = captureError(() => context.current()?.validate())
			assert.equal(isProgramError(error) && error.code === 'DESTROYED', true)
		},
	},
	{
		transition: {
			name: 'reject execute on destroyed program',
			from: 'destroyed',
			event: 'execute',
			to: 'destroyed',
		},
		arrange: (context) => {
			const program = createProgram(standardProgramDefinition)
			program.destroy()
			context.assign(program)
		},
		act: (context) => {
			const error = captureError(() => context.current()?.execute(eligibleSubject))
			context.recordOutcome(
				isProgramError(error) && error.code === 'DESTROYED' ? 'thrown' : 'unexpected',
			)
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'thrown')
		},
	},
	{
		transition: {
			name: 'reject validate on destroyed program',
			from: 'destroyed',
			event: 'validate',
			to: 'destroyed',
		},
		arrange: (context) => {
			const program = createProgram(standardProgramDefinition)
			program.destroy()
			context.assign(program)
		},
		act: (context) => {
			const error = captureError(() => context.current()?.validate())
			context.recordOutcome(
				isProgramError(error) && error.code === 'DESTROYED' ? 'thrown' : 'unexpected',
			)
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'thrown')
		},
	},
	{
		transition: {
			name: 'ignore repeated destroy on destroyed program',
			from: 'destroyed',
			event: 'destroy',
			to: 'destroyed',
		},
		arrange: (context) => {
			const program = createProgram(standardProgramDefinition)
			program.destroy()
			context.assign(program)
		},
		act: (context) => {
			context.current()?.destroy()
			context.recordOutcome('ignored')
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'ignored')
		},
	},
])

/** Lists sequential `StateScenario` transitions proving the `ProgramManager` lifecycle. */
export const MANAGER_SCENARIOS: ReadonlyArray<
	StateScenario<ManagerLifecycleState, ManagerLifecycleEvent, ManagerLifecycleContext>
> = Object.freeze([
	{
		transition: { name: 'add first program', from: 'empty', event: 'add-new', to: 'populated' },
		arrange: () => {},
		act: (context) => {
			context.manager.add(buildStandardProgramDefinition('first'))
			context.recordOutcome('added')
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'added')
			assert.equal(context.manager.count, 1)
			context.manager.destroy()
		},
	},
	{
		transition: {
			name: 'miss remove on empty manager',
			from: 'empty',
			event: 'remove-miss',
			to: 'empty',
		},
		arrange: () => {},
		act: (context) => {
			context.recordOutcome(context.manager.remove('absent') ? 'removed' : 'missed')
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'missed')
			assert.equal(context.manager.count, 0)
			context.manager.destroy()
		},
	},
	{
		transition: { name: 'drain empty manager', from: 'empty', event: 'remove-all', to: 'empty' },
		arrange: () => {},
		act: (context) => {
			context.manager.remove()
			context.recordOutcome('drained')
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'drained')
			assert.equal(context.manager.count, 0)
			context.manager.destroy()
		},
	},
	{
		transition: { name: 'destroy empty manager', from: 'empty', event: 'destroy', to: 'destroyed' },
		arrange: () => {},
		act: (context) => {
			context.manager.destroy()
			context.recordOutcome('disposed')
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'disposed')
			const error = captureError(() => context.manager.count)
			assert.equal(isProgramError(error) && error.code === 'DESTROYED', true)
		},
	},
	{
		transition: {
			name: 'add second program to populated manager',
			from: 'populated',
			event: 'add-new',
			to: 'populated',
		},
		arrange: (context) => {
			context.manager.add(buildStandardProgramDefinition('first'))
		},
		act: (context) => {
			context.manager.add(buildStandardProgramDefinition('second'))
			context.recordOutcome('added')
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'added')
			assert.equal(context.manager.count, 2)
			context.manager.destroy()
		},
	},
	{
		transition: {
			name: 'reject duplicate program id',
			from: 'populated',
			event: 'add-duplicate',
			to: 'populated',
		},
		arrange: (context) => {
			context.manager.add(buildStandardProgramDefinition('first'))
		},
		act: (context) => {
			const error = captureError(() => context.manager.add(buildStandardProgramDefinition('first')))
			context.recordOutcome(
				isProgramError(error) && error.code === 'DUPLICATE' ? 'rejected' : 'unexpected',
			)
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'rejected')
			assert.equal(context.manager.count, 1)
			context.manager.destroy()
		},
	},
	{
		transition: {
			name: 'remove last program to become empty',
			from: 'populated',
			event: 'remove-hit',
			to: 'empty',
		},
		arrange: (context) => {
			context.manager.add(buildStandardProgramDefinition('only'))
		},
		act: (context) => {
			context.recordOutcome(context.manager.remove('only') ? 'removed' : 'missed')
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'removed')
			assert.equal(context.manager.count, 0)
			context.manager.destroy()
		},
	},
	{
		transition: {
			name: 'remove one of multiple programs',
			from: 'populated',
			event: 'remove-hit',
			to: 'populated',
		},
		arrange: (context) => {
			context.manager.add(buildStandardProgramDefinition('first'))
			context.manager.add(buildStandardProgramDefinition('second'))
		},
		act: (context) => {
			context.recordOutcome(context.manager.remove('first') ? 'removed' : 'missed')
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'removed')
			assert.equal(context.manager.count, 1)
			assert.equal(context.manager.has('second'), true)
			context.manager.destroy()
		},
	},
	{
		transition: {
			name: 'drain populated manager',
			from: 'populated',
			event: 'remove-all',
			to: 'empty',
		},
		arrange: (context) => {
			context.manager.add(buildStandardProgramDefinition('first'))
			context.manager.add(buildStandardProgramDefinition('second'))
		},
		act: (context) => {
			context.manager.remove()
			context.recordOutcome('drained')
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'drained')
			assert.equal(context.manager.count, 0)
			context.manager.destroy()
		},
	},
	{
		transition: {
			name: 'destroy populated manager',
			from: 'populated',
			event: 'destroy',
			to: 'destroyed',
		},
		arrange: (context) => {
			context.manager.add(buildStandardProgramDefinition('first'))
		},
		act: (context) => {
			context.manager.destroy()
			context.recordOutcome('disposed')
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'disposed')
			const error = captureError(() => context.manager.add(buildStandardProgramDefinition('late')))
			assert.equal(isProgramError(error) && error.code === 'DESTROYED', true)
		},
	},
	{
		transition: {
			name: 'reject add on destroyed manager',
			from: 'destroyed',
			event: 'add-new',
			to: 'destroyed',
		},
		arrange: (context) => {
			context.manager.destroy()
		},
		act: (context) => {
			const error = captureError(() => context.manager.add(buildStandardProgramDefinition('late')))
			context.recordOutcome(
				isProgramError(error) && error.code === 'DESTROYED' ? 'rejected' : 'unexpected',
			)
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'rejected')
		},
	},
	{
		transition: {
			name: 'ignore repeated destroy on destroyed manager',
			from: 'destroyed',
			event: 'destroy',
			to: 'destroyed',
		},
		arrange: (context) => {
			context.manager.destroy()
		},
		act: (context) => {
			context.manager.destroy()
			context.recordOutcome('ignored')
		},
		assert: (context) => {
			assert.equal(context.readOutcome(), 'ignored')
		},
	},
])

/** Projects one real `ProgramResult` into the observed matrix outcome shape. */
export function observeProgramResult(result: ProgramResult): Readonly<Record<string, string>> {
	return {
		status: result.status,
		resultEligibility: result.eligibility,
		disposition: result.disposition ?? 'absent',
	}
}

/** Runs one real program execution and wraps its subject metadata beside the observed outcomes. */
export function buildObservedExecutionCase(
	label: string,
	subjectMeta: MatrixSubject,
	definition: Parameters<typeof createProgram>[0],
	subject: Parameters<ProgramInterface['execute']>[0],
	options?: ProgramOptions,
): MatrixCase {
	const program = createProgram(definition, options)
	try {
		const outcome = program.execute(subject)
		return {
			label,
			subject: subjectMeta,
			observed: observeProgramResult(outcome),
		}
	} finally {
		program.destroy()
	}
}

/** Builds the complete set of real `MatrixCase` observations proving `execution.md`. */
export function buildExecutionMatrixCases(): readonly MatrixCase[] {
	const doorShape = objectShape({ id: stringShape(), licensed: booleanShape() })
	const doorWithAuth = buildProgramDefinition(
		'door-auth',
		'Door auth',
		standardQualification,
		standardRating,
		{ authority: cleanAuthority, shape: doorShape },
	)
	const doorNoAuth = buildProgramDefinition(
		'door-no-auth',
		'Door no auth',
		standardQualification,
		standardRating,
		{ shape: doorShape },
	)
	const referralWithAuth = buildProgramDefinition(
		'referral-auth',
		'Referral auth',
		referralProgramDefinition.qualification,
		standardRating,
		{ authority: cleanAuthority },
	)
	const emptyRatingWithAuth = buildProgramDefinition(
		'empty-rating-auth',
		'Empty rating auth',
		passThroughQualification,
		standardRating,
		{ authority: cleanAuthority },
	)
	const emptyRater = createFixedRater(buildRatingResult())
	const scopedOutWithAuth = buildProgramDefinition(
		'scoped-out-auth',
		'Scoped out auth',
		allLinesScopedOutProgramDefinition.qualification,
		allLinesScopedOutProgramDefinition.rating,
		{ authority: cleanAuthority },
	)
	const failedRatingDefinition = buildProgramDefinition(
		'failed-rating',
		'Failed rating',
		standardQualification,
		standardRating,
		{ authority: cleanAuthority },
	)
	const failingRater = createFixedRater(
		buildRatingResult({ success: false, refusals: [{ cause: 'depth' }] }),
	)
	const conditionalWithLimit = buildProgramDefinition(
		'conditional-limit',
		'Conditional limit',
		conditionalProgramDefinition.qualification,
		standardRating,
		{ authority: conditionalAuthority },
	)
	const ineligPlusFaultQual = {
		...standardQualification,
		passes: [
			createLogicalDefinition('late-fault', 'Late fault', [
				createRule(
					'need-missing',
					[createAtom('missingField', 'above', 0)],
					createAtom('flagged', 'equals', true),
				),
			]),
			...standardQualification.passes,
		],
	}
	const ineligWithFaultDef = buildProgramDefinition(
		'inelig-with-fault',
		'Ineligible with fault',
		ineligPlusFaultQual,
		undefined,
		{ authority: cleanAuthority },
	)
	try {
		return [
			buildObservedExecutionCase(
				'door refused with authority',
				{
					door: 'refused',
					eligibility: 'referral',
					inputFault: 'yes',
					scopedReferral: 'no',
					conditional: 'no',
					hasRating: 'yes',
					ratingOutcome: 'skipped',
					hasAuthority: 'yes',
					execSuccess: 'no',
					limitApplied: 'no',
				},
				doorWithAuth,
				{ id: 'r1' },
			),
			buildObservedExecutionCase(
				'door refused without authority',
				{
					door: 'refused',
					eligibility: 'referral',
					inputFault: 'yes',
					scopedReferral: 'no',
					conditional: 'no',
					hasRating: 'yes',
					ratingOutcome: 'skipped',
					hasAuthority: 'no',
					execSuccess: 'no',
					limitApplied: 'no',
				},
				doorNoAuth,
				{ id: 'r2' },
			),
			buildObservedExecutionCase(
				'ineligible with input fault',
				{
					door: 'admitted',
					eligibility: 'ineligible',
					inputFault: 'yes',
					scopedReferral: 'no',
					conditional: 'no',
					hasRating: 'no',
					ratingOutcome: 'skipped',
					hasAuthority: 'yes',
					execSuccess: 'no',
					limitApplied: 'no',
				},
				ineligWithFaultDef,
				ineligibleSubject,
			),
			buildObservedExecutionCase(
				'ineligible clean with authority',
				{
					door: 'admitted',
					eligibility: 'ineligible',
					inputFault: 'no',
					scopedReferral: 'no',
					conditional: 'no',
					hasRating: 'yes',
					ratingOutcome: 'skipped',
					hasAuthority: 'yes',
					execSuccess: 'yes',
					limitApplied: 'no',
				},
				buildAuthorityProgram(cleanAuthority),
				ineligibleSubject,
			),
			buildObservedExecutionCase(
				'eligible with qualification input fault',
				{
					door: 'admitted',
					eligibility: 'referral',
					inputFault: 'yes',
					scopedReferral: 'no',
					conditional: 'no',
					hasRating: 'yes',
					ratingOutcome: 'skipped',
					hasAuthority: 'yes',
					execSuccess: 'no',
					limitApplied: 'no',
				},
				failedQualificationWithAuthorityProgramDefinition,
				eligibleSubject,
			),
			buildObservedExecutionCase(
				'global referral clean with authority',
				{
					door: 'admitted',
					eligibility: 'referral',
					inputFault: 'no',
					scopedReferral: 'no',
					conditional: 'no',
					hasRating: 'yes',
					ratingOutcome: 'skipped',
					hasAuthority: 'yes',
					execSuccess: 'yes',
					limitApplied: 'no',
				},
				referralWithAuth,
				referralSubject,
			),
			buildObservedExecutionCase(
				'scoped referral clean with authority',
				{
					door: 'admitted',
					eligibility: 'eligible',
					inputFault: 'no',
					scopedReferral: 'yes',
					conditional: 'no',
					hasRating: 'yes',
					ratingOutcome: 'rated',
					hasAuthority: 'yes',
					execSuccess: 'yes',
					limitApplied: 'no',
				},
				scopedReferralProgramDefinition,
				coastalReferralSubject,
			),
			buildObservedExecutionCase(
				'eligibility-only conditional without authority',
				{
					door: 'admitted',
					eligibility: 'eligible',
					inputFault: 'no',
					scopedReferral: 'no',
					conditional: 'yes',
					hasRating: 'no',
					ratingOutcome: 'skipped',
					hasAuthority: 'no',
					execSuccess: 'yes',
					limitApplied: 'no',
				},
				eligibilityOnlyConditionalProgramDefinition,
				conditionalSubject,
			),
			buildObservedExecutionCase(
				'eligibility-only clean with authority',
				{
					door: 'admitted',
					eligibility: 'eligible',
					inputFault: 'no',
					scopedReferral: 'no',
					conditional: 'no',
					hasRating: 'no',
					ratingOutcome: 'skipped',
					hasAuthority: 'yes',
					execSuccess: 'yes',
					limitApplied: 'no',
				},
				eligibilityOnlyWithAuthorityProgramDefinition,
				eligibleSubject,
			),
			buildObservedExecutionCase(
				'empty rating lines unrated with authority',
				{
					door: 'admitted',
					eligibility: 'eligible',
					inputFault: 'no',
					scopedReferral: 'no',
					conditional: 'no',
					hasRating: 'yes',
					ratingOutcome: 'empty',
					hasAuthority: 'yes',
					execSuccess: 'yes',
					limitApplied: 'no',
				},
				emptyRatingWithAuth,
				eligibleSubject,
				{ rater: emptyRater },
			),
			buildObservedExecutionCase(
				'all lines scoped out unrated with authority',
				{
					door: 'admitted',
					eligibility: 'eligible',
					inputFault: 'no',
					scopedReferral: 'no',
					conditional: 'yes',
					hasRating: 'yes',
					ratingOutcome: 'skipped',
					hasAuthority: 'yes',
					execSuccess: 'yes',
					limitApplied: 'no',
				},
				scopedOutWithAuth,
				frameSubject,
			),
			buildObservedExecutionCase(
				'failed rating line yields unrated and refusal',
				{
					door: 'admitted',
					eligibility: 'eligible',
					inputFault: 'no',
					scopedReferral: 'no',
					conditional: 'no',
					hasRating: 'yes',
					ratingOutcome: 'failed',
					hasAuthority: 'yes',
					execSuccess: 'no',
					limitApplied: 'no',
				},
				failedRatingDefinition,
				eligibleSubject,
				{ rater: failingRater },
			),
			buildObservedExecutionCase(
				'conditional rated with applied limit',
				{
					door: 'admitted',
					eligibility: 'eligible',
					inputFault: 'no',
					scopedReferral: 'no',
					conditional: 'yes',
					hasRating: 'yes',
					ratingOutcome: 'rated',
					hasAuthority: 'yes',
					execSuccess: 'yes',
					limitApplied: 'yes',
				},
				conditionalWithLimit,
				conditionalSubject,
			),
			buildObservedExecutionCase(
				'clean rated with authority',
				{
					door: 'admitted',
					eligibility: 'eligible',
					inputFault: 'no',
					scopedReferral: 'no',
					conditional: 'no',
					hasRating: 'yes',
					ratingOutcome: 'rated',
					hasAuthority: 'yes',
					execSuccess: 'yes',
					limitApplied: 'no',
				},
				buildAuthorityProgram(cleanAuthority),
				eligibleSubject,
			),
			buildObservedExecutionCase(
				'clean rated without authority',
				{
					door: 'admitted',
					eligibility: 'eligible',
					inputFault: 'no',
					scopedReferral: 'no',
					conditional: 'no',
					hasRating: 'yes',
					ratingOutcome: 'rated',
					hasAuthority: 'no',
					execSuccess: 'yes',
					limitApplied: 'no',
				},
				standardProgramDefinition,
				eligibleSubject,
			),
		]
	} finally {
		emptyRater.destroy()
		failingRater.destroy()
	}
}

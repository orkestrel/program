import type { ContractShape } from '@orkestrel/contract'
import { describe, expect, it } from 'vitest'
import {
	AGGREGATE_KEY,
	aggregateResultContract,
	aggregateSummaryContract,
	buildAggregateDefinition,
	buildNotice,
	buildProgramDefinition,
	createProgram,
	createProgramDefinitionContract,
	isAggregateResult,
	isAggregateSummary,
	isProgramDefinition,
	isProgramError,
	isProgramResult,
	programResultContract,
	projectAggregateResult,
	projectAggregateSummary,
	projectProgramResult,
	STATUSES,
} from '@src/core'
import type { ProgramInterface } from '@src/core'
import {
	booleanShape,
	isRecord,
	nullableShape,
	nullShape,
	numberShape,
	objectShape,
	optionalShape,
	stringShape,
	unionShape,
} from '@orkestrel/contract'
import { createQualificationDefinition, createQualifier, createRuling } from '@orkestrel/qualifier'
import { buildLineDefinition, buildRatingDefinition, createRater } from '@orkestrel/rater'
import {
	buildRefusedResult,
	createAtom,
	createCheck,
	createConstant,
	createDeduction,
	createDeductiveDefinition,
	createEquation,
	createFact,
	createFieldFactor,
	createLogicalDefinition,
	createLogicalReasoner,
	createOperation,
	createQuantitativeReasoner,
	createReason,
	createFactorGroup,
	createQuantitativeDefinition,
	createRule,
	createStaticFactor,
	createSymbolicDefinition,
	createVariable,
	isReasonValidationResult,
	PROJECTION_NODE_LIMIT,
} from '@orkestrel/reason'
import type { QualificationResult } from '@orkestrel/qualifier'
import type { LineResult, RatingResult } from '@orkestrel/rater'
import type { LogicalResult, ReasonInterface, ReasonRefusal, Subject } from '@orkestrel/reason'
import { captureError, createRecorder } from '@orkestrel/test'
import {
	ProgramEventCursor,
	ProgramReentry,
	allLinesScopedOutProgramDefinition,
	batchAggregateProgramDefinition,
	batchSubjects,
	brokenAggregateGateProgramDefinition,
	brokenAuthorityProgramDefinition,
	buildAggregateGateProgram,
	buildAuthorityProgram,
	buildBrokenLogicalDefinition,
	buildCountProgram,
	buildEligibilityOnlyNoticeMissingScopeDefinition,
	baseLine,
	buildLineAnswer,
	buildLogicalAnswer,
	buildQualificationAnswer,
	buildQualificationResult,
	buildRatingResult,
	createCountedAnswer,
	createCountedOptions,
	createShiftingAnswer,
	requireVerdict,
	buildHostileSubject,
	buildLargeBatch,
	cleanAuthority,
	drainStream,
	conditionalAuthority,
	conditionalProgramDefinition,
	conditionalSubject,
	cloneSubject,
	createFixedEngine,
	createFixedQualifier,
	createFixedRater,
	createMalformedLogicalResult,
	createMalformedQualificationResult,
	createMalformedRatingResult,
	createQualificationResultClass,
	createRecordingEngine,
	createRecordingRater,
	eligibilityOnlyBatchSubjects,
	eligibilityOnlyConditionalProgramDefinition,
	eligibilityOnlyProgramDefinition,
	eligibilityOnlyReferralProgramDefinition,
	eligibilityOnlyWithAuthorityProgramDefinition,
	eligibleSubject,
	emptyCollectionsProgramDefinition,
	coastalReferralSubject,
	failedQualificationWithAuthorityProgramDefinition,
	frameSubject,
	ineligibleSubject,
	noticeProgramDefinition,
	passThroughPass,
	passThroughQualification,
	recordEvents,
	referralProgramDefinition,
	referralSubject,
	scopedProgramDefinition,
	scopedReferralProgramDefinition,
	sharedIdBatchSubjects,
	standardProgramDefinition,
	unratedAuthority,
	unreadLogicalResult,
	yieldSubjects,
} from '../../../setup.js'
import { standardQualification, standardRating } from '../../../setup.js'

describe('Program', () => {
	describe('borrowed result containment', () => {
		it('contains a malformed qualification result as MISMATCH', () => {
			const qualifier = createFixedQualifier(createMalformedQualificationResult())
			const program = createProgram(standardProgramDefinition, { qualifier, validate: false })
			const error = captureError(() => program.execute(eligibleSubject))
			expect(error).toMatchObject({
				code: 'MISMATCH',
				context: standardQualification.id,
				message: 'Qualifier returned invalid qualification result',
			})
			program.destroy()
			qualifier.destroy()
		})

		it('contains a malformed rating result as MISMATCH', () => {
			const rater = createFixedRater(createMalformedRatingResult())
			const program = createProgram(standardProgramDefinition, { rater, validate: false })
			const error = captureError(() => program.execute(eligibleSubject))
			expect(error).toMatchObject({
				code: 'MISMATCH',
				context: standardRating.id,
				message: 'Rater returned invalid rating result',
			})
			program.destroy()
			rater.destroy()
		})

		it('contains a malformed authority result as MISMATCH', () => {
			const qualifier = createFixedQualifier(
				buildQualificationAnswer(brokenAuthorityProgramDefinition.qualification),
			)
			const engine = createFixedEngine(createMalformedLogicalResult())
			const program = createProgram(brokenAuthorityProgramDefinition, {
				qualifier,
				engine,
				validate: false,
			})
			const error = captureError(() => program.execute({ id: 'authority-subject' }))
			expect(error).toMatchObject({
				code: 'MISMATCH',
				context: brokenAuthorityProgramDefinition.authority?.id,
				message: 'Authority returned invalid logical result',
			})
			program.destroy()
			qualifier.destroy()
			engine.destroy()
		})

		it('contains a malformed aggregate-gate result as MISMATCH', () => {
			const qualifier = createFixedQualifier(
				buildQualificationAnswer(brokenAggregateGateProgramDefinition.qualification),
			)
			const engine = createFixedEngine(createMalformedLogicalResult())
			const program = createProgram(brokenAggregateGateProgramDefinition, {
				qualifier,
				engine,
				validate: false,
			})
			const error = captureError(() => program.execute([{ id: 'aggregate-subject' }]))
			expect(error).toMatchObject({
				code: 'MISMATCH',
				context: brokenAggregateGateProgramDefinition.aggregate?.gates?.id,
				message: 'Aggregate gates returned invalid logical result',
			})
			program.destroy()
			qualifier.destroy()
			engine.destroy()
		})

		it('contains an authority or gate answer of another reasoning as MISMATCH', () => {
			const qualifier = createFixedQualifier(
				buildQualificationAnswer(brokenAuthorityProgramDefinition.qualification),
			)
			const engine = createFixedEngine(
				buildRefusedResult(createQuantitativeDefinition('rate', 'Rate', []), {
					faults: [],
					refusals: [{ cause: 'definition' }],
				}),
			)
			const authority = createProgram(brokenAuthorityProgramDefinition, {
				qualifier,
				engine,
				validate: false,
			})
			expect(captureError(() => authority.execute({ id: 'a' }))).toMatchObject({
				code: 'MISMATCH',
				context: brokenAuthorityProgramDefinition.authority?.id,
			})
			authority.destroy()
			const gates = createProgram(brokenAggregateGateProgramDefinition, {
				qualifier,
				engine,
				validate: false,
			})
			expect(captureError(() => gates.execute([{ id: 'a' }]))).toMatchObject({
				code: 'MISMATCH',
				context: brokenAggregateGateProgramDefinition.aggregate?.gates?.id,
			})
			gates.destroy()
			qualifier.destroy()
			engine.destroy()
		})

		it('owns a conforming class qualification result, its published members equal', () => {
			const source = createQualifier()
			const answer = source.qualify(eligibleSubject, standardQualification)
			const qualification = createQualificationResultClass(answer)
			const qualifier = createFixedQualifier(qualification)
			const program = createProgram(eligibilityOnlyProgramDefinition, {
				qualifier,
				validate: false,
			})
			const result = program.execute(eligibleSubject)
			expect(result.qualification).not.toBe(qualification)
			expect(result.qualification).toEqual(answer)
			expect(Reflect.get(result.qualification, 'extension')).toBeUndefined()
			expect(result.status).toBe('eligible')
			program.destroy()
			qualifier.destroy()
			source.destroy()
		})
	})

	describe('pass pipeline and notices', () => {
		it('emits notice determinations whose slots read the original subject', () => {
			const program = createProgram(noticeProgramDefinition)
			const result = program.execute(eligibleSubject)
			const notice = result.determinations.find((entry) => entry.effect === 'notice')
			expect(notice?.message).toEqual([
				'Program ',
				{ field: ['id'], actual: 'risk-eligible' },
				' executed for ',
				{ field: ['licensed'], actual: true },
			])
			program.destroy()
		})
	})

	describe('definition ownership', () => {
		it('leaves cloned Map contents mutable because the seal cannot reach internal slots', () => {
			const source = new Map([['before', 'owned']])
			const authority = createLogicalDefinition('map-authority', 'Map authority', [
				createRule(
					'map-value',
					[createAtom('candidate', 'equals', source)],
					createAtom('accepted', 'equals', true),
				),
			])
			const program = createProgram(
				buildProgramDefinition(
					'map-definition',
					'Map definition',
					standardQualification,
					undefined,
					{
						authority,
					},
				),
				{ validate: false },
			)
			const premise = program.definition.authority?.rules[0]?.premises[0]
			if (premise?.form !== 'atom') throw new Error('Expected the stored premise to be an atom')
			const value = premise.check.value
			if (!(value instanceof Map)) throw new Error('Expected the stored check value to be a Map')

			expect(value).not.toBe(source)
			value.set('after', 'mutable')
			// Object.freeze cannot reach a Map's internal entry slots, so the documented limit stays mutable.
			expect(value.get('after')).toBe('mutable')
			program.destroy()
		})

		it('contains an uncloneable function check value as DEFINITION with its cause', () => {
			const authority = createLogicalDefinition('function-authority', 'Function authority', [
				createRule(
					'function-value',
					[createAtom('candidate', 'equals', () => undefined)],
					createAtom('accepted', 'equals', true),
				),
			])
			const error = captureError(() =>
				createProgram(
					buildProgramDefinition(
						'function-definition',
						'Function definition',
						standardQualification,
						undefined,
						{ authority },
					),
				),
			)

			expect(error).toMatchObject({
				code: 'DEFINITION',
				cause: expect.objectContaining({ name: 'DataCloneError' }),
			})
		})

		it('contains an unfreezable typed-array check value as DEFINITION with its cause', () => {
			const authority = createLogicalDefinition('typed-array-authority', 'Typed array authority', [
				createRule(
					'typed-array-value',
					[createAtom('candidate', 'equals', new Uint8Array([1]))],
					createAtom('accepted', 'equals', true),
				),
			])
			const error = captureError(() =>
				createProgram(
					buildProgramDefinition(
						'typed-array-definition',
						'Typed array definition',
						standardQualification,
						undefined,
						{ authority },
					),
				),
			)

			expect(error).toMatchObject({
				code: 'DEFINITION',
				cause: expect.any(TypeError),
			})
		})

		it('keeps behavior unchanged after the caller mutates the source definition', () => {
			const factor = createStaticFactor('minimum', 100)
			const notice = buildNotice('original', 'Original notice')
			const definition = buildProgramDefinition(
				'owned',
				'Owned program',
				standardQualification,
				buildRatingDefinition('owned-rating', 'Owned rating', [
					buildLineDefinition(
						'owned-line',
						'Owned line',
						createQuantitativeDefinition('owned-rate', 'Owned rate', [
							createFactorGroup('owned-group', 'sum', [factor]),
						]),
					),
				]),
				{ notices: [notice] },
			)
			const program = createProgram(definition)

			Reflect.set(factor.source, 'value', 900)
			Reflect.set(notice, 'message', 'Changed notice')

			const result = program.execute(eligibleSubject)
			expect(result.rating?.total).toBe(100)
			expect(result.determinations[0]?.message).toEqual(['Original notice'])
			program.destroy()
		})

		it('freezes the stored plain-object graph', () => {
			const program = createProgram(noticeProgramDefinition)
			const notices = program.definition.notices
			const notice = notices?.[0]
			if (notices === undefined || notice === undefined) {
				throw new Error('Expected the stored definition to contain a notice')
			}

			expect(Object.isFrozen(program.definition)).toBe(true)
			expect(Object.isFrozen(notices)).toBe(true)
			expect(Object.isFrozen(notice)).toBe(true)
			expect(Reflect.set(notice, 'message', 'Changed notice')).toBe(false)
			expect(notice.message).toBe('Program {{id}} executed for {{licensed}}')
			program.destroy()
		})
	})

	describe('determinations and statuses', () => {
		it('covers ineligible, referral, conditional, unrated, and eligible statuses', () => {
			const program = createProgram(standardProgramDefinition)
			expect(program.execute(ineligibleSubject).status).toBe('ineligible')
			program.destroy()

			const referral = createProgram(referralProgramDefinition)
			expect(referral.execute(referralSubject).status).toBe('referral')
			referral.destroy()

			const conditional = createProgram(conditionalProgramDefinition)
			expect(conditional.execute(conditionalSubject).status).toBe('conditional')
			conditional.destroy()

			const scopedOut = createProgram(allLinesScopedOutProgramDefinition)
			const unrated = scopedOut.execute(frameSubject)
			expect(unrated.eligibility).toBe('eligible')
			expect(unrated.status).toBe('unrated')
			expect(unrated.rating).toBeUndefined()
			expect(unrated.success).toBe(true)
			scopedOut.destroy()

			const eligible = createProgram(standardProgramDefinition)
			expect(eligible.execute(eligibleSubject).status).toBe('eligible')
			eligible.destroy()
		})
	})

	describe('authority and totals', () => {
		it('runs authority last and omits disposition when a limit applies', () => {
			const program = createProgram(
				buildProgramDefinition(
					'authority-conditional',
					'Authority conditional',
					conditionalProgramDefinition.qualification,
					conditionalProgramDefinition.rating,
					{ authority: conditionalAuthority },
				),
			)
			const result = program.execute(conditionalSubject)
			expect(result.status).toBe('conditional')
			expect(result.rating?.total).toBe(100)
			expect(
				result.determinations.some((entry) => entry.effect === 'limit' && entry.state === 'met'),
			).toBe(true)
			expect(result.disposition).toBeUndefined()
			program.destroy()
		})

		it('derives a disposition when authority is clean', () => {
			const program = createProgram(buildAuthorityProgram(cleanAuthority))
			const result = program.execute(eligibleSubject)
			expect(result.disposition).toBe('approved')
			expect(result.determinations.filter((entry) => entry.effect === 'limit')).toHaveLength(0)
			program.destroy()
		})

		it('derives denied and submitted without rating terminal subjects', () => {
			const program = createProgram(buildAuthorityProgram(cleanAuthority))
			const denied = program.execute(ineligibleSubject)
			expect(denied.status).toBe('ineligible')
			expect(denied.rating).toBeUndefined()
			expect(denied.disposition).toBe('denied')

			const referralProgram = createProgram(
				buildProgramDefinition(
					referralProgramDefinition.id,
					referralProgramDefinition.name,
					referralProgramDefinition.qualification,
					referralProgramDefinition.rating,
					{ authority: cleanAuthority },
				),
			)
			const submitted = referralProgram.execute(referralSubject)
			expect(submitted.status).toBe('referral')
			expect(submitted.rating).toBeUndefined()
			expect(submitted.disposition).toBe('submitted')
			program.destroy()
			referralProgram.destroy()
		})

		it('runs authority for unrated outcomes but omits disposition', () => {
			const definition = buildProgramDefinition(
				allLinesScopedOutProgramDefinition.id,
				allLinesScopedOutProgramDefinition.name,
				allLinesScopedOutProgramDefinition.qualification,
				allLinesScopedOutProgramDefinition.rating,
				{ authority: unratedAuthority },
			)
			const program = createProgram(definition)
			const events = recordEvents(program)
			const result = program.execute(frameSubject)
			expect(result.status).toBe('unrated')
			expect(result.eligibility).toBe('eligible')
			expect(
				result.determinations.some((entry) => entry.effect === 'limit' && entry.state === 'met'),
			).toBe(true)
			expect(result.disposition).toBeUndefined()
			expect(events.names).toContain('determine')
			expect(events.names).not.toContain('decide')
			program.destroy()
		})

		it('approves scoped referral while global eligibility stays eligible', () => {
			const program = createProgram(scopedReferralProgramDefinition)
			const result = program.execute(coastalReferralSubject)
			expect(result.qualification.eligibility).toBe('eligible')
			expect(result.status).toBe('referral')
			expect(result.disposition).toBe('approved')
			program.destroy()
		})
	})

	describe('safety and determinism', () => {
		it('throws RESERVED with the offending key as context', () => {
			const program = createProgram(standardProgramDefinition)
			expect(captureError(() => program.execute({ id: 'x', aggregate: {} }))).toMatchObject({
				code: 'RESERVED',
				context: 'aggregate',
			})
			program.destroy()
		})

		it('throws MISMATCH for a non-record subject', () => {
			const program = createProgram(standardProgramDefinition)
			expect(
				captureError(() => {
					const subject: Subject = JSON.parse('"subject"')
					return program.execute(subject)
				}),
			).toMatchObject({ code: 'MISMATCH' })
			program.destroy()
		})

		it('throws MISSING at construction for an unknown line reference', () => {
			const gates = createLogicalDefinition('p', 'P', [
				createRule('r', [createAtom('id', 'equals', 'x')], createAtom('blocked', 'equals', true)),
			])
			const withPass = buildProgramDefinition(
				'missing',
				'Missing',
				createQualificationDefinition('q', 'Q', [gates], {
					rulings: [createRuling('r', 'p', 'r', 'restriction', { scope: 'ghost' })],
				}),
				standardRating,
			)
			expect(captureError(() => createProgram(withPass))).toMatchObject({
				code: 'MISSING',
				context: 'missing',
			})
		})

		it('throws DEFINITION for a malformed definition', () => {
			const definition = buildProgramDefinition('', '', standardQualification, standardRating)
			expect(captureError(() => createProgram(definition))).toMatchObject({ code: 'DEFINITION' })
		})

		it('refuses a class instance whose fields are a valid definition as DEFINITION', () => {
			class Carrier {
				readonly id = standardProgramDefinition.id
				readonly name = standardProgramDefinition.name
				readonly qualification = standardProgramDefinition.qualification
				readonly rating = standardProgramDefinition.rating
			}
			const error = captureError(() =>
				Reflect.apply(createProgram, undefined, [new Carrier(), undefined]),
			)
			expect(isProgramError(error)).toBe(true)
			expect(error).toMatchObject({
				code: 'DEFINITION',
				message: 'Program definition must be a record',
			})
		})

		it('refuses a prototype-carrying object whose own fields are a valid definition as DEFINITION', () => {
			const carrier: object = Object.create({})
			Object.assign(carrier, standardProgramDefinition)
			const error = captureError(() =>
				Reflect.apply(createProgram, undefined, [carrier, undefined]),
			)
			expect(isProgramError(error)).toBe(true)
			expect(error).toMatchObject({
				code: 'DEFINITION',
				message: 'Program definition must be a record',
			})
		})

		it.each([
			['Date', new Date(0)],
			['Array', []],
			['Map', new Map()],
			['RegExp', /definition/u],
		])('refuses a %s as DEFINITION', (_label, value) => {
			const error = captureError(() => Reflect.apply(createProgram, undefined, [value, undefined]))
			expect(isProgramError(error)).toBe(true)
			expect(error).toMatchObject({
				code: 'DEFINITION',
				message: 'Program definition must be a record',
			})
		})

		it('is deterministic and leaves the caller subject unmutated', () => {
			const program = createProgram(standardProgramDefinition)
			const subject = cloneSubject(eligibleSubject)
			const first = program.execute(subject)
			const second = program.execute(subject)
			expect(first).toEqual(second)
			expect(subject).toEqual(eligibleSubject)
			program.destroy()
		})

		it('never destroys injected qualifier, rater, or engine', () => {
			const engine = createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
			})
			const qualifier = createQualifier({ engine })
			const rater = createRater({ engine })
			const program = createProgram(standardProgramDefinition, { qualifier, rater, engine })
			program.destroy()
			expect(qualifier.qualify(eligibleSubject, standardQualification).success).toBe(true)
			expect(rater.rate(standardRating.lines, eligibleSubject).success).toBe(true)
			qualifier.destroy()
			rater.destroy()
			engine.destroy()
		})
	})

	describe('validation result', () => {
		it('returns a populated validation that reason accepts', () => {
			const definition = buildProgramDefinition(
				'invalid-populated',
				'Invalid populated',
				createQualificationDefinition('qualification', 'Qualification', [passThroughPass], {
					rulings: [createRuling('bad', 'pass-through', 'missing', 'restriction')],
				}),
				standardRating,
				{ authority: cleanAuthority },
			)
			const program = createProgram(definition, { validate: false })
			const result = program.validate()
			expect(result.valid).toBe(false)
			expect(result.errors.length).toBeGreaterThan(0)
			expect(result.warnings.length).toBeGreaterThan(0)
			expect(isReasonValidationResult(result)).toBe(true)
			program.destroy()
		})

		it('returns a validation that reason accepts and a result it refuses', () => {
			const program = createProgram(standardProgramDefinition)
			expect(isReasonValidationResult(program.validate())).toBe(true)
			expect(isReasonValidationResult(program.execute(eligibleSubject))).toBe(false)
			program.destroy()
		})
	})

	describe('empty collections', () => {
		it('refuses an authored rating with zero lines structurally', () => {
			const definition = buildProgramDefinition(
				'empty-lines',
				'Empty lines',
				passThroughQualification,
				buildRatingDefinition('empty-rating', 'Empty rating', []),
			)
			expect(isProgramDefinition(definition)).toBe(false)
			expect(captureError(() => createProgram(definition))).toMatchObject({ code: 'DEFINITION' })
		})

		it('rates a program with a pass-through pass and no rulings, notices, or authority', () => {
			const program = createProgram(emptyCollectionsProgramDefinition)
			const result = program.execute({ id: 'bare' })
			expect(result.eligibility).toBe('eligible')
			expect(result.status).toBe('eligible')
			expect(result.rating?.total).toBe(100)
			expect(result.determinations).toHaveLength(0)
			program.destroy()
		})
	})

	describe('conditions remain rateable', () => {
		it('rates every eligible line and reports conditional status', () => {
			const program = createProgram(conditionalProgramDefinition)
			const result = program.execute(conditionalSubject)
			expect(result.rating?.lines).toHaveLength(1)
			expect(result.status).toBe('conditional')
			program.destroy()
		})
	})

	describe('scoped selection', () => {
		it('omits the restricted line before rating', () => {
			const program = createProgram(scopedProgramDefinition)
			const result = program.execute(frameSubject)
			expect(result.rating?.lines.map((line) => line.id)).toEqual(['exWind'])
			expect(result.status).toBe('conditional')
			program.destroy()
		})
	})

	describe('batch aggregates', () => {
		it('computes sums, groups, tallies, gates, order, and zero batches without mutation', () => {
			const program = createProgram(batchAggregateProgramDefinition)
			const subjects = batchSubjects.map((subject) => cloneSubject(subject))
			const result = program.execute(subjects)
			expect(result.count).toBe(3)
			expect(result.sums.amount).toBe(60)
			expect(result.groups.map((group) => group.key)).toEqual(['east', 'west'])
			expect(result.tallies.eligible.count).toBe(2)
			expect(result.tallies.ineligible.count).toBe(1)
			expect(result.subjects.map((entry) => entry.status)).toEqual([
				'eligible',
				'ineligible',
				'eligible',
			])
			expect(subjects).toEqual(batchSubjects)
			program.destroy()

			const gated = createProgram(buildAggregateGateProgram(50))
			const gateResult = gated.execute(batchSubjects)
			expect(gateResult.determinations.filter((entry) => entry.effect === 'limit')).toHaveLength(1)
			gated.destroy()

			const empty = createProgram(batchAggregateProgramDefinition)
			const emptyResult = empty.execute([])
			expect(emptyResult.count).toBe(0)
			expect(emptyResult.tallies.eligible.count).toBe(0)
			expect(emptyResult.tallies.ineligible.count).toBe(0)
			empty.destroy()
		})
	})

	describe('event order', () => {
		it('emits single-subject events in contract order', () => {
			const definition = buildAuthorityProgram(cleanAuthority)
			const withNotice = createProgram(
				buildProgramDefinition(
					definition.id,
					definition.name,
					definition.qualification,
					definition.rating,
					{
						...(definition.authority === undefined ? {} : { authority: definition.authority }),
						notices: [buildNotice('audit', 'Audit {{id}}')],
					},
				),
			)
			const events = recordEvents(withNotice)
			withNotice.execute(eligibleSubject)
			const names = [...events.names]
			expect(names[0]).toBe('qualify')
			expect(names).toContain('rate')
			const rateIndex = names.indexOf('rate')
			const determineIndex = names.indexOf('determine')
			const decideIndex = names.indexOf('decide')
			const executeIndex = names.lastIndexOf('execute')
			expect(determineIndex).toBeGreaterThan(rateIndex)
			expect(decideIndex).toBeGreaterThan(determineIndex)
			expect(executeIndex).toBe(names.length - 1)
			withNotice.destroy()
		})

		it('emits batch per-subject events before aggregate determinations and aggregate', () => {
			const program = createProgram(buildAggregateGateProgram(50))
			const events = recordEvents(program)
			program.execute(batchSubjects)
			const names = [...events.names]
			const aggregateIndex = names.lastIndexOf('aggregate')
			expect(aggregateIndex).toBe(names.length - 1)

			const cursor = new ProgramEventCursor(names)
			batchSubjects.forEach(() => {
				expect(cursor.take()).toBe('qualify')
				if (cursor.value === 'rate') cursor.take()
				while (cursor.position < names.length && cursor.value === 'determine') cursor.take()
				expect(cursor.take()).toBe('execute')
			})
			while (cursor.position < aggregateIndex) {
				expect(cursor.take()).toBe('determine')
			}
			expect(cursor.value).toBe('aggregate')
			program.destroy()
		})
	})

	describe('lifecycle', () => {
		it('throws DESTROYED after destroy', () => {
			const program = createProgram(standardProgramDefinition)
			program.destroy()
			expect(captureError(() => program.execute(eligibleSubject))).toMatchObject({
				code: 'DESTROYED',
			})
			program.destroy()
		})

		it('keeps destroy idempotent', () => {
			const program = createProgram(standardProgramDefinition)
			program.destroy()
			expect(() => program.destroy()).not.toThrow()
		})
	})

	describe('aggregate-gate refusal propagation', () => {
		it('folds gate engine refusals into a failed AggregateResult while every subject succeeds', () => {
			const program = createProgram(brokenAggregateGateProgramDefinition, { validate: false })
			const result = program.execute(batchSubjects)
			expect(result.subjects.every((entry) => entry.success)).toBe(true)
			expect(result.success).toBe(false)
			expect(result.refusals).toEqual([
				{ cause: 'definition', path: ['aggregate'], rule: 'broken-aggregate-gates-rule' },
			])
			program.destroy()
		})
	})

	describe('authority refusal suppression', () => {
		it('suppresses the disposition and marks the result failed on a broken authority', () => {
			const program = createProgram(brokenAuthorityProgramDefinition, { validate: false })
			const result = program.execute({ id: 'broken-authority-subject' })
			expect(result.success).toBe(false)
			expect(result.disposition).toBeUndefined()
			expect(result.refusals).toEqual([
				{ cause: 'definition', path: ['authority'], rule: 'broken-authority-gates-rule' },
			])
			program.destroy()
		})
	})

	describe('failed-qualification disposition suppression', () => {
		it('fails closed to referral with no disposition even with a clean authority', () => {
			const program = createProgram(failedQualificationWithAuthorityProgramDefinition)
			const result = program.execute(eligibleSubject)
			expect(result.success).toBe(false)
			expect(result.eligibility).toBe('referral')
			expect(result.status).toBe('incomplete')
			expect(result.disposition).toBeUndefined()
			program.destroy()
		})
	})

	describe('eligibility-only programs', () => {
		it('resolves eligible with no rating and never calls the rater', () => {
			const program = createProgram(eligibilityOnlyProgramDefinition)
			const result = program.execute(eligibleSubject)
			expect(result.status).toBe('eligible')
			expect(result.rating).toBeUndefined()
			program.destroy()
		})

		it('derives approved with a clean authority', () => {
			const program = createProgram(eligibilityOnlyWithAuthorityProgramDefinition)
			const result = program.execute(eligibleSubject)
			expect(result.status).toBe('eligible')
			expect(result.disposition).toBe('approved')
			program.destroy()
		})

		it('resolves ineligible and denied', () => {
			const program = createProgram(eligibilityOnlyWithAuthorityProgramDefinition)
			const result = program.execute(ineligibleSubject)
			expect(result.status).toBe('ineligible')
			expect(result.disposition).toBe('denied')
			program.destroy()
		})

		it('resolves conditional (and still approves with a clean authority)', () => {
			const program = createProgram(eligibilityOnlyConditionalProgramDefinition)
			const result = program.execute(conditionalSubject)
			expect(result.status).toBe('conditional')
			program.destroy()

			const authorized = createProgram(
				buildProgramDefinition(
					eligibilityOnlyConditionalProgramDefinition.id,
					eligibilityOnlyConditionalProgramDefinition.name,
					eligibilityOnlyConditionalProgramDefinition.qualification,
					undefined,
					{ authority: cleanAuthority },
				),
			)
			const approved = authorized.execute(conditionalSubject)
			expect(approved.status).toBe('conditional')
			expect(approved.disposition).toBe('approved')
			authorized.destroy()
		})

		it('resolves referral and submitted', () => {
			const program = createProgram(
				buildProgramDefinition(
					eligibilityOnlyReferralProgramDefinition.id,
					eligibilityOnlyReferralProgramDefinition.name,
					eligibilityOnlyReferralProgramDefinition.qualification,
					undefined,
					{ authority: cleanAuthority },
				),
			)
			const result = program.execute(referralSubject)
			expect(result.status).toBe('referral')
			expect(result.disposition).toBe('submitted')
			program.destroy()
		})

		it('throws MISSING at construction for a notice scoped to a non-existent line', () => {
			expect(
				captureError(() => createProgram(buildEligibilityOnlyNoticeMissingScopeDefinition())),
			).toMatchObject({ code: 'MISSING' })
		})

		it('never resolves unrated in a batch and never fires rate', () => {
			const program = createProgram(eligibilityOnlyProgramDefinition)
			const events = recordEvents(program)
			const result = program.execute(eligibilityOnlyBatchSubjects)
			expect(result.tallies.unrated.count).toBe(0)
			expect(result.tallies.eligible.count).toBe(1)
			expect(result.tallies.ineligible.count).toBe(1)
			expect(events.names).not.toContain('rate')
			program.destroy()
		})

		it('contrasts with all rating lines scoped out, which still yields unrated', () => {
			const program = createProgram(allLinesScopedOutProgramDefinition)
			const result = program.execute(frameSubject)
			expect(result.status).toBe('unrated')
			program.destroy()
		})
	})

	describe('batch rejects before any work', () => {
		it('throws RESERVED before rating or recording any subject', () => {
			const rater = createRecordingRater()
			const program = createProgram(standardProgramDefinition, { rater })
			const events = recordEvents(program)
			expect(
				captureError(() => program.execute([eligibleSubject, { id: 'x', aggregate: {} }])),
			).toMatchObject({ code: 'RESERVED' })
			expect(rater.count).toBe(0)
			expect(events.names).toHaveLength(0)
			program.destroy()
			rater.destroy()
		})
	})

	describe('all lines scoped out', () => {
		it('resolves unrated with no rating and never calls the rater', () => {
			const rater = createRecordingRater()
			const program = createProgram(allLinesScopedOutProgramDefinition, { rater })
			const result = program.execute(frameSubject)
			expect(result.status).toBe('unrated')
			expect(result.rating).toBeUndefined()
			expect(rater.count).toBe(0)
			program.destroy()
			rater.destroy()
		})
	})

	describe('listener error isolation', () => {
		it('isolates a throwing qualify listener and still runs a sibling listener', () => {
			const errors = createRecorder<readonly [error: unknown, event: string]>()
			const sibling = createRecorder<readonly []>()
			const program = createProgram(standardProgramDefinition, { error: errors.handler })
			program.emitter.on('qualify', () => {
				throw new Error('listener boom')
			})
			program.emitter.on('qualify', sibling.handler)
			const result = program.execute(eligibleSubject)
			expect(result.status).toBe('eligible')
			expect(errors.count).toBe(1)
			expect(errors.calls[0]?.[1]).toBe('qualify')
			expect(sibling.count).toBe(1)
			program.destroy()
		})
	})

	describe('reentrancy', () => {
		it('completes execute even when an execute listener destroys the program', () => {
			const program = createProgram(standardProgramDefinition)
			const destroyed = createRecorder<readonly []>()
			program.emitter.on('destroy', destroyed.handler)
			program.emitter.on('execute', () => {
				program.destroy()
			})
			const result = program.execute(eligibleSubject)
			expect(result.status).toBe('eligible')
			expect(destroyed.count).toBe(1)
			expect(captureError(() => program.execute(eligibleSubject))).toMatchObject({
				code: 'DESTROYED',
			})
		})

		it('supports one re-entrant execute call from within an execute listener', () => {
			const program = createProgram(standardProgramDefinition)
			const reentry = new ProgramReentry(program, standardProgramDefinition.id, ineligibleSubject)
			const outer = program.execute(eligibleSubject)
			expect(outer.status).toBe('eligible')
			expect(reentry.result?.status).toBe('ineligible')
			program.destroy()
		})
	})

	describe('hostile subjects', () => {
		it('executes normally without polluting Object.prototype', () => {
			const hostile = buildHostileSubject()
			expect(Object.hasOwn(hostile, '__proto__')).toBe(true)
			expect(Object.hasOwn(hostile, 'constructor')).toBe(true)
			const program = createProgram(standardProgramDefinition)
			const result = program.execute(hostile)
			expect(result.status).toBe('eligible')
			const fresh: Record<string, unknown> = {}
			expect(fresh.polluted).toBeUndefined()
			expect(Object.getPrototypeOf({})).toBe(Object.prototype)
			program.destroy()
		})
	})

	describe('aggregate numeric edges', () => {
		it('treats NaN, Infinity, -Infinity, strings, and absent values as zero contribution', () => {
			const program = createProgram(
				buildProgramDefinition(
					'numeric-edges',
					'Numeric edges',
					createQualificationDefinition(
						'numeric-edges-qualification',
						'Numeric edges qualification',
						[passThroughPass],
					),
					undefined,
					{
						aggregate: {
							fields: ['amount'],
						},
					},
				),
			)
			const subjects: Subject[] = [
				{ id: 'a', amount: Number.NaN },
				{ id: 'b', amount: Number.POSITIVE_INFINITY },
				{ id: 'c', amount: Number.NEGATIVE_INFINITY },
				{ id: 'd', amount: 'not-a-number' },
				{ id: 'e' },
				{ id: 'f', amount: 10 },
			]
			const result = program.execute(subjects)
			expect(result.sums.amount).toBe(10)
			program.destroy()
		})

		it('sums a nested field path, keyed by its dot-joined name', () => {
			const program = createProgram(
				buildProgramDefinition(
					'nested-field',
					'Nested field',
					createQualificationDefinition(
						'nested-field-qualification',
						'Nested field qualification',
						[passThroughPass],
					),
					undefined,
					{ aggregate: { fields: [['premium', 'total']] } },
				),
			)
			const subjects: Subject[] = [
				{ id: 'a', premium: { total: 5 } },
				{ id: 'b', premium: { total: 7 } },
			]
			const result = program.execute(subjects)
			expect(result.sums['premium.total']).toBe(12)
			program.destroy()
		})
	})

	describe('group-key semantics', () => {
		it('collapses a missing field and an empty-string field into one group', () => {
			const program = createProgram(
				buildProgramDefinition(
					'group-semantics',
					'Group semantics',
					createQualificationDefinition(
						'group-semantics-qualification',
						'Group semantics qualification',
						[passThroughPass],
					),
					undefined,
					{ aggregate: { fields: ['amount'], partition: 'location' } },
				),
			)
			const subjects: Subject[] = [
				{ id: 'a', amount: 1 },
				{ id: 'b', amount: 2, location: '' },
			]
			const result = program.execute(subjects)
			expect(result.groups).toHaveLength(1)
			expect(result.groups[0]?.count).toBe(2)
			program.destroy()
		})

		it('collides numeric and string partition keys', () => {
			const program = createProgram(
				buildProgramDefinition(
					'group-collide',
					'Group collide',
					createQualificationDefinition(
						'group-collide-qualification',
						'Group collide qualification',
						[passThroughPass],
					),
					undefined,
					{ aggregate: { fields: ['amount'], partition: 'code' } },
				),
			)
			const subjects: Subject[] = [
				{ id: 'a', amount: 1, code: 1 },
				{ id: 'b', amount: 2, code: '1' },
			]
			const result = program.execute(subjects)
			expect(result.groups).toHaveLength(1)
			expect(result.groups[0]?.count).toBe(2)
			program.destroy()
		})
	})

	describe('batch scale and identity', () => {
		it('executes a ~250-subject batch with exact tallies and sums', () => {
			const program = createProgram(batchAggregateProgramDefinition)
			const subjects = buildLargeBatch(250)
			const result = program.execute(subjects)
			expect(result.count).toBe(250)
			const tallyCount = Object.values(result.tallies).reduce(
				(total, tally) => total + tally.count,
				0,
			)
			expect(tallyCount).toBe(250)
			const expectedTotal = subjects.reduce((total, subject) => {
				const amount = subject.amount
				return total + (typeof amount === 'number' ? amount : 0)
			}, 0)
			expect(result.sums.amount).toBe(expectedTotal)
			program.destroy()
		})

		it('carries two subjects sharing the same id as two distinct results', () => {
			const program = createProgram(batchAggregateProgramDefinition)
			const result = program.execute(sharedIdBatchSubjects)
			expect(result.subjects).toHaveLength(2)
			expect(result.subjects.every((entry) => entry.id === 'batch')).toBe(true)
			expect(result.count).toBe(2)
			program.destroy()
		})
	})

	describe('empty batch with gates', () => {
		it('still runs gates against a zero-count batch', () => {
			const gates = createLogicalDefinition('empty-batch-gates', 'Empty batch gates', [
				createRule(
					'empty-cap',
					[createAtom(['aggregate', 'count'], 'below', 1)],
					createAtom('limited', 'equals', true),
					{ description: 'Empty batch flagged' },
				),
			])
			const program = createProgram(
				buildProgramDefinition(
					'empty-batch',
					'Empty batch',
					createQualificationDefinition('empty-batch-qualification', 'Empty batch qualification', [
						passThroughPass,
					]),
					undefined,
					{ aggregate: { fields: ['amount'], gates } },
				),
			)
			const result = program.execute([])
			expect(result.success).toBe(true)
			expect(result.subjects).toHaveLength(0)
			expect(result.count).toBe(0)
			expect(result.determinations.filter((entry) => entry.effect === 'limit')).toHaveLength(1)
			program.destroy()
		})
	})

	describe('tallies shape', () => {
		it('always exposes tallies in STATUSES order', () => {
			const program = createProgram(batchAggregateProgramDefinition)
			const result = program.execute(batchSubjects)
			expect(Object.keys(result.tallies)).toEqual([...STATUSES])
			program.destroy()
		})
	})

	describe('readonly batch execute', () => {
		it('accepts a readonly Subject[] parameter', () => {
			const program = createProgram(standardProgramDefinition)
			const frozen: readonly Subject[] = Object.freeze([eligibleSubject, ineligibleSubject])
			const result = program.execute(frozen)
			expect(result.count).toBe(2)
			program.destroy()
		})
	})

	describe('construction-failure teardown', () => {
		it('fires destroy once and leaves the injected engine unused and usable', () => {
			const engine = createRecordingEngine()
			const destroyed = createRecorder<readonly []>()
			const definition = buildProgramDefinition('', '', standardQualification, standardRating)
			expect(
				captureError(() =>
					createProgram(definition, { engine, on: { destroy: destroyed.handler } }),
				),
			).toMatchObject({ code: 'DEFINITION' })
			expect(destroyed.count).toBe(1)
			expect(engine.destroyCount).toBe(0)
			const qualifier = createQualifier({ engine })
			expect(qualifier.qualify(eligibleSubject, standardQualification).success).toBe(true)
			qualifier.destroy()
			engine.destroy()
		})
	})

	describe('post-destroy accessors', () => {
		it('keeps the emitter reachable after destroy', () => {
			const program = createProgram(standardProgramDefinition)
			program.destroy()
			expect(() => program.emitter).not.toThrow()
		})
	})
})

describe('Program — the door', () => {
	const shape = objectShape({
		id: stringShape(),
		licensed: booleanShape(),
		note: optionalShape(stringShape(), { default: 'none' }),
	})
	const shaped = buildProgramDefinition(
		'shaped',
		'Shaped',
		standardProgramDefinition.qualification,
		standardProgramDefinition.rating,
		{ shape },
	)

	it('reads incomplete, referral, and no disposition while running nothing when the shape refuses the subject', () => {
		const engine = createRecordingEngine()
		const program = createProgram(shaped, { engine })
		const result = program.execute({ id: 'r' })
		expect(result.status).toBe('incomplete')
		expect(result.eligibility).toBe('referral')
		expect(result.disposition).toBeUndefined()
		expect(result.rating).toBeUndefined()
		expect(result.success).toBe(false)
		expect(result.faults).toEqual([{ reason: 'missing', path: ['licensed'], expected: 'boolean' }])
		expect(result.refusals).toEqual([])
		expect(engine.calls).toEqual([])
		program.destroy()
		engine.destroy()
	})

	it('forwards door repairs and defaults to engines and reports them', () => {
		const program = createProgram(shaped)
		const result = program.execute({ id: 'r', licensed: 'true' })
		expect(result.status).toBe('eligible')
		expect(result.repairs.map((fault) => fault.path)).toEqual([['licensed']])
		expect(result.defaulted).toEqual([['note']])
		program.destroy()
	})

	it('refuses an undeclared key and names it in its fault', () => {
		const program = createProgram(shaped)
		const result = program.execute({ id: 'r', licensed: true, licenced: true })
		expect(result.status).toBe('incomplete')
		expect(result.faults).toEqual([{ reason: 'extra', path: ['licenced'] }])
		program.destroy()
	})

	it('reads what the door admitted inside a notice', () => {
		const program = createProgram(
			buildProgramDefinition('n', 'N', standardProgramDefinition.qualification, undefined, {
				shape,
				notices: [buildNotice('note', 'Note: {{note}}')],
			}),
		)
		const result = program.execute({ id: 'r', licensed: true })
		expect(result.determinations[0]?.message).toEqual([
			'Note: ',
			{ field: ['note'], actual: 'none' },
		])
		program.destroy()
	})
})

describe('Program — missing information reads incomplete', () => {
	const gate = createQualificationDefinition(
		'q',
		'Q',
		[
			createLogicalDefinition('gates', 'Gates', [
				createRule('old', [createAtom('age', 'from', 18)], createAtom('old', 'equals', true)),
			]),
		],
		{ rulings: [createRuling('young', 'gates', 'old', 'restriction')] },
	)
	const authority = createLogicalDefinition('authority', 'Authority', [
		createRule(
			'high',
			[createAtom(['outcome', 'status'], 'equals', 'eligible')],
			createAtom('reviewed', 'equals', true),
		),
	])

	it('leaves no disposition and asks for the input when a rule cannot read it', () => {
		const program = createProgram(buildProgramDefinition('p', 'P', gate, undefined, { authority }))
		const result = program.execute({ id: 'r' })
		expect(result.status).toBe('incomplete')
		expect(result.eligibility).toBe('referral')
		expect(result.disposition).toBeUndefined()
		expect(result.success).toBe(false)
		expect(result.faults.map((fault) => fault.path)).toEqual(['age'])
		program.destroy()
	})

	it('skips authority evaluation on an incomplete outcome', () => {
		const engine = createRecordingEngine()
		const program = createProgram(
			buildProgramDefinition('p', 'P', gate, undefined, { authority }),
			{ engine },
		)
		program.execute({ id: 'r' })
		expect(engine.calls.map((call) => call.definition.id)).not.toContain('authority')
		program.destroy()
		engine.destroy()
	})

	it('lets a later restriction outrank what could not be read', () => {
		const ruled = createQualificationDefinition(
			'q',
			'Q',
			[
				createLogicalDefinition('gates', 'Gates', [
					createRule('old', [createAtom('age', 'from', 18)], createAtom('old', 'equals', true)),
				]),
				createLogicalDefinition('bans', 'Bans', [
					createRule(
						'banned',
						[createAtom('banned', 'equals', true)],
						createAtom('barred', 'equals', true),
					),
				]),
			],
			{ rulings: [createRuling('barred', 'bans', 'banned', 'restriction')] },
		)
		const program = createProgram(buildProgramDefinition('p', 'P', ruled))
		const result = program.execute({ id: 'r', banned: true })
		expect(result.status).toBe('ineligible')
		expect(result.eligibility).toBe('ineligible')
		program.destroy()
	})

	it('reads incomplete with eligibility referral when a rating line cannot read an input', () => {
		const rating = buildRatingDefinition('r', 'R', [
			buildLineDefinition(
				'line',
				'Line',
				createQuantitativeDefinition('line', 'Line', [
					createFactorGroup('g', 'sum', [createFieldFactor('f', 'seats')]),
				]),
			),
		])
		const program = createProgram(
			buildProgramDefinition('p', 'P', passThroughQualification, rating),
		)
		const result = program.execute({ id: 'r' })
		expect(result.status).toBe('incomplete')
		expect(result.eligibility).toBe('referral')
		expect(result.qualification.eligibility).toBe('eligible')
		expect(result.faults.map((fault) => fault.path)).toEqual(['seats'])
		program.destroy()
	})

	it('fails with no input fault when an authority cannot read its outcome', () => {
		const reads = createLogicalDefinition('authority', 'Authority', [
			createRule(
				'high',
				[createAtom(['outcome', 'total'], 'above', 100)],
				createAtom('reviewed', 'equals', true),
			),
		])
		const program = createProgram(
			buildProgramDefinition(
				'p',
				'P',
				createQualificationDefinition('q', 'Q', [
					createLogicalDefinition('gates', 'Gates', [
						createRule('ok', [createAtom('id', 'equals', 'r')], createAtom('ok', 'equals', true)),
					]),
				]),
				undefined,
				{ authority: reads },
			),
		)
		const result = program.execute({ id: 'r' })
		expect(result.success).toBe(false)
		expect(result.disposition).toBeUndefined()
		expect(result.faults).toEqual([])
		expect(result.status).toBe('eligible')
		expect(result.refusals).toEqual([
			{
				cause: 'unread',
				path: ['authority'],
				rule: 'high',
				field: ['outcome', 'total'],
				operator: 'above',
			},
		])
		program.destroy()
	})

	it('fails rather than deciding when a derived value cannot be read', () => {
		const typed = createQualificationDefinition('q', 'Q', [
			createLogicalDefinition('gates', 'Gates', [
				createRule(
					'seed',
					[createAtom('seed', 'equals', true)],
					createAtom('score', 'equals', '30'),
				),
				createRule('ok', [createAtom('score', 'above', 18)], createAtom('ok', 'equals', true)),
				createRule(
					'done',
					[createAtom('seed', 'equals', true)],
					createAtom('done', 'equals', true),
				),
			]),
		])
		const program = createProgram(buildProgramDefinition('p', 'P', typed, undefined, { authority }))
		const result = program.execute({ id: 'r', seed: true })
		expect(result.success).toBe(false)
		expect(result.disposition).toBeUndefined()
		program.destroy()
	})
})

describe('Program — a batch and its door', () => {
	const shape = objectShape({ id: stringShape(), amount: numberShape(), region: stringShape() })
	const qualification = createQualificationDefinition('q', 'Q', [
		createLogicalDefinition('gates', 'Gates', [
			createRule(
				'big',
				[createAtom(['aggregate', 'count'], 'above', 0)],
				createAtom('big', 'equals', true),
			),
		]),
	])
	const gates = createLogicalDefinition('batch-gates', 'Batch gates', [
		createRule(
			'over',
			[createAtom(['aggregate', 'sums', 'amount'], 'above', 5)],
			createAtom('over', 'equals', true),
		),
	])
	const definition = buildProgramDefinition('b', 'B', qualification, undefined, {
		shape,
		aggregate: buildAggregateDefinition(['amount'], { partition: 'region', gates }),
	})

	it('reads each subject at the door before anything is summed', () => {
		const program = createProgram(definition)
		const result = program.execute([
			{ id: 'a', amount: '3', region: 'n' },
			{ id: 'b', amount: 4, region: 'n' },
		])
		expect(result.sums).toEqual({ amount: 7 })
		expect(result.groups[0]?.sums).toEqual({ amount: 7 })
		expect(result.success).toBe(true)
		expect(result.repairs.map((fault) => fault.path)).toEqual([['amount']])
		expect(result.determinations.map((entry) => entry.id)).toEqual(['over'])
		program.destroy()
	})

	it('withholds aggregate sums and skips gates while one subject is refused', () => {
		const engine = createRecordingEngine()
		const program = createProgram(definition, { engine })
		const result = program.execute([
			{ id: 'a', amount: 3, region: 'n' },
			{ id: 'b', region: 'n' },
		])
		expect(result.success).toBe(false)
		expect(result.subjects.map((entry) => entry.status)).toEqual(['referral', 'incomplete'])
		expect(result.tallies.incomplete.count).toBe(1)
		expect(result.sums).toEqual({ amount: 3 })
		expect(result.determinations).toEqual([])
		expect(result.faults).toEqual([{ reason: 'missing', path: ['amount'], expected: 'number' }])
		expect(engine.calls.map((call) => call.definition.id)).not.toContain('batch-gates')
		program.destroy()
		engine.destroy()
	})

	it('runs nothing for a subject the door refused, and reads no notice from it', () => {
		const engine = createRecordingEngine()
		const program = createProgram(
			buildProgramDefinition('n', 'N', standardProgramDefinition.qualification, undefined, {
				shape: objectShape({ id: stringShape(), licensed: booleanShape() }),
				notices: [buildNotice('note', 'Note: {{id}}')],
			}),
			{ engine },
		)
		const events = recordEvents(program)
		const result = program.execute({ id: 'secret', licensed: true, stray: 1 })
		expect(result.status).toBe('incomplete')
		expect(result.eligibility).toBe('referral')
		expect(result.success).toBe(false)
		expect(result.determinations).toEqual([])
		expect(result.faults).toEqual([{ reason: 'extra', path: ['stray'] }])
		expect(events.names).toEqual(['qualify', 'execute'])
		expect(engine.calls).toEqual([])
		program.destroy()
		engine.destroy()
	})

	it('treats an unreadable aggregate projection as an unread refusal rather than an input fault', () => {
		const program = createProgram(buildProgramDefinition('b', 'B', qualification))
		const result = program.execute({ id: 'a' })
		expect(result.status).toBe('referral')
		expect(result.success).toBe(false)
		expect(result.faults).toEqual([])
		program.destroy()
	})
})

describe('Program — what validate refuses', () => {
	it('refuses shape fields reserved for program projections', () => {
		for (const key of ['outcome', 'aggregate']) {
			const program = createProgram(
				buildProgramDefinition('p', 'P', passThroughQualification, undefined, {
					shape: objectShape({ [key]: numberShape() }),
				}),
				{ validate: false },
			)
			expect(program.validate().errors).toContain(`Shape declares the reserved key '${key}'`)
			program.destroy()
		}
	})

	it('refuses shape fields that a qualification rule concludes', () => {
		const program = createProgram(
			buildProgramDefinition(
				'p',
				'P',
				createQualificationDefinition('q', 'Q', [
					createLogicalDefinition('g', 'G', [
						createRule('r', [createAtom('amount', 'above', 0)], createAtom('ok', 'equals', true)),
					]),
				]),
				undefined,
				{ shape: objectShape({ amount: numberShape(), ok: booleanShape() }) },
			),
			{ validate: false },
		)
		expect(program.validate().errors).toContain('Shape declares conclusion "ok"')
		program.destroy()
	})

	it('refuses ruling tokens absent from the program shape', () => {
		const program = createProgram(
			buildProgramDefinition(
				'p',
				'P',
				createQualificationDefinition(
					'q',
					'Q',
					[
						createLogicalDefinition('g', 'G', [
							createRule('r', [createAtom('amount', 'above', 0)], createAtom('ok', 'equals', true)),
						]),
					],
					{
						rulings: [
							createRuling('r', 'g', 'r', 'referral', {
								message: 'Need {{ghost}} and {{amount}}.',
							}),
						],
					},
				),
				undefined,
				{ shape: objectShape({ amount: numberShape() }) },
			),
			{ validate: false },
		)
		expect(program.validate().errors).toEqual([
			'Ruling \'r\' message reads "ghost", and the shape does not declare it',
		])
		program.destroy()
	})

	it('refuses authority reads outside its computed projection', () => {
		for (const field of [['outcome', 'ghost'], ['licensed'], ['outcome', 'status', 'ghost']]) {
			const authority = createLogicalDefinition('a', 'A', [
				createRule('r', [createAtom(field, 'equals', true)], createAtom('limited', 'equals', true)),
			])
			const definition = buildAuthorityProgram(authority)
			const program = createProgram(definition, { validate: false })
			expect(program.validate().errors).toContain(
				`Authority reads "${field.join('.')}", which its outcome projection does not declare`,
			)
			expect(() => createProgram(definition, { validate: true })).toThrow(/Authority reads/)
			program.destroy()
		}
	})

	it('keeps subject values out of authority outcome reads with validation on and off', () => {
		for (const validate of [true, false]) {
			const program = createProgram(
				buildAuthorityProgram(
					createLogicalDefinition('a', 'A', [
						createRule(
							'r',
							[createAtom(['outcome', 'total'], 'above', 1000000)],
							createAtom('limited', 'equals', true),
						),
					]),
				),
				{ validate },
			)
			const result = program.execute({
				...eligibleSubject,
				total: 2000000,
				'outcome.total': 2000000,
			})
			expect(result.success).toBe(true)
			expect(result.rating?.total).toBeLessThan(1000000)
			expect(result.disposition).toBe('approved')
			expect(result.determinations.filter((entry) => entry.effect === 'limit')).toEqual([])
			expect(() => program.execute({ ...eligibleSubject, outcome: { total: 2000000 } })).toThrow(
				/reserved/,
			)
			program.destroy()
		}
	})
	const shape = objectShape({ id: stringShape(), amount: numberShape() })

	it('refuses a qualification with no passes structurally regardless of rating or authority', () => {
		const authority = createLogicalDefinition('a', 'A', [
			createRule(
				'r',
				[createAtom(['outcome', 'status'], 'equals', 'eligible')],
				createAtom('o', 'equals', true),
			),
		])
		const empty = createQualificationDefinition('q', 'Q', [])
		const withAuth = buildProgramDefinition('p', 'P', empty, undefined, { authority })
		const withRating = buildProgramDefinition('p', 'P', empty, standardProgramDefinition.rating)
		for (const invalid of [withAuth, withRating]) {
			expect(isProgramDefinition(invalid)).toBe(false)
			const program = createProgram(invalid, { validate: false })
			expect(program.validate().errors).toEqual(['Program definition has an invalid shape'])
			program.destroy()
		}
		const validAuth = createProgram(
			buildProgramDefinition('p', 'P', passThroughQualification, undefined, { authority }),
			{ validate: false },
		)
		expect(validAuth.validate().valid).toBe(true)
		validAuth.destroy()
		const validRated = createProgram(
			buildProgramDefinition('p', 'P', passThroughQualification, standardProgramDefinition.rating),
			{ validate: false },
		)
		expect(validRated.validate().valid).toBe(true)
		validRated.destroy()
	})

	it.each<[string, ContractShape, string]>([
		[
			'absent',
			objectShape({ amount: optionalShape(numberShape()) }),
			'Aggregate field "amount" may be absent',
		],
		[
			'null',
			objectShape({ amount: nullableShape(numberShape()) }),
			'Aggregate field "amount" may be null',
		],
		[
			'null by a union',
			objectShape({ amount: unionShape(numberShape(), nullShape()) }),
			'Aggregate field "amount" may be null',
		],
		[
			'not declared',
			objectShape({}, { additionalProperties: true }),
			'Aggregate field "amount" may be absent',
		],
	])('refuses an aggregate field that may be %s', (_name, shaped, message) => {
		const program = createProgram(
			buildProgramDefinition('p', 'P', passThroughQualification, undefined, {
				shape: shaped,
				aggregate: buildAggregateDefinition(['amount']),
			}),
			{ validate: false },
		)
		expect(program.validate().errors).toContain(message)
		program.destroy()
	})

	it('takes an aggregate field with a default, and refuses a partition that may be absent', () => {
		const program = createProgram(
			buildProgramDefinition('p', 'P', passThroughQualification, undefined, {
				shape: objectShape({
					amount: optionalShape(numberShape(), { default: 0 }),
					region: optionalShape(stringShape()),
				}),
				aggregate: buildAggregateDefinition(['amount'], { partition: 'region' }),
			}),
			{ validate: false },
		)
		expect(program.validate().errors).toEqual(['Aggregate field "region" may be absent'])
		program.destroy()
	})

	it('refuses a shape on a qualification, a rating, or a line, because a program is the root', () => {
		const line = buildLineDefinition(
			'line',
			'Line',
			createQuantitativeDefinition(
				'line',
				'Line',
				[createFactorGroup('g', 'sum', [createStaticFactor('s', 1)])],
				{ shape },
			),
		)
		const program = createProgram(
			buildProgramDefinition(
				'p',
				'P',
				createQualificationDefinition('q', 'Q', [passThroughPass], { shape }),
				buildRatingDefinition('r', 'R', [line], { shape }),
			),
			{ validate: false },
		)
		const { errors } = program.validate()
		expect(errors).toContain(
			'Qualification may not carry a shape: a program reads its subject once, at its own door',
		)
		expect(errors).toContain(
			'Rating may not carry a shape: a program reads its subject once, at its own door',
		)
		expect(errors).toContain(
			'Line "line" may not carry a shape: a program reads its subject once, at its own door',
		)
		program.destroy()
	})

	it('reads what passes, lines, and notices read against the shape', () => {
		const pass = createLogicalDefinition('gates', 'Gates', [
			createRule('r', [createAtom('agee', 'above', 1)], createAtom('ok', 'equals', true)),
		])
		const line = buildLineDefinition(
			'line',
			'Line',
			createQuantitativeDefinition('line', 'Line', [
				createFactorGroup('g', 'sum', [createFieldFactor('f', 'seatz')]),
			]),
		)
		const program = createProgram(
			buildProgramDefinition(
				'p',
				'P',
				createQualificationDefinition('q', 'Q', [pass]),
				buildRatingDefinition('r', 'R', [line]),
				{ shape, notices: [buildNotice('n', 'Hello {{nam}}')] },
			),
			{ validate: false },
		)
		const { errors } = program.validate()
		expect(errors).toContain('Field "agee" is read, and the shape does not declare it')
		expect(errors).toContain('Field "seatz" is read, and the shape does not declare it')
		expect(errors).toContain('Notice "n" reads "nam", and the shape does not declare it')
		program.destroy()
	})

	it('refuses a shape that cannot stand', () => {
		const program = createProgram(
			buildProgramDefinition('p', 'P', passThroughQualification, undefined, {
				shape: objectShape({ code: stringShape({ pattern: /x/ }) }),
			}),
			{ validate: false },
		)
		expect(program.validate().valid).toBe(false)
		program.destroy()
	})
})

describe('Program — what a borrowed part says', () => {
	const eligible = buildQualificationAnswer(standardQualification)
	const license: ReasonRefusal = {
		cause: 'malformed',
		path: ['qualification', 'gates'],
		rule: 'licensed',
	}
	const authored = buildProgramDefinition(
		'p',
		'P',
		standardProgramDefinition.qualification,
		undefined,
		{ authority: cleanAuthority },
	)

	it('reads incomplete and decides nothing when the door refuses with no fault', () => {
		const shape: ContractShape = {
			category: 'object',
			properties: {
				n: { category: 'optional', inner: { category: 'number', min: 0 }, default: -1 },
			},
		}
		const program = createProgram(
			buildProgramDefinition('p', 'P', standardProgramDefinition.qualification, undefined, {
				shape,
				authority: cleanAuthority,
			}),
			{ validate: false },
		)
		const result = program.execute({ n: 1 })
		expect(result.status).toBe('incomplete')
		expect(result.eligibility).toBe('referral')
		expect(result.disposition).toBeUndefined()
		expect(result.success).toBe(false)
		expect(result.faults).toEqual([])
		expect(result.refusals).toHaveLength(1)
		expect(result.refusals[0]?.cause).toBe('thrown')
		expect(result.refusals[0]?.path).toEqual(['qualification'])
		expect(result.qualification.refusals[0]?.path).toBeUndefined()
		program.destroy()
	})

	it('suppresses disposition on an input fault regardless of borrowed qualifier success', () => {
		const fault = { reason: 'missing', path: 'age', expected: 'number' } as const
		const qualifier = createFixedQualifier({
			...eligible,
			eligibility: 'ineligible',
			faults: [fault],
		})
		const program = createProgram(authored, { qualifier, validate: false })
		const result = program.execute({ id: 'a' })
		expect(result.status).toBe('ineligible')
		expect(result.disposition).toBeUndefined()
		expect(result.success).toBe(false)
		expect(result.faults).toEqual([fault])
		expect(result.qualification.success).toBe(false)
		expect(result.qualification.refusals).toEqual([{ cause: 'malformed' }])
		expect(result.refusals).toEqual([{ cause: 'malformed', path: ['qualification'] }])
		program.destroy()
		qualifier.destroy()
	})

	const never = { id: 'never', state: 'unmet', premises: ['unmet'], checks: [] } as const
	const path = ['authority']
	const silent = { cause: 'silent', path } as const
	const malformed = { cause: 'malformed', path } as const

	it.each([
		['failed and named nothing', unreadLogicalResult, [silent]],
		[
			'calls itself successful, and omits its rule',
			{ ...unreadLogicalResult, success: true },
			[{ ...malformed, rule: 'never' }],
		],
		[
			'calls itself successful beside an unread rule',
			buildLogicalAnswer(cleanAuthority, { rules: [{ ...never, state: 'unread' }] }),
			[{ ...malformed, rule: 'never' }],
		],
		[
			'calls itself successful, concluding nothing read',
			buildLogicalAnswer(cleanAuthority, { conclusion: 'unread' }),
			[malformed],
		],
		[
			'calls itself successful beside a refusal',
			buildLogicalAnswer(cleanAuthority, { refusals: [{ cause: 'depth', depth: 10 }] }),
			[{ cause: 'depth', depth: 10, path }, malformed],
		],
		[
			'calls itself successful beside a fault',
			buildLogicalAnswer(cleanAuthority, {
				faults: [{ reason: 'missing', path: ['outcome', 'total'], expected: 'number' }],
			}),
			[malformed, { cause: 'unread', path, field: ['outcome', 'total'] }],
		],
		[
			'meets a rule its definition does not hold',
			buildLogicalAnswer(cleanAuthority, {
				conclusion: 'met',
				rules: [never, { ...never, id: 'ghost', state: 'met' }],
			}),
			[{ ...malformed, rule: 'ghost' }],
		],
	])('approves nothing when an authority %s', (_name, resolved, refusals) => {
		const qualifier = createFixedQualifier(eligible)
		const engine = createFixedEngine(resolved)
		const program = createProgram(authored, { qualifier, engine, validate: false })
		const result = program.execute({ id: 'a' })
		expect(result.disposition).toBeUndefined()
		expect(result.success).toBe(false)
		expect(result.refusals).toEqual(refusals)
		expect(result.determinations).toEqual([])
		program.destroy()
		engine.destroy()
		qualifier.destroy()
	})

	it('names a silent authority beside a qualification refusal', () => {
		const qualifier = createFixedQualifier(
			buildQualificationResult({
				eligibility: 'referral',
				success: false,
				refusals: [{ cause: 'depth', path: ['gates'], depth: 10 }],
			}),
		)
		const engine = createFixedEngine(unreadLogicalResult)
		const program = createProgram(authored, { qualifier, engine, validate: false })
		expect(program.execute({ id: 'a' }).refusals).toEqual([
			{ cause: 'depth', path: ['qualification', 'gates'], depth: 10 },
			silent,
		])
		program.destroy()
		engine.destroy()
		qualifier.destroy()
	})

	it.each<[string, QualificationResult, readonly unknown[]]>([
		[
			'a refusal',
			{ ...eligible, refusals: [{ cause: 'depth' }] },
			[
				{ cause: 'depth', path: ['qualification'] },
				{ cause: 'malformed', path: ['qualification'] },
			],
		],
		[
			'an unread finding',
			{ ...eligible, findings: eligible.findings.map((entry) => ({ ...entry, state: 'unread' })) },
			[license],
		],
		['no finding for its ruling', { ...eligible, findings: [] }, [license]],
		[
			'a derivation that refused',
			{
				...eligible,
				derivations: [
					{
						id: 'cap',
						value: 1,
						success: false,
						trace: [],
						refusals: [{ cause: 'value' }],
						faults: [],
					},
				],
			},
			[{ cause: 'malformed', path: ['qualification', 'cap'] }],
		],
	])('fails closed when a borrowed qualifier succeeds beside %s', (_name, resolved, refusals) => {
		const rater = createRecordingRater()
		const qualifier = createFixedQualifier(resolved)
		const program = createProgram(
			buildProgramDefinition('p', 'P', standardQualification, standardRating, {
				authority: cleanAuthority,
			}),
			{ qualifier, rater, validate: false },
		)
		const result = requireVerdict(program.execute({ id: 'a' }))
		expect(result.success).toBe(false)
		expect(result.refusals).toEqual(refusals)
		expect(result.qualification.success).toBe(false)
		expect(result.eligibility).toBe('referral')
		expect(result.disposition).toBeUndefined()
		expect(rater.count).toBe(0)
		program.destroy()
		qualifier.destroy()
		rater.destroy()
	})

	const rated = buildLineAnswer(baseLine)

	it.each<[string, RatingResult, readonly unknown[]]>([
		[
			'a refusal',
			buildRatingResult({ lines: [rated], total: 1, refusals: [{ cause: 'value' }] }),
			[
				{ cause: 'value', path: ['rating'] },
				{ cause: 'malformed', path: ['rating'] },
			],
		],
		[
			'a line that failed',
			buildRatingResult({ lines: [buildLineAnswer(baseLine, { success: false })], total: 1 }),
			[{ cause: 'silent', path: ['rating', 'base'] }],
		],
		[
			'a worksheet that omits a group',
			buildRatingResult({ lines: [buildLineAnswer(baseLine, { groups: [] })], total: 1 }),
			[{ cause: 'malformed', path: ['rating', 'base'], group: 'amount' }],
		],
		[
			'a total that is not finite',
			buildRatingResult({ lines: [rated], total: Number.POSITIVE_INFINITY }),
			[{ cause: 'malformed', path: ['rating'], actual: Number.POSITIVE_INFINITY }],
		],
		[
			'no answer for its line',
			buildRatingResult({ total: 1 }),
			[{ cause: 'malformed', path: ['rating', 'base'] }],
		],
		[
			'a line it was not asked for',
			buildRatingResult({ lines: [rated, { ...rated, id: 'ghost' }], total: 2 }),
			[{ cause: 'malformed', path: ['rating', 'ghost'] }],
		],
	])('fails closed when a borrowed rater succeeds beside %s', (_name, resolved, refusals) => {
		const rater = createFixedRater(resolved)
		const program = createProgram(buildAuthorityProgram(cleanAuthority), { rater, validate: false })
		const result = requireVerdict(program.execute(eligibleSubject))
		expect(result.success).toBe(false)
		expect(result.refusals).toEqual(refusals)
		expect(result.rating?.success).toBe(false)
		expect(result.rating?.total).toBeUndefined()
		expect(result.status).toBe('unrated')
		expect(result.disposition).toBeUndefined()
		program.destroy()
		rater.destroy()
	})

	it('marks a borrowed qualifier or rater failure naming nothing as silent', () => {
		const qualifier = createFixedQualifier({ ...eligible, success: false })
		const unqualified = createProgram(authored, { qualifier, validate: false })
		const refused = requireVerdict(unqualified.execute({ id: 'a' }))
		expect(refused.refusals).toEqual([{ cause: 'silent', path: ['qualification'] }])
		expect(refused.qualification.refusals).toEqual([{ cause: 'silent' }])
		expect(refused.status).toBe('referral')
		unqualified.destroy()
		qualifier.destroy()
		const rater = createFixedRater(buildRatingResult({ success: false }))
		const unrated = createProgram(standardProgramDefinition, { rater, validate: false })
		const result = requireVerdict(unrated.execute(eligibleSubject))
		expect(result.refusals).toEqual([{ cause: 'silent', path: ['rating'] }])
		expect(result.rating?.refusals).toEqual([{ cause: 'silent' }])
		unrated.destroy()
		rater.destroy()
	})

	it.each<[string, keyof QualificationResult, unknown]>([
		['success that turns false', 'success', false],
		['refusals that arrive late', 'refusals', [{ cause: 'depth' }]],
		['faults that arrive late', 'faults', [{ reason: 'extra', path: 'x' }]],
		['findings that leave', 'findings', []],
	])('reads a borrowed qualifier once: %s changes nothing', (_name, member, later) => {
		const qualifier = createFixedQualifier(createShiftingAnswer(eligible, member, later))
		const events = createRecorder<readonly [result: QualificationResult]>()
		const program = createProgram(authored, {
			qualifier,
			validate: false,
			on: { qualify: events.handler },
		})
		const result = requireVerdict(program.execute({ id: 'a' }))
		expect(result.qualification).toEqual(eligible)
		expect(events.calls).toEqual([[result.qualification]])
		expect(result.disposition).toBe('approved')
		program.destroy()
		qualifier.destroy()
	})

	it('reads a borrowed qualifier whose success turns true as the failure it first gave', () => {
		const failed = { ...eligible, success: false }
		const qualifier = createFixedQualifier(createShiftingAnswer(failed, 'success', true))
		const program = createProgram(authored, { qualifier, validate: false })
		const result = requireVerdict(program.execute({ id: 'a' }))
		expect(result.refusals).toEqual([{ cause: 'silent', path: ['qualification'] }])
		expect(result.disposition).toBeUndefined()
		program.destroy()
		qualifier.destroy()
	})

	it.each<[string, keyof RatingResult, unknown]>([
		['success that turns false', 'success', false],
		['refusals that arrive late', 'refusals', [{ cause: 'value' }]],
		['lines that leave', 'lines', []],
		['a total that turns', 'total', Number.NaN],
	])('reads a borrowed rater once: %s changes nothing', (_name, member, later) => {
		const answer = buildRatingResult({ lines: [rated], total: 1 })
		const rater = createFixedRater(createShiftingAnswer(answer, member, later))
		const program = createProgram(standardProgramDefinition, { rater, validate: false })
		const result = requireVerdict(program.execute(eligibleSubject))
		expect(result.rating).toEqual(answer)
		expect(result.status).toBe('eligible')
		program.destroy()
		rater.destroy()
	})

	it.each<[string, keyof LogicalResult, unknown]>([
		['success that turns false', 'success', false],
		['refusals that arrive late', 'refusals', [{ cause: 'depth' }]],
		['rules that leave', 'rules', []],
		['a conclusion that turns', 'conclusion', 'unread'],
	])('reads a borrowed authority once: %s changes nothing', (_name, member, later) => {
		const answer = createShiftingAnswer(buildLogicalAnswer(cleanAuthority), member, later)
		const qualifier = createFixedQualifier(eligible)
		const engine = createFixedEngine(answer)
		const program = createProgram(authored, { qualifier, engine, validate: false })
		const result = requireVerdict(program.execute({ id: 'a' }))
		expect(result.refusals).toEqual([])
		expect(result.disposition).toBe('approved')
		program.destroy()
		engine.destroy()
		qualifier.destroy()
	})

	describe('an id an answer lists twice is malformed, whatever the entries hold', () => {
		const spare = createQuantitativeDefinition('cap', 'Cap', [
			createFactorGroup('limit', 'sum', [createStaticFactor('base', 1)]),
		])
		const capped = createQualificationDefinition(
			'capped',
			'Capped',
			[spare, ...standardQualification.passes],
			{ rulings: [createRuling('license', 'gates', 'licensed', 'restriction')] },
		)
		const answer = buildQualificationAnswer(capped)

		it.each<[string, QualificationResult, ReasonRefusal]>([
			[
				'a finding, identical',
				{ ...answer, findings: [...answer.findings, ...answer.findings] },
				license,
			],
			[
				'a finding, contradicting',
				{
					...answer,
					findings: [
						...answer.findings,
						...answer.findings.map((entry) => ({ ...entry, state: 'met' as const })),
					],
				},
				license,
			],
			[
				'a derivation, identical',
				{ ...answer, derivations: [...answer.derivations, ...answer.derivations] },
				{ cause: 'malformed', path: ['qualification', 'cap'] },
			],
			[
				'a derivation, contradicting',
				{
					...answer,
					derivations: [
						...answer.derivations,
						...answer.derivations.map((entry) => ({ ...entry, value: 9 })),
					],
				},
				{ cause: 'malformed', path: ['qualification', 'cap'] },
			],
		])('rejects duplicate qualification %s', (_name, resolved, refusal) => {
			const qualifier = createFixedQualifier(resolved)
			const program = createProgram(
				buildProgramDefinition('p', 'P', capped, undefined, { authority: cleanAuthority }),
				{ qualifier, validate: false },
			)
			const result = requireVerdict(program.execute({ id: 'a' }))
			expect(result.refusals).toEqual([refusal])
			expect(result.qualification.success).toBe(false)
			expect(result.disposition).toBeUndefined()
			program.destroy()
			qualifier.destroy()
		})

		const [group] = rated.worksheet.groups
		const groups = group === undefined ? [] : [group]
		const twice = groups.map((entry) => ({
			...entry,
			factors: [...entry.factors, ...entry.factors],
		}))
		const apart = groups.map((entry) => ({
			...entry,
			factors: [...entry.factors, ...entry.factors.map((factor) => ({ ...factor, value: 9 }))],
		}))
		const base: ReasonRefusal = { cause: 'malformed', path: ['rating', 'base'] }

		it.each<[string, readonly LineResult[], ReasonRefusal]>([
			['a line, identical', [rated, rated], base],
			['a line, contradicting', [rated, { ...rated, amount: 9 }], base],
			[
				'a group, identical',
				[buildLineAnswer(baseLine, { groups: [...groups, ...groups] })],
				{ ...base, group: 'amount' },
			],
			[
				'a group, contradicting',
				[
					buildLineAnswer(baseLine, {
						groups: [...groups, ...groups.map((entry) => ({ ...entry, applied: false, value: 9 }))],
					}),
				],
				{ ...base, group: 'amount' },
			],
			[
				'a factor, identical',
				[buildLineAnswer(baseLine, { groups: twice })],
				{ ...base, group: 'amount', factor: 'minimum' },
			],
			[
				'a factor, contradicting',
				[buildLineAnswer(baseLine, { groups: apart })],
				{ ...base, group: 'amount', factor: 'minimum' },
			],
		])('rejects duplicate rating %s', (_name, lines, refusal) => {
			const rater = createFixedRater(buildRatingResult({ lines, total: 1 }))
			const program = createProgram(buildAuthorityProgram(cleanAuthority), {
				rater,
				validate: false,
			})
			const result = requireVerdict(program.execute(eligibleSubject))
			expect(result.refusals).toEqual([refusal])
			expect(result.rating?.success).toBe(false)
			expect(result.disposition).toBeUndefined()
			program.destroy()
			rater.destroy()
		})

		it.each<[string, 'met' | 'unmet']>([
			['a rule, identical', 'unmet'],
			['a rule, contradicting', 'met'],
		])('rejects duplicate %s on an authority and a gate', (_name, state) => {
			const qualifier = createFixedQualifier(eligible)
			const engine = createFixedEngine(
				buildLogicalAnswer(cleanAuthority, { rules: [never, { ...never, state }] }),
			)
			const program = createProgram(authored, { qualifier, engine, validate: false })
			const result = requireVerdict(program.execute({ id: 'a' }))
			expect(result.refusals).toEqual([{ ...malformed, rule: 'never' }])
			expect(result.disposition).toBeUndefined()
			program.destroy()
			const gated = createProgram(
				buildProgramDefinition('g', 'G', standardQualification, undefined, {
					aggregate: buildAggregateDefinition([], { gates: cleanAuthority }),
				}),
				{ qualifier, engine, validate: false },
			)
			expect(requireVerdict(gated.execute([{ id: 'a' }])).refusals).toEqual([
				{ cause: 'malformed', path: ['aggregate'], rule: 'never' },
			])
			gated.destroy()
			engine.destroy()
			qualifier.destroy()
		})
	})

	it('reads each member of each answer once, at every depth', () => {
		const reads = createRecorder<readonly [path: string]>()
		const check = { check: createCheck(['outcome', 'id'], 'equals', 'p'), state: 'met' } as const
		const finding = {
			...eligible.findings[0],
			id: 'license',
			pass: 'gates',
			rule: 'licensed',
			effect: 'condition',
			state: 'met',
			message: ['For ', { field: ['id'], actual: 'a' }],
			checks: [{ ...check, actual: 'p' }],
		} as const
		const qualifier = createFixedQualifier(
			createCountedAnswer({ ...eligible, findings: [finding] }, reads, 'qualification'),
		)
		const rater = createFixedRater(
			createCountedAnswer(buildRatingResult({ lines: [rated], total: 1 }), reads, 'rating'),
		)
		const engine = createFixedEngine(
			createCountedAnswer(
				buildLogicalAnswer(conditionalAuthority, {
					conclusion: 'met',
					rules: [
						{ id: 'manual', state: 'met', premises: ['met'], checks: [{ ...check, actual: 'p' }] },
					],
				}),
				reads,
				'authority',
			),
		)
		const program = createProgram(buildAuthorityProgram(conditionalAuthority), {
			qualifier,
			rater,
			engine,
			validate: false,
		})
		const result = requireVerdict(program.execute(eligibleSubject))
		expect(result.success).toBe(true)
		expect(result.determinations.map((entry) => entry.id)).toEqual(['manual'])
		// A list's iterator and length are the list's own protocol, and its entries are its members.
		const paths = reads.calls
			.map(([place]) => place)
			.filter((place) => !/\.(?:length|Symbol\(Symbol\.iterator\))$/.test(place))
		expect(paths).toContain('qualification.findings.0.message.1.field.0')
		expect(paths).toContain('rating.lines.0.worksheet.groups.0.factors.0.value')
		expect(paths).toContain('authority.rules.0.checks.0.check.operator')
		expect(paths.filter((place, index) => paths.indexOf(place) !== index)).toEqual([])
		program.destroy()
		for (const part of [qualifier, rater, engine]) part.destroy()
	})

	it('fails closed on a batch gate met by the engine but absent from the definition', () => {
		const definition = buildAggregateGateProgram(100)
		const gates = definition.aggregate?.gates
		if (gates === undefined) throw new Error('The aggregate-gate program declares gates')
		const qualifier = createFixedQualifier(eligible)
		const rater = createFixedRater(buildRatingResult({ lines: [rated] }))
		const answer = buildLogicalAnswer(gates)
		const engine = createFixedEngine({
			...answer,
			rules: [...answer.rules, { ...never, id: 'ghost', state: 'met' }],
		})
		const program = createProgram(definition, { qualifier, rater, engine, validate: false })
		const result = program.execute([{ id: 'a', amount: 1 }])
		expect(result.subjects.map((entry) => entry.success)).toEqual([true])
		expect(result.success).toBe(false)
		expect(result.refusals).toEqual([{ cause: 'malformed', path: ['aggregate'], rule: 'ghost' }])
		expect(result.determinations).toEqual([])
		program.destroy()
		for (const part of [qualifier, rater, engine]) part.destroy()
	})

	it("lists subjects' refusals in order followed by gates' refusals in a batch", () => {
		const program = createProgram(
			buildProgramDefinition('both', 'Both', buildCountProgram(true).qualification, undefined, {
				authority: buildBrokenLogicalDefinition('authority'),
			}),
			{ validate: false },
		)
		const result = program.execute([{ id: 'a' }, { id: 'b' }])
		const each = [
			{
				cause: 'unread',
				path: ['qualification', 'gates'],
				rule: 'big',
				field: ['aggregate', 'count'],
				operator: 'above',
			},
			{ cause: 'definition', path: ['authority'], rule: 'authority-rule' },
		]
		expect(result.subjects.map((entry) => entry.refusals)).toEqual([each, each])
		expect(result.refusals).toEqual([...each, ...each])
		program.destroy()
	})

	it('surfaces a borrowed engine pass or line refusal as DEFINITION', () => {
		const engine = createReason({
			reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
			bail: false,
		})
		const pass = createLogicalDefinition('gates', 'Gates', [
			createRule('r', [], createAtom('a', 'equals', true)),
		])
		const refusedPass = createProgram(
			buildProgramDefinition('p', 'P', createQualificationDefinition('q', 'Q', [pass])),
			{ engine, validate: false },
		)
		const passError = captureError(() => refusedPass.execute({ id: 'a' }))
		expect(isProgramError(passError)).toBe(true)
		expect(passError).toMatchObject({ code: 'DEFINITION', context: 'q' })
		refusedPass.destroy()
		const line = buildLineDefinition(
			'line',
			'Line',
			createQuantitativeDefinition('line', 'Line', [
				createFactorGroup('g', 'sum', [createStaticFactor('f', 1), createStaticFactor('f', 2)]),
			]),
		)
		const refusedLine = createProgram(
			buildProgramDefinition(
				'p',
				'P',
				passThroughQualification,
				buildRatingDefinition('r', 'R', [line]),
			),
			{ engine, validate: false },
		)
		const lineError = captureError(() => refusedLine.execute({ id: 'a' }))
		expect(isProgramError(lineError)).toBe(true)
		expect(lineError).toMatchObject({ code: 'DEFINITION', context: 'r' })
		refusedLine.destroy()
		engine.destroy()
	})
})

describe('Program — published contracts', () => {
	it('projects eligible, refused, and rated results across the contract boundary', () => {
		const shape = objectShape({ id: stringShape(), licensed: booleanShape() })
		const program = createProgram(
			buildProgramDefinition(
				'c',
				'C',
				standardProgramDefinition.qualification,
				standardProgramDefinition.rating,
				{ shape },
			),
		)
		for (const subject of [
			{ id: 'a', licensed: true },
			{ id: 'a', licensed: 'true' },
			{ id: 'a' },
		]) {
			expect(programResultContract.audit(projectProgramResult(program.execute(subject)))).toEqual(
				[],
			)
		}
		const batch = program.execute([{ id: 'a', licensed: true }, { id: 'b' }])
		expect(aggregateResultContract.audit(projectAggregateResult(batch))).toEqual([])
		program.destroy()
	})

	it("projects each refusal's, slot's, and check's actual within its own budget", () => {
		const wide = Array.from({ length: PROJECTION_NODE_LIMIT + 1 }, () => ({}))
		const answer = buildLogicalAnswer(conditionalAuthority, {
			conclusion: 'met',
			success: false,
			rules: [
				{
					id: 'manual',
					state: 'met',
					premises: ['met'],
					checks: [{ check: createCheck('x', 'equals', wide), state: 'met', actual: wide }],
				},
			],
			refusals: [
				{ cause: 'value', actual: wide },
				{ cause: 'value', actual: 1n },
			],
		})
		const qualifier = createFixedQualifier(buildQualificationAnswer(standardQualification))
		const engine = createFixedEngine(answer)
		const program = createProgram(
			buildProgramDefinition('wide', 'Wide', standardProgramDefinition.qualification, undefined, {
				notices: [buildNotice('wide', '{{wide}}')],
				authority: conditionalAuthority,
				aggregate: buildAggregateDefinition([], { gates: conditionalAuthority }),
			}),
			{ qualifier, engine, validate: false },
		)
		const capped = [...Array.from({ length: PROJECTION_NODE_LIMIT - 1 }, () => ({})), null, null]
		const check = {
			check: { field: 'x', operator: 'equals', value: capped },
			state: 'met',
			actual: capped,
		}
		const single = projectProgramResult(program.execute({ wide }))
		if (!isRecord(single)) throw new Error('Expected a record')
		expect(single.determinations).toMatchObject([
			{ id: 'wide', message: [{ field: ['wide'], actual: capped }] },
			{ id: 'manual', checks: [check] },
		])
		expect(single.refusals).toEqual([
			{ cause: 'value', path: ['authority'], actual: capped },
			{ cause: 'value', path: ['authority'] },
		])
		const batch = projectAggregateResult(program.execute([]))
		if (!isRecord(batch)) throw new Error('Expected a record')
		expect(batch.determinations).toMatchObject([{ id: 'manual', checks: [check] }])
		expect(batch.refusals).toEqual([
			{ cause: 'value', path: ['aggregate'], actual: capped },
			{ cause: 'value', path: ['aggregate'] },
		])
		expect(programResultContract.audit(single)).toEqual([])
		expect(aggregateResultContract.audit(batch)).toEqual([])
		program.destroy()
		engine.destroy()
		qualifier.destroy()
	})

	it('projects a result with limits, checks, and a disposition across the contract boundary', () => {
		const program = createProgram(
			buildProgramDefinition(
				'authority-conditional',
				'Authority conditional',
				conditionalProgramDefinition.qualification,
				conditionalProgramDefinition.rating,
				{ authority: conditionalAuthority },
			),
		)
		const result = program.execute(conditionalSubject)
		expect(result.determinations.length).toBeGreaterThan(0)
		expect(programResultContract.audit(projectProgramResult(result))).toEqual([])
		program.destroy()
	})

	it('matches definition contract and guard admissions aside from nested shapes', () => {
		const contract = createProgramDefinitionContract()
		expect(contract.is(standardProgramDefinition)).toBe(true)
		expect(isProgramDefinition(standardProgramDefinition)).toBe(true)
		expect(contract.is({ ...standardProgramDefinition, extra: 1 })).toBe(false)
		expect(isProgramDefinition({ ...standardProgramDefinition, extra: 1 })).toBe(false)
	})

	it.each([
		['standard', standardProgramDefinition],
		['referral', referralProgramDefinition],
		['scoped', scopedProgramDefinition],
		['conditional', conditionalProgramDefinition],
		['scoped referral', scopedReferralProgramDefinition],
		['notice', noticeProgramDefinition],
		['empty collections', emptyCollectionsProgramDefinition],
		['batch aggregate', batchAggregateProgramDefinition],
		['eligibility only', eligibilityOnlyProgramDefinition],
		['eligibility only, conditional', eligibilityOnlyConditionalProgramDefinition],
		['eligibility only, referral', eligibilityOnlyReferralProgramDefinition],
		['eligibility only, with an authority', eligibilityOnlyWithAuthorityProgramDefinition],
		['failed qualification, with an authority', failedQualificationWithAuthorityProgramDefinition],
		['every line scoped out', allLinesScopedOutProgramDefinition],
		['broken gates', brokenAggregateGateProgramDefinition],
		['broken authority', brokenAuthorityProgramDefinition],
	])('agrees between contract and guard on the %s definition', (_name, definition) => {
		expect(createProgramDefinitionContract().is(definition)).toBe(isProgramDefinition(definition))
	})

	it('refuses empty passes and empty rating lines on both contract and guard', () => {
		const contract = createProgramDefinitionContract()
		for (const invalid of [
			buildProgramDefinition(
				'empty-pass',
				'Empty pass',
				createQualificationDefinition('q', 'Q', []),
			),
			buildProgramDefinition(
				'empty-lines',
				'Empty lines',
				passThroughQualification,
				buildRatingDefinition('r', 'R', []),
			),
		]) {
			expect(contract.is(invalid)).toBe(false)
			expect(isProgramDefinition(invalid)).toBe(false)
		}
	})

	it.each([
		['undefined', undefined],
		['NaN', Number.NaN],
		['a number', 5],
		['text', 'x'],
		['a bigint', 1n],
		['an object holding NaN', { b: Number.NaN }],
	])('passes the guard and projects real results over %s', (_name, a) => {
		const pass = createLogicalDefinition('gates', 'Gates', [
			createRule('r', [createAtom('a', 'above', 1)], createAtom('ok', 'equals', true)),
		])
		const line = buildLineDefinition(
			'line',
			'Line',
			createQuantitativeDefinition('line', 'Line', [
				createFactorGroup('g', 'sum', [createFieldFactor('f', 'a')]),
			]),
		)
		const program = createProgram(
			buildProgramDefinition(
				'mix',
				'Mix',
				createQualificationDefinition('q', 'Q', [pass]),
				buildRatingDefinition('r', 'R', [line]),
			),
		)
		const single = program.execute({ id: 'a', a })
		expect(isProgramResult(single)).toBe(true)
		expect(programResultContract.audit(projectProgramResult(single))).toEqual([])
		const batch = program.execute([{ id: 'a', a }])
		expect(isAggregateResult(batch)).toBe(true)
		expect(aggregateResultContract.audit(projectAggregateResult(batch))).toEqual([])
		program.destroy()
	})

	it('passes the guard and projects a NaN rating across the contract boundary', () => {
		const line = buildLineDefinition(
			'line',
			'Line',
			createQuantitativeDefinition(
				'line',
				'Line',
				[
					createFactorGroup('g', 'sum', [
						createStaticFactor('s', 5, { checks: [createCheck('seats', 'above', 999)] }),
					]),
				],
				{ aggregation: 'minimum' },
			),
		)
		const program = createProgram(
			buildProgramDefinition(
				'nan',
				'NaN',
				passThroughQualification,
				buildRatingDefinition('r', 'R', [line]),
			),
		)
		const result = program.execute({ seats: 1 })
		expect(result.rating?.lines[0]?.amount).toBeUndefined()
		expect(result.rating?.lines[0]?.worksheet.value).toBeNaN()
		expect(isProgramResult(result)).toBe(true)
		expect(programResultContract.audit(projectProgramResult(result))).toEqual([])
		program.destroy()
	})

	it('refuses a malformed nested shape alongside the guard', () => {
		const contract = createProgramDefinitionContract()
		for (const shape of [42, null, {}, { type: 'nonsense' }]) {
			expect(contract.is({ ...standardProgramDefinition, shape })).toBe(false)
			expect(isProgramDefinition({ ...standardProgramDefinition, shape })).toBe(false)
		}
	})
})

describe('Program — Wave 3 trace, options, 4-reasoner support, and stream', () => {
	it('suppresses traces on owned and borrowed parts when trace is false, after C1 validation', () => {
		const owned = createProgram(
			buildProgramDefinition('traced-off', 'Traced off', standardQualification, standardRating, {
				authority: cleanAuthority,
			}),
			{ trace: false },
		)
		try {
			const single = owned.execute(eligibleSubject)
			expect(single.trace).toEqual([])
			expect(single.qualification.trace).toEqual([])
			expect(single.rating?.lines.every((line) => line.worksheet.trace.length === 0)).toBe(true)
			const batch = owned.execute([eligibleSubject])
			expect(batch.trace).toEqual([])
		} finally {
			owned.destroy()
		}

		// Borrowed components with non-empty traces must be stripped BEFORE emitting events.
		const qualEvents: QualificationResult[] = []
		const rateEvents: RatingResult[] = []
		const qualifier = createFixedQualifier(
			buildQualificationAnswer(passThroughQualification, {
				trace: ['foreign-qual'],
				derivations: [
					{
						id: 'pass-through',
						value: 10,
						success: true,
						trace: ['foreign-deriv'],
						refusals: [],
						faults: [],
					},
				],
			}),
		)
		const lineWithTrace = buildLineAnswer(baseLine, { trace: ['foreign-ws'] })
		const rater = createFixedRater(buildRatingResult({ lines: [lineWithTrace], total: 1 }))
		const engine = createFixedEngine(
			buildLogicalAnswer(cleanAuthority, { trace: ['foreign-auth'] }),
		)
		const borrowed = createProgram(
			buildProgramDefinition(
				'borrowed-off',
				'Borrowed off',
				passThroughQualification,
				standardRating,
				{
					authority: cleanAuthority,
				},
			),
			{
				qualifier,
				rater,
				engine,
				validate: false,
				trace: false,
				on: {
					qualify: (result) => qualEvents.push(result),
					rate: (result) => rateEvents.push(result),
				},
			},
		)
		try {
			const out = borrowed.execute(eligibleSubject)
			expect(out.trace).toEqual([])
			expect(out.qualification.trace).toEqual([])
			expect(out.qualification.derivations[0]?.trace).toEqual([])
			expect(out.rating?.lines[0]?.worksheet.trace).toEqual([])
			expect(qualEvents).toHaveLength(1)
			expect(rateEvents).toHaveLength(1)
			expect(qualEvents[0]?.trace).toEqual([])
			expect(qualEvents[0]?.derivations[0]?.trace).toEqual([])
			expect(rateEvents[0]?.lines[0]?.worksheet.trace).toEqual([])
		} finally {
			borrowed.destroy()
			qualifier.destroy()
			rater.destroy()
			engine.destroy()
		}

		// C1 pre-validation: malformed borrowed trace STILL throws MISMATCH even when trace: false.
		const malformedEngine: ReasonInterface = Reflect.apply(createFixedEngine, undefined, [
			{ ...buildLogicalAnswer(cleanAuthority), trace: [123] },
		])
		const badProgram = createProgram(
			buildProgramDefinition('bad-trace', 'Bad trace', passThroughQualification, standardRating, {
				authority: cleanAuthority,
			}),
			{ engine: malformedEngine, validate: false, trace: false },
		)
		try {
			expect(captureError(() => badProgram.execute(eligibleSubject))).toMatchObject({
				code: 'MISMATCH',
			})
		} finally {
			badProgram.destroy()
			malformedEngine.destroy()
		}
	})

	it('validates ProgramOptions via resolveOptions and reads getter-backed keys once', () => {
		expect(
			captureError(() =>
				Reflect.apply(createProgram, undefined, [standardProgramDefinition, { trace: 'no' }]),
			),
		).toBeDefined()
		expect(
			captureError(() =>
				Reflect.apply(createProgram, undefined, [standardProgramDefinition, { unknownOpt: true }]),
			),
		).toBeDefined()

		const counts = { qualifier: 0, rater: 0, engine: 0, validate: 0, trace: 0, on: 0, error: 0 }
		const getterBag = createCountedOptions(
			{
				qualifier: undefined,
				rater: undefined,
				engine: undefined,
				validate: true,
				trace: false,
				on: undefined,
				error: undefined,
			},
			counts,
		)
		const program: ProgramInterface = Reflect.apply(createProgram, undefined, [
			standardProgramDefinition,
			getterBag,
		])
		try {
			expect(counts).toEqual({
				qualifier: 1,
				rater: 1,
				engine: 1,
				validate: 1,
				trace: 1,
				on: 1,
				error: 1,
			})
			expect(program.execute(eligibleSubject).trace).toEqual([])
		} finally {
			program.destroy()
		}
	})

	it('compiles and runs symbolic and deductive qualification passes with default 4-reasoner engine', () => {
		const symbolicPass = createSymbolicDefinition('sym', 'Rate solve', [
			createEquation(
				'eq1',
				createOperation('add', createVariable('x'), createConstant(10)),
				createConstant(25),
				'x',
			),
		])
		const deductivePass = createDeductiveDefinition(
			'ded',
			'Chain',
			[createFact('f1', 'human', ['socrates'])],
			[
				createDeduction(
					'd1',
					[createFact('p', 'human', ['?p'])],
					createFact('c', 'mortal', ['?p']),
				),
			],
		)
		const program = createProgram(
			buildProgramDefinition(
				'four-mode',
				'Four mode',
				createQualificationDefinition('q4', 'Q4', [symbolicPass, deductivePass]),
				standardRating,
			),
		)
		try {
			const res = program.execute(eligibleSubject)
			expect(res.success).toBe(true)
			expect(res.status).toBe('eligible')
			expect(res.rating?.total).toBe(100)
		} finally {
			program.destroy()
		}
	})

	it('streams Mode 1 lazy iterables without aggregate and rejects synchronous invalid inputs', () => {
		const program = createProgram(standardProgramDefinition)
		try {
			for (const bad of ['abc', 42, null, {}]) {
				expect(captureError(() => Reflect.apply(program.stream, program, [bad]))).toMatchObject({
					code: 'MISMATCH',
				})
			}

			// Mode 1 is lazy: reserved key on 3rd item throws only when 3rd item is pulled.
			const events: string[] = []
			program.emitter.on('aggregate', () => events.push('aggregate'))
			program.emitter.on('execute', (res) => events.push(`exec:${res.status}`))
			const gen = program.stream(
				yieldSubjects([
					{ id: 's1', licensed: true },
					{ id: 's2', licensed: false },
					{ id: 's3', [AGGREGATE_KEY]: true },
				]),
			)
			const first = gen.next()
			if (first.done) throw new Error('Expected first stream item')
			const second = gen.next()
			if (second.done) throw new Error('Expected second stream item')
			expect([first.value.status, second.value.status]).toEqual(['eligible', 'ineligible'])
			expect(captureError(() => gen.next())).toMatchObject({ code: 'RESERVED' })
			expect(events).toEqual(['exec:eligible', 'exec:ineligible'])

			// Complete Mode 1 stream returns AggregateSummary with batch-only trace [].
			const clean = program.stream([eligibleSubject, ineligibleSubject])
			const r1 = clean.next()
			const r2 = clean.next()
			const summaryStep = clean.next()
			if (r1.done || r2.done || !summaryStep.done) throw new Error('Expected stream summary')
			expect(summaryStep.value.count).toBe(2)
			expect(summaryStep.value.success).toBe(true)
			expect(summaryStep.value.trace).toEqual([])
			expect(isAggregateSummary(summaryStep.value)).toBe(true)
			expect(isAggregateResult(summaryStep.value)).toBe(false)
			expect(aggregateSummaryContract.is(projectAggregateSummary(summaryStep.value))).toBe(true)
		} finally {
			program.destroy()
		}

		// Sync and mid-stream DESTROYED checks.
		const destroyedProgram = createProgram(standardProgramDefinition)
		const mid = destroyedProgram.stream([eligibleSubject, ineligibleSubject])
		expect(mid.next().done).toBe(false)
		destroyedProgram.destroy()
		const midError = captureError(() => mid.next())
		expect(isProgramError(midError)).toBe(true)
		expect(midError).toMatchObject({ code: 'DESTROYED' })
		const syncError = captureError(() => destroyedProgram.stream([eligibleSubject]))
		expect(isProgramError(syncError)).toBe(true)
		expect(syncError).toMatchObject({ code: 'DESTROYED' })

		const mode2Destroyed = createProgram(batchAggregateProgramDefinition)
		const mode2Stream = mode2Destroyed.stream(batchSubjects)
		expect(mode2Stream.next().done).toBe(false)
		mode2Destroyed.destroy()
		const mode2Error = captureError(() => mode2Stream.next())
		expect(isProgramError(mode2Error)).toBe(true)
		expect(mode2Error).toMatchObject({ code: 'DESTROYED' })
	})

	it('streams Mode 2 single-use generators with aggregate, partition, and gates matching execute', () => {
		const program = createProgram(buildAggregateGateProgram(15))
		try {
			const events: string[] = []
			program.emitter.on('aggregate', () => events.push('aggregate'))
			program.emitter.on('determine', (d) => events.push(`det:${d.id}`))

			const { results: streamed, summary } = drainStream(
				program.stream(
					yieldSubjects([
						{ id: 's1', licensed: true, amount: 10, location: 'east' },
						{ id: 's2', licensed: true, amount: 20, location: 'east' },
					]),
				),
			)
			expect(events.filter((e) => e === 'aggregate')).toHaveLength(0)

			const exec = program.execute([
				{ id: 's1', licensed: true, amount: 10, location: 'east' },
				{ id: 's2', licensed: true, amount: 20, location: 'east' },
			])
			expect(summary.count).toBe(exec.count)
			expect(summary.sums).toEqual(exec.sums)
			expect(summary.groups).toEqual(exec.groups)
			expect(summary.tallies).toEqual(exec.tallies)
			expect(summary.determinations).toEqual(exec.determinations)
			expect(summary.success).toBe(exec.success)
			expect(summary.refusals).toEqual(exec.refusals)
			// AggregateSummary.trace in stream() carries batch gate trace ONLY, never per-subject trace.
			expect(summary.trace.length).toBeGreaterThan(0)
			expect(summary.trace.length).toBeLessThan(exec.trace.length)
			expect(streamed.map((r) => r.status)).toEqual(exec.subjects.map((r) => r.status))
			expect(events.filter((e) => e === 'aggregate')).toHaveLength(1)
			expect(aggregateSummaryContract.is(projectAggregateSummary(summary))).toBe(true)

			// Mode 2 rejects RESERVED on final element before Pass 2 work / getters run.
			const touched = { firstGetter: 0 }
			const badStream = program.stream([
				{
					id: 's1',
					get licensed() {
						touched.firstGetter += 1
						return true
					},
				},
				{ id: 'bad', [AGGREGATE_KEY]: 1 },
			])
			expect(captureError(() => badStream.next())).toMatchObject({ code: 'RESERVED' })
			expect(touched.firstGetter).toBe(0)
		} finally {
			program.destroy()
		}
	})

	it('returns AggregateResult cleanly when on.execute destroys the program during synchronous execute', () => {
		const simple = createProgram(standardProgramDefinition, {
			on: {
				execute: () => {
					simple.destroy()
				},
			},
		})
		const simpleBatch = simple.execute([eligibleSubject])
		expect(simpleBatch.count).toBe(1)
		expect(simpleBatch.subjects[0]?.status).toBe('eligible')

		const finalCalls = createRecorder<readonly [unknown]>()
		const aggregated = createProgram(batchAggregateProgramDefinition, {
			on: {
				execute: (result) => {
					finalCalls.handler(result)
					if (finalCalls.count === batchSubjects.length) aggregated.destroy()
				},
			},
		})
		const aggBatch = aggregated.execute(batchSubjects)
		expect(aggBatch.count).toBe(batchSubjects.length)
		expect(aggBatch.sums.amount).toBe(60)
	})

	it('rejects boxed primitive strings, throwing iterator getters, and emits destroy on pre-seal failures', () => {
		const program = createProgram(standardProgramDefinition)
		try {
			expect(
				captureError(() => Reflect.apply(program.stream, program, [new String('abc')])),
			).toMatchObject({ code: 'MISMATCH' })
			expect(
				captureError(() =>
					Reflect.apply(program.stream, program, [
						{
							get [Symbol.iterator](): never {
								throw new Error('iterator boom')
							},
						},
					]),
				),
			).toMatchObject({ code: 'MISMATCH' })
		} finally {
			program.destroy()
		}

		const badDestroy = createRecorder<readonly []>()
		expect(
			captureError(() =>
				Reflect.apply(createProgram, undefined, [
					{ id: 'bad', name: 'Bad' },
					{ on: { destroy: badDestroy.handler } },
				]),
			),
		).toMatchObject({ code: 'DEFINITION' })
		expect(badDestroy.count).toBe(1)

		const nullDestroy = createRecorder<readonly []>()
		expect(
			captureError(() =>
				Reflect.apply(createProgram, undefined, [null, { on: { destroy: nullDestroy.handler } }]),
			),
		).toMatchObject({ code: 'DEFINITION' })
		expect(nullDestroy.count).toBe(1)
	})
})

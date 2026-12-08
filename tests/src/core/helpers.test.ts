import type { FieldPath } from '@orkestrel/contract'
import type { Eligibility } from '@orkestrel/qualifier'
import { describe, expect, it } from 'vitest'
import {
	arrayShape,
	booleanShape,
	isRecord,
	jsonShape,
	literalShape,
	nullableShape,
	nullShape,
	numberShape,
	objectShape,
	optionalShape,
	rawShape,
	stringShape,
	unionShape,
} from '@orkestrel/contract'
import { captureError } from '@orkestrel/test'
import {
	AGGREGATE_KEY,
	OUTCOME_KEY,
	aggregateGroups,
	aggregateSums,
	aggregateSummaryContract,
	assertProgramDefinition,
	assertProgramSubject,
	buildAggregateDefinition,
	buildAggregateProjection,
	buildAggregateRecord,
	buildAggregateResult,
	buildEmptySums,
	buildEmptyTallies,
	buildLimitDeterminations,
	buildNoticeDeterminations,
	buildOutcomeProjection,
	buildProgramResult,
	buildQualificationSubject,
	buildRefusedQualification,
	collectAddedRefusals,
	collectLogicalRefusals,
	collectQualificationRefusals,
	collectRatingRefusals,
	collectValidation,
	completeTallies,
	createProgram,
	deriveStatus,
	eligibilityToDisposition,
	extendProgramDefinition,
	faultToRefusal,
	findAggregateGap,
	findMissingScopes,
	formatGroupKey,
	hasProgramKey,
	isDefinitionRefusal,
	isInputFault,
	isSettledResult,
	matchesNumberField,
	matchesUnreadCheck,
	projectAggregateSummary,
	projectDetermination,
	scanProgramShape,
	selectProgramLines,
	settleQualification,
	settleRating,
	settleVerdict,
	sumFields,
	tallySubject,
	validateProgramDefinition,
} from '@src/core'
import { createQualifier } from '@orkestrel/qualifier'
import { createRater } from '@orkestrel/rater'
import { buildLineDefinition, buildRatingDefinition, RaterError } from '@orkestrel/rater'
import {
	createAtom,
	createCheck,
	createFactorGroup,
	createFieldFactor,
	createLogicalDefinition,
	createLogicalReasoner,
	createQuantitativeDefinition,
	createQuantitativeReasoner,
	createReason,
	createRule,
	createStaticFactor,
	ReasonError,
} from '@orkestrel/reason'
import {
	DETERMINATION,
	allLinesScopedOutProgramDefinition,
	baseLine,
	buildAggregateGateProgram,
	buildAuthorityProgram,
	buildFactorProgram,
	buildLineAnswer,
	buildLogicalAnswer,
	buildQualificationAnswer,
	buildQualificationResult,
	buildRatedLine,
	buildRatingResult,
	cleanAuthority,
	conditionalProgramDefinition,
	conditionalSubject,
	createOffContractQualifier,
	createOffContractReason,
	createQuantOnlyEngine,
	createShiftingAnswer,
	eligibilityOnlyConditionalProgramDefinition,
	eligibilityOnlyProgramDefinition,
	eligibleSubject,
	frameSubject,
	noticeProgramDefinition,
	passThroughPass,
	passThroughQualification,
	standardProgramDefinition,
	standardQualification,
	standardRating,
	unreadLogicalResult,
} from '../../setup.js'
import { buildNotice, buildProgramDefinition } from '@src/core'
import { createQualificationDefinition, createRuling, QualifierError } from '@orkestrel/qualifier'

describe('helpers', () => {
	describe('hasProgramKey', () => {
		it('detects aggregate and outcome keys', () => {
			expect(hasProgramKey({ id: 'x' })).toBe(false)
			expect(hasProgramKey({ id: 'x', [AGGREGATE_KEY]: {} })).toBe(true)
			expect(hasProgramKey({ id: 'x', [OUTCOME_KEY]: {} })).toBe(true)
		})
	})

	describe('assertProgramSubject', () => {
		it('throws MISMATCH for non-records', () => {
			expect(() => assertProgramSubject(null)).toThrow('Program subject must be a record')
			expect(() => assertProgramSubject('subject')).toThrow('Program subject must be a record')
		})

		it('throws RESERVED with the offending key as context', () => {
			expect(captureError(() => assertProgramSubject({ id: 'x', aggregate: {} }))).toMatchObject({
				code: 'RESERVED',
				context: 'aggregate',
			})
			expect(captureError(() => assertProgramSubject({ id: 'x', outcome: {} }))).toMatchObject({
				code: 'RESERVED',
				context: 'outcome',
			})
		})
	})

	describe('selectProgramLines', () => {
		it('removes scoped ineligible and referral lines before rating', () => {
			const lines = selectProgramLines(
				[
					{ ...baseLine, id: 'wind' },
					{ ...baseLine, id: 'exWind' },
				],
				{ wind: 'ineligible', exWind: 'eligible' },
			)
			expect(lines.map((line) => line.id)).toEqual(['exWind'])
		})

		it('keeps lines with absent or eligible scopes', () => {
			const lines = selectProgramLines([baseLine], {})
			expect(lines).toHaveLength(1)
		})

		it('returns the authored array identity unchanged when zero lines are excluded', () => {
			const authored = Object.freeze([baseLine])
			expect(selectProgramLines(authored, { base: 'eligible' })).toBe(authored)
			expect(selectProgramLines(authored, {})).toBe(authored)
		})

		it('leaves inputs unchanged', () => {
			const authored = [baseLine]
			const scopes: Record<string, Eligibility> = { base: 'ineligible' }
			const selected = selectProgramLines(authored, scopes)
			expect(selected).toHaveLength(0)
			expect(authored).toHaveLength(1)
		})
	})

	describe('deriveStatus', () => {
		it('returns ineligible for global ineligibility', () => {
			expect(
				deriveStatus(
					standardProgramDefinition,
					buildQualificationResult({ eligibility: 'ineligible' }),
				),
			).toBe('ineligible')
		})

		it('returns referral for global or scoped referral', () => {
			expect(
				deriveStatus(
					standardProgramDefinition,
					buildQualificationResult({ eligibility: 'referral' }),
				),
			).toBe('referral')
			expect(
				deriveStatus(
					standardProgramDefinition,
					buildQualificationResult({ eligibility: 'eligible', scopes: { base: 'referral' } }),
				),
			).toBe('referral')
		})

		it('returns unrated when rating is absent or empty', () => {
			expect(
				deriveStatus(
					standardProgramDefinition,
					buildQualificationResult({ eligibility: 'eligible' }),
				),
			).toBe('unrated')
			expect(
				deriveStatus(
					standardProgramDefinition,
					buildQualificationResult({ eligibility: 'eligible' }),
					buildRatingResult(),
				),
			).toBe('unrated')
		})

		it('returns unrated when rating failed', () => {
			expect(
				deriveStatus(
					standardProgramDefinition,
					buildQualificationResult({ eligibility: 'eligible' }),
					buildRatingResult({
						lines: [buildRatedLine('base', { success: false, refusals: [{ cause: 'value' }] })],
						success: false,
						refusals: [{ cause: 'value', path: ['base'] }],
					}),
				),
			).toBe('unrated')
		})

		it('returns conditional for applied conditions or scoped restrictions', () => {
			const qualifier = createQualifier()
			const rater = createRater()
			const qualification = qualifier.qualify(
				conditionalSubject,
				conditionalProgramDefinition.qualification,
			)
			const rating = rater.rate(
				conditionalProgramDefinition.rating?.lines ?? [],
				conditionalSubject,
			)
			expect(deriveStatus(conditionalProgramDefinition, qualification, rating)).toBe('conditional')
			qualifier.destroy()
			rater.destroy()
		})

		it('returns eligible when qualification is clean and rating succeeded', () => {
			const qualifier = createQualifier()
			const rater = createRater()
			const qualification = qualifier.qualify(eligibleSubject, standardQualification)
			const rating = rater.rate([baseLine], eligibleSubject)
			expect(deriveStatus(standardProgramDefinition, qualification, rating)).toBe('eligible')
			qualifier.destroy()
			rater.destroy()
		})

		it('returns eligible (never unrated) for an eligibility-only definition with no rating', () => {
			const qualification = buildQualificationResult({ eligibility: 'eligible' })
			expect(deriveStatus(eligibilityOnlyProgramDefinition, qualification)).toBe('eligible')
		})

		it('returns conditional for an eligibility-only definition with an applied condition', () => {
			const qualifier = createQualifier()
			const qualification = qualifier.qualify(
				conditionalSubject,
				eligibilityOnlyConditionalProgramDefinition.qualification,
			)
			expect(deriveStatus(eligibilityOnlyConditionalProgramDefinition, qualification)).toBe(
				'conditional',
			)
			qualifier.destroy()
		})
	})

	describe('eligibilityToDisposition', () => {
		it('maps eligibilities to dispositions', () => {
			expect(eligibilityToDisposition('eligible')).toBe('approved')
			expect(eligibilityToDisposition('ineligible')).toBe('denied')
			expect(eligibilityToDisposition('referral')).toBe('submitted')
		})
	})

	describe('buildNoticeDeterminations', () => {
		it('splits messages at their tokens, against the original subject', () => {
			const notices = buildNoticeDeterminations([buildNotice('rated', 'Program {{id}} executed')], {
				id: 'risk-1',
				licensed: true,
			})
			expect(notices[0]?.effect).toBe('notice')
			expect(notices[0]?.message).toEqual([
				'Program ',
				{ field: ['id'], actual: 'risk-1' },
				' executed',
			])
			expect(notices[0]?.checks).toEqual([])
		})
	})

	describe('buildOutcomeProjection', () => {
		it('projects eligibility, status, rated flag, total, and scopes', () => {
			const qualifier = createQualifier()
			const qualification = qualifier.qualify(eligibleSubject, standardQualification)
			const rater = createRater()
			const rating = rater.rate([baseLine], eligibleSubject)
			const preliminary = buildProgramResult(
				standardProgramDefinition,
				qualification,
				rating,
				[],
				'eligible',
			)
			const projection = buildOutcomeProjection(preliminary)
			expect(projection.eligibility).toBe('eligible')
			expect(projection.status).toBe('eligible')
			expect(projection.rated).toBe(true)
			expect(projection.total).toBe(100)
			expect(Object.hasOwn(projection, 'total')).toBe(true)
			qualifier.destroy()
			rater.destroy()
		})

		it('omits total when rating is absent', () => {
			const qualification = buildQualificationResult({ eligibility: 'eligible' })
			const preliminary = buildProgramResult(
				standardProgramDefinition,
				qualification,
				undefined,
				[],
				'unrated',
			)
			const projection = buildOutcomeProjection(preliminary)
			expect(projection.rated).toBe(false)
			expect(Object.hasOwn(projection, 'total')).toBe(false)
		})
	})

	describe('buildProgramResult', () => {
		it('omits rating when absent and omits disposition without authority', () => {
			const qualification = buildQualificationResult({ eligibility: 'ineligible' })
			const result = buildProgramResult(
				standardProgramDefinition,
				qualification,
				undefined,
				[],
				'ineligible',
			)
			expect(result.rating).toBeUndefined()
			expect(result.disposition).toBeUndefined()
		})

		it('includes disposition only when authority is clean and status is not unrated', () => {
			const qualification = buildQualificationAnswer(standardQualification)
			const authority = createLogicalDefinition('authority', 'Authority', [
				createRule(
					'never',
					[createAtom(['outcome', 'status'], 'equals', 'never')],
					createAtom('limited', 'equals', true),
				),
			])
			const engine = createReason({ reasoners: [createLogicalReasoner()], bail: false })
			const resolved = engine.reason({ outcome: { status: 'eligible' } }, authority)
			if (resolved.reasoning !== 'logical') throw new Error('expected logical authority')
			const rater = createRater()
			const rating = rater.rate([baseLine], eligibleSubject)
			const definition = buildAuthorityProgram(authority)
			const approved = buildProgramResult(definition, qualification, rating, [], 'eligible', {
				authority: resolved,
			})
			expect(approved.disposition).toBe('approved')

			const limited = buildProgramResult(
				definition,
				qualification,
				rating,
				[{ id: 'manual', effect: 'limit', state: 'met', checks: [] }],
				'conditional',
				{ authority: resolved },
			)
			expect(limited.disposition).toBeUndefined()

			const unrated = buildProgramResult(definition, qualification, undefined, [], 'unrated', {
				authority: resolved,
			})
			expect(unrated.disposition).toBeUndefined()

			const unauthored = buildProgramResult(
				standardProgramDefinition,
				qualification,
				rating,
				[],
				'eligible',
				{ authority: resolved },
			)
			expect(unauthored.disposition).toBeUndefined()
			expect(unauthored.refusals).toEqual([{ cause: 'malformed', path: ['authority'] }])
			rater.destroy()
			engine.destroy()
		})
	})

	describe('buildQualificationSubject', () => {
		it('returns the original subject when aggregate is absent', () => {
			const subject = { id: 'x' }
			expect(buildQualificationSubject(subject)).toBe(subject)
		})

		it('copies aggregate context onto a private subject copy', () => {
			const subject = { id: 'x', amount: 10 }
			const qualified = buildQualificationSubject(subject, {
				count: 2,
				sums: { amount: 20 },
				group: { key: 'east', count: 1, sums: { amount: 10 } },
			})
			expect(qualified).not.toBe(subject)
			expect(qualified.aggregate).toEqual({
				count: 2,
				sums: { amount: 20 },
				group: { key: 'east', count: 1, sums: { amount: 10 } },
			})
		})
	})

	describe('findMissingScopes', () => {
		it('returns missing ruling and notice scopes', () => {
			const definition = buildProgramDefinition(
				'missing',
				'Missing',
				createQualificationDefinition('q', 'Q', [passThroughPass], {
					rulings: [createRuling('r', 'p', 'r', 'restriction', { scope: 'ghost' })],
				}),
				standardProgramDefinition.rating,
				{ notices: [buildNotice('n', 'N', { scope: 'missing' })] },
			)
			expect([...findMissingScopes(definition)].sort()).toEqual(['ghost', 'missing'].sort())
		})
	})

	describe('assertProgramDefinition', () => {
		it('accepts a sound definition without throwing', () => {
			expect(() => assertProgramDefinition(standardProgramDefinition)).not.toThrow()
		})

		it('throws MISSING with the exact unknown-scope message', () => {
			const definition = buildProgramDefinition(
				'assert-missing',
				'Assert missing',
				createQualificationDefinition('q', 'Q', [passThroughPass], {
					rulings: [createRuling('r', 'p', 'r', 'restriction', { scope: 'ghost' })],
				}),
				standardRating,
			)
			expect(() => assertProgramDefinition(definition)).toThrow(
				'Unknown rating line reference: ghost',
			)
		})

		it('throws DUPLICATE naming the duplicate rating-line id', () => {
			const definition = buildProgramDefinition(
				'assert-dup-line',
				'Assert dup line',
				passThroughQualification,
				buildRatingDefinition('dup-rating', 'Dup rating', [
					buildLineDefinition('base', 'Base', baseLine.rate),
					buildLineDefinition('base', 'Base again', baseLine.rate),
				]),
			)
			expect(() => assertProgramDefinition(definition)).toThrow('Duplicate rating line id: base')
		})

		it('throws DUPLICATE naming the duplicate notice id', () => {
			const definition = buildProgramDefinition(
				'assert-dup-notice',
				'Assert dup notice',
				passThroughQualification,
				undefined,
				{
					notices: [buildNotice('n', 'First'), buildNotice('n', 'Second')],
				},
			)
			expect(() => assertProgramDefinition(definition)).toThrow('Duplicate notice id: n')
		})
	})

	describe('validateProgramDefinition', () => {
		it('reports off-contract foreign validation results as errors', () => {
			const qualifier = createOffContractQualifier()
			const source = createQualifier()
			const engine = createOffContractReason()
			try {
				const qualification = validateProgramDefinition(
					eligibilityOnlyProgramDefinition,
					qualifier,
					engine,
				)
				expect(qualification.errors).toContain(
					'qualification: Qualifier returned invalid validation result',
				)
				expect(qualification.valid).toBe(false)

				const definition = buildProgramDefinition(
					'foreign-validation',
					'Foreign validation',
					standardQualification,
					undefined,
					{
						authority: cleanAuthority,
						aggregate: buildAggregateDefinition(['amount'], { gates: cleanAuthority }),
					},
				)
				const validation = validateProgramDefinition(definition, source, engine)
				expect(validation.errors).toContain(
					'authority: Reason engine returned invalid validation result',
				)
				expect(validation.errors).toContain(
					'aggregate: Reason engine returned invalid validation result',
				)
				expect(validation.valid).toBe(false)
			} finally {
				qualifier.destroy()
				source.destroy()
				engine.destroy()
			}
		})

		it('reports an invalid shape when a program rating has no lines', () => {
			const qualifier = createQualifier()
			const engine = createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
			})
			const definition = buildProgramDefinition(
				'empty-lines',
				'Empty lines',
				passThroughQualification,
				buildRatingDefinition('empty-rating', 'Empty rating', []),
			)
			const validation = validateProgramDefinition(definition, qualifier, engine)
			expect(validation.valid).toBe(false)
			expect(validation.errors).toContain('Program definition has an invalid shape')
			qualifier.destroy()
			engine.destroy()
		})

		it('produces no warnings for an eligibility-only definition', () => {
			const qualifier = createQualifier()
			const engine = createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
			})
			const validation = validateProgramDefinition(
				eligibilityOnlyProgramDefinition,
				qualifier,
				engine,
			)
			expect(validation.warnings).toEqual([])
			expect(validation.valid).toBe(true)
			qualifier.destroy()
			engine.destroy()
		})

		it('reports an invalid shape on empty id and name', () => {
			const qualifier = createQualifier()
			const engine = createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
			})
			const definition = buildProgramDefinition('', '', passThroughQualification)
			const validation = validateProgramDefinition(definition, qualifier, engine)
			expect(validation.valid).toBe(false)
			expect(validation.errors).toContain('Program definition has an invalid shape')
			qualifier.destroy()
			engine.destroy()
		})

		it('reports a duplicate rating line id', () => {
			const qualifier = createQualifier()
			const engine = createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
			})
			const definition = buildProgramDefinition(
				'dup-line-validate',
				'Dup line validate',
				passThroughQualification,
				buildRatingDefinition('dup-rating', 'Dup rating', [
					buildLineDefinition('base', 'Base', baseLine.rate),
					buildLineDefinition('base', 'Base again', baseLine.rate),
				]),
			)
			const validation = validateProgramDefinition(definition, qualifier, engine)
			expect(validation.errors).toContain('rating: duplicate line id')
			qualifier.destroy()
			engine.destroy()
		})

		it('reports a duplicate notice id', () => {
			const qualifier = createQualifier()
			const engine = createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
			})
			const definition = buildProgramDefinition(
				'dup-notice-validate',
				'Dup notice validate',
				passThroughQualification,
				undefined,
				{ notices: [buildNotice('n', 'First'), buildNotice('n', 'Second')] },
			)
			const validation = validateProgramDefinition(definition, qualifier, engine)
			expect(validation.errors).toContain('Duplicate notice id "n"')
			qualifier.destroy()
			engine.destroy()
		})

		it('reports a missing ruling scope and a missing notice scope', () => {
			const qualifier = createQualifier()
			const engine = createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
			})
			const definition = buildProgramDefinition(
				'missing-scope-validate',
				'Missing scope validate',
				createQualificationDefinition('q', 'Q', [passThroughPass], {
					rulings: [createRuling('r', 'p', 'r', 'restriction', { scope: 'ghost' })],
				}),
				undefined,
				{ notices: [buildNotice('n', 'N', { scope: 'ghost' })] },
			)
			const validation = validateProgramDefinition(definition, qualifier, engine)
			expect(validation.errors).toContain(
				'Qualification ruling "r" references missing line "ghost"',
			)
			expect(validation.errors).toContain('Notice "n" references missing line "ghost"')
			qualifier.destroy()
			engine.destroy()
		})

		it('errors on a scope present without any authored rating', () => {
			const qualifier = createQualifier()
			const engine = createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
			})
			const definition = buildProgramDefinition(
				'no-rating-scope',
				'No rating scope',
				createQualificationDefinition('q', 'Q', [passThroughPass], {
					rulings: [createRuling('r', 'p', 'r', 'restriction', { scope: 'base' })],
				}),
			)
			const validation = validateProgramDefinition(definition, qualifier, engine)
			expect(validation.errors).toContain('Qualification ruling "r" references missing line "base"')
			qualifier.destroy()
			engine.destroy()
		})

		it('reports empty and duplicate aggregate fields, and an empty partition field', () => {
			const qualifier = createQualifier()
			const engine = createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
			})
			const definition = buildProgramDefinition(
				'aggregate-fields',
				'Aggregate fields',
				passThroughQualification,
				undefined,
				{ aggregate: buildAggregateDefinition([[], 'amount', 'amount'], { partition: [] }) },
			)
			const validation = validateProgramDefinition(definition, qualifier, engine)
			expect(validation.errors).toContain('Aggregate fields must be non-empty')
			expect(validation.errors).toContain('Duplicate aggregate field "amount"')
			expect(validation.errors).toContain('Aggregate partition field must be non-empty')
			qualifier.destroy()
			engine.destroy()
		})

		it('reports an invalid shape when aggregate fields are empty', () => {
			const qualifier = createQualifier()
			const engine = createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
			})
			const definition = buildProgramDefinition(
				'gates-no-fields',
				'Gates no fields',
				passThroughQualification,
				undefined,
				{ aggregate: buildAggregateDefinition([], { gates: cleanAuthority }) },
			)
			const validation = validateProgramDefinition(definition, qualifier, engine)
			expect(validation.valid).toBe(false)
			expect(validation.errors).toContain('Program definition has an invalid shape')
			qualifier.destroy()
			engine.destroy()
		})

		it('prefixes nested qualification errors with "qualification: "', () => {
			const qualifier = createQualifier()
			const engine = createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
			})
			const definition = buildProgramDefinition(
				'nested-q',
				'Nested Q',
				createQualificationDefinition('q', 'Q', [passThroughPass], {
					rulings: [createRuling('r', 'pass-through', 'missing-rule', 'restriction')],
				}),
			)
			const validation = validateProgramDefinition(definition, qualifier, engine)
			expect(validation.errors.some((error) => error.startsWith('qualification: '))).toBe(true)
			qualifier.destroy()
			engine.destroy()
		})

		it('prefixes a nested authority error with "authority: " (quant-only engine)', () => {
			const qualifier = createQualifier()
			const engine = createQuantOnlyEngine()
			const definition = buildProgramDefinition(
				'nested-authority',
				'Nested authority',
				passThroughQualification,
				undefined,
				{ authority: cleanAuthority },
			)
			const validation = validateProgramDefinition(definition, qualifier, engine)
			expect(validation.errors).toContain(
				'authority: No reasoner registered for reasoning "logical"',
			)
			qualifier.destroy()
			engine.destroy()
		})

		it('prefixes a nested aggregate-gates error with "aggregate: " (quant-only engine)', () => {
			const qualifier = createQualifier()
			const engine = createQuantOnlyEngine()
			const definition = buildProgramDefinition(
				'nested-gates',
				'Nested gates',
				passThroughQualification,
				undefined,
				{ aggregate: buildAggregateDefinition(['amount'], { gates: cleanAuthority }) },
			)
			const validation = validateProgramDefinition(definition, qualifier, engine)
			expect(validation.errors).toContain(
				'aggregate: No reasoner registered for reasoning "logical"',
			)
			qualifier.destroy()
			engine.destroy()
		})

		it('is valid for an eligibility-only definition with no scopes', () => {
			const qualifier = createQualifier()
			const engine = createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
			})
			const validation = validateProgramDefinition(
				eligibilityOnlyProgramDefinition,
				qualifier,
				engine,
			)
			expect(validation.valid).toBe(true)
			qualifier.destroy()
			engine.destroy()
		})
	})

	describe('aggregate helpers', () => {
		const subjects = [
			{ id: 'a', amount: 10, location: 'east' },
			{ id: 'b', amount: 20, location: 'west' },
			{ id: 'c', amount: 5, location: 'east' },
		]

		it('sums configured fields without mutating subjects', () => {
			const frozen = subjects.map((subject) => ({ ...subject }))
			const sums = aggregateSums(frozen, ['amount'])
			expect(sums.amount).toBe(35)
			expect(frozen).toEqual(subjects)
		})

		it('partitions groups in first-seen order', () => {
			const groups = aggregateGroups(subjects, ['amount'], 'location')
			expect(groups.map((group) => group.key)).toEqual(['east', 'west'])
			expect(groups[0]?.sums.amount).toBe(15)
		})

		it('builds per-subject aggregate projections', () => {
			const sums = aggregateSums(subjects, ['amount'])
			const groups = aggregateGroups(subjects, ['amount'], 'location')
			const projection = buildAggregateProjection(
				subjects[0] ?? { id: 'a' },
				subjects.length,
				sums,
				groups,
				'location',
			)
			expect(projection.group?.key).toBe('east')
			expect(projection.sums.amount).toBe(35)
		})

		it('builds aggregate gate records', () => {
			const groups = aggregateGroups(subjects, ['amount'], 'location')
			const record = buildAggregateRecord(subjects.length, { amount: 35 }, groups)
			expect(record.aggregate).toEqual({ count: 3, sums: { amount: 35 }, groups })
		})

		it('builds empty sums and complete tallies', () => {
			expect(buildEmptySums(['amount'])).toEqual({ amount: 0 })
			const tallies = buildEmptyTallies(['amount'])
			expect(Object.keys(tallies)).toHaveLength(6)
			expect(tallies.eligible.sums.amount).toBe(0)
		})

		it('completes partial tallies and folds one subject', () => {
			const tallies = completeTallies({ eligible: { count: 1, sums: { amount: 5 } } })
			expect(tallies.referral.count).toBe(0)
			const folded = tallySubject(
				buildEmptyTallies(['amount']),
				buildProgramResult(
					standardProgramDefinition,
					buildQualificationResult({ eligibility: 'eligible' }),
					undefined,
					[],
					'eligible',
				),
				{ id: 'a', amount: 7 },
				['amount'],
			)
			expect(folded.eligible).toEqual({ count: 1, sums: { amount: 7 } })
		})

		it('assembles aggregate results', () => {
			const qualification = buildQualificationResult({ eligibility: 'eligible' })
			const subjectResult = buildProgramResult(
				standardProgramDefinition,
				qualification,
				undefined,
				[],
				'eligible',
			)
			const aggregate = buildAggregateResult(
				standardProgramDefinition,
				[subjectResult],
				[],
				[],
				buildEmptyTallies(['amount']),
				{ amount: 0 },
			)
			expect(aggregate.count).toBe(1)
			expect(aggregate.subjects[0]?.status).toBe('eligible')
		})

		it('folds a failed gate LogicalResult into a failed AggregateResult', () => {
			const qualification = buildQualificationAnswer(standardQualification)
			const subjectResult = buildProgramResult(
				standardProgramDefinition,
				qualification,
				undefined,
				[],
				'eligible',
			)
			const failedGates = {
				...unreadLogicalResult,
				trace: ['gate trace entry'],
				refusals: [{ cause: 'depth' as const, depth: 10 }],
			}
			const aggregate = buildAggregateResult(
				buildAggregateGateProgram(100),
				[subjectResult],
				[],
				[],
				buildEmptyTallies(['amount']),
				{ amount: 0 },
				{ gates: failedGates },
			)
			expect(aggregate.success).toBe(false)
			expect(aggregate.refusals).toEqual([{ cause: 'depth', path: ['aggregate'], depth: 10 }])
			expect(aggregate.trace).toContain('gate trace entry')
		})
	})

	describe('formatGroupKey', () => {
		it('coerces a resolved field to a string', () => {
			expect(formatGroupKey({ location: 'east' }, 'location')).toBe('east')
			expect(formatGroupKey({ code: 1 }, 'code')).toBe('1')
		})

		it('collapses a missing field and an empty string to the same key', () => {
			expect(formatGroupKey({}, 'location')).toBe('')
			expect(formatGroupKey({ location: '' }, 'location')).toBe('')
		})

		it('collides a numeric value with its string form', () => {
			expect(formatGroupKey({ code: 1 }, 'code')).toBe(formatGroupKey({ code: '1' }, 'code'))
		})
	})

	describe('aggregateGroups collisions', () => {
		it('collapses a missing field and an empty string into one group, first-seen order', () => {
			const subjects = [
				{ id: 'a', amount: 1 },
				{ id: 'b', amount: 2, location: '' },
				{ id: 'c', amount: 3, location: 'east' },
			]
			const groups = aggregateGroups(subjects, ['amount'], 'location')
			expect(groups.map((group) => group.key)).toEqual(['', 'east'])
			expect(groups[0]?.count).toBe(2)
		})

		it('collides numeric and string partition keys', () => {
			const subjects = [
				{ id: 'a', amount: 1, code: 1 },
				{ id: 'b', amount: 2, code: '1' },
			]
			const groups = aggregateGroups(subjects, ['amount'], 'code')
			expect(groups).toHaveLength(1)
			expect(groups[0]?.count).toBe(2)
		})
	})

	describe('sumFields', () => {
		it('returns a fresh record and does not mutate the input', () => {
			const sums = { amount: 3 }
			const next = sumFields(sums, { amount: 4 }, ['amount'])
			expect(next).toEqual({ amount: 7 })
			expect(sums).toEqual({ amount: 3 })
			expect(next).not.toBe(sums)
		})

		it('seeds a missing key starting from zero', () => {
			expect(sumFields({}, { amount: 5 }, ['amount'])).toEqual({ amount: 5 })
		})

		it('contributes zero (leaves an unseeded key absent) for NaN, Infinity, -Infinity, strings, and absent values', () => {
			expect(sumFields({}, { amount: Number.NaN }, ['amount'])).toEqual({})
			expect(sumFields({}, { amount: Number.POSITIVE_INFINITY }, ['amount'])).toEqual({})
			expect(sumFields({}, { amount: Number.NEGATIVE_INFINITY }, ['amount'])).toEqual({})
			expect(sumFields({}, { amount: 'text' }, ['amount'])).toEqual({})
			expect(sumFields({}, {}, ['amount'])).toEqual({})
			expect(sumFields({ amount: 3 }, { amount: Number.NaN }, ['amount'])).toEqual({ amount: 3 })
		})
	})

	describe('hostile subjects', () => {
		it('copies an own __proto__/constructor-carrying subject safely in buildQualificationSubject', () => {
			const hostile: Record<string, unknown> = JSON.parse('{"id":"h","__proto__":{"x":1}}')
			const qualified = buildQualificationSubject(hostile, { count: 1, sums: {} })
			expect(Object.hasOwn(qualified, AGGREGATE_KEY)).toBe(true)
			expect(Object.getPrototypeOf(qualified)).toBe(Object.prototype)
			const fresh: Record<string, unknown> = {}
			expect(fresh.x).toBeUndefined()
		})

		it('keys an own-__proto__ subject as an ordinary record in aggregateGroups and formatGroupKey', () => {
			const hostile = JSON.parse('{"id":"h","__proto__":{"location":"nope"},"location":"east"}')
			expect(formatGroupKey(hostile, 'location')).toBe('east')
			const groups = aggregateGroups([hostile], [], 'location')
			expect(groups[0]?.key).toBe('east')
		})
	})

	describe('buildLimitDeterminations', () => {
		it('emits limit determinations only for applied rules', () => {
			const definition = createLogicalDefinition('limits', 'Limits', [
				createRule(
					'fire',
					[createAtom('blocked', 'equals', true)],
					createAtom('limited', 'equals', true),
					{
						description: 'Blocked for {{id}}',
					},
				),
			])
			const engine = createReason({ reasoners: [createLogicalReasoner()], bail: false })
			const resolved = engine.reason({ id: 'risk-1', blocked: true }, definition)
			if (resolved.reasoning !== 'logical') throw new Error('expected logical result')
			const limits = buildLimitDeterminations(definition, resolved, { id: 'risk-1', blocked: true })
			expect(limits).toEqual([
				{
					id: 'fire',
					effect: 'limit',
					state: 'met',
					message: ['Blocked for ', { field: ['id'], actual: 'risk-1' }],
					checks: [
						{
							check: { field: 'blocked', operator: 'equals', value: true },
							state: 'met',
							actual: true,
						},
					],
				},
			])
			expect(limits[0]?.checks).not.toBe(resolved.rules[0]?.checks)
			engine.destroy()
		})

		it('omits message when the applied rule has no description', () => {
			const definition = createLogicalDefinition('limits-no-description', 'Limits no description', [
				createRule(
					'fire',
					[createAtom('blocked', 'equals', true)],
					createAtom('limited', 'equals', true),
				),
			])
			const engine = createReason({ reasoners: [createLogicalReasoner()], bail: false })
			const resolved = engine.reason({ blocked: true }, definition)
			if (resolved.reasoning !== 'logical') throw new Error('expected logical result')
			const limits = buildLimitDeterminations(definition, resolved, { blocked: true })
			expect(limits).toHaveLength(1)
			expect(Object.hasOwn(limits[0] ?? {}, 'message')).toBe(false)
			engine.destroy()
		})

		it('returns an empty list when no rule applies', () => {
			const definition = createLogicalDefinition('limits-never', 'Limits never', [
				createRule(
					'fire',
					[createAtom('blocked', 'equals', true)],
					createAtom('limited', 'equals', true),
					{
						description: 'Blocked',
					},
				),
			])
			const engine = createReason({ reasoners: [createLogicalReasoner()], bail: false })
			const resolved = engine.reason({ blocked: false }, definition)
			if (resolved.reasoning !== 'logical') throw new Error('expected logical result')
			const limits = buildLimitDeterminations(definition, resolved, { blocked: false })
			expect(limits).toEqual([])
			engine.destroy()
		})
	})

	describe('buildNoticeDeterminations edges', () => {
		it('gives a missing token a slot with no value', () => {
			const notices = buildNoticeDeterminations([buildNotice('n', 'Value {{missing}}')], {
				id: 'x',
			})
			expect(notices[0]?.message).toEqual(['Value ', { field: ['missing'], actual: undefined }])
		})

		it('reads a nested path token', () => {
			const notices = buildNoticeDeterminations([buildNotice('n', 'City {{location.city}}')], {
				id: 'x',
				location: { city: 'NYC' },
			})
			expect(notices[0]?.message).toEqual(['City ', { field: ['location', 'city'], actual: 'NYC' }])
		})

		it('holds a number raw, and formats nothing', () => {
			const notices = buildNoticeDeterminations([buildNotice('n', 'Total {{amount}}')], {
				id: 'x',
				amount: 1234567,
			})
			expect(notices[0]?.message).toEqual(['Total ', { field: ['amount'], actual: 1234567 }])
		})
	})

	describe('buildOutcomeProjection edges', () => {
		it('returns scopes that do not alias the source result on mutation', () => {
			const qualification = buildQualificationResult({
				eligibility: 'eligible',
				scopes: { base: 'eligible' },
			})
			const preliminary = buildProgramResult(
				standardProgramDefinition,
				qualification,
				undefined,
				[],
				'eligible',
			)
			const projection = buildOutcomeProjection(preliminary)
			const scopes = projection.scopes
			if (!isRecord(scopes)) throw new Error('Expected scopes record')
			scopes.base = 'ineligible'
			expect(preliminary.qualification.scopes.base).toBe('eligible')
		})
	})

	describe('integration-shaped helper checks', () => {
		it('derives unrated when every line is scoped out through real qualification', () => {
			const qualifier = createQualifier()
			const qualification = qualifier.qualify(
				frameSubject,
				allLinesScopedOutProgramDefinition.qualification,
			)
			expect(deriveStatus(allLinesScopedOutProgramDefinition, qualification, undefined)).toBe(
				'unrated',
			)
			qualifier.destroy()
		})

		it('builds notice determinations for notice definitions', () => {
			const notices = buildNoticeDeterminations(
				noticeProgramDefinition.notices ?? [],
				eligibleSubject,
			)
			expect(notices[0]?.state).toBe('met')
		})

		it('derives conditional status from a real conditional program qualification', () => {
			const qualifier = createQualifier()
			const rater = createRater()
			const qualification = qualifier.qualify(
				conditionalSubject,
				conditionalProgramDefinition.qualification,
			)
			const rating = rater.rate(
				conditionalProgramDefinition.rating?.lines ?? [],
				conditionalSubject,
			)
			expect(deriveStatus(conditionalProgramDefinition, qualification, rating)).toBe('conditional')
			qualifier.destroy()
			rater.destroy()
		})
	})

	describe('buildNotice', () => {
		it('omits absent optional scope', () => {
			const notice = buildNotice('audit', 'Audit')
			expect(notice).toEqual({ id: 'audit', message: 'Audit' })
			expect(Object.hasOwn(notice, 'scope')).toBe(false)
		})

		it('includes scope when provided', () => {
			expect(buildNotice('audit', 'Audit', { scope: 'base' }).scope).toBe('base')
		})
	})

	describe('buildAggregateDefinition', () => {
		it('copies fields and omits absent optional keys', () => {
			const fields: readonly FieldPath[] = ['amount']
			const aggregate = buildAggregateDefinition(fields)
			expect(aggregate.fields).toEqual(['amount'])
			expect(aggregate.fields).not.toBe(fields)
			expect(Object.hasOwn(aggregate, 'partition')).toBe(false)
			expect(Object.hasOwn(aggregate, 'gates')).toBe(false)
		})
	})

	describe('buildProgramDefinition', () => {
		it('copies collections and metadata independently', () => {
			const notices = [buildNotice('audit', 'Audit')]
			const metadata = { tier: 'gold', nested: { value: 1 } }
			const definition = buildProgramDefinition(
				'copy',
				'Copy',
				standardQualification,
				standardRating,
				{
					notices,
					metadata,
				},
			)
			notices.push(buildNotice('extra', 'Extra'))
			metadata.nested.value = 99
			expect(definition.notices).toHaveLength(1)
			expect(definition.metadata).toEqual({ tier: 'gold', nested: { value: 1 } })
		})

		it('keeps an own __proto__ metadata key without touching the copy prototype', () => {
			const metadata = JSON.parse('{"__proto__": {"x": 1}}')
			const definition = buildProgramDefinition(
				'proto',
				'Proto',
				standardQualification,
				standardRating,
				{ metadata },
			)
			const copy = definition.metadata
			if (!isRecord(copy)) {
				throw new Error('expected a record copy')
			}
			expect(Object.getPrototypeOf(copy)).toBe(Object.prototype)
			expect(Object.hasOwn(copy, '__proto__')).toBe(true)
			const descriptor = Object.getOwnPropertyDescriptor(copy, '__proto__')
			expect(descriptor?.value).toEqual({ x: 1 })
			expect(descriptor?.enumerable).toBe(true)
		})
	})
})

describe('isInputFault', () => {
	it('names an input, and leaves a read of the aggregate projection out', () => {
		expect(isInputFault({ reason: 'missing', path: 'age', expected: 'number' })).toBe(true)
		expect(isInputFault({ reason: 'missing', path: ['home', 'city'], expected: 'string' })).toBe(
			true,
		)
		expect(
			isInputFault({ reason: 'missing', path: ['aggregate', 'count'], expected: 'number' }),
		).toBe(false)
	})

	it('reads a plain string as one key, so a dotted name is still an input', () => {
		expect(isInputFault({ reason: 'missing', path: 'aggregate.count', expected: 'number' })).toBe(
			true,
		)
	})
})

describe('isSettledResult', () => {
	const settled = { ...unreadLogicalResult, success: true, conclusion: 'unmet' as const }

	it('reads a successful result with nothing unread as settled', () => {
		expect(isSettledResult(settled)).toBe(true)
	})

	it('refuses a failure, an unread conclusion, and an unread rule', () => {
		expect(isSettledResult({ ...settled, success: false })).toBe(false)
		expect(isSettledResult({ ...settled, conclusion: 'unread' })).toBe(false)
		expect(
			isSettledResult({
				...settled,
				rules: [{ id: 'r', state: 'unread', premises: ['unread'], checks: [] }],
			}),
		).toBe(false)
	})
})

describe('isDefinitionRefusal', () => {
	it('reads each part naming an authoring error', () => {
		expect(isDefinitionRefusal(new ReasonError('INVALID', 'no'))).toBe(true)
		expect(isDefinitionRefusal(new QualifierError('DEFINITION', 'no'))).toBe(true)
		expect(isDefinitionRefusal(new RaterError('DEFINITION', 'no'))).toBe(true)
	})

	it('leaves every other error alone', () => {
		expect(isDefinitionRefusal(new ReasonError('MISSING', 'no'))).toBe(false)
		expect(isDefinitionRefusal(new QualifierError('ENGINE', 'no'))).toBe(false)
		expect(isDefinitionRefusal(new RaterError('MISMATCH', 'no'))).toBe(false)
		expect(isDefinitionRefusal(new Error('no'))).toBe(false)
		expect(isDefinitionRefusal(undefined)).toBe(false)
	})
})

describe('matchesNumberField', () => {
	const shape = objectShape({
		count: numberShape(),
		tier: literalShape([1, 2]),
		word: literalShape(['x']),
		either: unionShape(numberShape(), stringShape()),
		held: optionalShape(numberShape(), { default: 0 }),
		list: arrayShape(numberShape()),
		home: objectShape({ rooms: numberShape() }),
		json: jsonShape(),
	})

	it('answers true where only a number can sit', () => {
		expect(matchesNumberField(shape, 'count')).toBe(true)
		expect(matchesNumberField(shape, 'tier')).toBe(true)
		expect(matchesNumberField(shape, 'held')).toBe(true)
		expect(matchesNumberField(shape, ['list', '0'])).toBe(true)
		expect(matchesNumberField(shape, ['home', 'rooms'])).toBe(true)
	})

	it('answers false where something else can sit', () => {
		expect(matchesNumberField(shape, 'word')).toBe(false)
		expect(matchesNumberField(shape, 'either')).toBe(false)
		expect(matchesNumberField(shape, 'list')).toBe(false)
		expect(matchesNumberField(shape, 'home')).toBe(false)
		expect(matchesNumberField(shape, 'ghost')).toBe(false)
		expect(matchesNumberField(shape, ['count', 'part'])).toBe(false)
	})

	it('leaves an untyped field to the gap check', () => {
		expect(matchesNumberField(shape, 'json')).toBe(true)
	})
})

describe('buildAggregateResult, on what its parts say', () => {
	it('reads a gate that failed and named nothing as silent', () => {
		const aggregate = buildAggregateResult(
			buildAggregateGateProgram(100),
			[],
			[],
			[],
			buildEmptyTallies([]),
			{},
			{ gates: unreadLogicalResult },
		)
		expect(aggregate.success).toBe(false)
		expect(aggregate.refusals).toEqual([{ cause: 'silent', path: ['aggregate'] }])
	})

	it('reads a refusal a gate names as failure, whatever the gate calls success', () => {
		const definition = buildAggregateGateProgram(100)
		const gates = definition.aggregate?.gates
		if (gates === undefined) throw new Error('The aggregate-gate program declares gates')
		const aggregate = buildAggregateResult(
			definition,
			[],
			[],
			[],
			buildEmptyTallies([]),
			{},
			{ gates: buildLogicalAnswer(gates, { refusals: [{ cause: 'depth', depth: 10 }] }) },
		)
		expect(aggregate.success).toBe(false)
		expect(aggregate.refusals).toEqual([
			{ cause: 'depth', path: ['aggregate'], depth: 10 },
			{ cause: 'malformed', path: ['aggregate'] },
		])
	})

	it('reads a gate result beside a definition with no gates as malformed', () => {
		const aggregate = buildAggregateResult(
			standardProgramDefinition,
			[],
			[],
			[],
			buildEmptyTallies([]),
			{},
			{ gates: { ...unreadLogicalResult, refusals: [{ cause: 'depth', depth: 10 }] } },
		)
		expect(aggregate.refusals).toEqual([
			{ cause: 'depth', path: ['aggregate'], depth: 10 },
			{ cause: 'malformed', path: ['aggregate'] },
		])
	})

	it('reads a subject that failed and named nothing as silent, once', () => {
		const subject = buildProgramResult(
			standardProgramDefinition,
			buildQualificationAnswer(standardQualification),
			undefined,
			[],
			'eligible',
		)
		const failed = { ...subject, success: false }
		const aggregate = buildAggregateResult(
			standardProgramDefinition,
			[failed, subject, failed],
			[],
			[],
			buildEmptyTallies([]),
			{},
		)
		expect(aggregate.success).toBe(false)
		expect(aggregate.refusals).toEqual([{ cause: 'silent', path: ['aggregate'] }])
	})
})

describe('collectValidation', () => {
	const invalid = {
		errors: ['authority: Reason engine returned invalid validation result'],
		warnings: [],
	}

	it('gives each text under the part', () => {
		const answer = { valid: false, errors: ['a'], warnings: ['b'] }
		expect(collectValidation('authority', 'Reason engine', answer)).toEqual({
			errors: ['authority: a'],
			warnings: ['authority: b'],
		})
		const valid = { valid: true, errors: [], warnings: [] }
		expect(collectValidation('authority', 'Reason engine', valid)).toEqual({
			errors: [],
			warnings: [],
		})
	})

	it('refuses an answer that is none, and one that is not valid and names nothing', () => {
		const revocable = Proxy.revocable({}, {})
		revocable.revoke()
		for (const answer of [
			...[undefined, null, 1, [], {}, revocable.proxy],
			{ valid: true, errors: [1], warnings: [] },
			{ valid: false, errors: [], warnings: [] },
		]) {
			expect(collectValidation('authority', 'Reason engine', answer)).toEqual(invalid)
		}
	})

	it('reads the answer once', () => {
		const answer = { valid: false, errors: ['a'], warnings: [] }
		for (const [member, later] of [
			['errors', []],
			['valid', true],
		] as const) {
			const shifting = createShiftingAnswer(answer, member, later)
			expect(collectValidation('authority', 'Reason engine', shifting).errors).toEqual([
				'authority: a',
			])
		}
	})
})

describe('settleVerdict', () => {
	const fault = { reason: 'missing', path: 'age', expected: 'number' } as const
	const refusal = { cause: 'depth', depth: 10 } as const
	const contradiction = { cause: 'malformed', rule: 'r' } as const

	it('returns a part whose verdict agrees with what it names', () => {
		for (const part of [
			{ success: true, refusals: [], faults: [] },
			{ success: false, refusals: [refusal], faults: [] },
			{ success: false, refusals: [], faults: [fault] },
		]) {
			expect(settleVerdict(part)).toBe(part)
		}
		const failed = { success: false, refusals: [refusal], faults: [] }
		expect(settleVerdict(failed, [contradiction])).toBe(failed)
	})

	it('fails a success beside a refusal, a fault, or a contradiction, and names a silent failure', () => {
		const success = { success: true, refusals: [], faults: [] }
		expect(settleVerdict({ ...success, refusals: [refusal] }).refusals).toEqual([
			refusal,
			{ cause: 'malformed' },
		])
		expect(settleVerdict({ ...success, faults: [fault] })).toEqual({
			success: false,
			refusals: [{ cause: 'malformed' }],
			faults: [fault],
		})
		expect(settleVerdict(success, [contradiction])).toEqual({
			success: false,
			refusals: [contradiction],
			faults: [],
		})
		expect(settleVerdict({ ...success, success: false, extra: 1 }, [contradiction])).toEqual({
			success: false,
			refusals: [{ cause: 'silent' }],
			faults: [],
			extra: 1,
		})
	})
})

describe('collectAddedRefusals', () => {
	it('names what settling added, a failure on its own word, and nothing for a success', () => {
		const part = { success: true, refusals: [], faults: [] }
		expect(collectAddedRefusals('cap', part, part)).toEqual([])
		const value = { cause: 'value', actual: 1 } as const
		const beside = { ...part, refusals: [value] }
		expect(collectAddedRefusals('cap', beside, settleVerdict(beside))).toEqual([
			{ cause: 'malformed', path: ['cap'] },
		])
		const failed = { ...beside, success: false }
		expect(collectAddedRefusals('cap', failed, settleVerdict(failed))).toEqual([
			{ cause: 'malformed', path: ['cap'] },
		])
		const silent = { ...part, success: false }
		expect(collectAddedRefusals('cap', silent, settleVerdict(silent))).toEqual([
			{ cause: 'silent', path: ['cap'] },
		])
	})
})

describe('settleQualification', () => {
	const cap = createQuantitativeDefinition('cap', 'Cap', [
		createFactorGroup('limit', 'sum', [createStaticFactor('base', 1)]),
	])
	const gates = createLogicalDefinition('gates', 'Gates', [
		createRule('a', [createAtom('x', 'equals', 1)], createAtom('blocked', 'equals', true)),
		createRule('b', [createAtom('y', 'equals', 1)], createAtom('marked', 'equals', true)),
	])
	const later = createLogicalDefinition('later', 'Later', [
		createRule('c', [createAtom('z', 'equals', 1)], createAtom('noted', 'equals', true)),
	])
	const definition = createQualificationDefinition('q', 'Q', [cap, gates, later], {
		rulings: [
			createRuling('a-ruling', 'gates', 'a', 'restriction'),
			createRuling('b-ruling', 'gates', 'b', 'condition'),
			createRuling('c-ruling', 'later', 'c', 'referral'),
		],
	})
	const answer = buildQualificationAnswer(definition)

	it('returns a whole answer as it came, and settles a settled one no further', () => {
		expect(settleQualification(answer, definition)).toBe(answer)
		const settled = settleQualification({ ...answer, findings: [] }, definition)
		expect(settleQualification(settled, definition)).toBe(settled)
	})

	it('names each ruling and each quantitative pass a success omits', () => {
		const settled = settleQualification({ ...answer, findings: [], derivations: [] }, definition)
		expect(settled.success).toBe(false)
		expect(settled.eligibility).toBe('referral')
		expect(settled.refusals).toEqual([
			{ cause: 'malformed', path: ['cap'] },
			{ cause: 'malformed', path: ['gates'], rule: 'a' },
			{ cause: 'malformed', path: ['gates'], rule: 'b' },
			{ cause: 'malformed', path: ['later'], rule: 'c' },
		])
	})

	it('asks nothing of a pass after the one whose unscoped restriction is met', () => {
		const met = answer.findings
			.filter(({ pass }) => pass === 'gates')
			.map((finding) => ({ ...finding, state: finding.rule === 'a' ? 'met' : finding.state }))
		const denied = { ...answer, eligibility: 'ineligible', findings: met } as const
		expect(settleQualification(denied, definition)).toBe(denied)
		const scoped = { ...denied, findings: met.map((finding) => ({ ...finding, scope: 'wind' })) }
		expect(settleQualification(scoped, definition).refusals).toEqual([
			{ cause: 'malformed', path: ['later'], rule: 'c' },
		])
		const bare = { ...denied, findings: met.filter(({ rule }) => rule === 'a') }
		expect(settleQualification(bare, definition).refusals).toEqual([
			{ cause: 'malformed', path: ['gates'], rule: 'b' },
		])
		expect(settleQualification(bare, definition).eligibility).toBe('ineligible')
	})

	it('asks nothing of a failure, and no ruling on a pass the definition does not hold', () => {
		const failed = {
			...answer,
			success: false,
			findings: [],
			refusals: [{ cause: 'depth' }],
			eligibility: 'referral',
		} as const
		expect(settleQualification(failed, definition)).toBe(failed)
		const dangling = createQualificationDefinition(
			'q',
			'Q',
			[createLogicalDefinition('p', 'P', [])],
			{
				rulings: [createRuling('x', 'gone', 'x', 'referral')],
			},
		)
		const empty = buildQualificationResult({ eligibility: 'eligible' })
		expect(settleQualification(empty, dangling)).toBe(empty)
	})

	it("settles each derivation's own verdict, and carries what that contradicts", () => {
		const derivation = { id: 'cap', value: 1, success: true, trace: [], refusals: [], faults: [] }
		const fault = { reason: 'missing', path: 'age', expected: 'number' } as const
		const entries = [
			[
				{ ...derivation, value: Number.NaN },
				{ cause: 'malformed', actual: Number.NaN },
			],
			[{ ...derivation, faults: [fault] }, { cause: 'malformed' }],
			[{ ...derivation, success: false }, { cause: 'silent' }],
		] as const
		for (const [entry, refusal] of entries) {
			const settled = settleQualification({ ...answer, derivations: [entry] }, definition)
			expect(settled.derivations[0]?.success).toBe(false)
			expect(settled.derivations[0]?.refusals).toEqual([refusal])
			expect(settled.refusals).toEqual([{ ...refusal, path: ['cap'] }])
		}
	})

	it('names each unread finding of a success', () => {
		const findings = answer.findings.map((finding) => ({ ...finding, state: 'unread' as const }))
		expect(settleQualification({ ...answer, findings }, definition).refusals).toEqual([
			{ cause: 'malformed', path: ['gates'], rule: 'a' },
			{ cause: 'malformed', path: ['gates'], rule: 'b' },
			{ cause: 'malformed', path: ['later'], rule: 'c' },
		])
	})
})

describe('settleRating', () => {
	const line = buildLineDefinition(
		'line',
		'Line',
		createQuantitativeDefinition('rate', 'Rate', [
			createFactorGroup('drivers', 'sum', [
				createStaticFactor('a', 1),
				createStaticFactor('b', 1),
				createStaticFactor('off', 1, { enabled: false }),
			]),
			createFactorGroup('off', 'sum', [createStaticFactor('c', 1)], { enabled: false }),
		]),
	)
	const whole = buildLineAnswer(line)
	const answer = buildRatingResult({ lines: [whole], total: 1 })

	it('returns a whole answer as it came, and settles a settled one no further', () => {
		expect(settleRating(answer, [line])).toBe(answer)
		const settled = settleRating({ ...answer, lines: [] }, [line])
		expect(settleRating(settled, [line])).toBe(settled)
	})

	it('names each enabled group and factor a line omits, on the worksheet and the rating', () => {
		const groups = whole.worksheet.groups
		const bare = groups
			.filter(({ id }) => id === 'drivers')
			.map((group) => ({ ...group, factors: group.factors.filter(({ id }) => id === 'a') }))
		const factor = { cause: 'malformed', group: 'drivers', factor: 'b' }
		const partial = settleRating({ ...answer, lines: [buildLineAnswer(line, { groups: bare })] }, [
			line,
		])
		expect(partial.lines[0]?.worksheet.refusals).toEqual([factor])
		expect(partial.lines[0]?.worksheet.success).toBe(false)
		expect(Object.hasOwn(partial.lines[0] ?? {}, 'amount')).toBe(false)
		expect(Object.hasOwn(partial, 'total')).toBe(false)
		expect(partial.refusals).toEqual([{ ...factor, path: ['line'] }])
		const none = settleRating({ ...answer, lines: [buildLineAnswer(line, { groups: [] })] }, [line])
		expect(none.refusals).toEqual([{ cause: 'malformed', path: ['line'], group: 'drivers' }])
	})

	it('names each line it omits, and each it was not asked for', () => {
		const ghost = { ...whole, id: 'ghost' }
		expect(settleRating({ ...answer, lines: [ghost] }, [line]).refusals).toEqual([
			{ cause: 'malformed', path: ['line'] },
			{ cause: 'malformed', path: ['ghost'] },
		])
	})

	it("settles each worksheet's own verdict, and carries what that contradicts", () => {
		const value = { cause: 'value' } as const
		const entries = [
			[{ value: Number.NaN }, [{ cause: 'malformed', actual: Number.NaN }], 'malformed'],
			[{ refusals: [value] }, [value, { cause: 'malformed' }], 'malformed'],
			[{ success: false }, [{ cause: 'silent' }], 'silent'],
			[{ success: false, refusals: [value] }, [value], 'malformed'],
		] as const
		for (const [overrides, refusals, cause] of entries) {
			const settled = settleRating({ ...answer, lines: [buildLineAnswer(line, overrides)] }, [line])
			expect(settled.lines[0]?.worksheet.refusals).toEqual(refusals)
			expect(settled.lines[0]?.worksheet.success).toBe(false)
			expect(settled.lines[0]?.amount).toBeUndefined()
			expect(settled.refusals.map((entry) => [entry.cause, entry.path])).toEqual([
				[cause, ['line']],
			])
			expect(settled.total).toBeUndefined()
		}
	})

	it('refuses a total that is not finite, and asks nothing more of a failure', () => {
		expect(settleRating({ ...answer, total: Number.NaN }, [line])).toEqual({
			...buildRatingResult({ lines: [whole], success: false }),
			refusals: [{ cause: 'malformed', actual: Number.NaN }],
		})
		const refusals = [{ cause: 'value', path: ['line'] }] as const
		const failed = buildRatingResult({ success: false, refusals })
		expect(settleRating(failed, [line])).toBe(failed)
		expect(settleRating(buildRatingResult({ success: false }), []).refusals).toEqual([
			{ cause: 'silent' },
		])
	})
})

describe('collectQualificationRefusals', () => {
	const count = { reason: 'missing', path: ['aggregate', 'count'], expected: 'number' } as const
	const finding = {
		id: 'big',
		pass: 'gates',
		rule: 'big',
		effect: 'referral',
		state: 'unread',
		checks: [
			{ check: createCheck('age', 'from', 18), state: 'unread', actual: undefined },
			{
				check: createCheck(['aggregate', 'count'], 'above', 0),
				state: 'unread',
				actual: 'many',
			},
		],
	} as const

	it('names the pass, the rule, and the check that read the projection', () => {
		const result = buildQualificationResult({
			eligibility: 'referral',
			success: false,
			findings: [finding],
			faults: [count, { reason: 'missing', path: 'age', expected: 'number' }],
		})
		expect(collectQualificationRefusals(result)).toEqual([
			{
				cause: 'unread',
				path: ['qualification', 'gates'],
				rule: 'big',
				field: ['aggregate', 'count'],
				operator: 'above',
				actual: 'many',
			},
		])
	})

	it('names the pass of a derivation that faulted, and no pass where nothing says which', () => {
		const derivation = {
			id: 'size',
			value: 0,
			success: false,
			trace: [],
			refusals: [],
			faults: [count],
		}
		const result = buildQualificationResult({
			eligibility: 'referral',
			success: false,
			derivations: [derivation],
			faults: [count],
		})
		expect(collectQualificationRefusals(result)).toEqual([
			{ cause: 'unread', path: ['qualification', 'size'], field: ['aggregate', 'count'] },
		])
		expect(collectQualificationRefusals({ ...result, derivations: [] })).toEqual([
			{ cause: 'unread', path: ['qualification'], field: ['aggregate', 'count'] },
		])
	})

	it('opens each own path with the part, and leaves an input to the faults', () => {
		const result = buildQualificationResult({
			eligibility: 'referral',
			success: false,
			refusals: [
				{ cause: 'depth', path: ['gates'] },
				{ cause: 'thrown', message: 'no' },
			],
			faults: [{ reason: 'missing', path: 'age', expected: 'number' }],
		})
		expect(collectQualificationRefusals(result)).toEqual([
			{ cause: 'depth', path: ['qualification', 'gates'] },
			{ cause: 'thrown', path: ['qualification'], message: 'no' },
		])
	})
})

describe('collectRatingRefusals', () => {
	const count = { reason: 'missing', path: ['aggregate', 'count'], expected: 'number' } as const
	const factored = buildFactorProgram([createFieldFactor('size', ['aggregate', 'count'])])

	it('names each line that read the projection, and the factor its definition holds', () => {
		const failed = { success: false, faults: [count] }
		const result = buildRatingResult({
			success: false,
			lines: [buildRatedLine('line', failed), buildRatedLine('other', failed)],
			faults: [count],
		})
		const line = { cause: 'unread', path: ['rating', 'line'], field: ['aggregate', 'count'] }
		expect(collectRatingRefusals(result, factored.rating)).toEqual([
			{ ...line, group: 'drivers', factor: 'size' },
			{ ...line, path: ['rating', 'other'] },
		])
		expect(collectRatingRefusals(result)[0]).toEqual(line)
	})

	it('names no line where none holds the fault, and leaves an input to the faults', () => {
		const input = { reason: 'missing', path: 'age', expected: 'number' } as const
		expect(
			collectRatingRefusals(buildRatingResult({ success: false, faults: [count, input] })),
		).toEqual([{ cause: 'unread', path: ['rating'], field: ['aggregate', 'count'] }])
	})

	it('opens each own path with the part', () => {
		const refusals = [
			{ cause: 'value', path: ['line'] },
			{ cause: 'value', actual: Number.NaN },
		] as const
		expect(collectRatingRefusals(buildRatingResult({ success: false, refusals }))).toEqual([
			{ cause: 'value', path: ['rating', 'line'] },
			{ cause: 'value', path: ['rating'], actual: Number.NaN },
		])
		expect(collectRatingRefusals(buildRatingResult({ total: 0 }))).toEqual([])
	})
})

describe('collectLogicalRefusals', () => {
	const never = { id: 'never', state: 'unmet', premises: ['unmet'], checks: [] } as const
	const total = { reason: 'missing', path: ['outcome', 'total'], expected: 'number' } as const

	it('adds nothing to an answer that holds', () => {
		expect(
			collectLogicalRefusals('authority', buildLogicalAnswer(cleanAuthority), cleanAuthority),
		).toEqual([])
	})

	it('opens each path with the part alone, whatever the definition is called', () => {
		const answer = buildLogicalAnswer(cleanAuthority, {
			success: false,
			refusals: [{ cause: 'depth', depth: 10 }],
		})
		expect(collectLogicalRefusals('aggregate', answer, cleanAuthority)).toEqual([
			{ cause: 'depth', path: ['aggregate'], depth: 10 },
		])
	})

	it('names the rule and the check of an unread projection, and neither where nothing says', () => {
		const answer = buildLogicalAnswer(cleanAuthority, {
			success: false,
			conclusion: 'unread',
			rules: [
				{
					...never,
					state: 'unread',
					checks: [
						{
							check: createCheck(['outcome', 'total'], 'above', 1),
							state: 'unread',
							actual: undefined,
						},
					],
				},
			],
			faults: [total, { ...total, path: ['outcome', 'scopes'] }],
		})
		expect(collectLogicalRefusals('authority', answer, cleanAuthority)).toEqual([
			{
				cause: 'unread',
				path: ['authority'],
				rule: 'never',
				field: ['outcome', 'total'],
				operator: 'above',
			},
			{ cause: 'unread', path: ['authority'], field: ['outcome', 'scopes'] },
		])
	})

	it('refuses a met rule the definition does not hold, on a failure as on a success', () => {
		const ghost = { ...never, id: 'ghost', state: 'met' } as const
		const answer = buildLogicalAnswer(cleanAuthority, { rules: [never, ghost] })
		const refusal = { cause: 'malformed', path: ['authority'], rule: 'ghost' }
		expect(collectLogicalRefusals('authority', answer, cleanAuthority)).toEqual([refusal])
		const failed = { ...answer, success: false, refusals: [{ cause: 'depth' as const }] }
		expect(collectLogicalRefusals('authority', failed, cleanAuthority)).toEqual([
			{ cause: 'depth', path: ['authority'] },
			refusal,
		])
		const unmet = { ...answer, rules: [never, { ...ghost, state: 'unmet' as const }] }
		expect(collectLogicalRefusals('authority', unmet, cleanAuthority)).toEqual([])
	})

	it('refuses an unsettled conclusion once, and an answer with no definition', () => {
		const answer = buildLogicalAnswer(cleanAuthority, { conclusion: 'unread' })
		expect(collectLogicalRefusals('authority', answer, cleanAuthority)).toEqual([
			{ cause: 'malformed', path: ['authority'] },
		])
		const omitted = { ...answer, rules: [] }
		expect(collectLogicalRefusals('authority', omitted, cleanAuthority)).toEqual([
			{ cause: 'malformed', path: ['authority'], rule: 'never' },
		])
		expect(collectLogicalRefusals('authority', buildLogicalAnswer(cleanAuthority))).toEqual([
			{ cause: 'malformed', path: ['authority'] },
		])
	})
})

describe('matchesUnreadCheck', () => {
	const check = createCheck(['aggregate', 'count'], 'above', 0)

	it('matches an unread check of the field, and no settled one or other field', () => {
		const unread = { check, state: 'unread', actual: undefined } as const
		expect(matchesUnreadCheck(unread, ['aggregate', 'count'])).toBe(true)
		expect(matchesUnreadCheck({ ...unread, state: 'met' }, ['aggregate', 'count'])).toBe(false)
		expect(matchesUnreadCheck(unread, ['aggregate', 'sums'])).toBe(false)
	})
})

describe('faultToRefusal', () => {
	const fault = { reason: 'missing', path: ['outcome', 'total'], expected: 'number' } as const
	const check = createCheck(['outcome', 'total'], 'above', 1)

	it('holds the path, what located it, and the field, and no member it was not given', () => {
		expect(faultToRefusal(fault, ['rating', 'line'], { group: 'g', factor: 'f' })).toStrictEqual({
			cause: 'unread',
			path: ['rating', 'line'],
			group: 'g',
			factor: 'f',
			field: ['outcome', 'total'],
		})
	})

	it("holds the check's operator, and what it read only when it read something", () => {
		const refusal = {
			cause: 'unread',
			path: ['authority'],
			field: ['outcome', 'total'],
			operator: 'above',
		}
		expect(
			faultToRefusal(fault, ['authority'], {}, { check, state: 'unread', actual: undefined }),
		).toStrictEqual(refusal)
		expect(
			faultToRefusal(fault, ['authority'], {}, { check, state: 'unread', actual: null }),
		).toStrictEqual({ ...refusal, actual: null })
	})
})

describe('projectDetermination', () => {
	it('projects each slot and check, and leaves the authored texts', () => {
		expect(projectDetermination(DETERMINATION)).toEqual({
			id: 'limit',
			effect: 'limit',
			state: 'met',
			message: ['Total ', { field: ['outcome', 'total'], actual: null }],
			checks: [
				{
					check: { field: ['outcome', 'total'], operator: 'above', value: undefined },
					state: 'met',
					actual: undefined,
				},
			],
		})
	})

	it('keeps an absent message absent', () => {
		const { message: _message, ...bare } = DETERMINATION
		expect(Object.hasOwn(projectDetermination(bare), 'message')).toBe(false)
	})
})

describe('buildRefusedQualification', () => {
	it('stands in for a refused subject with what the door said and nothing found', () => {
		const fault = { reason: 'extra', path: 'x' } as const
		const refused = buildRefusedQualification(
			createQualificationDefinition('q', 'Q', [passThroughPass]),
			{
				faults: [fault],
				repairs: [],
				defaulted: [],
				refusals: [{ cause: 'definition' }],
			},
		)
		expect(refused).toEqual({
			id: 'q',
			name: 'Q',
			eligibility: 'referral',
			scopes: {},
			findings: [],
			derivations: [],
			success: false,
			trace: [],
			refusals: [{ cause: 'definition' }],
			faults: [fault],
			repairs: [],
			defaulted: [],
		})
	})
})

describe('findAggregateGap', () => {
	const shape = objectShape({
		whole: numberShape(),
		absent: optionalShape(numberShape()),
		filled: optionalShape(numberShape(), { default: 0 }),
		empty: nullableShape(numberShape()),
		none: nullShape(),
		json: jsonShape(),
		raw: rawShape({}),
		either: unionShape(numberShape(), stringShape()),
		maybe: unionShape(numberShape(), nullShape()),
		wrapped: unionShape(numberShape(), nullableShape(stringShape())),
		home: objectShape({ rooms: numberShape(), wing: optionalShape(numberShape()) }),
		list: arrayShape(numberShape()),
	})

	it('finds no gap in a field that always holds a value', () => {
		expect(findAggregateGap(shape, 'whole')).toBeUndefined()
		expect(findAggregateGap(shape, 'filled')).toBeUndefined()
		expect(findAggregateGap(shape, 'either')).toBeUndefined()
		expect(findAggregateGap(shape, ['home', 'rooms'])).toBeUndefined()
	})

	it('finds a field the shape lets be absent', () => {
		expect(findAggregateGap(shape, 'absent')).toBe('may be absent')
		expect(findAggregateGap(shape, 'ghost')).toBe('may be absent')
		expect(findAggregateGap(shape, ['home', 'wing'])).toBe('may be absent')
		expect(findAggregateGap(shape, ['home', 'ghost'])).toBe('may be absent')
	})

	it('finds a path past a value, which the value cannot hold', () => {
		expect(findAggregateGap(shape, ['whole', 'part'])).toBe('may be absent')
		expect(findAggregateGap(shape, ['list', '0'])).toBe('may be absent')
	})

	it('reads a path through every arm of a union', () => {
		const box = objectShape({
			box: unionShape(
				objectShape({ amount: numberShape() }),
				objectShape({ label: stringShape() }),
			),
			both: unionShape(
				objectShape({ amount: numberShape() }),
				objectShape({ amount: numberShape(), label: stringShape() }),
			),
		})
		expect(findAggregateGap(box, ['box', 'amount'])).toBe('may be absent')
		expect(findAggregateGap(box, ['both', 'amount'])).toBeUndefined()
	})

	it('reads an array index the minimum length guarantees as held', () => {
		const lists = objectShape({
			some: arrayShape(numberShape(), { min: 2 }),
			any: arrayShape(numberShape()),
		})
		expect(findAggregateGap(lists, ['some', '0'])).toBeUndefined()
		expect(findAggregateGap(lists, ['some', '1'])).toBeUndefined()
		expect(findAggregateGap(lists, ['some', '2'])).toBe('may be absent')
		expect(findAggregateGap(lists, ['some', 'x'])).toBe('may be absent')
		expect(findAggregateGap(lists, ['any', '0'])).toBe('may be absent')
	})

	it('finds a field the shape lets be null, a json and a raw field included', () => {
		expect(findAggregateGap(shape, 'empty')).toBe('may be null')
		expect(findAggregateGap(shape, 'none')).toBe('may be null')
		expect(findAggregateGap(shape, 'json')).toBe('may be null')
		expect(findAggregateGap(shape, 'raw')).toBe('may be null')
		expect(findAggregateGap(shape, 'maybe')).toBe('may be null')
		expect(findAggregateGap(shape, 'wrapped')).toBe('may be null')
	})
})

describe('scanProgramShape', () => {
	const empty = passThroughQualification

	it('reads nothing with no shape, and still refuses a shape nested under the program', () => {
		expect(scanProgramShape(buildProgramDefinition('p', 'P', empty))).toEqual({
			errors: [],
			warnings: [],
		})
		const nested = createQualificationDefinition('q', 'Q', [passThroughPass], {
			shape: objectShape({ id: stringShape() }),
		})
		expect(scanProgramShape(buildProgramDefinition('p', 'P', nested)).errors).toEqual([
			'Qualification may not carry a shape: a program reads its subject once, at its own door',
		])
	})

	it('refuses an aggregate field and a partition that may hold no value', () => {
		const definition = buildProgramDefinition('p', 'P', empty, undefined, {
			shape: objectShape({ amount: jsonShape(), region: optionalShape(stringShape()) }),
			aggregate: buildAggregateDefinition(['amount'], { partition: 'region' }),
		})
		expect(scanProgramShape(definition).errors).toEqual([
			'Aggregate field "amount" may be null',
			'Aggregate field "region" may be absent',
		])
	})

	it('refuses a summed field no number can fill, and allows the partition to be text', () => {
		const definition = buildProgramDefinition('p', 'P', empty, undefined, {
			shape: objectShape({
				name: stringShape(),
				flag: booleanShape(),
				list: arrayShape(numberShape()),
				home: objectShape({ rooms: numberShape() }),
				count: numberShape(),
				tier: literalShape([1, 2]),
				rooms: optionalShape(numberShape(), { default: 0 }),
				region: stringShape(),
			}),
			aggregate: buildAggregateDefinition(
				['name', 'flag', 'list', 'home', 'count', 'tier', 'rooms', ['home', 'rooms']],
				{ partition: 'region' },
			),
		})
		expect(scanProgramShape(definition).errors).toEqual([
			'Aggregate field "name" may hold no number',
			'Aggregate field "flag" may hold no number',
			'Aggregate field "list" may hold no number',
			'Aggregate field "home" may hold no number',
		])
	})

	it('reads a literal and a union by what they hold, and a list by its elements', () => {
		const definition = buildProgramDefinition('p', 'P', empty, undefined, {
			shape: objectShape({
				word: literalShape(['x']),
				mixed: literalShape(['x', 1]),
				numeric: literalShape([1, 2]),
				either: unionShape(numberShape(), stringShape()),
				numbers: unionShape(numberShape(), literalShape([1])),
				amounts: arrayShape(numberShape(), { min: 1 }),
			}),
			aggregate: buildAggregateDefinition([
				'word',
				'mixed',
				'numeric',
				'either',
				'numbers',
				['amounts', '0'],
			]),
		})
		expect(scanProgramShape(definition).errors).toEqual([
			'Aggregate field "word" may hold no number',
			'Aggregate field "mixed" may hold no number',
			'Aggregate field "either" may hold no number',
		])
	})

	it('leaves a read of the aggregate projection to the program, but not a name that looks like one', () => {
		const shape = objectShape({ id: stringShape() })
		const projected = createLogicalDefinition('gates', 'Gates', [
			createRule(
				'r',
				[createAtom(['aggregate', 'count'], 'above', 0)],
				createAtom('ok', 'equals', true),
			),
		])
		const dotted = createLogicalDefinition('gates', 'Gates', [
			createRule(
				'r',
				[createAtom('aggregate.count', 'above', 0)],
				createAtom('ok', 'equals', true),
			),
		])
		expect(
			scanProgramShape(
				buildProgramDefinition(
					'p',
					'P',
					createQualificationDefinition('q', 'Q', [projected]),
					undefined,
					{
						shape,
					},
				),
			).errors,
		).toEqual([])
		expect(
			scanProgramShape(
				buildProgramDefinition(
					'p',
					'P',
					createQualificationDefinition('q', 'Q', [dotted]),
					undefined,
					{
						shape,
					},
				),
			).errors,
		).toEqual(['Field "aggregate.count" is read, and the shape does not declare it'])
	})

	it('reads each token a notice reads, and accepts a declared one', () => {
		const definition = buildProgramDefinition('p', 'P', empty, undefined, {
			shape: objectShape({ id: stringShape() }),
			notices: [buildNotice('fine', 'Hello {{ id }}'), buildNotice('typo', '{{id}} and {{nam}}')],
		})
		expect(scanProgramShape(definition).errors).toEqual([
			'Notice "typo" reads "nam", and the shape does not declare it',
		])
	})

	it('projects AggregateSummary without leaking subjects or extra keys', () => {
		const program = createProgram(
			buildProgramDefinition(
				'summary-proj',
				'Summary proj',
				passThroughQualification,
				buildRatingDefinition('r', 'R', [baseLine]),
			),
		)
		try {
			const batch = program.execute([{ id: 's1', licensed: true }])
			const projected = projectAggregateSummary(Object.assign({}, batch, { extraKey: 'ignored' }))
			expect(aggregateSummaryContract.is(projected)).toBe(true)
			expect(isRecord(projected) && Object.hasOwn(projected, 'subjects')).toBe(false)
			expect(isRecord(projected) && Object.hasOwn(projected, 'extraKey')).toBe(false)
		} finally {
			program.destroy()
		}
	})
})

describe('extendProgramDefinition', () => {
	it('replaces matching notices in place, appends new notices, omits absent optional keys, and leaves frozen inputs unmutated', () => {
		const first = buildNotice('min', 'Original minimum')
		const second = buildNotice('cap', 'Cap applies', { scope: 'base' })
		const base = Object.freeze(
			buildProgramDefinition(
				'p1',
				'Original',
				passThroughQualification,
				buildRatingDefinition('r', 'R', [baseLine]),
				{
					description: 'Base program',
					notices: Object.freeze([first, second]),
					metadata: { tier: 1 },
				},
			),
		)

		const extended = extendProgramDefinition(base, {
			name: 'Extended',
			notices: [
				buildNotice('min', 'Updated minimum', { scope: 'base' }),
				buildNotice('audit', 'Audit required'),
			],
		})

		expect(extended.id).toBe('p1')
		expect(extended.name).toBe('Extended')
		expect(extended.description).toBe('Base program')
		expect(extended.metadata).toEqual({ tier: 1 })
		expect(extended.metadata).not.toBe(base.metadata)
		expect('authority' in extended).toBe(false)
		expect('aggregate' in extended).toBe(false)
		expect('shape' in extended).toBe(false)
		expect(extended.notices?.map((notice) => [notice.id, notice.message, notice.scope])).toEqual([
			['min', 'Updated minimum', 'base'],
			['cap', 'Cap applies', 'base'],
			['audit', 'Audit required', undefined],
		])
		expect(base.notices?.length).toBe(2)
		expect(base.notices?.[0]?.message).toBe('Original minimum')

		const bare = extendProgramDefinition(
			buildProgramDefinition('bare', 'Bare', passThroughQualification),
			{ description: 'With description' },
		)
		expect('notices' in bare).toBe(false)
		expect('rating' in bare).toBe(false)
		expect('metadata' in bare).toBe(false)
	})
})

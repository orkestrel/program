import { attempt } from '@orkestrel/contract'
import { describe, expect, it } from 'vitest'
import {
	buildAggregateDefinition,
	buildEmptyTallies,
	buildNotice,
	buildProgramDefinition,
	createProgram,
	isAggregateDefinition,
	isAggregateGroup,
	isAggregateResult,
	isAggregateSummary,
	isDetermination,
	isDisposition,
	isNotice,
	isProgramDefinition,
	isProgramEffect,
	isProgramManagerSnapshot,
	isProgramResult,
	isProgramSums,
	isStatus,
	isTallies,
	isTally,
} from '@src/core'
import {
	DETERMINATION,
	buildProgramDepth,
	baseLine,
	batchAggregateProgramDefinition,
	cleanAuthority,
	createResultClass,
	eligibleSubject,
	standardProgramDefinition,
	standardQualification,
	standardRating,
} from '../../setup.js'
import { createHostileValues } from '@orkestrel/test'
import { createAtom, createLogicalDefinition, createRule } from '@orkestrel/reason'

describe('validators', () => {
	describe('isDisposition', () => {
		it('accepts every disposition literal', () => {
			expect(isDisposition('approved')).toBe(true)
			expect(isDisposition('denied')).toBe(true)
			expect(isDisposition('submitted')).toBe(true)
		})

		it('rejects non-disposition values', () => {
			expect(isDisposition('eligible')).toBe(false)
			expect(isDisposition(null)).toBe(false)
			expect(isDisposition(1)).toBe(false)
		})

		it('never throws on adversarial input', () => {
			const cycle: Record<string, unknown> = {}
			cycle.self = cycle
			expect(() => isDisposition(cycle)).not.toThrow()
			expect(isDisposition(cycle)).toBe(false)

			const deep = { level: 0, nested: buildProgramDepth(200, true) }
			expect(isDisposition(deep)).toBe(false)

			const hostile = Object.create({ approved: true })
			expect(isDisposition(hostile)).toBe(false)
		})
	})

	describe('isStatus', () => {
		it('accepts every status literal', () => {
			expect(isStatus('ineligible')).toBe(true)
			expect(isStatus('referral')).toBe(true)
			expect(isStatus('conditional')).toBe(true)
			expect(isStatus('unrated')).toBe(true)
			expect(isStatus('eligible')).toBe(true)
		})

		it('rejects non-status values', () => {
			expect(isStatus('approved')).toBe(false)
			expect(isStatus(undefined)).toBe(false)
		})

		it('never throws on adversarial input', () => {
			const cycle: Record<string, unknown> = {}
			cycle.self = cycle
			expect(isStatus(cycle)).toBe(false)
		})
	})

	describe('isProgramEffect', () => {
		it('accepts notice and limit', () => {
			expect(isProgramEffect('notice')).toBe(true)
			expect(isProgramEffect('limit')).toBe(true)
		})

		it('rejects other strings', () => {
			expect(isProgramEffect('condition')).toBe(false)
		})
	})

	describe('isNotice', () => {
		it('accepts a valid notice', () => {
			expect(isNotice(buildNotice('audit', 'Audit trail'))).toBe(true)
			expect(isNotice(buildNotice('scoped', 'Scoped', { scope: 'base' }))).toBe(true)
		})

		it('rejects malformed notices', () => {
			expect(isNotice({ id: 'x' })).toBe(false)
			expect(isNotice({ id: '', message: 'y' })).toBe(false)
			expect(isNotice({ id: 'x', message: '' })).toBe(false)
			expect(isNotice({ id: 'x', message: 'y', extra: true })).toBe(false)
		})

		it('never throws on adversarial input', () => {
			const cycle: Record<string, unknown> = { id: 'x', message: 'y' }
			cycle.self = cycle
			expect(isNotice(cycle)).toBe(false)
		})
	})

	describe('isAggregateDefinition', () => {
		it('accepts a valid aggregate definition', () => {
			expect(isAggregateDefinition(buildAggregateDefinition(['amount']))).toBe(true)
			expect(
				isAggregateDefinition(
					buildAggregateDefinition(['amount'], {
						partition: 'location',
						gates: createLogicalDefinition('gates', 'Gates', [
							createRule(
								'cap',
								[createAtom('total', 'above', 1)],
								createAtom('limited', 'equals', true),
							),
						]),
					}),
				),
			).toBe(true)
		})

		it('rejects malformed aggregate definitions', () => {
			expect(isAggregateDefinition(null)).toBe(false)
			expect(isAggregateDefinition({ fields: [] })).toBe(false)
			expect(isAggregateDefinition({ fields: ['amount'], extra: true })).toBe(false)
		})
	})

	describe('isProgramDefinition', () => {
		it('accepts a valid program definition', () => {
			expect(isProgramDefinition(standardProgramDefinition)).toBe(true)
		})

		it('rejects malformed program definitions', () => {
			expect(isProgramDefinition(null)).toBe(false)
			expect(isProgramDefinition({ id: 'x' })).toBe(false)
			expect(isProgramDefinition({ ...standardProgramDefinition, id: '' })).toBe(false)
			expect(isProgramDefinition({ ...standardProgramDefinition, name: '' })).toBe(false)
			expect(
				isProgramDefinition({
					...standardProgramDefinition,
					notices: [{ id: '', message: 'y' }],
				}),
			).toBe(false)
			expect(
				isProgramDefinition({
					...standardProgramDefinition,
					notices: [{ id: 'x', message: '' }],
				}),
			).toBe(false)
			expect(
				isProgramDefinition({
					...standardProgramDefinition,
					aggregate: { fields: [] },
				}),
			).toBe(false)
			expect(
				isProgramDefinition({
					...standardProgramDefinition,
					extra: true,
				}),
			).toBe(false)
		})

		it('never throws on adversarial input', () => {
			const cycle: Record<string, unknown> = {
				id: 'x',
				name: 'y',
				qualification: standardQualification,
				rating: standardRating,
			}
			cycle.self = cycle
			expect(isProgramDefinition(cycle)).toBe(false)

			const hostile = Object.create({ id: 'x', name: 'y' })
			expect(isProgramDefinition(hostile)).toBe(false)

			const deep: Record<string, unknown> = {
				id: 'x',
				name: 'y',
				qualification: standardQualification,
				rating: standardRating,
				nested: buildProgramDepth(200, false),
			}
			expect(isProgramDefinition(deep)).toBe(false)
		})

		it('rejects unknown line references at the guard level only structurally', () => {
			const definition = buildProgramDefinition(
				'scope-test',
				'Scope test',
				standardQualification,
				standardRating,
				{ notices: [buildNotice('missing', 'Missing', { scope: 'missing-line' })] },
			)
			expect(isProgramDefinition(definition)).toBe(true)
			expect(definition.notices?.[0]?.scope).toBe('missing-line')
			expect(baseLine.id).toBe('base')
		})
	})

	describe('isProgramSums', () => {
		it('accepts open own-number records without refining JavaScript numbers', () => {
			expect(
				isProgramSums({ premium: 100, loss: Number.NaN, limit: Number.POSITIVE_INFINITY }),
			).toBe(true)
			expect(isProgramSums({})).toBe(true)
			// Vacuously accepted, and pinned as such: a class instance carries its members on
			// the prototype, so it has no own string-named properties and ZERO values are
			// checked — the dictionary leaf certifies own members only.
			expect(isProgramSums(createResultClass({ premium: 100 }))).toBe(true)
		})

		it('checks non-enumerable own names and ignores inherited and symbol members', () => {
			const valid = Object.create({ inherited: 'ignored' })
			Object.defineProperty(valid, 'hidden', { value: 1 })
			Object.defineProperty(valid, Symbol('ignored'), { value: 'ignored' })
			expect(isProgramSums(valid)).toBe(true)

			const invalid = {}
			Object.defineProperty(invalid, 'hidden', { value: '1' })
			expect(isProgramSums(invalid)).toBe(false)
		})

		it('refuses arrays and wrong own values', () => {
			expect(isProgramSums([])).toBe(false)
			expect(isProgramSums({ premium: '100' })).toBe(false)
		})

		it('is total over the hostile-value set with explicit membership', () => {
			for (const [index, value] of createHostileValues().entries()) {
				const outcome = attempt(() => isProgramSums(value))
				expect(() => {
					if (!outcome.success) throw outcome.error
				}, `hostile value ${index}`).not.toThrow()
				const accepted = outcome.success ? outcome.value : undefined
				const expected = index === 2 || index === 4 || index === 5
				expect(accepted, `hostile value ${index}`).toBe(expected)
			}
		})
	})

	describe('isDetermination', () => {
		it('accepts open records, class instances, and optional members', () => {
			const determination = {
				id: 'audit',
				effect: 'notice',
				state: 'met',
				checks: [],
				extra: true,
			}
			expect(isDetermination(determination)).toBe(true)
			expect(isDetermination(createResultClass(determination))).toBe(true)
			expect(isDetermination({ ...determination, scope: undefined, message: undefined })).toBe(true)
			const message = ['Applied to ', { field: ['id'], actual: undefined }]
			expect(isDetermination({ ...determination, scope: 'base', message })).toBe(true)
			expect(isDetermination(DETERMINATION)).toBe(true)
		})

		it('refuses every malformed member and arrays', () => {
			const determination = {
				id: 'audit',
				effect: 'notice',
				state: 'met',
				checks: [],
			}
			expect(isDetermination({ ...determination, id: 1 })).toBe(false)
			expect(isDetermination({ ...determination, effect: 'condition' })).toBe(false)
			expect(isDetermination({ ...determination, state: 'yes' })).toBe(false)
			expect(isDetermination({ ...determination, scope: 1 })).toBe(false)
			expect(isDetermination({ ...determination, message: 'Applied' })).toBe(false)
			expect(isDetermination({ ...determination, message: [{ field: ['id'] }] })).toBe(false)
			expect(isDetermination({ ...determination, checks: [{ state: 'yes' }] })).toBe(false)
			expect(isDetermination({ ...determination, checks: undefined })).toBe(false)
			expect(isDetermination([])).toBe(false)
		})

		it('refuses an authored Notice outside the determination family', () => {
			expect(isDetermination(buildNotice('audit', 'Audit'))).toBe(false)
		})

		it('refuses every hostile value without throwing', () => {
			for (const [index, value] of createHostileValues().entries()) {
				const outcome = attempt(() => isDetermination(value))
				expect(() => {
					if (!outcome.success) throw outcome.error
				}, `hostile value ${index}`).not.toThrow()
				const accepted = outcome.success ? outcome.value : undefined
				expect(accepted, `hostile value ${index}`).toBe(false)
			}
		})
	})

	describe('isAggregateGroup', () => {
		it('accepts open records and class instances', () => {
			const group = { key: 'east', count: 1, sums: { premium: 100 }, extra: true }
			expect(isAggregateGroup(group)).toBe(true)
			expect(isAggregateGroup(createResultClass(group))).toBe(true)
			expect(isAggregateGroup({ ...group, count: Number.NaN })).toBe(true)
		})

		it('refuses malformed members and a tally because group membership requires key', () => {
			const group = { key: 'east', count: 1, sums: { premium: 100 } }
			expect(isAggregateGroup({ ...group, key: 1 })).toBe(false)
			expect(isAggregateGroup({ ...group, count: '1' })).toBe(false)
			expect(isAggregateGroup({ ...group, sums: { premium: '100' } })).toBe(false)
			expect(isAggregateGroup([])).toBe(false)
			expect(isAggregateGroup({ count: 1, sums: {} })).toBe(false)
		})

		it('refuses every hostile value without throwing', () => {
			for (const [index, value] of createHostileValues().entries()) {
				const outcome = attempt(() => isAggregateGroup(value))
				expect(() => {
					if (!outcome.success) throw outcome.error
				}, `hostile value ${index}`).not.toThrow()
				const accepted = outcome.success ? outcome.value : undefined
				expect(accepted, `hostile value ${index}`).toBe(false)
			}
		})
	})

	describe('isTally', () => {
		it('accepts open records and class instances', () => {
			const tally = { count: 1, sums: { premium: 100 }, extra: true }
			expect(isTally(tally)).toBe(true)
			expect(isTally(createResultClass(tally))).toBe(true)
			expect(isTally({ ...tally, count: Number.NEGATIVE_INFINITY })).toBe(true)
		})

		it('admits structural group overlap and refuses malformed tally members', () => {
			const tally = { count: 1, sums: { premium: 100 } }
			expect(isTally({ ...tally, count: '1' })).toBe(false)
			expect(isTally({ ...tally, sums: { premium: '100' } })).toBe(false)
			expect(isTally([])).toBe(false)
			expect(isTally({ key: 'east', count: 1, sums: {} })).toBe(true)
			expect(isTally({ id: 'audit', effect: 'notice', state: 'met', checks: [] })).toBe(false)
		})

		it('refuses every hostile value without throwing', () => {
			for (const [index, value] of createHostileValues().entries()) {
				const outcome = attempt(() => isTally(value))
				expect(() => {
					if (!outcome.success) throw outcome.error
				}, `hostile value ${index}`).not.toThrow()
				const accepted = outcome.success ? outcome.value : undefined
				expect(accepted, `hostile value ${index}`).toBe(false)
			}
		})
	})

	describe('isTallies', () => {
		it('requires every status while admitting unknown members and class instances', () => {
			const tallies = buildEmptyTallies([])
			expect(isTallies(tallies)).toBe(true)
			expect(isTallies({ ...tallies, future: { count: 1, sums: {} } })).toBe(true)
			expect(isTallies(createResultClass(tallies))).toBe(true)

			const { eligible: _eligible, ...incomplete } = tallies
			expect(isTallies(incomplete)).toBe(false)
		})

		it('refuses malformed tallies and sums records outside total-status membership', () => {
			const tallies = buildEmptyTallies([])
			expect(isTallies({ ...tallies, referral: { count: '0', sums: {} } })).toBe(false)
			expect(isTallies([])).toBe(false)
			expect(isTallies({ premium: 100 })).toBe(false)
		})

		it('refuses every hostile value without throwing', () => {
			for (const [index, value] of createHostileValues().entries()) {
				const outcome = attempt(() => isTallies(value))
				expect(() => {
					if (!outcome.success) throw outcome.error
				}, `hostile value ${index}`).not.toThrow()
				const accepted = outcome.success ? outcome.value : undefined
				expect(accepted, `hostile value ${index}`).toBe(false)
			}
		})
	})

	describe('isProgramResult', () => {
		it('accepts a populated real-engine result, unknown members, and a class instance', () => {
			const definition = buildProgramDefinition(
				'guarded',
				'Guarded program',
				standardQualification,
				standardRating,
				{
					notices: [buildNotice('audit', 'Audit')],
					authority: cleanAuthority,
				},
			)
			const program = createProgram(definition)
			const result = program.execute(eligibleSubject)
			expect(result.rating?.lines.length).toBeGreaterThan(0)
			expect(result.determinations).toHaveLength(1)
			expect(result.disposition).toBe('approved')
			expect(isProgramResult(result)).toBe(true)
			expect(isProgramResult({ ...result, extra: true })).toBe(true)
			expect(isProgramResult(createResultClass(result))).toBe(true)
			program.destroy()
		})

		it('accepts absent-or-undefined optionals and refuses every malformed member', () => {
			const program = createProgram(standardProgramDefinition)
			const result = program.execute(eligibleSubject)
			expect(isProgramResult({ ...result, disposition: undefined, rating: undefined })).toBe(true)
			expect(isProgramResult({ ...result, id: 1 })).toBe(false)
			expect(isProgramResult({ ...result, name: 1 })).toBe(false)
			expect(isProgramResult({ ...result, eligibility: 'approved' })).toBe(false)
			expect(isProgramResult({ ...result, status: 'approved' })).toBe(false)
			expect(isProgramResult({ ...result, disposition: 'eligible' })).toBe(false)
			expect(isProgramResult({ ...result, qualification: {} })).toBe(false)
			expect(isProgramResult({ ...result, rating: {} })).toBe(false)
			expect(isProgramResult({ ...result, determinations: [{}] })).toBe(false)
			expect(isProgramResult({ ...result, success: 'yes' })).toBe(false)
			expect(isProgramResult({ ...result, trace: [1] })).toBe(false)
			expect(isProgramResult({ ...result, refusals: [1] })).toBe(false)
			expect(isProgramResult({ ...result, refusals: [{ cause: 'tired' }] })).toBe(false)
			expect(isProgramResult({ ...result, refusals: undefined })).toBe(false)
			expect(isProgramResult([])).toBe(false)
			program.destroy()
		})

		it('refuses an AggregateResult outside single-result membership', () => {
			const program = createProgram(batchAggregateProgramDefinition)
			expect(isProgramResult(program.execute([eligibleSubject]))).toBe(false)
			program.destroy()
		})

		it('refuses every hostile value without throwing', () => {
			for (const [index, value] of createHostileValues().entries()) {
				const outcome = attempt(() => isProgramResult(value))
				expect(() => {
					if (!outcome.success) throw outcome.error
				}, `hostile value ${index}`).not.toThrow()
				const accepted = outcome.success ? outcome.value : undefined
				expect(accepted, `hostile value ${index}`).toBe(false)
			}
		})
	})

	describe('isAggregateResult', () => {
		it('accepts a populated real-engine batch, unknown members, and a class instance', () => {
			const program = createProgram(batchAggregateProgramDefinition)
			const result = program.execute([
				{ id: 'east', licensed: true, amount: 10, location: 'east' },
				{ id: 'west', licensed: false, amount: 20, location: 'west' },
			])
			expect(result.subjects).toHaveLength(2)
			expect(result.groups).toHaveLength(2)
			expect(result.sums.amount).toBe(30)
			expect(result.tallies.eligible.count).toBe(1)
			expect(result.tallies.ineligible.count).toBe(1)
			expect(isAggregateResult(result)).toBe(true)
			expect(isAggregateResult({ ...result, extra: true })).toBe(true)
			expect(isAggregateResult(createResultClass(result))).toBe(true)
			program.destroy()
		})

		it('refuses every malformed member and arrays', () => {
			const program = createProgram(batchAggregateProgramDefinition)
			const result = program.execute([eligibleSubject])
			expect(isAggregateResult({ ...result, id: 1 })).toBe(false)
			expect(isAggregateResult({ ...result, name: 1 })).toBe(false)
			expect(isAggregateResult({ ...result, subjects: [{}] })).toBe(false)
			expect(isAggregateResult({ ...result, determinations: [{}] })).toBe(false)
			expect(isAggregateResult({ ...result, groups: [{}] })).toBe(false)
			expect(isAggregateResult({ ...result, tallies: {} })).toBe(false)
			expect(isAggregateResult({ ...result, count: '1' })).toBe(false)
			expect(isAggregateResult({ ...result, sums: { amount: '1' } })).toBe(false)
			expect(isAggregateResult({ ...result, success: 'yes' })).toBe(false)
			expect(isAggregateResult({ ...result, trace: [1] })).toBe(false)
			expect(isAggregateResult({ ...result, refusals: [1] })).toBe(false)
			expect(isAggregateResult({ ...result, refusals: [{ cause: 'tired' }] })).toBe(false)
			expect(isAggregateResult({ ...result, refusals: undefined })).toBe(false)
			expect(isAggregateResult([])).toBe(false)
			program.destroy()
		})

		it('refuses a ProgramResult outside batch-result membership', () => {
			const program = createProgram(standardProgramDefinition)
			expect(isAggregateResult(program.execute(eligibleSubject))).toBe(false)
			program.destroy()
		})

		it('refuses every hostile value without throwing', () => {
			for (const [index, value] of createHostileValues().entries()) {
				const outcome = attempt(() => isAggregateResult(value))
				expect(() => {
					if (!outcome.success) throw outcome.error
				}, `hostile value ${index}`).not.toThrow()
				const accepted = outcome.success ? outcome.value : undefined
				expect(accepted, `hostile value ${index}`).toBe(false)
			}
		})
	})

	describe('isAggregateSummary', () => {
		it('accepts both stream summaries and AggregateResult instances, plus open extras', () => {
			const program = createProgram(batchAggregateProgramDefinition)
			try {
				const batch = program.execute([
					{ id: 'east', licensed: true, amount: 10, location: 'east' },
				])
				expect(isAggregateSummary(batch)).toBe(true)
				const stream = program.stream([
					{ id: 'east', licensed: true, amount: 10, location: 'east' },
				])
				stream.next()
				const summary = stream.next()
				if (!summary.done) throw new Error('Expected stream summary')
				expect(isAggregateSummary(summary.value)).toBe(true)
				expect(isAggregateSummary({ ...summary.value, extra: true })).toBe(true)
				expect(isAggregateSummary(createResultClass(summary.value))).toBe(true)
				expect(isAggregateResult(summary.value)).toBe(false)
				expect(isProgramResult(summary.value)).toBe(false)
				expect(isAggregateSummary({ ...summary.value, id: 1 })).toBe(false)
				expect(isAggregateSummary({ ...summary.value, tallies: {} })).toBe(false)
				expect(isAggregateSummary({ ...summary.value, count: '1' })).toBe(false)
				expect(isAggregateSummary({ ...summary.value, trace: [1] })).toBe(false)
				expect(isAggregateSummary([])).toBe(false)
			} finally {
				program.destroy()
			}
		})

		it('refuses every hostile value without throwing', () => {
			for (const [index, value] of createHostileValues().entries()) {
				const outcome = attempt(() => isAggregateSummary(value))
				expect(() => {
					if (!outcome.success) throw outcome.error
				}, `hostile value ${index}`).not.toThrow()
				const accepted = outcome.success ? outcome.value : undefined
				expect(accepted, `hostile value ${index}`).toBe(false)
			}
		})
	})

	describe('isProgramManagerSnapshot', () => {
		it('accepts valid exact snapshots and refuses wrong shapes, extra keys, or arrays', () => {
			const snapshot = {
				programs: [standardProgramDefinition],
				validate: true,
				trace: false,
			}
			expect(isProgramManagerSnapshot(snapshot)).toBe(true)
			expect(isProgramManagerSnapshot({ ...snapshot, extra: true })).toBe(false)
			expect(isProgramManagerSnapshot({ ...snapshot, validate: 'yes' })).toBe(false)
			expect(isProgramManagerSnapshot({ ...snapshot, trace: 1 })).toBe(false)
			expect(isProgramManagerSnapshot({ ...snapshot, programs: [{}] })).toBe(false)
			expect(isProgramManagerSnapshot([])).toBe(false)
		})

		it('refuses every hostile value without throwing', () => {
			for (const [index, value] of createHostileValues().entries()) {
				const outcome = attempt(() => isProgramManagerSnapshot(value))
				expect(() => {
					if (!outcome.success) throw outcome.error
				}, `hostile value ${index}`).not.toThrow()
				const accepted = outcome.success ? outcome.value : undefined
				expect(accepted, `hostile value ${index}`).toBe(false)
			}
		})
	})
})

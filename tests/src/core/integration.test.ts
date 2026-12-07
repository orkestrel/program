import { describe, expect, it } from 'vitest'
import * as barrel from '@src/core'
import {
	aggregateResultContract,
	createProgram,
	createProgramManager,
	isAggregateResult,
	isProgramResult,
	PROGRAM_PARTS,
	programResultContract,
	projectAggregateResult,
	projectProgramResult,
} from '@src/core'
import { createQualifier } from '@orkestrel/qualifier'
import { createRater } from '@orkestrel/rater'
import { REASON_REFUSAL_CAUSES } from '@orkestrel/reason'
import {
	FAULTED_PROGRAMS,
	PASSED_PROGRAMS,
	REFUSED_PROGRAMS,
	UNREAD_PROGRAMS,
	buildCarrierProgram,
	buildGroupedProgram,
	buildLineAnswer,
	buildQualificationAnswer,
	buildRatingResult,
	createFixedEngine,
	createFixedQualifier,
	createFixedRater,
	createRecordingRater,
	createRecordingEngine,
	eligibleSubject,
	failedQualificationProgramDefinition,
	frameSubject,
	ineligibleSubject,
	referralProgramDefinition,
	referralSubject,
	runProgram,
	scanOwnedTexts,
	scopedProgramDefinition,
	standardProgramDefinition,
} from '../../setup.js'

describe('integration', () => {
	describe('no-rate proof', () => {
		it('never calls the rater for terminal or fully scoped-out subjects', () => {
			const ineligibleRater = createRecordingRater()
			const program = createProgram(standardProgramDefinition, { rater: ineligibleRater })
			program.execute(ineligibleSubject)
			expect(ineligibleRater.count).toBe(0)
			program.destroy()
			ineligibleRater.destroy()

			const referralRater = createRecordingRater()
			const referral = createProgram(referralProgramDefinition, { rater: referralRater })
			referral.execute(referralSubject)
			expect(referralRater.count).toBe(0)
			referral.destroy()
			referralRater.destroy()

			const scopedRater = createRecordingRater()
			const rating = scopedProgramDefinition.rating
			if (rating === undefined) {
				throw new Error('scopedProgramDefinition must define a rating')
			}
			const windLine = rating.lines[0]
			if (windLine === undefined) {
				throw new Error('scopedProgramDefinition must define at least one rating line')
			}
			const windOnly = {
				...scopedProgramDefinition,
				rating: {
					...rating,
					lines: [windLine],
				},
			}
			const scoped = createProgram(windOnly, { rater: scopedRater })
			scoped.execute(frameSubject)
			expect(scopedRater.count).toBe(0)
			scoped.destroy()
			scopedRater.destroy()
		})

		it('never calls the rater when qualification fails', () => {
			const rater = createRecordingRater()
			const program = createProgram(failedQualificationProgramDefinition, { rater })
			const result = program.execute(eligibleSubject)
			expect(rater.count).toBe(0)
			expect(result.qualification.success).toBe(false)
			expect(result.rating).toBeUndefined()
			program.destroy()
			rater.destroy()
		})

		it('records exact line lists for scoped removal', () => {
			const rater = createRecordingRater()
			const program = createProgram(scopedProgramDefinition, { rater })
			program.execute(frameSubject)
			expect(rater.calls).toHaveLength(1)
			expect(rater.calls[0]?.lines.map((line) => line.id)).toEqual(['exWind'])
			program.destroy()
			rater.destroy()
		})
	})

	describe('original-subject proof', () => {
		it('passes the caller subject to the rater without aggregate projection', () => {
			const rater = createRecordingRater()
			const program = createProgram(standardProgramDefinition, { rater })
			const subject = { id: 'batch-subject', licensed: true, amount: 15, location: 'east' }
			program.execute([subject, { id: 'other', licensed: false, amount: 5, location: 'west' }])
			expect(rater.calls.every((call) => call.subject.aggregate === undefined)).toBe(true)
			expect(rater.calls.some((call) => call.subject === subject)).toBe(true)
			program.destroy()
			rater.destroy()
		})
	})

	describe('shared-engine ownership', () => {
		it('leaves injected engine usable after program destroy', () => {
			const engine = createRecordingEngine()
			const qualifier = createQualifier({ engine })
			const rater = createRater({ engine })
			const program = createProgram(standardProgramDefinition, { engine, qualifier, rater })
			program.destroy()
			program.destroy()
			expect(engine.destroyCount).toBe(0)
			expect(
				qualifier.qualify(eligibleSubject, standardProgramDefinition.qualification).success,
			).toBe(true)
			const { rating } = standardProgramDefinition
			if (rating === undefined) {
				throw new Error('standardProgramDefinition must define a rating')
			}
			expect(rater.rate(rating.lines, eligibleSubject).success).toBe(true)
			qualifier.destroy()
			rater.destroy()
			engine.destroy()
			expect(engine.destroyCount).toBe(1)
		})

		it('destroys owned dependencies idempotently through the public surface', () => {
			const program = createProgram(standardProgramDefinition)
			program.execute(eligibleSubject)
			program.destroy()
			program.destroy()
			expect(() => program.execute(eligibleSubject)).toThrow(
				expect.objectContaining({ code: 'DESTROYED' }),
			)
		})

		it('shares one manager qualifier and rater across compiled programs', () => {
			const firstRater = createRecordingRater()
			const manager = createProgramManager({ rater: firstRater })
			const first = manager.add(standardProgramDefinition)
			const second = manager.add({
				...standardProgramDefinition,
				id: 'second',
				name: 'Second program',
			})
			first.execute(eligibleSubject)
			second.execute(eligibleSubject)
			expect(firstRater.count).toBe(2)
			manager.destroy()
			firstRater.destroy()
		})
	})

	describe('carrier-style integration', () => {
		it('qualifies first, rates surviving lines, and nests qualification and rating evidence', () => {
			const program = createProgram(buildCarrierProgram())
			const eligible = program.execute({ id: 'carrier-eligible', licensed: true })
			expect(eligible.qualification.eligibility).toBe('eligible')
			expect(eligible.rating?.lines).toHaveLength(1)
			expect(eligible.rating?.total).toBe(10)
			expect(eligible.determinations.some((entry) => entry.effect === 'notice')).toBe(true)
			expect(eligible.disposition).toBe('approved')

			const denied = program.execute({ id: 'carrier-denied', licensed: false })
			expect(denied.qualification.eligibility).toBe('ineligible')
			expect(denied.rating).toBeUndefined()
			expect(denied.disposition).toBe('denied')
			program.destroy()
		})
	})

	describe('a worksheet group the engine gave no answer for', () => {
		it('holds no value through a run that rates without it, and crosses', () => {
			const { result } = runProgram({ id: 'risk' }, buildGroupedProgram())
			if ('subjects' in result) throw new Error('Expected a single result')
			expect(result.success).toBe(true)
			expect(result.status).toBe('eligible')
			expect(result.rating?.total).toBe(5)
			const groups = result.rating?.lines[0]?.worksheet.groups ?? []
			expect(groups.map(({ id, value }) => [id, value])).toEqual([
				['drivers', 5],
				['spare', undefined],
			])
			expect(Object.hasOwn(groups[1] ?? {}, 'value')).toBe(false)
			expect(isProgramResult(result)).toBe(true)
			expect(programResultContract.audit(projectProgramResult(result))).toEqual([])
		})

		it('holds no value where an engine omits it, and refuses with its id', () => {
			const definition = buildGroupedProgram()
			const rate = definition.rating?.lines[0]?.rate
			if (rate === undefined) throw new Error('The grouped program declares a line')
			const qualifier = createFixedQualifier(buildQualificationAnswer(definition.qualification))
			const engine = createFixedEngine({
				reasoning: 'quantitative',
				value: 5,
				groups: [],
				count: 0,
				success: true,
				trace: [],
				refusals: [],
				faults: [],
				repairs: [],
				defaulted: [],
			})
			const { result } = runProgram({ id: 'risk' }, definition, { qualifier, engine })
			if ('subjects' in result) throw new Error('Expected a single result')
			expect(result.refusals).toEqual([
				{ cause: 'malformed', path: ['rating', 'line'], group: 'drivers' },
			])
			const line = result.rating?.lines[0]
			expect(line?.worksheet.success).toBe(false)
			expect(line?.amount).toBeUndefined()
			expect(line?.worksheet.groups.map((group) => Object.hasOwn(group, 'value'))).toEqual([
				false,
				false,
			])
			expect(isProgramResult(result)).toBe(true)
			expect(programResultContract.audit(projectProgramResult(result))).toEqual([])
			qualifier.destroy()
			engine.destroy()
		})

		it('holds no value through a borrowed rater', () => {
			const definition = buildGroupedProgram()
			const line = definition.rating?.lines[0]
			if (line === undefined) throw new Error('The grouped program declares a line')
			const answer = buildLineAnswer(line)
			const groups = answer.worksheet.groups.map(({ value: _value, ...group }) => group)
			const rater = createFixedRater(
				buildRatingResult({ lines: [buildLineAnswer(line, { groups })], total: 1 }),
			)
			const { result } = runProgram({ id: 'risk' }, definition, { rater })
			if ('subjects' in result) throw new Error('Expected a single result')
			expect(result.success).toBe(true)
			expect(result.rating?.lines[0]?.worksheet.groups).toStrictEqual(groups)
			expect(programResultContract.audit(projectProgramResult(result))).toEqual([])
			rater.destroy()
		})
	})

	describe('every refused run names a cause', () => {
		it('runs every cause', () => {
			expect(Object.keys(REFUSED_PROGRAMS).sort()).toEqual([...REASON_REFUSAL_CAUSES].sort())
		})

		it.each(REASON_REFUSAL_CAUSES)('names %s under its part', (cause) => {
			const { result } = REFUSED_PROGRAMS[cause]()
			expect(result.success).toBe(false)
			expect('disposition' in result).toBe(false)
			expect(result.refusals.map((refusal) => refusal.cause)).toContain(cause)
			const parts: readonly string[] = PROGRAM_PARTS
			expect(result.refusals.filter(({ path }) => !parts.includes(path?.[0] ?? ''))).toEqual([])
			expect(isProgramResult(result)).toBe(true)
		})

		it("keeps a part's own path after the part, and the part's own result as it came", () => {
			const pass = REFUSED_PROGRAMS.supplied().result
			expect(pass.refusals).toEqual([
				{ cause: 'supplied', path: ['qualification', 'gates'], key: 'blocked' },
			])
			const line = REFUSED_PROGRAMS.source().result
			expect(line.refusals.map((refusal) => refusal.path)).toEqual([['rating', 'line']])
			if ('subjects' in pass || 'subjects' in line) throw new Error('Expected single results')
			expect(pass.qualification.refusals[0]?.path).toEqual(['gates'])
			expect(line.rating?.refusals[0]?.path).toEqual(['line'])
			expect(line.rating?.lines[0]?.worksheet.refusals[0]?.path).toBeUndefined()
		})

		it.each(UNREAD_PROGRAMS)(
			'marks $name unread without questioning an input',
			({ run, refusals }) => {
				const { result } = run()
				expect(result.refusals).toEqual(refusals)
				expect(result.faults).toEqual([])
				expect(result.success).toBe(false)
				expect('disposition' in result).toBe(false)
			},
		)

		it('records a faulted input as a fault and nothing else', () => {
			for (const run of FAULTED_PROGRAMS) {
				const { result } = run()
				expect(result.faults).not.toEqual([])
				expect(result.refusals).toEqual([])
				expect(result.success).toBe(false)
			}
		})
	})

	describe('the ownership proof: a result holds no sentence of this package', () => {
		it('reads every text of a passing run from authored inputs', () => {
			for (const run of PASSED_PROGRAMS) {
				const passed = run()
				expect(passed.result.success).toBe(true)
				expect(scanOwnedTexts(passed)).toEqual([])
			}
			const parts = PASSED_PROGRAMS.flatMap((run) => run().result.determinations).flatMap(
				({ message }) => message ?? [],
			)
			expect(parts.filter((part) => typeof part === 'string')).not.toEqual([])
			expect(parts.filter((part) => typeof part !== 'string')).not.toEqual([])
		})

		it('reads every text of a faulted run and of an unread one from authored inputs', () => {
			for (const run of FAULTED_PROGRAMS) expect(scanOwnedTexts(run())).toEqual([])
			for (const { run } of UNREAD_PROGRAMS) expect(scanOwnedTexts(run())).toEqual([])
		})

		it.each(REASON_REFUSAL_CAUSES)(
			'reads every text of a run refused as %s from authored inputs',
			(cause) => {
				const refused = REFUSED_PROGRAMS[cause]()
				expect(scanOwnedTexts(refused)).toEqual([])
				const messages = refused.result.refusals.flatMap((refusal) => refusal.message ?? [])
				expect(messages).toEqual(refused.thrown === undefined ? [] : [refused.thrown])
			},
		)

		it('crosses the contract boundary as its projection for every result', () => {
			const runs = [
				...PASSED_PROGRAMS,
				...FAULTED_PROGRAMS,
				...UNREAD_PROGRAMS.map(({ run }) => run),
				...REASON_REFUSAL_CAUSES.map((cause) => REFUSED_PROGRAMS[cause]),
			]
			for (const run of runs) {
				const { result } = run()
				const faults =
					'subjects' in result
						? aggregateResultContract.audit(projectAggregateResult(result))
						: programResultContract.audit(projectProgramResult(result))
				expect(faults).toEqual([])
				expect('subjects' in result ? isAggregateResult(result) : isProgramResult(result)).toBe(
					true,
				)
			}
		})

		it('exports no barrel name that renders, interpolates, or decides', () => {
			const names = Object.keys(barrel)
			expect(names.filter((name) => /^(?:render|interpolate)/.test(name))).toEqual([])
			expect(names.filter((name) => /decision/i.test(name))).toEqual([])
		})
	})

	describe('barrel exclusion', () => {
		it('never re-exports collaborator internals from @orkestrel/qualifier, @orkestrel/rater, or @orkestrel/reason', () => {
			expect('QuantitativeReasoner' in barrel).toBe(false)
			expect('Factor' in barrel).toBe(false)
			expect('WorksheetFactor' in barrel).toBe(false)
			expect('Rater' in barrel).toBe(false)
		})

		it('still exports the program surface', () => {
			expect('createProgram' in barrel).toBe(true)
			expect('createProgramManager' in barrel).toBe(true)
			expect('buildProgramDefinition' in barrel).toBe(true)
		})
	})
})

// The shared test infrastructure's own proof. `tests/setup.ts` is the fixture module every
// Vitest project of this workspace loads first, so its pinned qualifier/rater/engine doubles, its
// recorders, its malformed-result traps, and its whole program-definition corpus are the ground
// the `src:core` suites stand on. Each following contract is asserted against a hand-written
// expectation or against a second mechanism the module does not share — the real
// `@orkestrel/qualifier`, `@orkestrel/rater`, and `@orkestrel/reason` engines the definitions are
// authored for, the language's own own-key and prototype reads, a literal subject table — so a
// fixture that drifts cannot agree with itself here.
//
// `tests/setup.ts` is host-independent by construction: it imports no `node:*` module, no DOM,
// and no Vue. Its whole contract is therefore reachable in the Node `setup` project and no half
// of it is deferred to another suite.
//
// What this package DOES with these fixtures is proved by the suites that consume them. This file
// constructs a program only to mint a real event payload for the event recorder; it asserts no
// program outcome.

import type { Subject } from '@orkestrel/reason'
import {
	createQualificationDefinition,
	createQualifier,
	createRuling,
	isQualificationResult,
} from '@orkestrel/qualifier'
import { isRatingResult } from '@orkestrel/rater'
import { createLogicalDefinition, createLogicalReasoner, isLogicalResult } from '@orkestrel/reason'
import { captureError, createRecorder } from '@orkestrel/test'
import { createProgram, isProgramDefinition } from '@src/core'
import { describe, expect, it } from 'vitest'
import {
	CORPUS_STATUSES,
	DETERMINATION,
	REFUSED_PROGRAMS,
	buildAdultRules,
	buildCountProgram,
	buildFactorProgram,
	buildGateProgram,
	buildGroupedProgram,
	buildLineAnswer,
	buildLogicalAnswer,
	buildProgramContractCases,
	buildProgramDepth,
	buildQualificationAnswer,
	ProgramEventCursor,
	ProgramReentry,
	createCountedAnswer,
	createShiftingAnswer,
	buildRatedLine,
	buildRatingResult,
	buildRuledProgram,
	buildTotalProgram,
	collectResultRefusals,
	collectTemplates,
	collectTexts,
	requireVerdict,
	runAuthorityAnswer,
	runForeignRefusal,
	runProgram,
	scanOwnedTexts,
	qualifyCase,
	rateCase,
	concludeCase,
	checkStatus,
	checkAmount,
	collectTokens,
	collectCorpusDefinitions,
	allLinesScopedOutProgramDefinition,
	baseLine,
	batchAggregateProgramDefinition,
	batchSubjects,
	brokenAggregateGateProgramDefinition,
	brokenAuthorityProgramDefinition,
	buildAggregateGateProgram,
	buildAuthorityProgram,
	buildBrokenLogicalDefinition,
	buildCarrierProgram,
	buildEligibilityOnlyNoticeMissingScopeDefinition,
	buildHostileSubject,
	buildLargeBatch,
	cleanAuthority,
	buildQualificationResult,
	buildStandardProgramDefinition,
	cloneSubject,
	coastalReferralSubject,
	conditionalAuthority,
	conditionalProgramDefinition,
	conditionalSubject,
	createFixedEngine,
	createFixedQualifier,
	createFixedRater,
	createMalformedLogicalResult,
	createMalformedQualificationResult,
	createMalformedRatingResult,
	createOffContractQualifier,
	createOffContractReason,
	createOffContractValidationResult,
	createQualificationResultClass,
	createQuantOnlyEngine,
	createRecordingEngine,
	createRecordingRater,
	createResultClass,
	eligibilityOnlyBatchSubjects,
	eligibilityOnlyConditionalProgramDefinition,
	eligibilityOnlyProgramDefinition,
	eligibilityOnlyReferralProgramDefinition,
	eligibilityOnlyWithAuthorityProgramDefinition,
	eligibleSubject,
	emptyCollectionsProgramDefinition,
	failedQualificationProgramDefinition,
	failedQualificationWithAuthorityProgramDefinition,
	frameSubject,
	ineligibleSubject,
	isSubjectArray,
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
	standardQualification,
	standardRating,
	unratedAuthority,
} from './setup.js'

describe('createFixedQualifier', () => {
	it('returns the pinned result whatever subject and definition it is handed', () => {
		const pinned = createMalformedQualificationResult()
		const qualifier = createFixedQualifier(pinned)

		expect(qualifier.qualify(eligibleSubject, standardQualification)).toBe(pinned)
		expect(qualifier.qualify(ineligibleSubject, passThroughQualification)).toBe(pinned)
		qualifier.destroy()
	})

	it('delegates validation to a real qualifier, so a dangling ruling is still refused', () => {
		const qualifier = createFixedQualifier(createMalformedQualificationResult())
		const dangling = createQualificationDefinition(
			'dangling',
			'Dangling',
			[...standardQualification.passes],
			{ rulings: [createRuling('license', 'gates', 'absent', 'restriction')] },
		)

		expect(qualifier.validate(standardQualification).valid).toBe(true)
		expect(qualifier.validate(dangling).valid).toBe(false)
		expect(qualifier.validate(dangling).errors).toEqual([
			"Ruling 'license' references missing rule 'absent' in pass 'gates'",
		])
		qualifier.destroy()
	})

	it('owns the real qualifier it borrows its emitter from, and destroys it', () => {
		const qualifier = createFixedQualifier(createMalformedQualificationResult())

		expect(qualifier.emitter.destroyed).toBe(false)
		qualifier.destroy()
		expect(qualifier.emitter.destroyed).toBe(true)
	})
})

describe('createFixedRater', () => {
	it('returns the pinned result whatever lines and subject it is handed', () => {
		const pinned = createMalformedRatingResult()
		const rater = createFixedRater(pinned)

		expect(rater.rate(standardRating, eligibleSubject)).toBe(pinned)
		expect(rater.rate([], ineligibleSubject)).toBe(pinned)
		rater.destroy()
	})

	it('owns the real rater it borrows its emitter from, and destroys it', () => {
		const rater = createFixedRater(createMalformedRatingResult())

		expect(rater.emitter.destroyed).toBe(false)
		rater.destroy()
		expect(rater.emitter.destroyed).toBe(true)
	})
})

describe('createFixedEngine', () => {
	it('returns the pinned result for one subject and one per subject for a batch', () => {
		const pinned = createMalformedLogicalResult()
		const engine = createFixedEngine(pinned)

		expect(engine.reason(eligibleSubject, cleanAuthority)).toBe(pinned)
		expect(engine.reason([], cleanAuthority)).toEqual([])
		expect(engine.reason(batchSubjects, cleanAuthority)).toEqual([pinned, pinned, pinned])
		engine.destroy()
	})

	it('delegates every registry question to a real engine that ships with no reasoners', () => {
		const engine = createFixedEngine(createMalformedLogicalResult())

		expect(engine.reasoners()).toEqual([])
		expect(engine.supports('logical')).toBe(false)
		expect(engine.reasoner('logical')).toBeUndefined()
		expect(engine.validate(cleanAuthority).valid).toBe(false)
		expect(engine.validate(cleanAuthority).errors).toEqual([
			'No reasoner registered for reasoning "logical"',
		])
		engine.destroy()
	})

	it('registers a real reasoner into that engine, which then answers for its reasoning', () => {
		const engine = createFixedEngine(createMalformedLogicalResult())
		engine.register(createLogicalReasoner())

		expect(engine.reasoners().map((reasoner) => reasoner.reasoning)).toEqual(['logical'])
		expect(engine.supports('logical')).toBe(true)
		expect(engine.validate(cleanAuthority).valid).toBe(true)
		engine.destroy()
	})
})

describe('createRecordingRater', () => {
	it('records the lines and subject of each call, in call order', () => {
		const rater = createRecordingRater()
		rater.rate(standardRating, eligibleSubject)
		rater.rate([], ineligibleSubject)

		expect(rater.calls.map((call) => call.lines.map((line) => line.id))).toEqual([['base'], []])
		expect(rater.calls.map((call) => call.subject)).toEqual([eligibleSubject, ineligibleSubject])
		expect(rater.count).toBe(2)
		rater.destroy()
	})

	it('unwraps a rating definition, so both call forms record the same line shape', () => {
		const rater = createRecordingRater()
		rater.rate(standardRating, eligibleSubject)
		rater.rate([baseLine], eligibleSubject)

		expect(rater.calls.map((call) => call.lines)).toEqual([[baseLine], [baseLine]])
		rater.destroy()
	})

	it('returns the real rater result, so a recorded call is a rated call', () => {
		const rater = createRecordingRater()

		expect(rater.rate(standardRating, eligibleSubject).total).toBe(100)
		expect(rater.count).toBe(1)
		rater.destroy()
	})

	it('clears its record without detaching, so a later call still records', () => {
		const rater = createRecordingRater()
		rater.rate(standardRating, eligibleSubject)
		rater.clear()

		expect(rater.calls).toEqual([])
		expect(rater.count).toBe(0)
		rater.rate([], eligibleSubject)
		expect(rater.count).toBe(1)
		rater.destroy()
	})
})

describe('createRecordingEngine', () => {
	it('registers the quantitative and logical reasoners a program definition needs', () => {
		const engine = createRecordingEngine()

		expect(engine.reasoners().map((reasoner) => reasoner.reasoning)).toEqual([
			'quantitative',
			'logical',
		])
		expect(engine.validate(cleanAuthority).valid).toBe(true)
		engine.destroy()
	})

	it('counts every destroy, so a suite can prove an owned engine was released once', () => {
		const engine = createRecordingEngine()

		expect(engine.destroyCount).toBe(0)
		engine.destroy()
		expect(engine.destroyCount).toBe(1)
		engine.destroy()
		expect(engine.destroyCount).toBe(2)
	})

	it('lets an option replace the default registry', () => {
		const engine = createRecordingEngine({ reasoners: [] })

		expect(engine.reasoners()).toEqual([])
		expect(engine.supports('quantitative')).toBe(false)
		engine.destroy()
	})

	it('reasons through the real engine, one result per subject of a batch', () => {
		const engine = createRecordingEngine()
		const results = engine.reason(
			batchSubjects.map(() => ({ outcome: { status: 'eligible' } })),
			cleanAuthority,
		)

		expect(results).toHaveLength(batchSubjects.length)
		expect(results.map((result) => result.success)).toEqual([true, true, true])
		engine.destroy()
	})
})

describe('createQuantOnlyEngine', () => {
	it('supports quantitative reasoning and refuses logical', () => {
		const engine = createQuantOnlyEngine()

		expect(engine.supports('quantitative')).toBe(true)
		expect(engine.supports('logical')).toBe(false)
		engine.destroy()
	})

	it('misses a logical definition through validate rather than throwing', () => {
		const engine = createQuantOnlyEngine()
		const validation = engine.validate(createLogicalDefinition('gates', 'Gates', []))

		expect(validation.valid).toBe(false)
		expect(validation.errors).toEqual(['No reasoner registered for reasoning "logical"'])
		engine.destroy()
	})
})

describe('recordEvents', () => {
	it('records every wired event name, in the order the emitter fired it', () => {
		const source = createProgram(batchAggregateProgramDefinition)
		const outcome = source.execute(eligibleSubject)
		const aggregate = source.execute(batchSubjects)
		source.destroy()
		const qualification = qualifyCase(eligibleSubject, standardQualification)
		const rating = rateCase(standardRating, eligibleSubject)

		const program = createProgram(standardProgramDefinition)
		const recorder = recordEvents(program)
		expect(recorder.names).toEqual([])

		program.emitter.emit('aggregate', aggregate)
		program.emitter.emit('qualify', qualification)
		program.emitter.emit('determine', {
			id: 'audit',
			effect: 'notice',
			state: 'met',
			checks: [],
		})
		program.emitter.emit('rate', rating)
		program.emitter.emit('decide', 'approved', outcome)
		program.emitter.emit('execute', outcome)
		program.destroy()

		expect(recorder.names).toEqual([
			'aggregate',
			'qualify',
			'determine',
			'rate',
			'decide',
			'execute',
			'destroy',
		])
	})

	it('clears its record without detaching, so a later event still records', () => {
		const program = createProgram(standardProgramDefinition)
		const recorder = recordEvents(program)
		program.emitter.emit('qualify', qualifyCase(eligibleSubject, standardQualification))
		recorder.clear()

		expect(recorder.names).toEqual([])
		program.destroy()
		expect(recorder.names).toEqual(['destroy'])
	})
})

describe('cloneSubject', () => {
	it('returns a distinct copy a mutation cannot reach the original through', () => {
		const clone = cloneSubject(eligibleSubject)

		expect(clone).not.toBe(eligibleSubject)
		expect(clone).toEqual(eligibleSubject)
		Reflect.set(clone, 'licensed', false)
		expect(eligibleSubject.licensed).toBe(true)
	})

	it('copies one level only, so a nested value stays shared', () => {
		const nested = { sums: { amount: 1 } }
		const subject: Subject = { id: 'nested', nested }

		expect(cloneSubject(subject).nested).toBe(nested)
	})
})

describe('isSubjectArray', () => {
	it('accepts an array of subjects and an empty array', () => {
		expect(isSubjectArray(batchSubjects)).toBe(true)
		expect(isSubjectArray([])).toBe(true)
	})

	it('refuses a lone subject and an array-like record', () => {
		expect(isSubjectArray(eligibleSubject)).toBe(false)
		expect(isSubjectArray({ length: 2, 0: eligibleSubject, 1: ineligibleSubject })).toBe(false)
	})
})

describe('buildHostileSubject', () => {
	it('carries prototype names as OWN keys, which an object literal cannot express', () => {
		const subject = buildHostileSubject()

		expect(Object.hasOwn(subject, '__proto__')).toBe(true)
		expect(Object.hasOwn(subject, 'constructor')).toBe(true)
		expect(Object.hasOwn({ __proto__: { polluted: true } }, '__proto__')).toBe(false)
	})

	it('leaves the prototype chain clean, so a suite reads a key rather than a pollution', () => {
		buildHostileSubject()

		expect(Object.getPrototypeOf(buildHostileSubject())).toBe(Object.prototype)
		expect(Reflect.get({}, 'polluted')).toBeUndefined()
	})

	it('returns a fresh subject each call, so one suite cannot reach the next', () => {
		expect(buildHostileSubject()).not.toBe(buildHostileSubject())
		expect(buildHostileSubject()).toEqual(buildHostileSubject())
	})
})

describe('buildLargeBatch', () => {
	it('builds exactly the requested count, down to an empty batch', () => {
		expect(buildLargeBatch(0)).toEqual([])
		expect(buildLargeBatch(64)).toHaveLength(64)
	})

	it('matches the hand-written fixture table', () => {
		expect(buildLargeBatch(4)).toEqual([
			{ id: 'bulk-0', licensed: true, amount: 0, location: 'east' },
			{ id: 'bulk-1', licensed: false, amount: 1, location: 'west' },
			{ id: 'bulk-2', licensed: true, amount: 2, location: 'west' },
			{ id: 'bulk-3', licensed: false, amount: 3, location: 'east' },
		])
	})

	it('gives every subject a distinct id and both eligibilities and both partitions', () => {
		const batch = buildLargeBatch(32)

		expect(new Set(batch.map((subject) => subject.id)).size).toBe(batch.length)
		expect(new Set(batch.map((subject) => subject.licensed))).toEqual(new Set([true, false]))
		expect(new Set(batch.map((subject) => subject.location))).toEqual(new Set(['east', 'west']))
	})
})

describe('the malformed result fixtures', () => {
	it('leaves the required collection absent at runtime while the type declares it', () => {
		expect(createMalformedQualificationResult().scopes).toBeUndefined()
		expect(createMalformedRatingResult().lines).toBeUndefined()
		expect(createMalformedLogicalResult().rules).toBeUndefined()
	})

	it('reports success, so a consumer checking success first still meets the gap', () => {
		expect(createMalformedQualificationResult().success).toBe(true)
		expect(createMalformedRatingResult().success).toBe(true)
		expect(createMalformedLogicalResult().success).toBe(true)
	})

	it('keeps the discriminant a narrower reads, so the gap survives narrowing', () => {
		expect(createMalformedQualificationResult().eligibility).toBe('eligible')
		expect(createMalformedLogicalResult().reasoning).toBe('logical')
	})
})

describe('createQualificationResultClass', () => {
	it('reads through to the wrapped result and adds a property no declared field names', () => {
		const source = qualifyCase(ineligibleSubject, standardQualification)
		const wrapped = createQualificationResultClass(source)

		expect(wrapped.eligibility).toBe(source.eligibility)
		expect(wrapped.findings).toBe(source.findings)
		expect(wrapped.refusals).toBe(source.refusals)
		expect(Reflect.get(wrapped, 'extension')).toBe(true)
		expect(Reflect.get(source, 'extension')).toBeUndefined()
	})

	it('exposes nothing as an own key, so a structural copy loses the whole result', () => {
		const source = qualifyCase(eligibleSubject, standardQualification)
		const wrapped = createQualificationResultClass(source)

		expect(Object.keys(wrapped)).toEqual([])
		expect({ ...wrapped }).toEqual({})
		expect(Object.keys(source)).not.toEqual([])
	})
})

describe('createResultClass', () => {
	it('answers a property read while exposing no own key to a copy', () => {
		const wrapped = createResultClass({ id: 'risk-1', status: 'eligible' })

		expect(Reflect.get(wrapped, 'id')).toBe('risk-1')
		expect(Reflect.get(wrapped, 'status')).toBe('eligible')
		expect(Object.keys(wrapped)).toEqual([])
		expect(JSON.stringify(wrapped)).toBe('{}')
	})

	it('reads live through to the record, so a later write shows', () => {
		const record = { id: 'risk-1' }
		const wrapped = createResultClass(record)
		Reflect.set(record, 'id', 'risk-2')

		expect(Reflect.get(wrapped, 'id')).toBe('risk-2')
	})

	it('answers undefined for a declared name the record does not carry', () => {
		const wrapped = createResultClass({ id: 'risk-1' })

		expect(Reflect.get(wrapped, 'status')).toBeUndefined()
		expect(Reflect.get(wrapped, 'absent')).toBeUndefined()
	})
})

describe('createOffContractValidationResult', () => {
	it('reports valid while leaving the declared errors collection absent at runtime', () => {
		const validation = createOffContractValidationResult()

		expect(validation.valid).toBe(true)
		expect(validation.warnings).toEqual([])
		expect(validation.errors).toBeUndefined()
	})
})

describe('createOffContractQualifier', () => {
	it('returns an off-contract validation result and refuses to qualify', () => {
		const qualifier = createOffContractQualifier()

		expect(qualifier.validate(standardQualification).errors).toBeUndefined()
		expect(captureError(() => qualifier.qualify(eligibleSubject, standardQualification))).toEqual(
			new Error('Unexpected qualification'),
		)
		qualifier.destroy()
	})

	it('owns the real qualifier it borrows its emitter from, and destroys it', () => {
		const qualifier = createOffContractQualifier()

		expect(qualifier.emitter.destroyed).toBe(false)
		qualifier.destroy()
		expect(qualifier.emitter.destroyed).toBe(true)
	})
})

describe('createOffContractReason', () => {
	it('answers an empty registry and returns an off-contract validation result', () => {
		const engine = createOffContractReason()

		expect(engine.reasoners()).toEqual([])
		expect(engine.reasoner('logical')).toBeUndefined()
		expect(engine.supports('logical')).toBe(false)
		expect(engine.validate(cleanAuthority).errors).toBeUndefined()
		engine.destroy()
	})

	it('refuses to reason and to register, so an unexpected call surfaces as a throw', () => {
		const engine = createOffContractReason()

		expect(captureError(() => engine.reason(eligibleSubject, cleanAuthority))).toEqual(
			new Error('Unexpected reasoning'),
		)
		expect(captureError(() => engine.register(createLogicalReasoner()))).toEqual(
			new Error('Unexpected reasoner registration'),
		)
		engine.destroy()
	})
})

describe('buildQualificationResult', () => {
	it('fills a clean eligible skeleton the override alone departs from', () => {
		expect(buildQualificationResult({ eligibility: 'eligible' })).toEqual({
			id: 'qualification',
			name: 'Qualification',
			eligibility: 'eligible',
			scopes: {},
			findings: [],
			derivations: [],
			success: true,
			trace: [],
			refusals: [],
			faults: [],
			repairs: [],
			defaulted: [],
		})
	})

	it('lets an override replace any skeleton member, including the collections', () => {
		const result = buildQualificationResult({
			eligibility: 'referral',
			scopes: { wind: 'referral' },
			success: false,
			refusals: [{ cause: 'depth', path: ['gates'] }],
		})

		expect([result.eligibility, result.success]).toEqual(['referral', false])
		expect(result.scopes).toEqual({ wind: 'referral' })
		expect(result.refusals).toEqual([{ cause: 'depth', path: ['gates'] }])
		expect(result.id).toBe('qualification')
	})
})

describe('the borrowed answers', () => {
	it('passes the guards of the packages it stands in for, and takes an override', () => {
		const line = buildRatedLine('base', { success: false })
		const rating = buildRatingResult({ lines: [line], total: 5 })
		expect(isRatingResult(rating)).toBe(true)
		expect([rating.total, rating.lines[0]?.worksheet.success]).toEqual([5, false])
		const answer = buildLogicalAnswer(cleanAuthority, { conclusion: 'met' })
		expect(isLogicalResult(answer)).toBe(true)
		expect(answer.conclusion).toBe('met')
		expect(answer.rules.map((rule) => [rule.id, rule.state])).toEqual([['never', 'unmet']])
		const qualified = buildQualificationAnswer(standardQualification, { trace: ['a'] })
		expect(isQualificationResult(qualified)).toBe(true)
		expect(qualified.id).toBe(standardQualification.id)
		expect(qualified.trace).toEqual(['a'])
		expect(qualified.findings.map(({ rule, state }) => [rule, state])).toEqual([
			['licensed', 'unmet'],
		])
		expect(
			buildQualificationAnswer(failedQualificationProgramDefinition.qualification).derivations.map(
				({ id }) => id,
			),
		).toEqual(['failing-pass'])
		const rated = buildLineAnswer(baseLine)
		expect(isRatingResult(buildRatingResult({ lines: [rated] }))).toBe(true)
		expect(rated.amount).toBe(1)
		expect(
			rated.worksheet.groups.map(({ id, factors }) => [id, factors.map((factor) => factor.id)]),
		).toEqual([['amount', ['minimum']]])
	})

	it('shifts one member after its first read, and no other', () => {
		const shifting = createShiftingAnswer({ success: true, name: 'a' }, 'success', false)
		expect([shifting.name, shifting.success, shifting.success, shifting.name]).toEqual([
			'a',
			true,
			false,
			'a',
		])
	})

	it('records the path of each read at every depth', () => {
		const reads = createRecorder<readonly [path: string]>()
		const counted = createCountedAnswer({ a: { b: [1] } }, reads, 'x')
		expect(counted.a.b[0]).toBe(1)
		expect(reads.calls).toEqual([['x.a'], ['x.a.b'], ['x.a.b.0']])
	})
})

describe('the owned runs', () => {
	it('requires a verdict that agrees with what the result names', () => {
		const { result } = runProgram(eligibleSubject, standardProgramDefinition)
		expect(requireVerdict(result)).toBe(result)
		const refusals = [{ cause: 'depth', depth: 1 }] as const
		expect(() => requireVerdict({ ...result, success: true, refusals })).toThrow(
			'success is true beside 1 refusals and 0 faults',
		)
		expect(() => requireVerdict({ ...result, success: false, refusals: [], faults: [] })).toThrow(
			'success is false beside 0 refusals and 0 faults',
		)
		if ('subjects' in result) throw new Error('Expected a single result')
		const qualification = { ...result.qualification, refusals }
		expect(() => requireVerdict({ ...result, qualification })).toThrow(
			'success is true beside 1 refusals and 0 faults',
		)
		const { rating } = result
		if (rating === undefined) throw new Error('Expected a rating')
		const lines = [buildRatedLine('base', { success: false })]
		expect(() => requireVerdict({ ...result, rating: { ...rating, lines } })).toThrow(
			'success is false beside 0 refusals and 0 faults',
		)
	})

	it('keeps what the run read, single and batch', () => {
		const single = runProgram(eligibleSubject, standardProgramDefinition, {}, 'why')
		expect(single.subject).toBe(eligibleSubject)
		expect(single.definition).toBe(standardProgramDefinition)
		expect(single.thrown).toBe('why')
		expect('subjects' in single.result).toBe(false)
		const batch = runProgram(batchSubjects, batchAggregateProgramDefinition)
		expect('subjects' in batch.result).toBe(true)
		expect(Object.hasOwn(batch, 'thrown')).toBe(false)
	})

	it('authors definitions the package guards, and names what each reads', () => {
		for (const definition of [
			buildRuledProgram(buildAdultRules('equals', true)),
			buildFactorProgram([]),
			buildTotalProgram(),
			buildGroupedProgram(),
			buildCountProgram(true),
			buildCountProgram(false),
			buildGateProgram(['aggregate', 'sums', 'amount']),
		]) {
			expect(isProgramDefinition(definition)).toBe(true)
		}
		expect(buildCountProgram(true).qualification.rulings).toHaveLength(1)
		expect(buildCountProgram(false).qualification.rulings).toBeUndefined()
		expect(buildRuledProgram([], 3).authority?.depth).toBe(3)
	})

	it('answers an authority with the members given, and refuses a program with none', () => {
		const { result } = runAuthorityAnswer({ success: false, refusals: [{ cause: 'depth' }] })
		expect(result.refusals).toEqual([{ cause: 'depth', path: ['authority'] }])
		expect(() => runAuthorityAnswer({}, standardProgramDefinition)).toThrow(
			'The program must declare an authority',
		)
		expect(runForeignRefusal('unsolved').result.refusals.map(({ cause }) => cause)).toEqual([
			'unsolved',
		])
	})

	it('collects texts at every depth, their keys when asked, and none under an omitted key', () => {
		const value = { a: 'x', b: [{ c: 'y' }, 1, null], trace: ['z'] }
		expect(collectTexts(value, false)).toEqual(['x', 'y', 'z'])
		expect(collectTexts(value, true, ['trace'])).toEqual(['a', 'x', 'b', 'c', 'y'])
	})

	it('collects every authored message, its tokens trimmed', () => {
		expect(collectTemplates(buildGateProgram(['aggregate', 'count']))).toEqual([
			'Sum {{aggregate.sums.amount}} over',
		])
		expect(collectTemplates(buildCarrierProgram())).toEqual([
			'License required',
			'Carrier audit for {{id}}',
		])
	})

	it("collects every refusal a result holds, its parts' own included", () => {
		const { result } = REFUSED_PROGRAMS.source()
		expect(collectResultRefusals(result).map(({ path }) => path)).toEqual([
			['rating', 'line'],
			['line'],
			undefined,
		])
		const batch = runProgram([{ id: 'a' }], buildTotalProgram()).result
		expect(collectResultRefusals(batch).map(({ cause }) => cause)).toEqual(['unread', 'unread'])
	})

	it('finds a text the run never read, wherever the result holds it', () => {
		const run = runProgram({ id: 'risk', state: 'NY' }, standardProgramDefinition)
		expect(scanOwnedTexts(run)).toEqual([])
		const { result } = run
		if ('subjects' in result) throw new Error('Expected a single result')
		const sentence = 'The program failed and said nothing'
		const silent = { cause: 'silent', path: ['authority'] } as const
		const spoiled = [
			{ ...result, refusals: [{ ...silent, message: sentence }] },
			{ ...result, refusals: [{ ...silent, path: [sentence] }] },
			{ ...result, name: sentence },
			{
				...result,
				determinations: [{ ...DETERMINATION, message: [sentence], checks: [] }],
			},
			{ ...result, qualification: { ...result.qualification, scopes: { [sentence]: 'eligible' } } },
		] as const
		for (const entry of spoiled) {
			expect(scanOwnedTexts({ ...run, result: entry })).toContain(sentence)
		}
	})
})

describe('buildStandardProgramDefinition', () => {
	it('names the definition after the given id and reuses the standard pair by identity', () => {
		const definition = buildStandardProgramDefinition('first')

		expect([definition.id, definition.name]).toEqual(['first', 'Program first'])
		expect(definition.qualification).toBe(standardQualification)
		expect(definition.rating).toBe(standardRating)
	})

	it('returns a fresh definition each call, so a later call never shares the first object', () => {
		expect(buildStandardProgramDefinition('a')).not.toBe(buildStandardProgramDefinition('a'))
		expect(buildStandardProgramDefinition('a').id).not.toBe(buildStandardProgramDefinition('b').id)
	})
})

describe('the qualification fixtures', () => {
	it('pairs each subject with the eligibility its name claims, under a real qualifier', () => {
		expect(qualifyCase(eligibleSubject, standardQualification).eligibility).toBe('eligible')
		expect(qualifyCase(ineligibleSubject, standardQualification).eligibility).toBe('ineligible')
		expect(qualifyCase(referralSubject, referralProgramDefinition.qualification).eligibility).toBe(
			'referral',
		)
	})

	it('separates the standard and referral qualifications by effect alone', () => {
		const restriction = qualifyCase(ineligibleSubject, standardQualification)
		const referral = qualifyCase(referralSubject, referralProgramDefinition.qualification)

		expect(restriction.findings.map((finding) => finding.effect)).toEqual(['restriction'])
		expect(referral.findings.map((finding) => finding.effect)).toEqual(['referral'])
		expect(referral.findings.map((finding) => finding.rule)).toEqual(
			restriction.findings.map((finding) => finding.rule),
		)
	})

	it('applies the conditional fixture as a condition that leaves global eligibility standing', () => {
		const result = qualifyCase(conditionalSubject, conditionalProgramDefinition.qualification)

		expect(result.eligibility).toBe('eligible')
		expect(result.findings.map((finding) => [finding.effect, finding.state])).toEqual([
			['condition', 'met'],
		])
	})

	it('scopes the property restriction to wind alone, leaving the subject globally eligible', () => {
		const result = qualifyCase(frameSubject, scopedProgramDefinition.qualification)

		expect(result.eligibility).toBe('eligible')
		expect(result.scopes).toEqual({ wind: 'ineligible' })
	})

	it('scopes the coastal referral to wind alone', () => {
		const result = qualifyCase(
			coastalReferralSubject,
			scopedReferralProgramDefinition.qualification,
		)

		expect(result.eligibility).toBe('eligible')
		expect(result.scopes).toEqual({ wind: 'referral' })
	})

	it('leaves every subject eligible under the pass-through qualification, with no findings', () => {
		const eligible = qualifyCase(eligibleSubject, passThroughQualification)
		const ineligible = qualifyCase(ineligibleSubject, passThroughQualification)

		expect([eligible.eligibility, ineligible.eligibility]).toEqual(['eligible', 'eligible'])
		expect([eligible.findings, ineligible.findings]).toEqual([[], []])
		expect(eligible.derivations.map((entry) => entry.id)).toEqual(['pass-through'])
		expect(passThroughQualification.passes).toEqual([passThroughPass])
	})

	it('fails the failing qualification operationally, and fails it closed to referral', () => {
		const result = qualifyCase(eligibleSubject, failedQualificationProgramDefinition.qualification)

		expect(result.success).toBe(false)
		expect(result.eligibility).toBe('referral')
		expect(result.refusals).toEqual([])
		expect(result.faults).toEqual([{ reason: 'missing', path: ['missing'], expected: 'number' }])
	})
})

describe('the rating fixtures', () => {
	it('rates the standard rating to its one base line, at the same amount for any subject', () => {
		expect(standardRating.lines).toEqual([baseLine])
		expect(rateCase(standardRating, eligibleSubject).total).toBe(100)
		expect(rateCase(standardRating, ineligibleSubject).total).toBe(100)
	})

	it('gives the property rating distinct scoped lines', () => {
		const rating = scopedProgramDefinition.rating
		if (rating === undefined) throw new Error('The property program declares a rating')

		expect(rateCase(rating, frameSubject).lines.map((line) => [line.id, line.amount])).toEqual([
			['wind', 50],
			['exWind', 75],
		])
	})

	it('separates an all-scoped rating from a bare pass-through qualification', () => {
		const [barePass] = emptyCollectionsProgramDefinition.qualification.passes
		expect(emptyCollectionsProgramDefinition.rating).toBe(standardRating)
		expect(emptyCollectionsProgramDefinition.qualification.passes).toHaveLength(1)
		expect(barePass).toBe(passThroughPass)
		expect(allLinesScopedOutProgramDefinition.rating?.lines).toHaveLength(2)
	})
})

describe('the authority fixtures', () => {
	it('limits a conditional outcome through the conditional authority and no other status', () => {
		expect(checkStatus(conditionalAuthority, 'conditional')).toBe(true)
		const statuses = CORPUS_STATUSES.filter((status) => checkStatus(conditionalAuthority, status))
		expect(statuses).toEqual(['conditional'])
	})

	it('limits an unrated outcome through the unrated authority and no other status', () => {
		const statuses = CORPUS_STATUSES.filter((status) => checkStatus(unratedAuthority, status))
		expect(statuses).toEqual(['unrated'])
	})

	it('never limits through the clean authority, whatever the outcome status', () => {
		expect(CORPUS_STATUSES.filter((status) => checkStatus(cleanAuthority, status))).toEqual([])
		expect(concludeCase({ outcome: { status: 'eligible' } }, cleanAuthority).success).toBe(true)
	})

	it('attaches a given authority to the standard pair, freshly on each call', () => {
		const program = buildAuthorityProgram(conditionalAuthority)

		expect(program.authority).toBe(conditionalAuthority)
		expect(program.qualification).toBe(standardQualification)
		expect(program.rating).toBe(standardRating)
		expect(buildAuthorityProgram(cleanAuthority)).not.toBe(buildAuthorityProgram(cleanAuthority))
	})
})

describe('buildBrokenLogicalDefinition', () => {
	it('fails a real reasoner without throwing, naming the premise-less rule', () => {
		const result = concludeCase(eligibleSubject, buildBrokenLogicalDefinition('gates'))

		expect(result.success).toBe(false)
		expect(result.conclusion).toBe('unread')
		expect(result.refusals).toEqual([{ cause: 'definition', rule: 'gates-rule' }])
	})

	it('names its rule after the given id, so two broken fixtures never collide', () => {
		const authority = brokenAuthorityProgramDefinition.authority
		const gates = brokenAggregateGateProgramDefinition.aggregate?.gates
		if (authority === undefined || gates === undefined) {
			throw new Error('The broken programs declare an authority and aggregate gates')
		}

		expect(concludeCase(eligibleSubject, authority).refusals).toEqual([
			{ cause: 'definition', rule: 'broken-authority-gates-rule' },
		])
		expect(concludeCase(eligibleSubject, gates).refusals).toEqual([
			{ cause: 'definition', rule: 'broken-aggregate-gates-rule' },
		])
	})

	it('carries no rating on either broken program, so only the broken half can fail', () => {
		expect(brokenAuthorityProgramDefinition.rating).toBeUndefined()
		expect(brokenAggregateGateProgramDefinition.rating).toBeUndefined()
		expect(brokenAuthorityProgramDefinition.qualification).toBe(passThroughQualification)
		expect(brokenAggregateGateProgramDefinition.qualification).toBe(passThroughQualification)
	})
})

describe('buildAggregateGateProgram', () => {
	it('gates strictly above the given threshold', () => {
		const gates = buildAggregateGateProgram(100).aggregate?.gates
		if (gates === undefined) throw new Error('The aggregate-gate program declares gates')

		expect(checkAmount(gates, 101)).toBe(true)
		expect(checkAmount(gates, 100)).toBe(false)
		expect(checkAmount(gates, 99)).toBe(false)
	})

	it('reads the summed portfolio field, not a top-level subject field', () => {
		const gates = buildAggregateGateProgram(100).aggregate?.gates
		if (gates === undefined) throw new Error('The aggregate-gate program declares gates')

		expect(concludeCase({ amount: 500 }, gates).conclusion).toBe('unread')
		expect(checkAmount(gates, 500)).toBe(true)
	})

	it('declares the one field its gate reads, and rates through the standard pair', () => {
		const program = buildAggregateGateProgram(100)

		expect(program.aggregate?.fields).toEqual(['amount'])
		expect(program.aggregate?.partition).toBeUndefined()
		expect(program.qualification).toBe(standardQualification)
		expect(program.rating).toBe(standardRating)
	})
})

describe('the batch fixtures', () => {
	it('partitions the batch program by location and sums its amount', () => {
		expect(batchAggregateProgramDefinition.aggregate?.fields).toEqual(['amount'])
		expect(batchAggregateProgramDefinition.aggregate?.partition).toBe('location')
		expect(batchAggregateProgramDefinition.aggregate?.gates).toBeUndefined()
	})

	it('splits the batch subjects into an east pair and a west single', () => {
		expect(batchSubjects).toEqual([
			{ id: 'a', licensed: true, amount: 10, location: 'east' },
			{ id: 'b', licensed: false, amount: 20, location: 'west' },
			{ id: 'c', licensed: true, amount: 30, location: 'east' },
		])
	})

	it('carries a licensed and an unlicensed subject, so a batch tallies more than one status', () => {
		expect(
			batchSubjects.map((subject) => qualifyCase(subject, standardQualification).eligibility),
		).toEqual(['eligible', 'ineligible', 'eligible'])
	})

	it('repeats one id across the shared-id pair while their eligibilities differ', () => {
		expect(new Set(sharedIdBatchSubjects.map((subject) => subject.id))).toEqual(new Set(['shared']))
		expect(
			sharedIdBatchSubjects.map(
				(subject) => qualifyCase(subject, standardQualification).eligibility,
			),
		).toEqual(['eligible', 'ineligible'])
	})

	it('pairs an eligible with an ineligible subject in the eligibility-only batch', () => {
		expect(eligibilityOnlyBatchSubjects).toEqual([eligibleSubject, ineligibleSubject])
	})
})

describe('the eligibility-only fixtures', () => {
	it('omits the rating, so the rater is never reached', () => {
		expect(eligibilityOnlyProgramDefinition.rating).toBeUndefined()
		expect(eligibilityOnlyConditionalProgramDefinition.rating).toBeUndefined()
		expect(eligibilityOnlyReferralProgramDefinition.rating).toBeUndefined()
		expect(eligibilityOnlyWithAuthorityProgramDefinition.rating).toBeUndefined()
	})

	it('reuses the qualification of the rated program each one mirrors, by identity', () => {
		expect(eligibilityOnlyProgramDefinition.qualification).toBe(standardQualification)
		expect(eligibilityOnlyConditionalProgramDefinition.qualification).toBe(
			conditionalProgramDefinition.qualification,
		)
		expect(eligibilityOnlyReferralProgramDefinition.qualification).toBe(
			referralProgramDefinition.qualification,
		)
	})

	it('adds the clean authority and nothing else to the authority-carrying one', () => {
		expect(eligibilityOnlyWithAuthorityProgramDefinition.authority).toBe(cleanAuthority)
		expect(eligibilityOnlyWithAuthorityProgramDefinition.qualification).toBe(standardQualification)
		expect(eligibilityOnlyProgramDefinition.authority).toBeUndefined()
	})

	it('scopes the missing-scope notice to a line no rating declares, freshly on each call', () => {
		const definition = buildEligibilityOnlyNoticeMissingScopeDefinition()
		const scopes = (definition.notices ?? []).map((notice) => notice.scope)

		expect(definition.rating).toBeUndefined()
		expect(scopes).toEqual(['base'])
		expect(definition).not.toBe(buildEligibilityOnlyNoticeMissingScopeDefinition())
	})
})

describe('the notice fixtures', () => {
	it('reads only field names the eligible subject carries', () => {
		const messages = (noticeProgramDefinition.notices ?? []).map((notice) => notice.message)
		const placeholders = messages.flatMap((message) => collectTokens(message))

		expect(placeholders).not.toEqual([])
		expect(placeholders.filter((name) => !Object.hasOwn(eligibleSubject, name))).toEqual([])
	})

	it('differs from the standard program by their notices alone', () => {
		expect(noticeProgramDefinition.qualification).toBe(standardQualification)
		expect(noticeProgramDefinition.rating).toBe(standardRating)
		expect(standardProgramDefinition.notices).toBeUndefined()
		expect(noticeProgramDefinition.notices).toEqual([
			{ id: 'rated', message: 'Program {{id}} executed for {{licensed}}' },
		])
	})
})

describe('buildCarrierProgram', () => {
	it('returns a fresh, equal graph on every call', () => {
		const first = buildCarrierProgram()
		const second = buildCarrierProgram()

		expect(first).not.toBe(second)
		expect(first.qualification).not.toBe(second.qualification)
		expect(first).toEqual(second)
	})

	it('is self-contained: its own gates, its own line, and the shared clean authority', () => {
		const program = buildCarrierProgram()
		const rating = program.rating
		if (rating === undefined) throw new Error('The carrier program declares a rating')

		expect(program.qualification).not.toBe(standardQualification)
		expect(rating).not.toBe(standardRating)
		expect(program.authority).toBe(cleanAuthority)
		expect(qualifyCase(ineligibleSubject, program.qualification).eligibility).toBe('ineligible')
		expect(rateCase(rating, eligibleSubject).total).toBe(10)
	})

	it('reads only field names the eligible subject carries', () => {
		const placeholders = (buildCarrierProgram().notices ?? []).flatMap((notice) =>
			collectTokens(notice.message),
		)

		expect(placeholders).toEqual(['id'])
		expect(placeholders.filter((name) => !Object.hasOwn(eligibleSubject, name))).toEqual([])
	})
})

describe('the corpus definitions', () => {
	it('names a pass and a rule every ruling can reach, so a real qualifier validates each one', () => {
		const definitions = collectCorpusDefinitions()
		const qualifier = createQualifier()
		try {
			const refused = definitions
				.filter((definition) => !qualifier.validate(definition.qualification).valid)
				.map((definition) => definition.id)

			expect(definitions).not.toEqual([])
			expect(refused).toEqual([])
		} finally {
			qualifier.destroy()
		}
	})

	it('scopes every scoped ruling to a line the paired rating declares', () => {
		const orphans = collectCorpusDefinitions().flatMap((definition) => {
			const lines = (definition.rating?.lines ?? []).map((line) => line.id)
			return (definition.qualification.rulings ?? [])
				.filter((ruling) => ruling.scope !== undefined && !lines.includes(ruling.scope))
				.map((ruling) => `${definition.id}: ${ruling.id}`)
		})

		expect(orphans).toEqual([])
	})

	it('mirrors the failing program exactly when adding the clean authority to it', () => {
		expect(failedQualificationWithAuthorityProgramDefinition.id).toBe(
			failedQualificationProgramDefinition.id,
		)
		expect(failedQualificationWithAuthorityProgramDefinition.qualification).toBe(
			failedQualificationProgramDefinition.qualification,
		)
		expect(failedQualificationWithAuthorityProgramDefinition.rating).toBe(
			failedQualificationProgramDefinition.rating,
		)
		expect(failedQualificationWithAuthorityProgramDefinition.authority).toBe(cleanAuthority)
		expect(failedQualificationProgramDefinition.authority).toBeUndefined()
	})

	it('scopes a restriction over every line the all-scoped rating declares', () => {
		const definition = allLinesScopedOutProgramDefinition
		const lines = (definition.rating?.lines ?? []).map((line) => line.id)
		const scopes = (definition.qualification.rulings ?? []).map((ruling) => ruling.scope)

		expect(lines).toEqual(['wind', 'exWind'])
		expect(new Set(scopes)).toEqual(new Set(lines))
		expect(qualifyCase(frameSubject, definition.qualification).scopes).toEqual({
			wind: 'ineligible',
			exWind: 'ineligible',
		})
	})
})

describe('buildProgramContractCases', () => {
	it('builds definition and result contract cases from live program executions', () => {
		const table = buildProgramContractCases()
		expect(table.definitions.map((entry) => entry.name)).toEqual(['program definition', 'notice'])
		expect(table.results.map((entry) => entry.name)).toEqual([
			'program result',
			'aggregate summary',
			'aggregate result',
			'determination',
			'sums',
			'tally',
		])
		expect(table.results[0]?.wire.is(table.results[0]?.project())).toBe(true)
	})
})

describe('buildProgramDepth', () => {
	it('builds nested objects to the requested depth with optional level markers', () => {
		expect(buildProgramDepth(0, false)).toEqual({})
		expect(buildProgramDepth(2, true)).toEqual({
			level: 198,
			nested: { level: 199 },
		})
	})
})

describe('ProgramEventCursor', () => {
	it('advances position and returns each listed event name in sequence', () => {
		const cursor = new ProgramEventCursor(['qualify', 'execute'])
		expect(cursor.position).toBe(0)
		expect(cursor.value).toBe('qualify')
		expect(cursor.take()).toBe('qualify')
		expect(cursor.position).toBe(1)
		expect(cursor.value).toBe('execute')
		expect(cursor.take()).toBe('execute')
		expect(cursor.value).toBeUndefined()
		expect(cursor.take()).toBeUndefined()
	})
})

describe('ProgramReentry', () => {
	it('executes a reentrant subject exactly once when the target execute event fires', () => {
		const program = createProgram(standardProgramDefinition)
		try {
			const reentry = new ProgramReentry(program, standardProgramDefinition.id, ineligibleSubject)
			expect(reentry.result).toBeUndefined()
			const primary = program.execute(eligibleSubject)
			expect(primary.status).toBe('eligible')
			expect(reentry.result?.status).toBe('ineligible')
		} finally {
			program.destroy()
		}
	})
})

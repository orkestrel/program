import { describe, expect, it } from 'vitest'
import {
	cloneLogicalResult,
	cloneQualificationResult,
	cloneRatingResult,
	copyCheck,
	copyEntries,
	copyGroup,
	copyLine,
	copyMembers,
	copyRecord,
	copyRefusal,
} from '@src/core'
import { createQualifier, isQualificationResult } from '@orkestrel/qualifier'
import { createRater, isRatingResult } from '@orkestrel/rater'
import { createCheck, isLogicalResult, REASON_REFUSAL_CAUSES } from '@orkestrel/reason'
import { createHostileValues } from '@orkestrel/test'
import {
	REFUSED_PROGRAMS,
	UNREAD_PROGRAMS,
	PASSED_PROGRAMS,
	baseLine,
	buildLineAnswer,
	buildLogicalAnswer,
	buildQualificationAnswer,
	buildRatingResult,
	cleanAuthority,
	concludeCase,
	conditionalAuthority,
	createResultClass,
	eligibleSubject,
	standardQualification,
	standardRating,
} from '../../setup.js'

describe('copyEntries', () => {
	it('copies a list, each entry through the copy given', () => {
		const list = ['a', 'b']
		expect(copyEntries(list)).toEqual(list)
		expect(copyEntries(list)).not.toBe(list)
		expect(copyEntries([1, 2], (entry) => [entry])).toEqual([[1], [2]])
		expect(copyEntries([])).toEqual([])
	})

	it('gives what is no list as it is', () => {
		for (const value of ['a', undefined, null, { length: 1 }])
			expect(copyEntries(value)).toBe(value)
	})
})

describe('copyMembers', () => {
	it('reads each named member that is there, through its copy where it has one', () => {
		const value = { a: [1], b: undefined, c: 3 }
		const copied = copyMembers(value, ['a', 'b', 'gone'], { a: (member) => copyEntries(member) })
		expect(copied).toEqual({ a: [1], b: undefined })
		expect(Object.keys(Object(copied))).toEqual(['a', 'b'])
		expect(Reflect.get(Object(copied), 'a')).not.toBe(value.a)
	})

	it('reads an accessor of a class', () => {
		const value = createResultClass({ id: 'x' })
		expect(copyMembers(value, ['id'])).toEqual({ id: 'x' })
	})

	it('gives what has no members as it is', () => {
		const list = [1]
		expect(copyMembers(list, ['0'])).toBe(list)
		for (const value of ['a', 1, undefined, null]) expect(copyMembers(value, ['a'])).toBe(value)
	})
})

describe('copyRecord', () => {
	it('copies own members and the lists they hold, an own __proto__ as a member', () => {
		const fault = { reason: 'extra', path: ['x'] }
		expect(copyRecord(fault)).toEqual(fault)
		expect(Reflect.get(Object(copyRecord(fault)), 'path')).not.toBe(fault.path)
		const hostile: unknown = JSON.parse('{"__proto__":{"polluted":true}}')
		expect(Object.keys(Object(copyRecord(hostile)))).toEqual(['__proto__'])
		expect(Object.getPrototypeOf(copyRecord(hostile))).toBe(Object.prototype)
	})

	it('gives what is no record as it is', () => {
		const list = [1]
		for (const value of [list, 'a', undefined, null]) expect(copyRecord(value)).toBe(value)
	})
})

describe('the parts', () => {
	it('copy what they name, keep each actual, and drop the rest', () => {
		const actual = [1]
		const check = { check: createCheck(['x'], 'equals', actual), state: 'met', actual } as const
		expect(copyCheck({ ...check, extra: 1 })).toEqual(check)
		expect(Reflect.get(Object(copyCheck(check)), 'actual')).toBe(actual)
		expect(Reflect.get(Object(copyCheck(check)), 'check')).not.toBe(check.check)
		const refusal = { cause: 'value', path: ['p'], field: ['a'], actual } as const
		expect(copyRefusal({ ...refusal, extra: 1 })).toEqual(refusal)
		expect(Reflect.get(Object(copyRefusal(refusal)), 'path')).not.toBe(refusal.path)
		const line = buildLineAnswer(baseLine)
		expect(copyLine(line)).toEqual(line)
		expect(copyGroup(line.worksheet.groups[0])).toEqual(line.worksheet.groups[0])
		expect(copyGroup(undefined)).toBeUndefined()
	})

	it('leave a member its answer does not hold absent, a group value among them', () => {
		const group = { id: 'drivers', name: 'Drivers', applied: false, factors: [] }
		expect(copyGroup(group)).toStrictEqual(group)
		expect(copyRefusal({ cause: 'silent' })).toStrictEqual({ cause: 'silent' })
		const { amount: _amount, ...line } = buildLineAnswer(baseLine)
		expect(copyLine(line)).toStrictEqual(line)
	})
})

describe('the results', () => {
	it('copy every real part, its members equal', () => {
		const runs = [
			...PASSED_PROGRAMS,
			...UNREAD_PROGRAMS.map(({ run }) => run),
			...REASON_REFUSAL_CAUSES.map((cause) => REFUSED_PROGRAMS[cause]),
		].flatMap((run) => {
			const { result } = run()
			return 'subjects' in result ? result.subjects : [result]
		})
		for (const { qualification, rating } of runs) {
			expect(cloneQualificationResult(qualification)).toEqual(qualification)
			expect(cloneQualificationResult(qualification)).not.toBe(qualification)
			expect(rating === undefined ? undefined : cloneRatingResult(rating)).toEqual(rating)
		}
		expect(runs.some(({ rating }) => rating !== undefined)).toBe(true)
		const qualifier = createQualifier()
		const answer = qualifier.qualify(eligibleSubject, standardQualification)
		expect(cloneQualificationResult(answer)).toEqual(answer)
		qualifier.destroy()
		const rater = createRater()
		const rated = rater.rate(standardRating, eligibleSubject)
		expect(cloneRatingResult(rated)).toEqual(rated)
		rater.destroy()
		const concluded = concludeCase({ outcome: { status: 'conditional' } }, conditionalAuthority)
		expect(concluded.rules[0]?.checks).toHaveLength(1)
		expect(cloneLogicalResult(concluded)).toEqual(concluded)
	})

	it('own a class instance, and drop a member the contract does not name', () => {
		const answer = buildQualificationAnswer(standardQualification)
		expect(cloneQualificationResult({ ...answer, extra: 1 })).toEqual(answer)
		const rating = buildRatingResult({ lines: [buildLineAnswer(baseLine)], total: 1 })
		expect(cloneRatingResult({ ...rating, extra: 1 })).toEqual(rating)
		const logical = buildLogicalAnswer(cleanAuthority)
		expect(cloneLogicalResult({ ...logical, extra: 1 })).toEqual(logical)
	})

	it.each<[string, Record<string, unknown>]>([
		['no verdict', { success: undefined }],
		['refusals that are no list', { refusals: 'none' }],
		['a refusal of no cause', { refusals: [{}] }],
		['a refusal that is a list', { refusals: [[]] }],
		['a fault of no reason', { faults: [{ path: 'x' }] }],
		['a hole in its faults', { faults: Array.from({ length: 1 }) }],
	])('refuse an answer with %s, as their guards do', (_name, overrides) => {
		const qualification = { ...buildQualificationAnswer(standardQualification), ...overrides }
		expect(isQualificationResult(qualification)).toBe(false)
		expect(cloneQualificationResult(qualification)).toBeUndefined()
		const rating = { ...buildRatingResult(), ...overrides }
		expect(isRatingResult(rating)).toBe(false)
		expect(cloneRatingResult(rating)).toBeUndefined()
		const logical = { ...buildLogicalAnswer(cleanAuthority), ...overrides }
		expect(isLogicalResult(logical)).toBe(false)
		expect(cloneLogicalResult(logical)).toBeUndefined()
	})

	it('refuse every value that is no answer, without throwing', () => {
		const revocable = Proxy.revocable({}, {})
		revocable.revoke()
		for (const value of [...createHostileValues(), revocable.proxy, undefined, null, 'x', []]) {
			expect(cloneQualificationResult(value)).toBeUndefined()
			expect(cloneRatingResult(value)).toBeUndefined()
			expect(cloneLogicalResult(value)).toBeUndefined()
		}
	})
})

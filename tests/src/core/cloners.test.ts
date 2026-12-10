import { describe, expect, it } from 'vitest'
import {
	cloneQualificationResult,
	cloneRatingResult,
	copyCheck,
	copyFault,
	copyGroup,
	copyLine,
	copyRecord,
	copyRefusal,
} from '@src/core'
import type { AuditFault } from '@orkestrel/contract'
import type { ReasonRefusal } from '@orkestrel/reason'
import { createQualifier, isQualificationResult } from '@orkestrel/qualifier'
import { createRater, isRatingResult } from '@orkestrel/rater'
import { createCheck, REASON_REFUSAL_CAUSES } from '@orkestrel/reason'
import { createHostileValues } from '@orkestrel/test'
import {
	REFUSED_PROGRAMS,
	UNREAD_PROGRAMS,
	PASSED_PROGRAMS,
	baseLine,
	buildLineAnswer,
	buildQualificationAnswer,
	buildRatingResult,
	createResultClass,
	eligibleSubject,
	standardQualification,
	standardRating,
} from '../../setup.js'

describe('typed overloads', () => {
	it('copies a typed fault into a fresh deeply equal fault', () => {
		const fault: AuditFault = { reason: 'extra', path: ['a', 'b'] }
		const copy: AuditFault = copyFault(fault)
		expect(copy).toEqual(fault)
		expect(copy).not.toBe(fault)
		expect(copy.path).not.toBe(fault.path)
	})

	it('copies a typed refusal into a fresh deeply equal refusal with fresh path and field lists', () => {
		const refusal: ReasonRefusal = { cause: 'depth', path: ['gates'], field: ['age'], depth: 10 }
		const copy: ReasonRefusal = copyRefusal(refusal)
		expect(copy).toEqual(refusal)
		expect(copy).not.toBe(refusal)
		expect(copy.path).not.toBe(refusal.path)
		expect(copy.field).not.toBe(refusal.field)
	})
})

describe('copyFault', () => {
	it('copies a plain record whole, its hidden member and its symbol among the rest', () => {
		const fault = { reason: 'type', path: ['a'], expected: ['b'], received: 'c' }
		expect(copyFault(fault)).toEqual(fault)
		expect(Reflect.get(Object(copyFault(fault)), 'path')).not.toBe(fault.path)
		const key = Symbol('key')
		const hidden = Object.defineProperty({ reason: 'hidden', [key]: 1 }, 'note', { value: 2 })
		expect(Reflect.ownKeys(Object(copyFault(hidden)))).toEqual(['reason', 'note', key])
	})

	it('gives what is no plain record as it is', () => {
		const instance = createResultClass({ id: 'x' })
		for (const value of [instance, [1], 'a', undefined, null]) expect(copyFault(value)).toBe(value)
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
	it('copies what each part names, keeps each actual, and drops the rest', () => {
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

	it('leaves a member an answer omits absent, a group value among them', () => {
		const group = { id: 'drivers', name: 'Drivers', applied: false, factors: [] }
		expect(copyGroup(group)).toStrictEqual(group)
		expect(copyRefusal({ cause: 'silent' })).toStrictEqual({ cause: 'silent' })
		const { amount: _amount, ...line } = buildLineAnswer(baseLine)
		expect(copyLine(line)).toStrictEqual(line)
	})
})

describe('the results', () => {
	it('copies every real part with equal members', () => {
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
	})

	it('owns a class instance and drops a member the contract omits', () => {
		const answer = buildQualificationAnswer(standardQualification)
		expect(cloneQualificationResult({ ...answer, extra: 1 })).toEqual(answer)
		const rating = buildRatingResult({ lines: [buildLineAnswer(baseLine)], total: 1 })
		expect(cloneRatingResult({ ...rating, extra: 1 })).toEqual(rating)
	})

	const fault = { reason: 'extra', path: ['x'] }

	it.each<[string, Record<string, unknown>]>([
		['a fault with a symbol', { faults: [{ ...fault, [Symbol('key')]: 1 }] }],
		['a fault with a hidden member', { faults: [Object.defineProperty({ ...fault }, 'y', {})] }],
		['a repair that is a class instance', { repairs: [Object.assign(Object.create({}), fault)] }],
		['no verdict', { success: undefined }],
		['refusals that are no list', { refusals: 'none' }],
		['a refusal of no cause', { refusals: [{}] }],
		['a refusal that is a list', { refusals: [[]] }],
		['a fault of no reason', { faults: [{ path: 'x' }] }],
		['a hole in its faults', { faults: Array.from({ length: 1 }) }],
	])('refuses an answer with %s, as its guard requires', (_name, overrides) => {
		const qualification = { ...buildQualificationAnswer(standardQualification), ...overrides }
		expect(isQualificationResult(qualification)).toBe(false)
		expect(cloneQualificationResult(qualification)).toBeUndefined()
		const rating = { ...buildRatingResult(), ...overrides }
		expect(isRatingResult(rating)).toBe(false)
		expect(cloneRatingResult(rating)).toBeUndefined()
	})

	it('refuses every value that is no answer without throwing', () => {
		const revocable = Proxy.revocable({}, {})
		revocable.revoke()
		for (const value of [...createHostileValues(), revocable.proxy, undefined, null, 'x', []]) {
			expect(cloneQualificationResult(value)).toBeUndefined()
			expect(cloneRatingResult(value)).toBeUndefined()
		}
	})
})

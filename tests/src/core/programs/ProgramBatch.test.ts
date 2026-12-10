import { describe, expect, it } from 'vitest'
import { ContractError, isArray } from '@orkestrel/contract'
import { createSubjectDoor } from '@orkestrel/reason'
import type { Subject } from '@orkestrel/reason'
import { captureError, createRecorder } from '@orkestrel/test'
import { ProgramBatch, ProgramError } from '@src/core'
import type { ProgramBatchGate, ProgramResult } from '@src/core'
import {
	batchAggregateProgramDefinition,
	batchSubjects,
	eligibleSubject,
	ineligibleSubject,
	standardProgramDefinition,
} from '../../../setup.js'

const tracedResult: ProgramResult = {
	id: standardProgramDefinition.id,
	name: standardProgramDefinition.name,
	eligibility: 'eligible',
	status: 'eligible',
	qualification: {
		id: standardProgramDefinition.qualification.id,
		name: standardProgramDefinition.qualification.name,
		eligibility: 'eligible',
		scopes: {},
		derivations: [],
		findings: [],
		success: true,
		trace: [],
		refusals: [],
		faults: [],
		repairs: [],
		defaulted: [],
	},
	determinations: [],
	success: true,
	trace: ['subj-trace'],
	refusals: [],
	faults: [],
	repairs: [],
	defaulted: [],
}

const silentResult: ProgramResult = {
	...tracedResult,
	eligibility: 'ineligible',
	status: 'ineligible',
	success: false,
	trace: [],
}

describe('ProgramBatch', () => {
	it('tracks counts, tallies, and summaries for unaggregated batches', () => {
		const batch = new ProgramBatch(standardProgramDefinition, { trace: true, results: true })
		expect(batch.count).toBe(0)
		expect(batch.whole).toBe(true)

		batch.advance()
		expect(batch.count).toBe(1)
		const door = createSubjectDoor()
		const admitted = door.admit(eligibleSubject, undefined).subject
		batch.record(
			{
				id: standardProgramDefinition.id,
				name: standardProgramDefinition.name,
				eligibility: 'eligible',
				status: 'eligible',
				qualification: {
					id: standardProgramDefinition.qualification.id,
					name: standardProgramDefinition.qualification.name,
					eligibility: 'eligible',
					scopes: {},
					derivations: [],
					findings: [],
					success: true,
					trace: ['q-trace'],
					refusals: [],
					faults: [],
					repairs: [],
					defaulted: [],
				},
				determinations: [],
				success: true,
				trace: ['subj-trace'],
				refusals: [],
				faults: [],
				repairs: [],
				defaulted: [],
			},
			admitted,
		)

		batch.advance()
		batch.record(
			{
				id: standardProgramDefinition.id,
				name: standardProgramDefinition.name,
				eligibility: 'ineligible',
				status: 'ineligible',
				qualification: {
					id: standardProgramDefinition.qualification.id,
					name: standardProgramDefinition.qualification.name,
					eligibility: 'ineligible',
					scopes: {},
					derivations: [],
					findings: [],
					success: false,
					trace: [],
					refusals: [],
					faults: [],
					repairs: [],
					defaulted: [],
				},
				determinations: [],
				success: false,
				trace: [],
				refusals: [],
				faults: [],
				repairs: [],
				defaulted: [],
			},
			ineligibleSubject,
		)

		const summary = batch.summary()
		expect(summary.count).toBe(2)
		expect(summary.tallies.eligible.count).toBe(1)
		expect(summary.tallies.ineligible.count).toBe(1)
		expect(summary.success).toBe(false)
		expect(summary.refusals).toEqual([{ cause: 'silent', path: ['aggregate'] }])
		expect(summary.trace).toEqual(['subj-trace'])
		expect(batch.results()).toHaveLength(2)
	})

	it('prepares sums, partitions, and single-consume slots for aggregate batches', () => {
		const batch = new ProgramBatch(batchAggregateProgramDefinition)
		const door = createSubjectDoor()
		batch.prepare(batchSubjects, (subject) =>
			door.admit(subject, batchAggregateProgramDefinition.shape),
		)

		expect(batch.count).toBe(3)
		expect(batch.whole).toBe(true)
		expect(batch.sums()).toEqual({ amount: 60 })
		expect(batch.groups().map((group) => group.key)).toEqual(['east', 'west'])

		const slot0 = batch.take(0)
		expect(slot0?.projection).toEqual({
			count: 3,
			sums: { amount: 60 },
			group: { key: 'east', count: 2, sums: { amount: 40 } },
		})
		// Consuming a slot clears its reference immediately.
		expect(batch.take(0)).toBeUndefined()
		expect(batch.results()).toEqual([])
	})

	it('resolves options, rejects malformed ones, and defaults both switches to false', () => {
		const bare = new ProgramBatch(standardProgramDefinition)
		const empty = new ProgramBatch(standardProgramDefinition, {})
		for (const batch of [bare, empty]) {
			batch.advance()
			batch.record(tracedResult, eligibleSubject)
			expect(batch.summary().trace).toEqual([])
			expect(batch.results()).toEqual([])
		}
		const badTrace = captureError(() =>
			Reflect.construct(ProgramBatch, [standardProgramDefinition, { trace: 'yes' }]),
		)
		expect(badTrace).toBeInstanceOf(ContractError)
		expect(badTrace).toMatchObject({ code: 'bound' })
		const badResults = captureError(() =>
			Reflect.construct(ProgramBatch, [standardProgramDefinition, { results: 1 }]),
		)
		expect(badResults).toBeInstanceOf(ContractError)
		expect(badResults).toMatchObject({ code: 'bound' })
		const unknownKey = captureError(() =>
			Reflect.construct(ProgramBatch, [standardProgramDefinition, { trace: true, extra: 1 }]),
		)
		expect(unknownKey).toBeInstanceOf(ContractError)
		expect(unknownKey).toMatchObject({ code: 'structure' })
	})

	it('reports whole only for prepared subjects and false after any advance', () => {
		const prepared = new ProgramBatch(batchAggregateProgramDefinition)
		const door = createSubjectDoor()
		prepared.prepare(batchSubjects, (subject) =>
			door.admit(subject, batchAggregateProgramDefinition.shape),
		)
		expect(prepared.whole).toBe(true)

		const streamed = new ProgramBatch(standardProgramDefinition)
		streamed.advance()
		expect(streamed.count).toBe(1)
		expect(streamed.whole).toBe(false)
	})

	it('returns undefined for an out-of-range or non-integer take index without growing the slots', () => {
		const batch = new ProgramBatch(batchAggregateProgramDefinition)
		const door = createSubjectDoor()
		batch.prepare(batchSubjects, (subject) =>
			door.admit(subject, batchAggregateProgramDefinition.shape),
		)
		expect(batch.take(-1)).toBeUndefined()
		expect(batch.take(1e6)).toBeUndefined()
		expect(batch.take(3)).toBeUndefined()
		expect(batch.take(0.5)).toBeUndefined()
		expect(batch.take(Number.NaN)).toBeUndefined()
		expect(batch.take(Number.POSITIVE_INFINITY)).toBeUndefined()
		// The valid slots are untouched by the refused indexes and still consumable once.
		expect(batch.take(2)?.admission.subject).toBeDefined()
		expect(batch.take(2)).toBeUndefined()
		expect(batch.take(0)?.projection?.count).toBe(3)
	})

	it('leaves the batch unchanged when prepare throws from check, assert, or admit', () => {
		const batch = new ProgramBatch(batchAggregateProgramDefinition)
		const door = createSubjectDoor()
		batch.prepare(batchSubjects, (subject) =>
			door.admit(subject, batchAggregateProgramDefinition.shape),
		)
		const extra: Subject[] = [
			{ id: 'd', licensed: true, amount: 5, location: 'north' },
			{ id: 'e', licensed: true, amount: 7, location: 'west' },
		]

		const checks = createRecorder<readonly []>()
		const checkError = captureError(() =>
			batch.prepare(
				extra,
				(subject) => door.admit(subject, batchAggregateProgramDefinition.shape),
				() => {
					checks.handler()
					if (checks.count === 2) throw new Error('check stop')
				},
			),
		)
		expect(checkError).toMatchObject({ message: 'check stop' })

		const assertError = captureError(() =>
			Reflect.apply(ProgramBatch.prototype.prepare, batch, [
				[...extra, 5],
				(subject: Subject) => door.admit(subject, batchAggregateProgramDefinition.shape),
			]),
		)
		expect(assertError).toBeInstanceOf(ProgramError)
		expect(assertError).toMatchObject({ code: 'MISMATCH' })

		const admits = createRecorder<readonly []>()
		const admitError = captureError(() =>
			batch.prepare(extra, (subject) => {
				admits.handler()
				if (admits.count === 2) throw new Error('admit stop')
				return door.admit(subject, batchAggregateProgramDefinition.shape)
			}),
		)
		expect(admitError).toMatchObject({ message: 'admit stop' })
		expect(admits.count).toBe(2)

		expect(batch.count).toBe(3)
		expect(batch.whole).toBe(true)
		expect(batch.sums()).toEqual({ amount: 60 })
		expect(batch.groups()).toEqual([
			{ key: 'east', count: 2, sums: { amount: 40 } },
			{ key: 'west', count: 1, sums: { amount: 20 } },
		])
		expect(batch.take(3)).toBeUndefined()

		// A later successful prepare lands exactly as if the failed calls never ran.
		batch.prepare(extra, (subject) => door.admit(subject, batchAggregateProgramDefinition.shape))
		expect(batch.count).toBe(5)
		expect(batch.sums()).toEqual({ amount: 72 })
		expect(batch.groups()).toEqual([
			{ key: 'east', count: 2, sums: { amount: 40 } },
			{ key: 'west', count: 2, sums: { amount: 27 } },
			{ key: 'north', count: 1, sums: { amount: 5 } },
		])
		expect(batch.take(3)?.projection?.group).toEqual({
			key: 'north',
			count: 1,
			sums: { amount: 5 },
		})
	})

	it('returns fresh snapshots from sums, groups, and results', () => {
		const batch = new ProgramBatch(batchAggregateProgramDefinition, { results: true })
		const door = createSubjectDoor()
		batch.prepare(batchSubjects, (subject) =>
			door.admit(subject, batchAggregateProgramDefinition.shape),
		)
		batch.record(tracedResult, eligibleSubject)

		expect(batch.sums()).not.toBe(batch.sums())
		expect(batch.groups()).not.toBe(batch.groups())
		expect(batch.groups()[0]).not.toBe(batch.groups()[0])
		expect(batch.groups()[0]?.sums).not.toBe(batch.groups()[0]?.sums)
		expect(batch.results()).not.toBe(batch.results())

		const sums = batch.sums()
		const groups = batch.groups()
		const results = batch.results()
		Reflect.set(sums, 'amount', 999)
		Reflect.set(groups, 'length', 0)
		Reflect.set(results, 'length', 0)
		expect(batch.sums()).toEqual({ amount: 60 })
		expect(batch.groups().map((group) => group.key)).toEqual(['east', 'west'])
		expect(batch.results()).toHaveLength(1)
	})

	it('repeats prepare without duplicating a group key and keeps first-seen order', () => {
		const batch = new ProgramBatch(batchAggregateProgramDefinition)
		const door = createSubjectDoor()
		batch.prepare(batchSubjects, (subject) =>
			door.admit(subject, batchAggregateProgramDefinition.shape),
		)
		batch.prepare(
			[
				{ id: 'd', licensed: true, amount: 5, location: 'north' },
				{ id: 'e', licensed: true, amount: 7, location: 'west' },
			],
			(subject) => door.admit(subject, batchAggregateProgramDefinition.shape),
		)

		expect(batch.count).toBe(5)
		expect(batch.sums()).toEqual({ amount: 72 })
		const keys = batch.groups().map((group) => group.key)
		expect(keys).toEqual(['east', 'west', 'north'])
		expect(new Set(keys).size).toBe(keys.length)
		expect(batch.groups()).toEqual([
			{ key: 'east', count: 2, sums: { amount: 40 } },
			{ key: 'west', count: 2, sums: { amount: 27 } },
			{ key: 'north', count: 1, sums: { amount: 5 } },
		])
		expect(batch.take(3)?.projection).toEqual({
			count: 5,
			sums: { amount: 72 },
			group: { key: 'north', count: 1, sums: { amount: 5 } },
		})
	})

	it('projects a pure, repeatable summary that later records never alter', () => {
		const batch = new ProgramBatch(standardProgramDefinition, { trace: true })
		batch.advance()
		batch.record(tracedResult, eligibleSubject)
		const gate = {
			determinations: [],
			refusals: [{ cause: 'unread', path: ['aggregate'] }],
			resolved: {
				reasoning: 'logical',
				conclusion: 'met',
				rules: [],
				count: 0,
				success: true,
				trace: ['gate-step-1'],
				refusals: [],
				faults: [],
				repairs: [],
				defaulted: [],
			},
			trace: true,
		} satisfies ProgramBatchGate

		const first = batch.summary(gate)
		const second = batch.summary(gate)
		expect(second).toEqual(first)
		expect(first.trace).toEqual(['subj-trace', 'gate-step-1'])
		expect(first.refusals).toEqual([{ cause: 'unread', path: ['aggregate'] }])
		expect(batch.summary().refusals).toEqual([])
		expect(batch.summary().trace).toEqual(['subj-trace'])
		expect(batch.summary().trace).not.toContain('gate-step-1')

		expect(first.refusals).not.toBe(second.refusals)
		expect(first.trace).not.toBe(second.trace)
		expect(first.groups).not.toBe(second.groups)
		expect(first.sums).not.toBe(second.sums)
		expect(first.tallies).not.toBe(second.tallies)
		expect(first.faults).not.toBe(second.faults)
		expect(first.repairs).not.toBe(second.repairs)
		expect(first.defaulted).not.toBe(second.defaulted)

		const frozen = structuredClone(first)
		batch.advance()
		batch.record(silentResult, eligibleSubject)
		expect(first).toEqual(frozen)
		expect(batch.summary().refusals).toEqual([{ cause: 'silent', path: ['aggregate'] }])
		expect(batch.summary(gate).refusals).toEqual([
			{ cause: 'unread', path: ['aggregate'] },
			{ cause: 'silent', path: ['aggregate'] },
		])
	})

	it('shares no refusal, fault, repair, or defaulted path with the recorded result or a returned summary', () => {
		const batch = new ProgramBatch(standardProgramDefinition)
		const result: ProgramResult = {
			...tracedResult,
			success: false,
			refusals: [{ cause: 'depth', path: ['gates'], field: ['age'], depth: 3 }],
			faults: [{ reason: 'hidden', path: ['secret'] }],
			repairs: [{ reason: 'extra', path: ['stray'] }],
			defaulted: [['mode']],
		}
		batch.advance()
		batch.record(result, eligibleSubject)

		// A caller mutating the recorded result afterwards never reaches the batch.
		for (const path of [
			result.refusals[0]?.path,
			result.refusals[0]?.field,
			result.faults[0]?.path,
			result.repairs[0]?.path,
			result.defaulted[0],
		].filter((candidate): candidate is readonly string[] => isArray(candidate))) {
			Reflect.set(path, 0, 'tampered')
		}
		const expected = {
			refusals: [{ cause: 'depth', path: ['gates'], field: ['age'], depth: 3 }],
			faults: [{ reason: 'hidden', path: ['secret'] }],
			repairs: [{ reason: 'extra', path: ['stray'] }],
			defaulted: [['mode']],
		}
		const first = batch.summary()
		expect(first).toMatchObject(expected)

		// A caller mutating a returned summary never reaches the batch or a later summary.
		expect(batch.summary().refusals[0]).not.toBe(first.refusals[0])
		expect(batch.summary().refusals[0]?.path).not.toBe(first.refusals[0]?.path)
		expect(batch.summary().faults[0]).not.toBe(first.faults[0])
		expect(batch.summary().repairs[0]).not.toBe(first.repairs[0])
		expect(batch.summary().defaulted[0]).not.toBe(first.defaulted[0])
		for (const path of [
			first.refusals[0]?.path,
			first.refusals[0]?.field,
			first.faults[0]?.path,
			first.repairs[0]?.path,
			first.defaulted[0],
		].filter((candidate): candidate is readonly string[] => isArray(candidate))) {
			Reflect.set(path, 0, 'tampered')
		}
		expect(batch.summary()).toMatchObject(expected)
	})
})

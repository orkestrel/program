import { describe, expect, it } from 'vitest'
import { createSubjectDoor } from '@orkestrel/reason'
import { ProgramBatch } from '../../../../src/core/programs/ProgramBatch.js'
import {
	batchAggregateProgramDefinition,
	batchSubjects,
	eligibleSubject,
	ineligibleSubject,
	standardProgramDefinition,
} from '../../../setup.js'

describe('ProgramBatch', () => {
	it('tracks counts, tallies, and summaries for unaggregated batches', () => {
		const batch = new ProgramBatch(standardProgramDefinition, {
			collectSubjectTraces: true,
			collectResults: true,
		})
		expect(batch.size()).toBe(0)
		expect(batch.whole()).toBe(true)

		batch.advance()
		expect(batch.size()).toBe(1)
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
		const batch = new ProgramBatch(batchAggregateProgramDefinition, {
			collectSubjectTraces: false,
			collectResults: false,
		})
		const door = createSubjectDoor()
		batch.prepare(batchSubjects, (subject) =>
			door.admit(subject, batchAggregateProgramDefinition.shape),
		)

		expect(batch.size()).toBe(3)
		expect(batch.whole()).toBe(true)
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
})

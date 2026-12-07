import { createContract } from '@orkestrel/contract'
import { createQualificationDefinition } from '@orkestrel/qualifier'
import { buildRatingDefinition } from '@orkestrel/rater'
import { describe, expect, it } from 'vitest'
import { createProgramDefinitionShape, isNotice, isProgramDefinition, noticeShape } from '@src/core'
import { standardProgramDefinition } from '../../setup.js'

describe('shapers', () => {
	describe('noticeShape', () => {
		it('refuses empty id and message in lockstep with isNotice', () => {
			const contract = createContract(noticeShape)
			const valid = { id: 'audit', message: 'Audit trail' }
			expect(contract.is(valid)).toBe(true)
			expect(isNotice(valid)).toBe(true)

			for (const candidate of [
				{ id: '', message: 'Audit trail' },
				{ id: 'audit', message: '' },
			]) {
				expect(contract.is(candidate)).toBe(false)
				expect(isNotice(candidate)).toBe(false)
			}
		})
	})

	describe('createProgramDefinitionShape', () => {
		it('refuses empty id, name, notice fields, and aggregate fields in lockstep with isProgramDefinition', () => {
			const contract = createContract(createProgramDefinitionShape())
			expect(contract.is(standardProgramDefinition)).toBe(true)
			expect(isProgramDefinition(standardProgramDefinition)).toBe(true)

			for (const candidate of [
				{ ...standardProgramDefinition, id: '' },
				{ ...standardProgramDefinition, name: '' },
				{ ...standardProgramDefinition, notices: [{ id: '', message: 'Audit trail' }] },
				{ ...standardProgramDefinition, notices: [{ id: 'audit', message: '' }] },
				{ ...standardProgramDefinition, aggregate: { fields: [] } },
				{
					...standardProgramDefinition,
					qualification: createQualificationDefinition('q', 'Q', []),
				},
				{ ...standardProgramDefinition, rating: buildRatingDefinition('r', 'R', []) },
			]) {
				expect(contract.is(candidate)).toBe(false)
				expect(isProgramDefinition(candidate)).toBe(false)
			}
		})
	})
})

import {
	createProgram,
	createProgramManager,
	parseProgramDefinition,
	parseProgramManagerSnapshot,
	parseProgramResult,
} from '@src/core'
import { eligibleSubject, standardProgramDefinition } from '../../setup.js'
import { describe, expect, it } from 'vitest'

describe('parsers', () => {
	it('round-trips a valid ProgramDefinition JSON payload and fails safe on invalid input', () => {
		const text = JSON.stringify(standardProgramDefinition)
		expect(parseProgramDefinition(text)).toEqual(standardProgramDefinition)
		expect(parseProgramDefinition('not json')).toBeUndefined()
		expect(
			parseProgramDefinition(JSON.stringify({ ...standardProgramDefinition, extra: true })),
		).toBeUndefined()
		expect(parseProgramDefinition('{}')).toBeUndefined()
	})

	it('round-trips a real ProgramResult JSON payload and fails safe on invalid input', () => {
		const program = createProgram(standardProgramDefinition)
		try {
			const evaluated = program.execute(eligibleSubject)
			expect(parseProgramResult(JSON.stringify(evaluated))).toEqual(evaluated)
			expect(parseProgramResult('not json')).toBeUndefined()
			expect(parseProgramResult('{}')).toBeUndefined()
		} finally {
			program.destroy()
		}
	})

	it('round-trips a valid ProgramManagerSnapshot JSON payload and fails safe on invalid input', () => {
		const manager = createProgramManager({
			programs: [standardProgramDefinition],
			validate: false,
			trace: false,
		})
		try {
			const snapshot = manager.snapshot()
			expect(parseProgramManagerSnapshot(JSON.stringify(snapshot))).toEqual(snapshot)
			expect(parseProgramManagerSnapshot('not json')).toBeUndefined()
			expect(
				parseProgramManagerSnapshot(JSON.stringify({ ...snapshot, extra: true })),
			).toBeUndefined()
			expect(parseProgramManagerSnapshot('{}')).toBeUndefined()
		} finally {
			manager.destroy()
		}
	})
})

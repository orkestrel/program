import { describe, expect, it } from 'vitest'
import { createProgram } from '@src/core'
import {
	buildExecutionMatrixCases,
	buildInvalidProgramDefinition,
	buildObservedExecutionCase,
	createManagerScenarioContext,
	createProgramScenarioContext,
	MANAGER_SCENARIOS,
	observeProgramResult,
	PROGRAM_SCENARIOS,
} from './setupServer.js'
import { eligibleSubject, standardProgramDefinition } from './setup.js'

describe('createProgramScenarioContext', () => {
	it('tracks program instance assignment, outcome recording, and cleanup', () => {
		const context = createProgramScenarioContext()
		expect(context.current()).toBeUndefined()
		expect(context.readOutcome()).toBe('none')
		const program = createProgram(standardProgramDefinition)
		context.assign(program)
		context.recordOutcome('compiled')
		expect(context.current()).toBe(program)
		expect(context.readOutcome()).toBe('compiled')
		context.cleanup()
		expect(() => program.validate()).toThrow('Program has been destroyed')
	})
})

describe('createManagerScenarioContext', () => {
	it('creates a live manager and records scenario outcomes', () => {
		const context = createManagerScenarioContext()
		expect(context.manager.count).toBe(0)
		expect(context.readOutcome()).toBe('none')
		context.recordOutcome('added')
		expect(context.readOutcome()).toBe('added')
		context.manager.destroy()
	})
})

describe('buildInvalidProgramDefinition', () => {
	it('builds a definition whose empty name fails program validation', () => {
		const invalid = buildInvalidProgramDefinition()
		expect(invalid.id).toBe('invalid')
		expect(invalid.name).toBe('')
		expect(() => createProgram(invalid)).toThrow('Program definition has an invalid shape')
	})
})

describe('observeProgramResult', () => {
	it('projects status, eligibility, and absent or present disposition', () => {
		const program = createProgram(standardProgramDefinition)
		try {
			const result = program.execute(eligibleSubject)
			expect(observeProgramResult(result)).toEqual({
				status: 'eligible',
				resultEligibility: 'eligible',
				disposition: 'absent',
			})
		} finally {
			program.destroy()
		}
	})
})

describe('buildObservedExecutionCase', () => {
	it('runs one program definition and returns a MatrixCase with observed outcomes', () => {
		const observed = buildObservedExecutionCase(
			'single clean case',
			{ door: 'admitted' },
			standardProgramDefinition,
			eligibleSubject,
		)
		expect(observed.label).toBe('single clean case')
		expect(observed.subject).toEqual({ door: 'admitted' })
		expect(observed.observed).toEqual({
			status: 'eligible',
			resultEligibility: 'eligible',
			disposition: 'absent',
		})
	})
})

describe('buildExecutionMatrixCases', () => {
	it('produces real observed cases covering every status and disposition outcome', () => {
		const cases = buildExecutionMatrixCases()
		expect(cases.length).toBeGreaterThanOrEqual(15)
		expect(new Set(cases.map((entry) => entry.observed.status))).toEqual(
			new Set(['incomplete', 'ineligible', 'referral', 'conditional', 'unrated', 'eligible']),
		)
		expect(new Set(cases.map((entry) => entry.observed.disposition))).toEqual(
			new Set(['absent', 'approved', 'denied', 'submitted']),
		)
		expect(PROGRAM_SCENARIOS.length).toBeGreaterThan(0)
		expect(MANAGER_SCENARIOS.length).toBeGreaterThan(0)
	})
})

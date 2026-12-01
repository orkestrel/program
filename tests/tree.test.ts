import { describe, expect, it } from 'vitest'
import {
	appendMatrixConflict,
	buildMatrixSubjects,
	dropMatrixRow,
	executeScenarios,
	filterMatrixDistinct,
	filterMatrixRows,
	renderMatrixFindings,
	replaceMatrixOutcome,
	replaceMatrixRow,
	replaceMatrixWhy,
	resolveRoot,
	scanMatrix,
	scanMatrixCases,
	scanMatrixIdle,
	scanMatrixSilent,
	scanMatrixSpoken,
	scanMatrixTransitions,
	scanMatrixUnlisted,
} from '@orkestrel/test'
import { readMatrices, readMatrix } from '@orkestrel/test/server'
import {
	buildExecutionMatrixCases,
	createManagerScenarioContext,
	createProgramScenarioContext,
	EXECUTION_BINARY_VALUES,
	EXECUTION_DOOR_VALUES,
	EXECUTION_ELIGIBILITIES,
	EXECUTION_RATING_OUTCOMES,
	EXECUTION_SPOKEN_PATTERNS,
	MANAGER_LIFECYCLE_EVENTS,
	MANAGER_LIFECYCLE_STATES,
	MANAGER_REMAINING_GUARDS,
	MANAGER_SCENARIOS,
	MANAGER_SPOKEN_PATTERNS,
	PROGRAM_LIFECYCLE_EVENTS,
	PROGRAM_LIFECYCLE_STATES,
	PROGRAM_SCENARIOS,
	PROGRAM_SPOKEN_PATTERNS,
} from './setupServer.js'

const MATRIX_DIRECTORY = new URL('tests/fixtures/matrices/', resolveRoot(import.meta))

describe('decision and transition matrices', () => {
	it('reads every matrix file cleanly with zero structural or static conflict findings', () => {
		const matrices = readMatrices(MATRIX_DIRECTORY)
		expect(matrices.map((matrix) => matrix.scope)).toEqual(['execution', 'manager', 'program'])
		for (const matrix of matrices) {
			expect(renderMatrixFindings(scanMatrix(matrix))).toBe('')
		}
	})

	it('grounds every rationale sentence in program, manager, and execution matrices', () => {
		const program = readMatrix(MATRIX_DIRECTORY, 'program')
		const manager = readMatrix(MATRIX_DIRECTORY, 'manager')
		const execution = readMatrix(MATRIX_DIRECTORY, 'execution')
		expect(renderMatrixFindings(scanMatrixSpoken(program, PROGRAM_SPOKEN_PATTERNS))).toBe('')
		expect(renderMatrixFindings(scanMatrixSpoken(manager, MANAGER_SPOKEN_PATTERNS))).toBe('')
		expect(renderMatrixFindings(scanMatrixSpoken(execution, EXECUTION_SPOKEN_PATTERNS))).toBe('')
	})

	it('proves the program lifecycle transition table and executes all live scenarios', async () => {
		const matrix = readMatrix(MATRIX_DIRECTORY, 'program')
		expect(
			renderMatrixFindings(
				scanMatrixTransitions(matrix, {
					states: PROGRAM_LIFECYCLE_STATES,
					events: PROGRAM_LIFECYCLE_EVENTS,
					initial: ['uncreated'],
					terminal: ['destroyed'],
					time: 'today',
				}),
			),
		).toBe('')
		expect(renderMatrixFindings(scanMatrixUnlisted(matrix, 'from', PROGRAM_LIFECYCLE_STATES))).toBe(
			'',
		)
		expect(
			renderMatrixFindings(scanMatrixUnlisted(matrix, 'event', PROGRAM_LIFECYCLE_EVENTS)),
		).toBe('')
		const subjects = buildMatrixSubjects({
			from: PROGRAM_LIFECYCLE_STATES,
			event: PROGRAM_LIFECYCLE_EVENTS,
		})
		expect(renderMatrixFindings(scanMatrixIdle(matrix, subjects, 'today'))).toBe('')
		await executeScenarios(PROGRAM_SCENARIOS, createProgramScenarioContext)
	})

	it('proves the manager lifecycle transition table and executes all live scenarios', async () => {
		const matrix = readMatrix(MATRIX_DIRECTORY, 'manager')
		const guards = buildMatrixSubjects({ remaining: MANAGER_REMAINING_GUARDS })
		expect(
			renderMatrixFindings(
				scanMatrixTransitions(matrix, {
					states: MANAGER_LIFECYCLE_STATES,
					events: MANAGER_LIFECYCLE_EVENTS,
					initial: ['empty'],
					terminal: ['destroyed'],
					guards,
					time: 'today',
				}),
			),
		).toBe('')
		expect(renderMatrixFindings(scanMatrixUnlisted(matrix, 'from', MANAGER_LIFECYCLE_STATES))).toBe(
			'',
		)
		expect(
			renderMatrixFindings(scanMatrixUnlisted(matrix, 'event', MANAGER_LIFECYCLE_EVENTS)),
		).toBe('')
		expect(
			renderMatrixFindings(scanMatrixUnlisted(matrix, 'remaining', MANAGER_REMAINING_GUARDS)),
		).toBe('')
		const subjects = buildMatrixSubjects({
			from: MANAGER_LIFECYCLE_STATES,
			event: MANAGER_LIFECYCLE_EVENTS,
			remaining: MANAGER_REMAINING_GUARDS,
		})
		expect(renderMatrixFindings(scanMatrixIdle(matrix, subjects, 'today'))).toBe('')
		await executeScenarios(MANAGER_SCENARIOS, createManagerScenarioContext)
	})

	it('proves the execution matrix against real Program runs with zero idle or silent cells', () => {
		const matrix = readMatrix(MATRIX_DIRECTORY, 'execution')
		expect(renderMatrixFindings(scanMatrixUnlisted(matrix, 'door', EXECUTION_DOOR_VALUES))).toBe('')
		expect(
			renderMatrixFindings(scanMatrixUnlisted(matrix, 'eligibility', EXECUTION_ELIGIBILITIES)),
		).toBe('')
		expect(
			renderMatrixFindings(scanMatrixUnlisted(matrix, 'inputFault', EXECUTION_BINARY_VALUES)),
		).toBe('')
		expect(
			renderMatrixFindings(scanMatrixUnlisted(matrix, 'scopedReferral', EXECUTION_BINARY_VALUES)),
		).toBe('')
		expect(
			renderMatrixFindings(scanMatrixUnlisted(matrix, 'conditional', EXECUTION_BINARY_VALUES)),
		).toBe('')
		expect(
			renderMatrixFindings(scanMatrixUnlisted(matrix, 'hasRating', EXECUTION_BINARY_VALUES)),
		).toBe('')
		expect(
			renderMatrixFindings(scanMatrixUnlisted(matrix, 'ratingOutcome', EXECUTION_RATING_OUTCOMES)),
		).toBe('')
		expect(
			renderMatrixFindings(scanMatrixUnlisted(matrix, 'hasAuthority', EXECUTION_BINARY_VALUES)),
		).toBe('')
		expect(
			renderMatrixFindings(scanMatrixUnlisted(matrix, 'execSuccess', EXECUTION_BINARY_VALUES)),
		).toBe('')
		expect(
			renderMatrixFindings(scanMatrixUnlisted(matrix, 'limitApplied', EXECUTION_BINARY_VALUES)),
		).toBe('')

		const cases = filterMatrixDistinct(buildExecutionMatrixCases())
		const subjects = cases.map((entry) => entry.subject)
		expect(renderMatrixFindings(scanMatrixCases(matrix, cases, 'today'))).toBe('')
		expect(renderMatrixFindings(scanMatrixIdle(matrix, subjects, 'today'))).toBe('')
		expect(renderMatrixFindings(scanMatrixSilent(matrix, subjects, 'status', 'today'))).toBe('')
		expect(
			renderMatrixFindings(scanMatrixSilent(matrix, subjects, 'resultEligibility', 'today')),
		).toBe('')
		expect(renderMatrixFindings(scanMatrixSilent(matrix, subjects, 'disposition', 'today'))).toBe(
			'',
		)
	})

	it('catches planted structural, transition, catalog, idle, silent, and rationale faults', () => {
		const program = readMatrix(MATRIX_DIRECTORY, 'program')
		const execution = readMatrix(MATRIX_DIRECTORY, 'execution')
		const cases = filterMatrixDistinct(buildExecutionMatrixCases())
		const subjects = cases.map((entry) => entry.subject)

		const droppedTransition = dropMatrixRow(program, 'program-6')
		expect(
			scanMatrixTransitions(droppedTransition, {
				states: PROGRAM_LIFECYCLE_STATES,
				events: PROGRAM_LIFECYCLE_EVENTS,
				initial: ['uncreated'],
				terminal: ['destroyed'],
				time: 'today',
			}),
		).not.toEqual([])

		const terminalExit = replaceMatrixOutcome(program, 'program-8', 'to', 'active')
		expect(
			scanMatrixTransitions(terminalExit, {
				states: PROGRAM_LIFECYCLE_STATES,
				events: PROGRAM_LIFECYCLE_EVENTS,
				initial: ['uncreated'],
				terminal: ['destroyed'],
				time: 'today',
			}),
		).not.toEqual([])

		const unlistedMatrix = filterMatrixRows(
			program,
			(row) => row.id !== 'program-3' && row.id !== 'program-6' && row.id !== 'program-8',
		)
		expect(scanMatrixUnlisted(unlistedMatrix, 'event', PROGRAM_LIFECYCLE_EVENTS)).not.toEqual([])

		const conflicted = appendMatrixConflict(execution, 'execution-1', 'status', 'eligible')
		expect(scanMatrix(conflicted)).not.toEqual([])

		const wrongOutcome = replaceMatrixOutcome(execution, 'execution-10', 'status', 'ineligible')
		expect(scanMatrixCases(wrongOutcome, cases, 'today')).not.toEqual([])

		const ungrounded = replaceMatrixWhy(
			execution,
			'execution-10',
			'A clean execution without an authority limit resolves to eligible.',
		)
		expect(scanMatrixSpoken(ungrounded, EXECUTION_SPOKEN_PATTERNS)).not.toEqual([])

		const silent = filterMatrixRows(execution, (row) => row.id !== 'execution-1')
		expect(scanMatrixSilent(silent, subjects, 'status', 'today')).not.toEqual([])

		const replacedRow = replaceMatrixRow(execution, 'execution-10', (row) => ({
			...row,
			checks: [...row.checks, { field: 'neverSupplied', comparison: 'equals', value: 'yes' }],
		}))
		expect(scanMatrixIdle(replacedRow, subjects, 'today')).not.toEqual([])
	})
})

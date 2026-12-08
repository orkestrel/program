import type { ProgramDefinition, ProgramManagerSnapshot, ProgramResult } from './types.js'
import { parseJSONAs } from '@orkestrel/contract'
import { isProgramDefinition, isProgramManagerSnapshot, isProgramResult } from './validators.js'

/**
 * Parses a JSON string into a {@link ProgramDefinition}, failing safe to `undefined`.
 *
 * @param json - The JSON text to parse
 * @returns A {@link ProgramDefinition}, or `undefined` when malformed
 *
 * @example
 * ```ts
 * import { buildProgramDefinition, parseProgramDefinition } from '@orkestrel/program'
 * import { createQualificationDefinition } from '@orkestrel/qualifier'
 * import { createLogicalDefinition } from '@orkestrel/reason'
 *
 * const def = buildProgramDefinition('p1', 'Program', createQualificationDefinition('q', 'Q', [createLogicalDefinition('g', 'G', [])]))
 * parseProgramDefinition(JSON.stringify(def))?.id // 'p1'
 * parseProgramDefinition('{}') // undefined
 * ```
 */
export function parseProgramDefinition(json: string): ProgramDefinition | undefined {
	return parseJSONAs(json, isProgramDefinition)
}

/**
 * Parses a JSON string into a {@link ProgramResult}, failing safe to `undefined`.
 *
 * @param json - The JSON text to parse
 * @returns A {@link ProgramResult}, or `undefined` when malformed
 *
 * @example
 * ```ts
 * import { buildProgramDefinition, createProgram, parseProgramResult } from '@orkestrel/program'
 * import { createQualificationDefinition } from '@orkestrel/qualifier'
 * import { createLogicalDefinition } from '@orkestrel/reason'
 *
 * const def = buildProgramDefinition('p1', 'Program', createQualificationDefinition('q', 'Q', [createLogicalDefinition('g', 'G', [])]))
 * const program = createProgram(def)
 * parseProgramResult(JSON.stringify(program.execute({ id: 's1' })))?.id // 'p1'
 * parseProgramResult('{}') // undefined
 * program.destroy()
 * ```
 */
export function parseProgramResult(json: string): ProgramResult | undefined {
	return parseJSONAs(json, isProgramResult)
}

/**
 * Parses a JSON string into a {@link ProgramManagerSnapshot}, failing safe to `undefined`.
 *
 * @param json - The JSON text to parse
 * @returns A {@link ProgramManagerSnapshot}, or `undefined` when malformed
 *
 * @example
 * ```ts
 * import { createProgramManager, parseProgramManagerSnapshot } from '@orkestrel/program'
 *
 * const manager = createProgramManager()
 * parseProgramManagerSnapshot(JSON.stringify(manager.snapshot()))?.validate // true
 * parseProgramManagerSnapshot('{}') // undefined
 * manager.destroy()
 * ```
 */
export function parseProgramManagerSnapshot(json: string): ProgramManagerSnapshot | undefined {
	return parseJSONAs(json, isProgramManagerSnapshot)
}

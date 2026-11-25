import type { Disposition, ProgramEffect } from './types.js'
import type { Eligibility } from '@orkestrel/qualifier'

/**
 * Names the default definition validation policy, `true`, for `createProgram` /
 * `ProgramManager.add`.
 */
export const DEFAULT_PROGRAM_VALIDATE = true

/**
 * Lists every {@link Status} literal in tally order — the source the union and its
 * guard derive from.
 */
export const STATUSES = Object.freeze([
	'ineligible',
	'referral',
	'incomplete',
	'conditional',
	'unrated',
	'eligible',
] as const)

/** Lists every {@link Disposition} literal, the source the disposition shape reads. */
export const DISPOSITIONS: readonly Disposition[] = Object.freeze([
	'approved',
	'denied',
	'submitted',
])

/** Lists every `ProgramEffect` literal, the source the determination shape reads. */
export const PROGRAM_EFFECTS: readonly ProgramEffect[] = Object.freeze(['notice', 'limit'])

/** Lists every part that opens a refusal's `path`, in run order — the source the union derives from. */
export const PROGRAM_PARTS = Object.freeze([
	'qualification',
	'rating',
	'authority',
	'aggregate',
] as const)

/** Maps each global eligibility to its deterministic authority disposition. */
export const ELIGIBILITY_DISPOSITIONS: Readonly<Record<Eligibility, Disposition>> = Object.freeze({
	eligible: 'approved',
	ineligible: 'denied',
	referral: 'submitted',
})

/**
 * Names the reserved working-subject key a batch's aggregate projection is written
 * under, `'aggregate'`.
 */
export const AGGREGATE_KEY = 'aggregate'

/**
 * Names the reserved working-subject key the authority's outcome projection is
 * written under, `'outcome'`.
 */
export const OUTCOME_KEY = 'outcome'

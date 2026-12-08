import type { Guard } from '@orkestrel/contract'
import type {
	AggregateDefinition,
	AggregateGroup,
	AggregateResult,
	AggregateSummary,
	Determination,
	Disposition,
	Notice,
	ProgramDefinition,
	ProgramEffect,
	ProgramManagerSnapshot,
	ProgramResult,
	Status,
	Tally,
} from './types.js'
import {
	isAuditFault,
	arrayOf,
	isBoolean,
	isJSONValue,
	isNonEmptyArray,
	isNonEmptyString,
	isNumber,
	isString,
	literalOf,
	objectOf,
	recordOf,
	unionOf,
	whereOf,
} from '@orkestrel/contract'
import {
	isEligibility,
	isMessageSlot,
	isQualificationDefinition,
	isQualificationResult,
} from '@orkestrel/qualifier'
import { isRatingDefinition, isRatingResult } from '@orkestrel/rater'
import {
	isCheckResult,
	isCheckState,
	isContractShape,
	isFieldPath,
	isLogicalDefinition,
	isReasonRefusal,
} from '@orkestrel/reason'
import { STATUSES } from './constants.js'

/**
 * Determines whether a value is a {@link Disposition} literal.
 *
 * @param value - The candidate value
 * @returns True if `value` is a {@link Disposition}; false otherwise
 *
 * @example
 * ```ts
 * import { isDisposition } from '@orkestrel/program'
 *
 * isDisposition('approved') // true
 * ```
 */
export const isDisposition: Guard<Disposition> = literalOf('approved', 'denied', 'submitted')

/**
 * Determines whether a value is a {@link Status} literal.
 *
 * @param value - The candidate value
 * @returns True if `value` is a {@link Status}; false otherwise
 *
 * @example
 * ```ts
 * import { isStatus } from '@orkestrel/program'
 *
 * isStatus('eligible') // true
 * ```
 */
export const isStatus: Guard<Status> = literalOf(STATUSES)

/**
 * Determines whether a value is a {@link ProgramEffect} literal.
 *
 * @param value - The candidate value
 * @returns True if `value` is a {@link ProgramEffect}; false otherwise
 *
 * @example
 * ```ts
 * import { isProgramEffect } from '@orkestrel/program'
 *
 * isProgramEffect('notice') // true
 * ```
 */
export const isProgramEffect: Guard<ProgramEffect> = literalOf('notice', 'limit')

/**
 * Determines whether a value is an exact {@link Notice} record.
 *
 * @remarks
 * Requires non-empty `id` and `message` strings.
 *
 * @param value - The candidate value
 * @returns True if `value` is a {@link Notice}; false otherwise
 *
 * @example
 * ```ts
 * import { isNotice } from '@orkestrel/program'
 *
 * isNotice({ id: 'minimum', message: 'Minimum applies' }) // true
 * ```
 */
export const isNotice: Guard<Notice> = recordOf(
	{ id: isNonEmptyString, message: isNonEmptyString, scope: isString },
	['scope'],
)

/**
 * Determines whether a value is an exact {@link AggregateDefinition} record.
 *
 * @remarks
 * Requires at least one {@link FieldPath} in `fields`.
 *
 * @param value - The candidate value
 * @returns True if `value` is an {@link AggregateDefinition}; false otherwise
 *
 * @example
 * ```ts
 * import { isAggregateDefinition } from '@orkestrel/program'
 *
 * isAggregateDefinition({ fields: ['amount'] }) // true
 * ```
 */
export const isAggregateDefinition: Guard<AggregateDefinition> = recordOf(
	{
		fields: whereOf(arrayOf(isFieldPath), isNonEmptyArray),
		partition: isFieldPath,
		gates: isLogicalDefinition,
	},
	['partition', 'gates'],
)

/**
 * Determines whether a value is an exact {@link ProgramDefinition} record.
 *
 * @remarks
 * Requires non-empty `id` and `name` strings. `rating` is optional — an omitted
 * `rating` authors an eligibility-only program (see {@link ProgramDefinition}).
 *
 * @param value - The candidate value
 * @returns True if `value` is a {@link ProgramDefinition}; false otherwise
 *
 * @example
 * ```ts
 * import { isProgramDefinition } from '@orkestrel/program'
 *
 * isProgramDefinition({ id: 'p', name: 'P', qualification }) // true
 * ```
 */
export const isProgramDefinition: Guard<ProgramDefinition> = recordOf(
	{
		id: isNonEmptyString,
		name: isNonEmptyString,
		description: isString,
		qualification: isQualificationDefinition,
		rating: isRatingDefinition,
		notices: arrayOf(isNotice),
		authority: isLogicalDefinition,
		aggregate: isAggregateDefinition,
		metadata: isJSONValue,
		shape: isContractShape,
	},
	['description', 'rating', 'notices', 'authority', 'aggregate', 'metadata', 'shape'],
)

/**
 * Determines whether a value is an open program sums record.
 *
 * @remarks
 * Every own string-named property is checked, including non-enumerable
 * properties. Inherited and symbol-named members are outside the record this
 * guard certifies. Values remain plain JavaScript numbers, including `NaN` and
 * infinities, because the published contract does not refine them.
 *
 * @param value - The candidate value
 * @returns True if every own string-named value is a number; false otherwise
 *
 * @example
 * ```ts
 * import { isProgramSums } from '@orkestrel/program'
 *
 * isProgramSums({ premium: 100 }) // true
 * ```
 */
export const isProgramSums: Guard<Readonly<Record<string, number>>> = whereOf(
	objectOf({}),
	(record): record is Readonly<Record<string, number>> =>
		Object.getOwnPropertyNames(record).every((key) => isNumber(Reflect.get(record, key))),
)

/**
 * Determines whether a value is an open result-side {@link Determination}.
 *
 * @remarks
 * Unknown members and class instances are admitted. Arrays are refused.
 * Optional `scope` and `message` members may be absent or `undefined`. Each
 * message slot and check result is checked in full.
 *
 * @param value - The candidate value
 * @returns True if every published determination member conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isDetermination } from '@orkestrel/program'
 *
 * isDetermination({ id: 'audit', effect: 'notice', state: 'met', checks: [] }) // true
 * ```
 */
export const isDetermination: Guard<Determination> = objectOf(
	{
		id: isString,
		effect: isProgramEffect,
		state: isCheckState,
		scope: isString,
		message: arrayOf(unionOf(isString, isMessageSlot)),
		checks: arrayOf(isCheckResult),
	},
	['scope', 'message'],
)

/**
 * Determines whether a value is an open result-side {@link AggregateGroup}.
 *
 * @remarks
 * Unknown members and class instances are admitted. Arrays are refused.
 *
 * @param value - The candidate value
 * @returns True if every published aggregate-group member conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isAggregateGroup } from '@orkestrel/program'
 *
 * isAggregateGroup({ key: 'east', count: 1, sums: { premium: 100 } }) // true
 * ```
 */
export const isAggregateGroup: Guard<AggregateGroup> = objectOf({
	key: isString,
	count: isNumber,
	sums: isProgramSums,
})

/**
 * Determines whether a value is an open result-side {@link Tally}.
 *
 * @remarks
 * Unknown members and class instances are admitted. Arrays are refused.
 *
 * @param value - The candidate value
 * @returns True if every published tally member conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isTally } from '@orkestrel/program'
 *
 * isTally({ count: 1, sums: { premium: 100 } }) // true
 * ```
 */
export const isTally: Guard<Tally> = objectOf({ count: isNumber, sums: isProgramSums })

/**
 * Determines whether a value is a total open status-tally record.
 *
 * @remarks
 * Every {@link Status} in {@link STATUSES} is required and checked.
 * Unknown members and class instances are admitted. Arrays are refused.
 *
 * @param value - The candidate value
 * @returns True if every required status member is a {@link Tally}; false otherwise
 *
 * @example
 * ```ts
 * import { buildEmptyTallies, isTallies } from '@orkestrel/program'
 *
 * isTallies(buildEmptyTallies([])) // true
 * ```
 */
export const isTallies: Guard<Readonly<Record<Status, Tally>>> = whereOf(
	objectOf({}),
	(record): record is Readonly<Record<Status, Tally>> =>
		STATUSES.every((status) => isTally(Reflect.get(record, status))),
)

/**
 * Determines whether a value is an open {@link ProgramResult}.
 *
 * @remarks
 * This guard is result-postured for values returned through a borrowed
 * {@link ProgramInterface}. It admits unknown members and class instances while
 * composing qualifier's `isQualificationResult` and rater's `isRatingResult`
 * over their complete nested result closures. Arrays are refused.
 *
 * @param value - The candidate value
 * @returns True if every published program-result member conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isProgramResult } from '@orkestrel/program'
 *
 * isProgramResult(program.execute(subject)) // true
 * ```
 */
export const isProgramResult: Guard<ProgramResult> = objectOf(
	{
		id: isString,
		name: isString,
		eligibility: isEligibility,
		status: isStatus,
		disposition: isDisposition,
		qualification: isQualificationResult,
		rating: isRatingResult,
		determinations: arrayOf(isDetermination),
		success: isBoolean,
		trace: arrayOf(isString),
		refusals: arrayOf(isReasonRefusal),
		faults: arrayOf(isAuditFault),
		repairs: arrayOf(isAuditFault),
		defaulted: arrayOf(isFieldPath),
	},
	['disposition', 'rating'],
)

/**
 * Determines whether a value is an open {@link AggregateSummary}.
 *
 * @remarks
 * This guard is result-postured for values returned through a borrowed
 * {@link ProgramInterface}. It admits unknown members and class instances while
 * checking every determination, group, total tally record, and sums record.
 * Arrays are refused.
 *
 * @param value - The candidate value
 * @returns True if every published aggregate-summary member conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isAggregateSummary } from '@orkestrel/program'
 *
 * isAggregateSummary(program.execute([subject])) // true
 * ```
 */
export const isAggregateSummary: Guard<AggregateSummary> = objectOf({
	id: isString,
	name: isString,
	determinations: arrayOf(isDetermination),
	groups: arrayOf(isAggregateGroup),
	tallies: isTallies,
	count: isNumber,
	sums: isProgramSums,
	success: isBoolean,
	trace: arrayOf(isString),
	refusals: arrayOf(isReasonRefusal),
	faults: arrayOf(isAuditFault),
	repairs: arrayOf(isAuditFault),
	defaulted: arrayOf(isFieldPath),
})

/**
 * Determines whether a value is an open {@link AggregateResult}.
 *
 * @remarks
 * This guard is result-postured for values returned through a borrowed
 * {@link ProgramInterface}. It admits unknown members and class instances while
 * checking every nested program result, determination, group, total tally
 * record, and sums record. Arrays are refused.
 *
 * @param value - The candidate value
 * @returns True if every published aggregate-result member conforms; false otherwise
 *
 * @example
 * ```ts
 * import { isAggregateResult } from '@orkestrel/program'
 *
 * isAggregateResult(program.execute(subjects)) // true
 * ```
 */
export const isAggregateResult: Guard<AggregateResult> = objectOf({
	id: isString,
	name: isString,
	subjects: arrayOf(isProgramResult),
	determinations: arrayOf(isDetermination),
	groups: arrayOf(isAggregateGroup),
	tallies: isTallies,
	count: isNumber,
	sums: isProgramSums,
	success: isBoolean,
	trace: arrayOf(isString),
	refusals: arrayOf(isReasonRefusal),
	faults: arrayOf(isAuditFault),
	repairs: arrayOf(isAuditFault),
	defaulted: arrayOf(isFieldPath),
})

/**
 * Determines whether a value is an exact {@link ProgramManagerSnapshot} record.
 *
 * @param value - The candidate value
 * @returns True if `value` is a {@link ProgramManagerSnapshot}; false otherwise
 *
 * @example
 * ```ts
 * import { createProgramManager, isProgramManagerSnapshot } from '@orkestrel/program'
 *
 * const manager = createProgramManager()
 * isProgramManagerSnapshot(manager.snapshot()) // true
 * manager.destroy()
 * ```
 */
export const isProgramManagerSnapshot: Guard<ProgramManagerSnapshot> = recordOf({
	programs: arrayOf(isProgramDefinition),
	validate: isBoolean,
	trace: isBoolean,
})

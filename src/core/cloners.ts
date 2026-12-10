import type { QualificationResult } from '@orkestrel/qualifier'
import type { RatingResult } from '@orkestrel/rater'
import type { AuditFault } from '@orkestrel/contract'
import type { ReasonRefusal } from '@orkestrel/reason'
import { attempt, isArray, isObject, isRecord, isString } from '@orkestrel/contract'
import { cloneList, cloneMembers, isQualificationResult } from '@orkestrel/qualifier'
import { isRatingResult } from '@orkestrel/rater'

/**
 * Copies a record's own members, reading each once and copying each list they hold.
 *
 * @remarks
 * A hidden member and a symbol count, so a guard that refuses one refuses the copy.
 *
 * @param value - The value to copy
 * @returns A fresh record, or the value itself when it is a list or no object
 *
 * @example
 * ```ts
 * import { copyRecord } from '@orkestrel/program'
 *
 * copyRecord({ wind: 'eligible', fields: ['a'] }) // equal, and fresh
 * ```
 */
export function copyRecord(value: unknown): unknown {
	if (!isObject(value) || isArray(value)) return value
	return Object.fromEntries(
		Reflect.ownKeys(value).map((name): readonly [PropertyKey, unknown] => [
			name,
			cloneList(Reflect.get(value, name)),
		]),
	)
}

/**
 * Copies a fault, which is a plain record of its declared members alone.
 *
 * @param value - The value to copy
 * @returns A fresh fault, unchecked, or the value itself when it is no plain record
 *
 * @example
 * ```ts
 * import { copyFault } from '@orkestrel/program'
 *
 * copyFault({ reason: 'extra', path: ['stray'] }) // equal, and fresh
 * ```
 */
export function copyFault(value: AuditFault): AuditFault
export function copyFault(value: unknown): unknown
export function copyFault(value: unknown): unknown {
	return isRecord(value) ? copyRecord(value) : value
}

/**
 * Copies a check result, its `actual` and its expected value kept as they are.
 *
 * @param value - The value to copy
 * @returns A fresh check result, unchecked
 *
 * @example
 * ```ts
 * import { createCheck } from '@orkestrel/reason'
 * import { copyCheck } from '@orkestrel/program'
 *
 * copyCheck({ check: createCheck('age', 'from', 18), state: 'met', actual: 30 }) // equal, and fresh
 * ```
 */
export function copyCheck(value: unknown): unknown {
	return cloneMembers(value, ['check', 'state', 'actual'], {
		check: (check) =>
			cloneMembers(check, ['field', 'operator', 'value'], { field: (field) => cloneList(field) }),
	})
}

/**
 * Copies a refusal, its `actual` kept as it is.
 *
 * @param value - The value to copy
 * @returns A fresh refusal, unchecked
 *
 * @example
 * ```ts
 * import { copyRefusal } from '@orkestrel/program'
 *
 * copyRefusal({ cause: 'depth', path: ['gates'], depth: 10 }) // equal, and fresh
 * ```
 */
export function copyRefusal(value: ReasonRefusal): ReasonRefusal
export function copyRefusal(value: unknown): unknown
export function copyRefusal(value: unknown): unknown {
	return cloneMembers(
		value,
		[
			'cause',
			'path',
			'rule',
			'group',
			'factor',
			'equation',
			'deduction',
			'index',
			'key',
			'operator',
			'field',
			'actual',
			'depth',
			'message',
		],
		{ path: (path) => cloneList(path), field: (field) => cloneList(field) },
	)
}

/**
 * Copies one rated line with its worksheet, each `actual` kept as it is.
 *
 * @param value - The value to copy
 * @returns A fresh line, unchecked
 *
 * @example
 * ```ts
 * import { createRater } from '@orkestrel/rater'
 * import { copyLine } from '@orkestrel/program'
 *
 * copyLine(createRater().rate(lines, subject).lines[0]) // equal, and fresh
 * ```
 */
export function copyLine(value: unknown): unknown {
	return cloneMembers(value, ['id', 'name', 'amount', 'worksheet'], {
		worksheet: (worksheet) =>
			cloneMembers(
				worksheet,
				[
					'id',
					'name',
					'aggregation',
					'precision',
					'value',
					'groups',
					'steps',
					'trace',
					'refusals',
					'success',
					'faults',
					'repairs',
					'defaulted',
				],
				{
					groups: (groups) => cloneList(groups, copyGroup),
					steps: (steps) =>
						cloneList(steps, (step) => cloneMembers(step, ['stage', 'id', 'name', 'value'])),
					trace: (trace) => cloneList(trace),
					refusals: (refusals) => cloneList(refusals, copyRefusal),
					faults: (faults) => cloneList(faults, copyFault),
					repairs: (repairs) => cloneList(repairs, copyFault),
					defaulted: (fields) => cloneList(fields, (field) => cloneList(field)),
				},
			),
	})
}

/**
 * Copies one worksheet group with its factors, each `actual` kept as it is.
 *
 * @param value - The value to copy
 * @returns A fresh group, unchecked
 *
 * @example
 * ```ts
 * import { copyGroup } from '@orkestrel/program'
 *
 * copyGroup({ id: 'drivers', applied: true, value: 1, factors: [] }) // equal, and fresh
 * ```
 */
export function copyGroup(value: unknown): unknown {
	return cloneMembers(value, ['id', 'name', 'description', 'applied', 'value', 'factors'], {
		factors: (factors) =>
			cloneList(factors, (factor) =>
				cloneMembers(
					factor,
					['id', 'name', 'description', 'applied', 'value', 'raw', 'actual', 'fallback', 'checks'],
					{ checks: (checks) => cloneList(checks, copyCheck) },
				),
			),
	})
}

/**
 * Copies a qualifier's answer into one the program owns, reading each published member once.
 *
 * @remarks
 * A borrowed qualifier answers through an interface, so its answer can read differently a second
 * time, and everything the program derives comes from this one copy. An `actual`, an expected value,
 * and a slot's value are kept as they are, and a member the contract does not name is left out.
 *
 * @param value - The qualifier's answer
 * @returns A fresh qualification result, or `undefined` when the answer is none
 *
 * @example
 * ```ts
 * import { cloneQualificationResult } from '@orkestrel/program'
 *
 * cloneQualificationResult(qualifier.qualify(subject, definition))?.success // true
 * cloneQualificationResult({ success: true }) // undefined
 * ```
 */
export function cloneQualificationResult(value: unknown): QualificationResult | undefined {
	const copied = attempt(() =>
		cloneMembers(
			value,
			[
				'id',
				'name',
				'eligibility',
				'scopes',
				'findings',
				'derivations',
				'success',
				'trace',
				'refusals',
				'faults',
				'repairs',
				'defaulted',
			],
			{
				scopes: copyRecord,
				findings: (findings) =>
					cloneList(findings, (finding) =>
						cloneMembers(
							finding,
							['id', 'pass', 'rule', 'effect', 'scope', 'state', 'message', 'checks'],
							{
								message: (message) =>
									cloneList(message, (part) =>
										isString(part)
											? part
											: cloneMembers(part, ['field', 'actual'], {
													field: (field) => cloneList(field),
												}),
									),
								checks: (checks) => cloneList(checks, copyCheck),
							},
						),
					),
				derivations: (derivations) =>
					cloneList(derivations, (derivation) =>
						cloneMembers(derivation, ['id', 'value', 'success', 'trace', 'refusals', 'faults'], {
							trace: (trace) => cloneList(trace),
							refusals: (refusals) => cloneList(refusals, copyRefusal),
							faults: (faults) => cloneList(faults, copyFault),
						}),
					),
				trace: (trace) => cloneList(trace),
				refusals: (refusals) => cloneList(refusals, copyRefusal),
				faults: (faults) => cloneList(faults, copyFault),
				repairs: (repairs) => cloneList(repairs, copyFault),
				defaulted: (fields) => cloneList(fields, (field) => cloneList(field)),
			},
		),
	)
	return copied.success && isQualificationResult(copied.value) ? copied.value : undefined
}

/**
 * Copies a rater's answer into one the program owns, reading each published member once.
 *
 * @remarks
 * As {@link cloneQualificationResult}, over each line, worksheet, group, and factor.
 *
 * @param value - The rater's answer
 * @returns A fresh rating result, or `undefined` when the answer is none
 *
 * @example
 * ```ts
 * import { cloneRatingResult } from '@orkestrel/program'
 *
 * cloneRatingResult(rater.rate(lines, subject))?.total // 100
 * cloneRatingResult({ lines: [] }) // undefined
 * ```
 */
export function cloneRatingResult(value: unknown): RatingResult | undefined {
	const copied = attempt(() =>
		cloneMembers(
			value,
			['lines', 'total', 'success', 'refusals', 'faults', 'repairs', 'defaulted'],
			{
				lines: (lines) => cloneList(lines, copyLine),
				refusals: (refusals) => cloneList(refusals, copyRefusal),
				faults: (faults) => cloneList(faults, copyFault),
				repairs: (repairs) => cloneList(repairs, copyFault),
				defaulted: (fields) => cloneList(fields, (field) => cloneList(field)),
			},
		),
	)
	return copied.success && isRatingResult(copied.value) ? copied.value : undefined
}

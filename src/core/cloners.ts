import type { QualificationResult } from '@orkestrel/qualifier'
import type { RatingResult } from '@orkestrel/rater'
import type { LogicalResult } from '@orkestrel/reason'
import { attempt, isArray, isObject, isString } from '@orkestrel/contract'
import { isQualificationResult } from '@orkestrel/qualifier'
import { isRatingResult } from '@orkestrel/rater'
import { isLogicalResult } from '@orkestrel/reason'

/**
 * Copies a list, reading each entry once.
 *
 * @param value - The value to copy
 * @param copy - Copies one entry; an omitted one keeps each entry as it is
 * @returns A fresh list, or the value itself when it is no list
 *
 * @example
 * ```ts
 * import { copyEntries } from '@orkestrel/program'
 *
 * copyEntries(['a', 'b']) // ['a', 'b'], fresh
 * copyEntries('a') // 'a'
 * ```
 */
export function copyEntries(value: unknown, copy?: (entry: unknown) => unknown): unknown {
	if (!isArray<unknown>(value)) return value
	return Array.from(value, (entry) => (copy === undefined ? entry : copy(entry)))
}

/**
 * Copies the named members of a record or a class instance, reading each once.
 *
 * @param value - The value to copy
 * @param members - The members to read, one that is absent left out
 * @param copies - Copies one member by name; any other is kept as it is
 * @returns A fresh record, or the value itself when it holds no members
 *
 * @example
 * ```ts
 * import { copyEntries, copyMembers } from '@orkestrel/program'
 *
 * copyMembers({ id: 'r', path: ['p'], extra: 1 }, ['id', 'path'], { path: copyEntries })
 * // { id: 'r', path: ['p'] }
 * ```
 */
export function copyMembers(
	value: unknown,
	members: readonly string[],
	copies: Readonly<Record<string, (member: unknown) => unknown>> = {},
): unknown {
	if (!isObject(value) || isArray(value)) return value
	return Object.fromEntries(
		members.flatMap((name) => {
			if (!Reflect.has(value, name)) return []
			const member: unknown = Reflect.get(value, name)
			const copy = copies[name]
			return [[name, copy === undefined ? member : copy(member)]]
		}),
	)
}

/**
 * Copies a plain record, reading each own member once and copying each list it holds.
 *
 * @param value - The value to copy
 * @returns A fresh record, or the value itself when it holds no members
 *
 * @example
 * ```ts
 * import { copyRecord } from '@orkestrel/program'
 *
 * copyRecord({ reason: 'extra', path: ['stray'] }) // { reason: 'extra', path: ['stray'] }, fresh
 * ```
 */
export function copyRecord(value: unknown): unknown {
	if (!isObject(value) || isArray(value)) return value
	return Object.fromEntries(
		Object.keys(value).map((name) => [name, copyEntries(Reflect.get(value, name))]),
	)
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
	return copyMembers(value, ['check', 'state', 'actual'], {
		check: (check) =>
			copyMembers(check, ['field', 'operator', 'value'], { field: (field) => copyEntries(field) }),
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
export function copyRefusal(value: unknown): unknown {
	return copyMembers(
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
		{ path: (path) => copyEntries(path), field: (field) => copyEntries(field) },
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
	return copyMembers(value, ['id', 'name', 'amount', 'worksheet'], {
		worksheet: (worksheet) =>
			copyMembers(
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
					groups: (groups) => copyEntries(groups, copyGroup),
					steps: (steps) =>
						copyEntries(steps, (step) => copyMembers(step, ['stage', 'id', 'name', 'value'])),
					trace: (trace) => copyEntries(trace),
					refusals: (refusals) => copyEntries(refusals, copyRefusal),
					faults: (faults) => copyEntries(faults, copyRecord),
					repairs: (repairs) => copyEntries(repairs, copyRecord),
					defaulted: (fields) => copyEntries(fields, (field) => copyEntries(field)),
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
	return copyMembers(value, ['id', 'name', 'description', 'applied', 'value', 'factors'], {
		factors: (factors) =>
			copyEntries(factors, (factor) =>
				copyMembers(
					factor,
					['id', 'name', 'description', 'applied', 'value', 'raw', 'actual', 'fallback', 'checks'],
					{ checks: (checks) => copyEntries(checks, copyCheck) },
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
		copyMembers(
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
					copyEntries(findings, (finding) =>
						copyMembers(
							finding,
							['id', 'pass', 'rule', 'effect', 'scope', 'state', 'message', 'checks'],
							{
								message: (message) =>
									copyEntries(message, (part) =>
										isString(part)
											? part
											: copyMembers(part, ['field', 'actual'], {
													field: (field) => copyEntries(field),
												}),
									),
								checks: (checks) => copyEntries(checks, copyCheck),
							},
						),
					),
				derivations: (derivations) =>
					copyEntries(derivations, (derivation) =>
						copyMembers(derivation, ['id', 'value', 'success', 'trace', 'refusals', 'faults'], {
							trace: (trace) => copyEntries(trace),
							refusals: (refusals) => copyEntries(refusals, copyRefusal),
							faults: (faults) => copyEntries(faults, copyRecord),
						}),
					),
				trace: (trace) => copyEntries(trace),
				refusals: (refusals) => copyEntries(refusals, copyRefusal),
				faults: (faults) => copyEntries(faults, copyRecord),
				repairs: (repairs) => copyEntries(repairs, copyRecord),
				defaulted: (fields) => copyEntries(fields, (field) => copyEntries(field)),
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
		copyMembers(
			value,
			['lines', 'total', 'success', 'refusals', 'faults', 'repairs', 'defaulted'],
			{
				lines: (lines) => copyEntries(lines, copyLine),
				refusals: (refusals) => copyEntries(refusals, copyRefusal),
				faults: (faults) => copyEntries(faults, copyRecord),
				repairs: (repairs) => copyEntries(repairs, copyRecord),
				defaulted: (fields) => copyEntries(fields, (field) => copyEntries(field)),
			},
		),
	)
	return copied.success && isRatingResult(copied.value) ? copied.value : undefined
}

/**
 * Copies an engine's logical answer into one the program owns, reading each published member once.
 *
 * @remarks
 * As {@link cloneQualificationResult}, over each rule and check.
 *
 * @param value - The engine's answer
 * @returns A fresh logical result, or `undefined` when the answer is none
 *
 * @example
 * ```ts
 * import { cloneLogicalResult } from '@orkestrel/program'
 *
 * cloneLogicalResult(engine.reason(outcome, authority))?.conclusion // 'unmet'
 * cloneLogicalResult({ reasoning: 'quantitative' }) // undefined
 * ```
 */
export function cloneLogicalResult(value: unknown): LogicalResult | undefined {
	const copied = attempt(() =>
		copyMembers(
			value,
			[
				'reasoning',
				'conclusion',
				'rules',
				'count',
				'success',
				'trace',
				'refusals',
				'faults',
				'repairs',
				'defaulted',
			],
			{
				rules: (rules) =>
					copyEntries(rules, (rule) =>
						copyMembers(rule, ['id', 'state', 'premises', 'checks'], {
							premises: (premises) => copyEntries(premises),
							checks: (checks) => copyEntries(checks, copyCheck),
						}),
					),
				trace: (trace) => copyEntries(trace),
				refusals: (refusals) => copyEntries(refusals, copyRefusal),
				faults: (faults) => copyEntries(faults, copyRecord),
				repairs: (repairs) => copyEntries(repairs, copyRecord),
				defaulted: (fields) => copyEntries(fields, (field) => copyEntries(field)),
			},
		),
	)
	return copied.success && isLogicalResult(copied.value) ? copied.value : undefined
}

import { describe, expect, it } from 'vitest'
import { ContractError } from '@orkestrel/contract'
import {
	buildProgramDefinition,
	createProgramManager,
	parseProgramManagerSnapshot,
} from '@src/core'
import { createQualifier } from '@orkestrel/qualifier'
import { createRater } from '@orkestrel/rater'
import { createLogicalReasoner, createQuantitativeReasoner, createReason } from '@orkestrel/reason'
import { captureError, createRecorder } from '@orkestrel/test'
import {
	buildStandardProgramDefinition,
	eligibleSubject,
	passThroughQualification,
	standardProgramDefinition,
	standardQualification,
	standardRating,
} from '../../../setup.js'
import { createQualificationDefinition } from '@orkestrel/qualifier'
import { createRuling } from '@orkestrel/qualifier'
import { createAtom, createLogicalDefinition, createRule } from '@orkestrel/reason'

describe('ProgramManager', () => {
	describe('accessors', () => {
		it('reports count, membership, lookup, insertion order, and fresh arrays', () => {
			const first = buildStandardProgramDefinition('first')
			const second = buildStandardProgramDefinition('second')
			const manager = createProgramManager({ programs: [first, second] })
			expect(manager.count).toBe(2)
			expect(manager.has('first')).toBe(true)
			expect(manager.program('missing')).toBeUndefined()
			expect(manager.program('first')?.execute(eligibleSubject).status).toBe('eligible')
			const programs = [...manager.programs()]
			expect(programs.map((program) => program.id)).toEqual(['first', 'second'])
			programs.pop()
			expect(manager.count).toBe(2)
			manager.destroy()
		})
	})

	describe('add', () => {
		it('throws DUPLICATE with the id string as context', () => {
			const manager = createProgramManager()
			manager.add(standardProgramDefinition)
			expect(captureError(() => manager.add(standardProgramDefinition))).toMatchObject({
				code: 'DUPLICATE',
				context: 'standard',
			})
			manager.destroy()
		})

		it('cleans up the unregistered duplicate without a remove event and keeps borrowed deps and the original usable', () => {
			const engine = createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
			})
			const qualifier = createQualifier({ engine })
			const rater = createRater({ engine })
			const added = createRecorder<readonly [id: string]>()
			const removed = createRecorder<readonly [id: string]>()
			const manager = createProgramManager({
				qualifier,
				rater,
				engine,
				on: { add: added.handler, remove: removed.handler },
			})
			try {
				const original = manager.add(standardProgramDefinition)
				expect(added.count).toBe(1)

				expect(captureError(() => manager.add(standardProgramDefinition))).toMatchObject({
					code: 'DUPLICATE',
					context: 'standard',
				})

				// The discarded duplicate was never registered, so it fires no manager event.
				expect(added.count).toBe(1)
				expect(removed.count).toBe(0)
				expect(manager.count).toBe(1)
				expect(manager.program('standard')).toBe(original)
				// Its teardown releases nothing borrowed: the original and every injected dep stay live.
				expect(original.execute(eligibleSubject).status).toBe('eligible')
				expect(qualifier.qualify(eligibleSubject, standardQualification).success).toBe(true)
				expect(rater.rate(standardRating.lines, eligibleSubject).success).toBe(true)
			} finally {
				manager.destroy()
				qualifier.destroy()
				rater.destroy()
				engine.destroy()
			}
		})

		it('throws DEFINITION when validation is enabled', () => {
			const manager = createProgramManager()
			expect(
				captureError(() =>
					manager.add(buildProgramDefinition('', '', standardQualification, standardRating)),
				),
			).toMatchObject({ code: 'DEFINITION' })
			manager.destroy()
		})

		it('allows validate:false for extra-key definitions but not MISSING scopes', () => {
			const extra = { ...standardProgramDefinition, extra: true }
			const manager = createProgramManager({ validate: false })
			expect(manager.add(extra).id).toBe('standard')
			manager.destroy()

			const gates = createLogicalDefinition('gates', 'Gates', [
				createRule(
					'always',
					[createAtom('id', 'equals', 'x')],
					createAtom('blocked', 'equals', true),
				),
			])
			const missing = buildProgramDefinition(
				'missing',
				'Missing',
				createQualificationDefinition('q', 'Q', [gates], {
					rulings: [createRuling('scope', 'gates', 'always', 'restriction', { scope: 'ghost' })],
				}),
				standardRating,
			)
			const missingManager = createProgramManager({ validate: false })
			expect(captureError(() => missingManager.add(missing))).toMatchObject({ code: 'MISSING' })
			missingManager.destroy()
		})

		it('emits add with the new program id', () => {
			const recorder = createRecorder<readonly [id: string]>()
			const manager = createProgramManager({ on: { add: recorder.handler } })
			manager.add(buildStandardProgramDefinition('added'))
			expect(recorder.calls).toEqual([['added']])
			manager.destroy()
		})
	})

	describe('remove and destroy', () => {
		it('clears all, destroys removed programs, and emits remove per id on bare remove', () => {
			const removed = createRecorder<readonly [id: string]>()
			const manager = createProgramManager({
				programs: [buildStandardProgramDefinition('a'), buildStandardProgramDefinition('b')],
				on: { remove: removed.handler },
			})
			const first = manager.program('a')
			manager.remove()
			expect(manager.count).toBe(0)
			expect(removed.calls.map((call) => call[0]).sort()).toEqual(['a', 'b'])
			expect(captureError(() => first?.execute(eligibleSubject))).toMatchObject({
				code: 'DESTROYED',
			})
			manager.destroy()
		})

		it('returns whether a single id was removed', () => {
			const manager = createProgramManager({ programs: [buildStandardProgramDefinition('a')] })
			expect(manager.remove('missing')).toBe(false)
			expect(manager.remove('a')).toBe(true)
			expect(manager.has('a')).toBe(false)
			manager.destroy()
		})

		it('returns true only when every listed id is removed', () => {
			const manager = createProgramManager({
				programs: [buildStandardProgramDefinition('a'), buildStandardProgramDefinition('b')],
			})
			expect(manager.remove(['missing', 'a'])).toBe(false)
			expect(manager.has('a')).toBe(false)
			expect(manager.has('b')).toBe(true)

			const intact = createProgramManager({
				programs: [buildStandardProgramDefinition('a'), buildStandardProgramDefinition('b')],
			})
			expect(intact.remove(['a', 'b'])).toBe(true)
			expect(intact.count).toBe(0)
			intact.destroy()
			manager.destroy()
		})

		it('returns true vacuously for an empty id list', () => {
			const manager = createProgramManager({ programs: [buildStandardProgramDefinition('a')] })
			expect(manager.remove([])).toBe(true)
			expect(manager.count).toBe(1)
			manager.destroy()
		})

		it('destroys programs, emits destroy once, and rejects later calls', () => {
			const destroyed = createRecorder<readonly []>()
			const manager = createProgramManager({
				programs: [buildStandardProgramDefinition('a')],
				on: { destroy: destroyed.handler },
			})
			manager.destroy()
			expect(destroyed.count).toBe(1)
			expect(captureError(() => manager.add(buildStandardProgramDefinition('b')))).toMatchObject({
				code: 'DESTROYED',
			})
			manager.destroy()
		})
	})

	describe('scale', () => {
		it('preserves count, lookup, order, and fresh arrays for a generated program collection', () => {
			const definitions = Array.from({ length: 250 }, (_, index) =>
				buildStandardProgramDefinition(`program-${index}`),
			)
			const manager = createProgramManager({ programs: definitions })
			expect(manager.count).toBe(250)
			expect(manager.program('program-149')?.id).toBe('program-149')
			const listed = [...manager.programs()]
			expect(listed[0]?.id).toBe('program-0')
			expect(listed[249]?.id).toBe('program-249')
			listed.length = 0
			expect(manager.count).toBe(250)
			manager.destroy()
		})
	})

	describe('adversarial keys', () => {
		it('treats adversarial and unicode ids as ordinary distinct keys', () => {
			const manager = createProgramManager({
				programs: [
					buildStandardProgramDefinition('π-risk'),
					buildStandardProgramDefinition('__proto__'),
					buildStandardProgramDefinition('a\u0061'),
				],
			})
			expect(manager.has('π-risk')).toBe(true)
			expect(manager.has('__proto__')).toBe(true)
			expect(manager.has('aa')).toBe(true)
			expect(manager.has('a\u0061')).toBe(true)
			manager.destroy()
		})

		it('throws DUPLICATE with context when a unicode id is re-added', () => {
			const manager = createProgramManager()
			manager.add(buildStandardProgramDefinition('π-risk'))
			expect(
				captureError(() => manager.add(buildStandardProgramDefinition('π-risk'))),
			).toMatchObject({ context: 'π-risk' })
			manager.destroy()
		})

		it('keeps NFC-labile ids distinct', () => {
			const composed = 'e\u0301-lab'
			const precomposed = '\u00e9-lab'
			const manager = createProgramManager({
				programs: [
					buildStandardProgramDefinition(composed),
					buildStandardProgramDefinition(precomposed),
				],
			})
			expect(manager.count).toBe(2)
			expect(manager.has(composed)).toBe(true)
			expect(manager.has(precomposed)).toBe(true)
			manager.destroy()
		})
	})

	describe('shared dependencies', () => {
		it('keeps injected qualifier, rater, or engine alive on destroy', () => {
			const engine = createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
			})
			const qualifier = createQualifier({ engine })
			const rater = createRater({ engine })
			const manager = createProgramManager({
				qualifier,
				rater,
				engine,
				programs: [standardProgramDefinition],
			})
			manager.destroy()
			expect(qualifier.qualify(eligibleSubject, standardQualification).success).toBe(true)
			qualifier.destroy()
			rater.destroy()
			engine.destroy()
		})
	})

	describe('listener error isolation', () => {
		it('isolates a throwing add listener and still runs a sibling listener', () => {
			const errors = createRecorder<readonly [error: unknown, event: string]>()
			const sibling = createRecorder<readonly [id: string]>()
			const manager = createProgramManager({ error: errors.handler })
			manager.emitter.on('add', () => {
				throw new Error('listener boom')
			})
			manager.emitter.on('add', sibling.handler)
			const program = manager.add(buildStandardProgramDefinition('isolated'))
			expect(program.id).toBe('isolated')
			expect(errors.count).toBe(1)
			expect(errors.calls[0]?.[1]).toBe('add')
			expect(sibling.count).toBe(1)
			manager.destroy()
		})
	})

	describe('reentrancy', () => {
		it('supports a remove listener that destroys the manager mid-drain', () => {
			const destroyed = createRecorder<readonly []>()
			const manager = createProgramManager({
				programs: [buildStandardProgramDefinition('a'), buildStandardProgramDefinition('b')],
				on: { destroy: destroyed.handler },
			})
			manager.emitter.on('remove', () => {
				manager.destroy()
			})
			expect(() => manager.destroy()).not.toThrow()
			expect(destroyed.count).toBe(1)
		})

		it('keeps destroy idempotent after a listener re-entry', () => {
			const manager = createProgramManager({ programs: [buildStandardProgramDefinition('a')] })
			manager.emitter.on('remove', () => {
				manager.destroy()
			})
			manager.destroy()
			expect(() => manager.destroy()).not.toThrow()
		})
	})

	describe('construction-failure teardown', () => {
		it('throws DUPLICATE, fires remove once and destroy once, and leaves injected deps usable', () => {
			const engine = createReason({
				reasoners: [createQuantitativeReasoner(), createLogicalReasoner()],
				bail: false,
			})
			const qualifier = createQualifier({ engine })
			const rater = createRater({ engine })
			const removed = createRecorder<readonly [id: string]>()
			const destroyed = createRecorder<readonly []>()
			expect(
				captureError(() =>
					createProgramManager({
						qualifier,
						rater,
						engine,
						programs: [standardProgramDefinition, standardProgramDefinition],
						on: { remove: removed.handler, destroy: destroyed.handler },
					}),
				),
			).toMatchObject({ code: 'DUPLICATE' })
			expect(removed.count).toBe(1)
			expect(destroyed.count).toBe(1)
			expect(qualifier.qualify(eligibleSubject, standardQualification).success).toBe(true)
			qualifier.destroy()
			rater.destroy()
			engine.destroy()
		})
	})

	describe('post-destroy accessors', () => {
		it('throws DESTROYED from every accessor and mutator, but keeps the emitter reachable', () => {
			const manager = createProgramManager({ programs: [buildStandardProgramDefinition('a')] })
			manager.destroy()
			expect(() => manager.count).toThrow(expect.objectContaining({ code: 'DESTROYED' }))
			expect(() => manager.has('a')).toThrow(expect.objectContaining({ code: 'DESTROYED' }))
			expect(() => manager.program('a')).toThrow(expect.objectContaining({ code: 'DESTROYED' }))
			expect(() => manager.programs()).toThrow(expect.objectContaining({ code: 'DESTROYED' }))
			expect(() => manager.remove('a')).toThrow(expect.objectContaining({ code: 'DESTROYED' }))
			expect(() => manager.add(buildStandardProgramDefinition('b'))).toThrow(
				expect.objectContaining({ code: 'DESTROYED' }),
			)
			expect(() => manager.emitter).not.toThrow()
		})
	})

	describe('options, resolveOptions, and trace forwarding', () => {
		it('forwards trace: false to owned components and added programs', () => {
			const manager = createProgramManager({
				programs: [buildStandardProgramDefinition('seeded')],
				trace: false,
			})
			try {
				const added = manager.add(
					buildProgramDefinition('untraced', 'Untraced', passThroughQualification, standardRating),
				)
				const single = added.execute(eligibleSubject)
				expect(single.trace).toEqual([])
				expect(single.qualification.trace).toEqual([])
				expect(single.rating?.lines.every((line) => line.worksheet.trace.length === 0)).toBe(true)
			} finally {
				manager.destroy()
			}
		})

		it('rejects malformed options via resolveOptions', () => {
			const badTrace = captureError(() =>
				Reflect.apply(createProgramManager, undefined, [{ trace: 'no' }]),
			)
			expect(badTrace).toBeInstanceOf(ContractError)
			expect(badTrace).toMatchObject({ code: 'bound' })
			const badPrograms = captureError(() =>
				Reflect.apply(createProgramManager, undefined, [{ programs: 'bad' }]),
			)
			expect(badPrograms).toBeInstanceOf(ContractError)
			expect(badPrograms).toMatchObject({ code: 'bound' })
			const unknownKey = captureError(() =>
				Reflect.apply(createProgramManager, undefined, [{ extra: true }]),
			)
			expect(unknownKey).toBeInstanceOf(ContractError)
			expect(unknownKey).toMatchObject({ code: 'structure' })
		})

		it('compiles a foreign definition carrying extra keys under validate: false and keeps it under its id', () => {
			const foreign = { ...buildStandardProgramDefinition('foreign'), extra: 'kept?' }
			const manager = createProgramManager({ validate: false, programs: [foreign] })
			try {
				expect(manager.count).toBe(1)
				expect(manager.has('foreign')).toBe(true)
				expect(manager.program('foreign')?.execute(eligibleSubject).status).toBe('eligible')
				expect(manager.snapshot().validate).toBe(false)
			} finally {
				manager.destroy()
			}
		})

		it('throws DEFINITION and fires destroy for non-record or missing-qualification seed items', () => {
			const nullDestroyed = createRecorder<readonly []>()
			expect(
				captureError(() =>
					Reflect.apply(createProgramManager, undefined, [
						{ programs: [null], on: { destroy: nullDestroyed.handler } },
					]),
				),
			).toMatchObject({ code: 'DEFINITION' })
			expect(nullDestroyed.count).toBe(1)

			const badDestroyed = createRecorder<readonly []>()
			expect(
				captureError(() =>
					Reflect.apply(createProgramManager, undefined, [
						{ programs: [{ id: 'bad', name: 'Bad' }], on: { destroy: badDestroyed.handler } },
					]),
				),
			).toMatchObject({ code: 'DEFINITION' })
			expect(badDestroyed.count).toBe(1)
		})
	})

	describe('snapshot and restore', () => {
		it('round-trips compiled programs and flags across JSON and lets options override snapshot defaults', () => {
			const first = buildStandardProgramDefinition('first')
			const second = buildStandardProgramDefinition('second')
			const origin = createProgramManager({
				programs: [first],
				validate: false,
				trace: false,
			})
			const raw = origin.snapshot()
			// Mutating the returned snapshot does not alter the live manager.
			Reflect.apply(Array.prototype.pop, raw.programs, [])
			expect(origin.count).toBe(1)

			const json = JSON.stringify(origin.snapshot())
			origin.destroy()
			expect(() => origin.snapshot()).toThrow(expect.objectContaining({ code: 'DESTROYED' }))

			const parsed = parseProgramManagerSnapshot(json)
			if (parsed === undefined) throw new Error('expected valid snapshot')
			const restored = createProgramManager({
				snapshot: parsed,
				programs: [second],
			})
			try {
				expect(restored.programs().map((entry) => entry.id)).toEqual(['first', 'second'])
				const result = restored.program('first')?.execute(eligibleSubject)
				expect(result?.trace).toEqual([])
				expect(restored.snapshot().validate).toBe(false)
				expect(restored.snapshot().trace).toBe(false)
			} finally {
				restored.destroy()
			}

			const overridden = createProgramManager({
				snapshot: parsed,
				validate: true,
				trace: true,
			})
			try {
				const result = overridden.program('first')?.execute(eligibleSubject)
				expect((result?.trace.length ?? 0) > 0).toBe(true)
				expect(overridden.snapshot().validate).toBe(true)
				expect(overridden.snapshot().trace).toBe(true)
			} finally {
				overridden.destroy()
			}
		})

		it('rejects malformed snapshot options through resolveOptions', () => {
			const malformed = captureError(() =>
				Reflect.apply(createProgramManager, undefined, [{ snapshot: {} }]),
			)
			expect(malformed).toBeInstanceOf(ContractError)
			expect(malformed).toMatchObject({ code: 'bound' })
		})
	})

	describe('compiled-id index and hostile definitions', () => {
		it('keeps insertion order across add, remove, and re-add', () => {
			const manager = createProgramManager({
				programs: ['a', 'b', 'c'].map((id) => buildStandardProgramDefinition(id)),
			})
			try {
				expect(manager.remove('b')).toBe(true)
				manager.add(buildStandardProgramDefinition('b'))
				expect(manager.programs().map((program) => program.id)).toEqual(['a', 'c', 'b'])
				expect(manager.snapshot().programs.map((program) => program.id)).toEqual(['a', 'c', 'b'])
				const removed = createRecorder<readonly [id: string]>()
				manager.emitter.on('remove', removed.handler)
				manager.remove()
				expect(removed.calls.map(([id]) => id)).toEqual(['a', 'c', 'b'])
				expect(manager.count).toBe(0)
			} finally {
				manager.destroy()
			}
		})

		it('keys a getter-backed id by the id the program compiled, never a second read', () => {
			const reads: string[] = []
			const hostile = buildStandardProgramDefinition('placeholder')
			Object.defineProperty(hostile, 'id', {
				enumerable: true,
				get() {
					reads.push('read')
					return reads.length === 1 ? 'fresh' : 'taken'
				},
			})
			const manager = createProgramManager({ programs: [buildStandardProgramDefinition('taken')] })
			try {
				const added = manager.add(hostile)
				expect(added.id).toBe('fresh')
				expect(manager.has('fresh')).toBe(true)
				expect(manager.program('fresh')).toBe(added)
				expect(manager.count).toBe(2)
				expect(manager.programs().map((program) => program.id)).toEqual(['taken', 'fresh'])
				expect(manager.remove('fresh')).toBe(true)
				expect(manager.has('fresh')).toBe(false)
			} finally {
				manager.destroy()
			}
		})

		it('rejects a duplicate found after compilation without firing remove, and keeps the original', () => {
			const hostile = buildStandardProgramDefinition('placeholder')
			Object.defineProperty(hostile, 'id', { enumerable: true, get: () => 'taken' })
			const original = buildStandardProgramDefinition('taken')
			const manager = createProgramManager({ programs: [original] })
			const removed = createRecorder<readonly [id: string]>()
			const added = createRecorder<readonly [id: string]>()
			manager.emitter.on('remove', removed.handler)
			manager.emitter.on('add', added.handler)
			try {
				const kept = manager.program('taken')
				expect(captureError(() => manager.add(hostile))).toMatchObject({
					code: 'DUPLICATE',
					context: 'taken',
				})
				expect(removed.count).toBe(0)
				expect(added.count).toBe(0)
				expect(manager.count).toBe(1)
				expect(manager.program('taken')).toBe(kept)
				expect(kept?.execute(eligibleSubject).status).toBe('eligible')
			} finally {
				manager.destroy()
			}
		})

		it('refuses a Proxy definition before any trap reads it', () => {
			const traps: string[] = []
			const proxy = new Proxy(buildStandardProgramDefinition('proxied'), {
				get(target, key, receiver) {
					traps.push(`get:${String(key)}`)
					return Reflect.get(target, key, receiver)
				},
				has(target, key) {
					traps.push(`has:${String(key)}`)
					return Reflect.has(target, key)
				},
				ownKeys(target) {
					traps.push('ownKeys')
					return Reflect.ownKeys(target)
				},
				getOwnPropertyDescriptor(target, key) {
					traps.push(`descriptor:${String(key)}`)
					return Reflect.getOwnPropertyDescriptor(target, key)
				},
				getPrototypeOf(target) {
					traps.push('getPrototypeOf')
					return Reflect.getPrototypeOf(target)
				},
				set(target, key, value, receiver) {
					traps.push(`set:${String(key)}`)
					return Reflect.set(target, key, value, receiver)
				},
				defineProperty(target, key, descriptor) {
					traps.push(`defineProperty:${String(key)}`)
					return Reflect.defineProperty(target, key, descriptor)
				},
				deleteProperty(target, key) {
					traps.push(`deleteProperty:${String(key)}`)
					return Reflect.deleteProperty(target, key)
				},
				isExtensible(target) {
					traps.push('isExtensible')
					return Reflect.isExtensible(target)
				},
				preventExtensions(target) {
					traps.push('preventExtensions')
					return Reflect.preventExtensions(target)
				},
				setPrototypeOf(target, prototype) {
					traps.push('setPrototypeOf')
					return Reflect.setPrototypeOf(target, prototype)
				},
			})
			const manager = createProgramManager()
			try {
				expect(captureError(() => manager.add(proxy))).toMatchObject({ code: 'DEFINITION' })
				expect(captureError(() => createProgramManager({ programs: [proxy] }))).toMatchObject({
					code: 'DEFINITION',
				})
				expect(traps).toEqual([])
				expect(manager.count).toBe(0)
			} finally {
				manager.destroy()
			}
		})
	})
})

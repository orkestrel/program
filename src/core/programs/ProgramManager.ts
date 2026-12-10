import type { OptionFieldsFor } from '@orkestrel/contract'
import type { EmitterErrorHandler, EmitterHooks, EmitterInterface } from '@orkestrel/emitter'
import type { QualifierInterface } from '@orkestrel/qualifier'
import type { RaterInterface } from '@orkestrel/rater'
import type { ReasonInterface } from '@orkestrel/reason'
import type {
	ProgramDefinition,
	ProgramInterface,
	ProgramManagerEventMap,
	ProgramManagerInterface,
	ProgramManagerOptions,
	ProgramManagerSnapshot,
} from '../types.js'
import { Emitter } from '@orkestrel/emitter'
import {
	isArray,
	isBoolean,
	isFunction,
	isObject,
	isRecord,
	isString,
	optionalOption,
	pickDefined,
	resolveOptions,
} from '@orkestrel/contract'
import { createQualifier } from '@orkestrel/qualifier'
import { createRater } from '@orkestrel/rater'
import {
	createDeductiveReasoner,
	createLogicalReasoner,
	createQuantitativeReasoner,
	createReason,
	createSymbolicReasoner,
	DEFAULT_TRACE,
} from '@orkestrel/reason'
import { DEFAULT_PROGRAM_VALIDATE } from '../constants.js'
import { ProgramError } from '../errors.js'
import { createProgram } from '../factories.js'
import { isProgramManagerSnapshot } from '../validators.js'

/**
 * Manages compiled {@link ProgramInterface} programs in order, sharing one
 * qualifier, rater, and reason engine across every program it compiles.
 *
 * @remarks
 * owns its ordered `#programs` collection and its own {@link Emitter} over
 * {@link ProgramManagerEventMap}. Creates or borrows one shared engine, qualifier,
 * and rater and injects the same instances into every compiled program. `remove`
 * destroys the programs it removes; `destroy()` removes all programs, then
 * destroys only the owned shared dependencies, and tears the emitter down last.
 * A seed-program failure during construction tears the manager down (destroying
 * whatever had already been compiled) before rethrowing the original error.
 * `destroy()` is reentrancy-safe — the destroyed flag is set before any teardown
 * or the `remove` / `destroy` events fire, so a `remove` listener that re-enters
 * `destroy()` is a no-op. Every call after `destroy()` throws {@link ProgramError}
 * `'DESTROYED'`.
 */
export class ProgramManager implements ProgramManagerInterface {
	readonly #emitter: Emitter<ProgramManagerEventMap>
	readonly #programs = new Map<string, ProgramInterface>()
	readonly #qualifier: QualifierInterface
	readonly #rater: RaterInterface
	readonly #engine: ReasonInterface
	readonly #qualifierOwned: boolean
	readonly #raterOwned: boolean
	readonly #engineOwned: boolean
	readonly #validate: boolean
	readonly #trace: boolean
	#destroyed = false

	/**
	 * Creates one manager and compiles every seed definition in order.
	 *
	 * @param options - Optional injected qualifier, rater, engine, seed programs, validation, trace, and emitter hooks
	 * @throws {@link ProgramError} Thrown when a seed definition fails to compile,
	 * after the manager destroys whatever it had already compiled.
	 */
	constructor(options?: ProgramManagerOptions) {
		const resolved = resolveOptions(
			options,
			{
				on: optionalOption((value): value is EmitterHooks<ProgramManagerEventMap> => {
					if (!isRecord(value)) return false
					for (const key of Object.keys(value)) {
						const hook = Reflect.get(value, key)
						if (hook !== undefined && !isFunction(hook)) return false
					}
					return true
				}),
				error: optionalOption((value): value is EmitterErrorHandler => isFunction(value)),
				qualifier: optionalOption(
					(value): value is QualifierInterface =>
						(isObject(value) || isFunction(value)) &&
						!isArray(value) &&
						isFunction(Reflect.get(value, 'qualify')) &&
						isFunction(Reflect.get(value, 'validate')),
				),
				rater: optionalOption(
					(value): value is RaterInterface =>
						(isObject(value) || isFunction(value)) &&
						!isArray(value) &&
						isFunction(Reflect.get(value, 'rate')),
				),
				engine: optionalOption(
					(value): value is ReasonInterface =>
						(isObject(value) || isFunction(value)) &&
						!isArray(value) &&
						isFunction(Reflect.get(value, 'reason')) &&
						isFunction(Reflect.get(value, 'validate')),
				),
				snapshot: optionalOption(isProgramManagerSnapshot),
				programs: optionalOption((value): value is readonly ProgramDefinition[] => isArray(value)),
				validate: optionalOption(isBoolean),
				trace: optionalOption(isBoolean),
			} satisfies OptionFieldsFor<ProgramManagerOptions>,
			{ door: 'ProgramManager' },
		)
		this.#emitter = new Emitter(pickDefined({ on: resolved.on, error: resolved.error }))
		this.#validate = resolved.validate ?? resolved.snapshot?.validate ?? DEFAULT_PROGRAM_VALIDATE
		this.#trace = resolved.trace ?? resolved.snapshot?.trace ?? DEFAULT_TRACE
		this.#engineOwned = resolved.engine === undefined
		this.#qualifierOwned = resolved.qualifier === undefined
		this.#raterOwned = resolved.rater === undefined
		this.#engine =
			resolved.engine ??
			createReason({
				reasoners: [
					createQuantitativeReasoner({ trace: this.#trace }),
					createLogicalReasoner({ trace: this.#trace }),
					createSymbolicReasoner({ trace: this.#trace }),
					createDeductiveReasoner({ trace: this.#trace }),
				],
				bail: false,
				validate: this.#validate,
			})
		this.#qualifier =
			resolved.qualifier ??
			(this.#engineOwned && this.#validate
				? createQualifier({ validate: true, trace: this.#trace })
				: createQualifier({
						engine: this.#engine,
						validate: this.#validate,
						trace: this.#trace,
					}))
		this.#rater =
			resolved.rater ??
			(this.#engineOwned && this.#validate
				? createRater({ trace: this.#trace })
				: createRater({ engine: this.#engine, trace: this.#trace }))

		try {
			for (const definition of resolved.snapshot?.programs ?? []) this.add(definition)
			for (const definition of resolved.programs ?? []) this.add(definition)
		} catch (error) {
			this.destroy()
			throw error
		}
	}

	/**
	 * Holds the typed observation surface carrying `add`, `remove`, and `destroy`.
	 *
	 * @returns The emitter this manager owns
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager()
	 * manager.emitter.on('add', (id) => id)
	 * manager.destroy()
	 * ```
	 */
	get emitter(): EmitterInterface<ProgramManagerEventMap> {
		return this.#emitter
	}

	/**
	 * Holds how many programs the manager has compiled.
	 *
	 * @returns The number of compiled programs
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.count // 1
	 * manager.destroy()
	 * ```
	 */
	get count(): number {
		this.#alive()
		return this.#programs.size
	}

	/**
	 * Reports whether an id names a compiled program.
	 *
	 * @param id - The program id to look for
	 * @returns True if a compiled program carries the id; false otherwise
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.has('standard') // true
	 * manager.destroy()
	 * ```
	 */
	has(id: string): boolean {
		this.#alive()
		return this.#programs.has(id)
	}

	/**
	 * Looks one compiled program up by id.
	 *
	 * @param id - The program id to look up
	 * @returns The compiled program, or `undefined` when no program carries the id
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.program('standard')?.execute({ id: 'risk-1', licensed: true })
	 * manager.destroy()
	 * ```
	 */
	program(id: string): ProgramInterface | undefined {
		this.#alive()
		return this.#programs.get(id)
	}

	/**
	 * Returns every compiled program, in insertion order.
	 *
	 * @remarks
	 * The returned array is a fresh copy, so mutating it never reaches the manager's
	 * own collection.
	 *
	 * @returns A fresh array of compiled programs, in insertion order
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.programs().map((program) => program.id) // ['standard']
	 * manager.destroy()
	 * ```
	 */
	programs(): readonly ProgramInterface[] {
		this.#alive()
		return [...this.#programs.values()]
	}

	/**
	 * Compiles one definition and appends it to the collection.
	 *
	 * @remarks
	 * The compiled program borrows the manager's shared qualifier, rater, and reason
	 * engine, and inherits the manager's `validate` and `trace` options. After appending the
	 * program, the `add` event fires with its id.
	 *
	 * @param definition - The authored program definition to compile
	 * @returns The compiled program
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 * @throws {@link ProgramError} Thrown when the manager already carries the
	 * definition's id, or the definition repeats a rating-line or notice id
	 * (`'DUPLICATE'`). The definition is cloned and validated first, so a definition
	 * that is both a duplicate and invalid fails with `'DEFINITION'`, never `'DUPLICATE'`.
	 * @throws {@link ProgramError} Thrown when a ruling or notice scope names no
	 * rating line (`'MISSING'`).
	 * @throws {@link ProgramError} Thrown when the definition is not a cloneable record,
	 * or validation is enabled and the definition fails (`'DEFINITION'`). The check
	 * precedes the `'DUPLICATE'` check.
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager()
	 * manager.add(definition).id // 'standard'
	 * manager.destroy()
	 * ```
	 */
	add(definition: ProgramDefinition): ProgramInterface {
		this.#alive()
		// Compile first: `Program` refuses a non-object first, clones the definition before it reads
		// or inspects it (so no Proxy trap runs), verifies the original is a plain record, and the
		// duplicate check reads the id the program froze.
		const program = createProgram(definition, {
			qualifier: this.#qualifier,
			rater: this.#rater,
			engine: this.#engine,
			validate: this.#validate,
			trace: this.#trace,
		})
		const id = program.id
		if (this.#programs.has(id)) {
			// The orphan was never registered, so it fires no manager `remove`.
			program.destroy()
			throw new ProgramError('DUPLICATE', `Program "${id}" already exists`, id)
		}
		this.#programs.set(id, program)
		this.#emitter.emit('add', id)
		return program
	}

	// Array overload first so an id list resolves to the batch form.
	/**
	 * Removes every listed id, destroying each removed program.
	 *
	 * @remarks
	 * Every id is attempted, so one absent id does not stop the rest. Each removal
	 * destroys its program and fires `remove` with that id. An empty list succeeds
	 * vacuously.
	 *
	 * @param ids - The program ids to remove
	 * @returns True if every listed id named a compiled program; false otherwise
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.remove(['standard', 'absent']) // false
	 * manager.destroy()
	 * ```
	 */
	remove(ids: readonly string[]): boolean
	/**
	 * Removes one id, destroying the program it named.
	 *
	 * @param id - The program id to remove
	 * @returns True if the id named a compiled program; false otherwise
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.remove('standard') // true
	 * manager.destroy()
	 * ```
	 */
	remove(id: string): boolean
	/**
	 * Removes every compiled program, destroying each one.
	 *
	 * @remarks
	 * Each removal fires `remove` with that program's id. The manager itself stays
	 * usable, so a later `add` compiles into the drained collection.
	 *
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.remove()
	 * manager.destroy()
	 * ```
	 */
	remove(): void
	remove(input?: string | readonly string[]): boolean | void {
		this.#alive()
		if (input === undefined) {
			this.#drain()
			return
		}
		if (isArray(input)) {
			return Iterator.from(input).reduce((removed, id) => this.#removeOne(id) && removed, true)
		}
		if (isString(input)) return this.#removeOne(input)
	}

	/**
	 * Returns a serializable snapshot of the manager's programs and configuration.
	 *
	 * @returns A fresh {@link ProgramManagerSnapshot}
	 * @throws {@link ProgramError} Thrown when the manager has been destroyed
	 * (`'DESTROYED'`).
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.snapshot().programs.length // 1
	 * manager.destroy()
	 * ```
	 */
	snapshot(): ProgramManagerSnapshot {
		this.#alive()
		return {
			programs: [...this.#programs.values()].map((program) => structuredClone(program.definition)),
			validate: this.#validate,
			trace: this.#trace,
		}
	}

	/**
	 * Destroys this manager, idempotently.
	 *
	 * @remarks
	 * The destroyed flag is set before any teardown or the `remove` and `destroy`
	 * events, so a `remove` listener re-entering `destroy` is a no-op. Compiled
	 * programs are destroyed first, then an owned qualifier, rater, and reason engine;
	 * an injected one stays caller-owned. The emitter is torn down last, and stays
	 * reachable afterwards.
	 *
	 * @example
	 * ```ts
	 * import { createProgramManager } from '@orkestrel/program'
	 *
	 * const manager = createProgramManager({ programs: [definition] })
	 * manager.destroy()
	 * manager.destroy() // a second call is a no-op
	 * ```
	 */
	destroy(): void {
		if (this.#destroyed) return
		this.#destroyed = true
		this.#drain()
		if (this.#qualifierOwned) this.#qualifier.destroy()
		if (this.#raterOwned) this.#rater.destroy()
		if (this.#engineOwned) this.#engine.destroy()
		this.#emitter.emit('destroy')
		this.#emitter.destroy()
	}

	#drain(): void {
		const programs = [...this.#programs.values()]
		this.#programs.clear()
		for (const program of programs) {
			program.destroy()
			this.#emitter.emit('remove', program.id)
		}
	}

	#removeOne(id: string): boolean {
		const removed = this.#programs.get(id)
		if (removed === undefined) return false
		this.#programs.delete(id)
		removed.destroy()
		this.#emitter.emit('remove', id)
		return true
	}

	#alive(): void {
		if (this.#destroyed) {
			throw new ProgramError('DESTROYED', 'Program manager has been destroyed')
		}
	}
}

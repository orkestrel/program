// The consumer-side guides-parity entry runs `@orkestrel/guide` against this
// repository's own `guides/README.md` manifest. The constants that follow are this
// package's own, as is the executed section that closes the file.

import { GuideCommand } from '@orkestrel/guide/server'
import { readInventory } from '@orkestrel/test/server'
import { createVitest } from 'vitest/node'

/** Every fence language this package's guides are allowed to use. */
const FENCE_LANGUAGES = Object.freeze(['text', 'ts'])
/** The fence language whose blocks count as worked examples. */
const EXAMPLE_LANGUAGE = 'ts'
/** The package identity that binds its manifest, module map, and README pitch. */
const PACKAGE_NAME = '@orkestrel/program'
/** The one guide this package sources, whose tagline the README pitch equals. */
const GUIDE_SPEC = 'guides/program.md'
/** Each import specifier this package's own guides may resolve against. */
const MODULES = Object.freeze({ [PACKAGE_NAME]: 'src/core' })
/**
 * Declarations deliberately kept out of the barrel, as `computeSymbolKey` strings.
 *
 * A class that one-class-per-file evicted from its single consumer cannot become a
 * local, so it stays exported without being public. Naming it here is what makes that
 * intentional rather than forgotten — and the assertion that follows it fails when a name
 * here stops being stranded, so the list cannot rot.
 */
const INTERNAL: readonly string[] = Object.freeze([])

await new GuideCommand({
	root: new URL('../', import.meta.url),
	patterns: ['src/**/*.ts', 'tests/**/*.ts', 'guides/*.md', '*.md', 'package.json'],
	modules: MODULES,
	languages: FENCE_LANGUAGES,
	language: EXAMPLE_LANGUAGE,
	reader: readInventory,
	runner: createVitest,
}).execute(async ({ files, report, rows }) => {
	const { isRecord, parseJSON } = await import('@orkestrel/contract')
	const {
		computeSymbolKey,
		createSourceManager,
		extractFenceImports,
		findMissing,
		findMissingSymbols,
		findUnexampled,
		isExternalLink,
		resolveLink,
	} = await import('@orkestrel/guide')
	const { createQualificationDefinition, createRuling } = await import('@orkestrel/qualifier')
	const { buildLineDefinition, buildRatingDefinition } = await import('@orkestrel/rater')
	const {
		createAtom,
		createFactorGroup,
		createLogicalDefinition,
		createQuantitativeDefinition,
		createRule,
		createStaticFactor,
	} = await import('@orkestrel/reason')
	const { buildNotice, buildProgramDefinition, createProgram } = await import('@src/core')
	const { requireValue } = await import('@orkestrel/test')
	const { describe, expect, it } = await import('vitest')
	const sources = createSourceManager({ files, modules: MODULES })
	const own = requireValue(
		rows.find((row) => row.entry.spec === GUIDE_SPEC),
		`Missing manifest row: ${GUIDE_SPEC}`,
	)
	const manifest = parseJSON(requireValue(files['package.json'], 'Missing inventory: package.json'))
	if (!isRecord(manifest)) throw new Error('Invalid package manifest: package.json')

	it('lists at least one guide in the manifest', () => {
		expect(report.input).toEqual([])
		expect(rows.length).toBeGreaterThan(0)
		expect(own.entry.spec).toBe(GUIDE_SPEC)
	})

	// The example half of the equality case is silent over an empty population: with no
	// title on both sides `findDrift` compares no pair and the case passes on the summaries
	// alone. This pins the population this repository's own guide contributes, so removing
	// every `@example` title reddens the suite instead of quietly retiring half the gate.
	// The failure names both title sets, because a pin reporting only its own emptiness
	// leaves the reader to work out which side dropped the title.
	it('pairs at least one example title across the guide and the source', () => {
		expect(report.examples.titles.filter((finding) => finding.spec === GUIDE_SPEC)).toEqual([])
	})

	// The README's pitch and the guide's tagline are one text, each read as the blockquote
	// under its file's H1. The native report owns their comparison. The manifest assertion
	// binds that report to this package rather than allowing an unrelated package identity.
	it('opens the README with the guide tagline', () => {
		expect(manifest.name).toBe(PACKAGE_NAME)
		expect(report.pitch).toEqual([])
	})

	describe.for(rows.map((row) => [row.entry.concept, row] as const))(
		'%s',
		([, { entry, guide, source }]) => {
			it('uses only listed fence languages', () => {
				expect(report.fences.filter((finding) => finding.spec === entry.spec)).toEqual([])
			})

			it('extracts a non-empty documented surface', () => {
				expect(guide.surface().length).toBeGreaterThan(0)
			})
			it('re-exports every direct declaration that is not named internal', () => {
				const stranded = findMissingSymbols(source.exports(), source.surface())
				expect(stranded.filter((key) => !INTERNAL.includes(key))).toEqual([])
			})
			it('names no symbol internal that the barrel already exports', () => {
				const stranded = findMissingSymbols(source.exports(), source.surface())
				expect(INTERNAL.filter((key) => !stranded.includes(key))).toEqual([])
			})
			it('re-exports only direct declarations', () => {
				expect(findMissingSymbols(source.surface(), source.exports())).toEqual([])
			})
			it('documents every barrel export', () => {
				expect(findMissingSymbols(source.surface(), guide.surface())).toEqual([])
			})
			it('documents only barrel exports', () => {
				expect(findMissingSymbols(guide.surface(), source.surface())).toEqual([])
			})

			it('exposes no hidden module-scope declarations', () => {
				expect(source.hidden().map(computeSymbolKey)).toEqual([])
			})

			const methodGroups = guide.methods().map((group) => {
				const members = source.methods(group.interface).map((method) => method.name)
				const documented = group.methods.map((method) => method.name)
				const entity = group.interface.replace(/Interface$/, '')
				const examples =
					entity === group.interface
						? source.examples(group.interface).map((example) => example.name)
						: source
								.examples(group.interface)
								.map((example) => example.name)
								.concat(source.examples(entity).map((example) => example.name))
				return [group.interface, { group, members, documented, entity, examples }] as const
			})

			describe.for(methodGroups)('%s', ([, { group, members, documented, entity }]) => {
				it('documents at least one method', () => {
					expect(group.methods.length).toBeGreaterThan(0)
				})
				it('documents every interface method', () => {
					expect(findMissing(members, documented)).toEqual([])
				})
				it('documents no phantom method', () => {
					expect(findMissing(documented, members)).toEqual([])
				})
				it('exposes no undocumented method on the entity class', () => {
					const extra =
						entity === group.interface
							? []
							: findMissing(
									source.methods(entity).map((method) => method.name),
									documented,
								)
					expect(extra).toEqual([])
				})
			})

			// The equality gate: a `Summary` cell against its export's description paragraph, a
			// titled fence against the `@example` of that title. `findDrift` owns the comparison
			// and names both sides; converge the two sides through the native entry, never by
			// weakening this assertion. `findDrift` pairs an example only where a title is
			// present on both sides, so an untitled `@example` block is outside this case. Each
			// collected line is the spec, the key, and each side's text or `absent` — the same
			// worklist the native entry prints, so a failure here is read the way that command's
			// output is.
			it('keeps every documented declaration equal to its source', () => {
				expect(report.declarations.filter((finding) => finding.spec === entry.spec)).toEqual([])
			})

			it('keeps every compared summary and example equal to its source', () => {
				expect(report.drift.filter((finding) => finding.spec === entry.spec)).toEqual([])
			})

			it('documents an example for every Surface function', () => {
				expect(report.examples.functions.filter((finding) => finding.spec === entry.spec)).toEqual(
					[],
				)
			})

			describe.for(methodGroups)('%s examples', ([, { documented, examples }]) => {
				it('documents an example for every method', () => {
					const fences = guide
						.fences()
						.filter((fence) => fence.language === EXAMPLE_LANGUAGE)
						.map((fence) => fence.code)
					expect(findUnexampled(documented, fences, examples)).toEqual([])
				})
			})

			it('imports only real exports in every ```ts fence', () => {
				const fences = guide.fences().filter((fence) => fence.language === EXAMPLE_LANGUAGE)
				const missing = fences
					.flatMap((fence) => extractFenceImports(fence.code))
					.flatMap(({ specifier, names }) => {
						const imported = sources.source(specifier)
						return imported === undefined
							? []
							: findMissing(
									names,
									imported.surface().map((symbol) => symbol.name),
								)
					})
				expect(missing).toEqual([])
			})

			it('resolves every relative link', () => {
				const broken = guide
					.links()
					.filter((href) => !isExternalLink(href))
					.map((href) => resolveLink(entry.spec, href))
					.filter((path) => !source.exists(path))
				expect(broken).toEqual([])
			})
			it('links only to test files that exist', () => {
				const missing = guide
					.tests()
					.map((href) => resolveLink(entry.spec, href))
					.filter((path) => !source.exists(path))
				expect(missing).toEqual([])
			})
		},
	)

	// The EXECUTED half of this file. Every check up to here reads a name — from the guide
	// text or from the barrel — and a name that resolves proves nothing about the sentence
	// beside it, so a fence whose comment claims a value the code contradicts passes all of
	// them. The cases here run each flagship fence and assert the values its comments claim,
	// each paired with a presence guard binding that fence's lines, so an edited fence
	// reddens the transcription that went stale. Change a fence, change the transcription
	// beside it.
	describe('flagship fences', () => {
		const guideText = requireValue(files[GUIDE_SPEC], `Missing file: ${GUIDE_SPEC}`)

		it('returns the Surface fence values for an eligible and an ineligible subject', () => {
			const gates = createLogicalDefinition('gates', 'Eligibility gates', [
				createRule(
					'licensed',
					[createAtom('licensed', 'equals', false)],
					createAtom('blocked', 'equals', true),
				),
			])

			const qualification = createQualificationDefinition(
				'standard-qualification',
				'Standard qualification',
				[gates],
				{
					rulings: [
						createRuling('license', 'gates', 'licensed', 'restriction', {
							message: 'A license is required',
						}),
					],
				},
			)

			const base = buildLineDefinition(
				'base',
				'Base premium',
				createQuantitativeDefinition('base-rate', 'Base rate', [
					createFactorGroup('amount', 'sum', [createStaticFactor('minimum', 100)]),
				]),
			)

			const rating = buildRatingDefinition('standard-rating', 'Standard rating', [base])
			const definition = buildProgramDefinition(
				'standard',
				'Standard program',
				qualification,
				rating,
			)
			const program = createProgram(definition)

			try {
				const eligible = program.execute({ id: 'risk-1', licensed: true })
				expect(eligible.status).toBe('eligible')
				expect(eligible.rating?.total).toBe(100)

				const ineligible = program.execute({ id: 'risk-2', licensed: false })
				expect(ineligible.status).toBe('ineligible')
				expect(ineligible.rating).toBeUndefined()

				// The batch fence continues from the same `program`, so its transcription runs here
				// against the program the Surface fence built rather than a second one.
				const result = program.execute([
					{ id: 'a', licensed: true, amount: 10 },
					{ id: 'b', licensed: false, amount: 20 },
				])

				expect(result.count).toBe(2)
				expect(result.subjects[0]?.status).toBe('eligible')
				expect(result.subjects[1]?.status).toBe('ineligible')
				expect(result.tallies.eligible.count).toBe(1)
				expect(result.tallies.ineligible.count).toBe(1)
			} finally {
				program.destroy()
			}
		})

		it('returns the Refusals fence values', () => {
			const qualification = createQualificationDefinition('q', 'Q', [
				createLogicalDefinition('gates', 'Eligibility gates', [
					createRule(
						'licensed',
						[createAtom('licensed', 'equals', false)],
						createAtom('blocked', 'equals', true),
					),
				]),
			])
			const authority = createLogicalDefinition('authority', 'Authority', [
				createRule(
					'high',
					[createAtom(['outcome', 'total'], 'above', 100)],
					createAtom('reviewed', 'equals', true),
				),
			])
			const program = createProgram(
				buildProgramDefinition('unrated', 'Unrated program', qualification, undefined, {
					notices: [buildNotice('audit', 'Audit for {{id}}')],
					authority,
				}),
			)

			try {
				const result = program.execute({ id: 'risk-1', licensed: true })
				expect(result.success).toBe(false)
				expect(result.refusals).toEqual([
					{
						cause: 'unread',
						path: ['authority'],
						rule: 'high',
						field: ['outcome', 'total'],
						operator: 'above',
					},
				])
				expect(result.determinations[0]?.message).toEqual([
					'Audit for ',
					{ field: ['id'], actual: 'risk-1' },
				])
			} finally {
				program.destroy()
			}
		})

		it('carries the Refusals fence lines the transcription copies', () => {
			expect(guideText).toContain(
				"const authority = createLogicalDefinition('authority', 'Authority', [\n\tcreateRule(\n\t\t'high',\n\t\t[createAtom(['outcome', 'total'], 'above', 100)],\n\t\tcreateAtom('reviewed', 'equals', true),\n\t),\n])\nconst program = createProgram(\n\tbuildProgramDefinition('unrated', 'Unrated program', qualification, undefined, {\n\t\tnotices: [buildNotice('audit', 'Audit for {{id}}')],\n\t\tauthority,\n\t}),\n)\n\nconst result = program.execute({ id: 'risk-1', licensed: true })\nresult.success // false\nresult.refusals // [{ cause: 'unread', path: ['authority'], rule: 'high', field: ['outcome', 'total'], operator: 'above' }]\nresult.determinations[0]?.message // ['Audit for ', { field: ['id'], actual: 'risk-1' }]\n\nprogram.destroy()",
			)
		})

		it('carries the Surface fence lines the transcription copies', () => {
			expect(guideText).toContain(
				"const gates = createLogicalDefinition('gates', 'Eligibility gates', [\n\tcreateRule(\n\t\t'licensed',\n\t\t[createAtom('licensed', 'equals', false)],\n\t\tcreateAtom('blocked', 'equals', true),\n\t),\n])\n\nconst qualification = createQualificationDefinition(\n\t'standard-qualification',\n\t'Standard qualification',\n\t[gates],\n\t{\n\t\trulings: [\n\t\t\tcreateRuling('license', 'gates', 'licensed', 'restriction', {\n\t\t\t\tmessage: 'A license is required',\n\t\t\t}),\n\t\t],\n\t},\n)\n\nconst base = buildLineDefinition(\n\t'base',\n\t'Base premium',\n\tcreateQuantitativeDefinition('base-rate', 'Base rate', [\n\t\tcreateFactorGroup('amount', 'sum', [createStaticFactor('minimum', 100)]),\n\t]),\n)\n\nconst rating = buildRatingDefinition('standard-rating', 'Standard rating', [base])\nconst definition = buildProgramDefinition('standard', 'Standard program', qualification, rating)\nconst program = createProgram(definition)\n\nconst eligible = program.execute({ id: 'risk-1', licensed: true })\neligible.status // 'eligible'\neligible.rating?.total // 100\n\nconst ineligible = program.execute({ id: 'risk-2', licensed: false })\nineligible.status // 'ineligible'\nineligible.rating // undefined — the rater was not called\n\nprogram.destroy()",
			)
		})

		it('carries the batch fence lines the transcription copies', () => {
			expect(guideText).toContain(
				"const result = program.execute([\n\t{ id: 'a', licensed: true, amount: 10 },\n\t{ id: 'b', licensed: false, amount: 20 },\n])\n\nresult.count // 2\nresult.subjects[0]?.status // 'eligible'\nresult.subjects[1]?.status // 'ineligible'\nresult.tallies.eligible.count // 1\nresult.tallies.ineligible.count // 1",
			)
		})
	})
})

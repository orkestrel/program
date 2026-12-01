import {
	buildDistributionCases,
	createDistributionSuite,
	readDistributionOutput,
	runDistributionNode,
	writeDistributionFile,
} from './setupDistribution.js'
import { cpSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const DISTRIBUTION_SUITE = createDistributionSuite()

describe('installed package consumer', () => {
	const cases = buildDistributionCases(DISTRIBUTION_SUITE).map((row) => [row.label, row] as const)

	beforeAll(() => DISTRIBUTION_SUITE.start())

	afterAll(() => DISTRIBUTION_SUITE.destroy())

	it.for(cases)('proves the package %s', async ([, row], context) => {
		const observation = await row.observe(context)
		expect(observation.actual).toStrictEqual(observation.expected)
	})

	it('recognizes ProgramError brands across distinct installed copies', (context) => {
		const stage = DISTRIBUTION_SUITE.read(context)
		const copy = join(stage.consumer, 'node_modules', '@orkestrel', 'program-copy')
		cpSync(stage.installed, copy, { recursive: true })
		const driver = join(stage.consumer, 'program-errors.mjs')
		writeDistributionFile(
			driver,
			`import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import * as imported from '@orkestrel/program'
import * as copied from './node_modules/@orkestrel/program-copy/dist/src/core/index.js'
const required = createRequire(import.meta.url)('@orkestrel/program')
const copies = [imported, required, copied]
assert.equal(new Set(copies.map((entry) => entry.ProgramError)).size, copies.length)
for (const source of copies) {
	const error = new source.ProgramError('RESERVED', 'Reserved')
	class Derived extends source.ProgramError {
		constructor() {
			super('RESERVED', 'Reserved')
			this.name = 'Derived'
		}
	}
	for (const reader of copies) {
		assert.equal(reader.isProgramError(error), true)
		assert.equal(reader.isProgramError(new Derived()), true)
		assert.equal(reader.isProgramError(Object.assign(new Error('Reserved'), { code: 'RESERVED' })), false)
		assert.equal(reader.isProgramError(new Proxy(error, {})), false)
		const plain = {}
		Object.defineProperty(plain, Symbol.for('@orkestrel/program.ProgramError'), { value: plain })
		assert.equal(reader.isProgramError(plain), false)
	}
}
`,
		)
		const result = runDistributionNode([driver], stage.consumer)
		expect(readDistributionOutput(result)).toBe('')
		expect(result.status).toBe(0)
	})
})

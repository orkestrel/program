import type { ContractInterface } from '@orkestrel/contract'
import { createContract } from '@orkestrel/contract'
import { aggregateResultShape, aggregateSummaryShape, programResultShape } from './shapers.js'

/** Publishes a `ProgramResult`'s JSON projection as a contract, read through `projectProgramResult`. */
export const programResultContract: ContractInterface<unknown> = createContract(programResultShape)

/** Publishes an `AggregateSummary`'s JSON projection as a contract, read through `projectAggregateSummary`. */
export const aggregateSummaryContract: ContractInterface<unknown> =
	createContract(aggregateSummaryShape)

/** Publishes an `AggregateResult`'s JSON projection as a contract, read through `projectAggregateResult`. */
export const aggregateResultContract: ContractInterface<unknown> =
	createContract(aggregateResultShape)

/** @aiPurpose Share metadata and thin oRPC/Zod host projections while keeping domain contracts with their owners. */
export type { ServiceMeta } from './metadata.js';
export type { SchemaProjectionOptions } from './schema.js';
export type { JSONSchema, ProjectionDiagnostic, OperationDescription, ContractDescription, CLICommandDescriptor } from './descriptors.js';
export { describeContract } from './describe.js';
export { assertContractProjection, projectCLI } from './projections.js';
export { cliFieldSchema } from './cli-schema.js';
export {createLocalContractClient, LocalContractError} from './local-client.js';
export type {LocalContractHandlers} from './local-client.js';
export type { ContractRouterClient } from '@orpc/contract';

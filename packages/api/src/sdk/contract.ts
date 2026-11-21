/** @aiPurpose Compose browser-safe domain contracts while retaining explicitly distinct portable projections. */
import {oc, type ContractRouterClient} from '@orpc/contract';
import {z} from 'zod';
import type {ServiceMeta} from '@dancingai/service-contract';
import {feedbackContract} from '@dancingai/feedback/contract';
import {contextContract} from '@dancingai/inspection-contracts/context';
import {inspectionContract, RuntimeSessionSchema} from '@dancingai/inspection-contracts/protocol';
import {feedbackServiceContract} from '../feedback-service/schema.js';
import {contextHttpContract} from '../context/contract.js';
/** @aiPurpose Preserve the admitted session-list use case across native transport profiles. @aiUsage The Provider selects native authorization and returns the original array; no raw wire operation is remapped. */
export const portableRuntimeContract = {listSessions: oc.$meta<ServiceMeta>({}).meta({description: 'List the admitted Runtime sessions using the selected connection profile.', effect: 'read', idempotent: true, permissions: ['inspection:read'], cli: {command: ['runtime', 'sessions']}}).input(z.strictObject({})).output(z.array(RuntimeSessionSchema))};
export type ApiContract = {
  feedback: typeof feedbackContract;
  context: typeof contextContract;
  inspection: typeof inspectionContract;
  portable: {feedback: typeof feedbackServiceContract; context: typeof contextHttpContract; runtime: typeof portableRuntimeContract};
};
/** @aiPurpose Publish the one callable contract consumed by local/remote hosts. @aiUsage Native Feedback and portable space/request APIs have distinct namespaces and authority. */
export const apiContract: ApiContract = {feedback: feedbackContract, context: contextContract, inspection: inspectionContract, portable: {feedback: feedbackServiceContract, context: contextHttpContract, runtime: portableRuntimeContract}};
export type ApiClient = ContractRouterClient<typeof apiContract>;
export type ApiConnection = {readonly client: ApiClient; close(): Promise<void>; prepareInput?(path: readonly string[], input: unknown): Promise<unknown>};

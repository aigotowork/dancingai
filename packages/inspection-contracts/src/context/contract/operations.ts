/** Portable operations over a borrowed Context owner. Hosts enforce root/actor admission. */
import {oc, type ContractRouterClient} from '@orpc/contract';
import type {ServiceMeta} from '@dancingai/service-contract';
import {z} from 'zod';
import {contextCaptureSchema, contextImportResultSchema, contextReadResultSchema, contextResourceAddressSchema, contextLaneSchema} from './schema.js';
const operation = oc.$meta<ServiceMeta>({}).errors({INVALID_PARAMS: {}, SERVICE_UNAVAILABLE: {}, OUTCOME_UNKNOWN: {}});
const projectionNotes = [{direction: 'input', path: 'capture', message: 'Capture byte/complexity budgets, original props bounds, unique structure IDs, selection membership and canonical image bytes are enforced by executable refinements.'}] as const;
export const contextContract = {
  importCapture: operation.meta({title: 'Retain an original Context capture', effect: 'write', idempotent: false, permissions: [], cli: {command: ['context', 'retain']}, projectionNotes}).input(z.object({capture: contextCaptureSchema}).strict()).output(contextImportResultSchema),
  read: operation.meta({title: 'Read a retained Context lane', effect: 'read', idempotent: true, permissions: [], cli: {command: ['context', 'retained-read'], arguments: [{field: 'resourceAddress', positional: true}]}}).input(z.object({resourceAddress: contextResourceAddressSchema, lane: contextLaneSchema.optional()}).strict()).output(contextReadResultSchema),
};
export type ContextClient = ContractRouterClient<typeof contextContract>;

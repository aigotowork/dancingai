/** @aiPurpose Derive the retained HTTP Context projection from the canonical executable Context contract. */
import {z} from 'zod';
import {oc} from '@orpc/contract';
import type {ServiceMeta} from '@dancingai/service-contract';
import {contextContract, contextReferencedCaptureSchema, contextResourceAddressSchema, CONTEXT_MAX_IMAGES} from '@dancingai/inspection-contracts/context';
export const contextImportReplySchema = z.strictObject({result: contextContract.importCapture['~orpc'].outputSchema!, readUrl: z.url().optional()});
export const contextImageInputSchema = z.strictObject({resourceAddress: contextResourceAddressSchema, index: z.number().int().min(0).max(CONTEXT_MAX_IMAGES - 1)});
export const contextImageSchema = contextImageInputSchema.extend({mediaType: z.enum(['image/png', 'image/jpeg', 'image/webp']), bytesBase64: z.string()});
const operation = oc.$meta<ServiceMeta>({});
export const contextImportInputSchema = z.strictObject({capture: contextReferencedCaptureSchema});
/** @aiPurpose Retain HTTP readUrl envelopes without changing canonical Context operations. @aiUsage Browser SDK and Provider bind this projection under portable.context. */
export const contextHttpContract = {
  readImage: operation.route({method: 'GET', path: '/api/v1/context/image-data'}).meta({effect: 'read', permissions: ['history:read'], cli: {command: ['context', 'image'], arguments: [{field: 'resourceAddress', positional: true}, {field: 'index', positional: true}]}}).input(contextImageInputSchema).output(contextImageSchema),
  importCapture: operation.route({method: 'POST', path: '/api/v1/context/import'}).meta({effect: 'write', permissions: ['issue:write'], cli: {command: ['context', 'import']}}).input(contextImportInputSchema).output(contextImportReplySchema),
  read: operation.route({method: 'GET', path: '/api/v1/context/read'}).meta({effect: 'read', permissions: ['history:read'], cli: {command: ['context', 'http-read'], arguments: [{field: 'resourceAddress', positional: true}]}}).input(contextContract.read['~orpc'].inputSchema!).output(contextContract.read['~orpc'].outputSchema!),
};
export type ContextImportInput = z.input<typeof contextImportInputSchema>;
export type ContextImportReply = z.output<typeof contextImportReplySchema>;
export type ContextReadInput = z.input<NonNullable<typeof contextContract.read['~orpc']['inputSchema']>>;
export type ContextReadReply = z.output<NonNullable<typeof contextContract.read['~orpc']['outputSchema']>>;

/** Native transport envelope values; domain operation schemas validate params/results separately. */
import {z} from 'zod';
import {rpcErrorCodeSchema} from '../transport/catalog.js';
import {checkRpcErrorConstraints} from '../transport/errors.js';
export const rpcJsonPrimitiveSchema = z.union([z.null(), z.boolean(), z.number(), z.string()]);
export const rpcJsonValueSchema = z.json();
const identifier = z.string().min(1).max(256).refine(value => value.trim().length > 0);
const name = z.string().min(1).max(256).refine(value => value.trim().length > 0);
export const MAX_RPC_REQUEST_TIMEOUT_MS = 2_147_483_647;
export const rpcRequestBudgetSchema = z.object({timeoutMs: z.number().positive().max(MAX_RPC_REQUEST_TIMEOUT_MS), expiresAt: z.number().int().positive()}).strict();
export const rpcErrorSchema = z.object({code: rpcErrorCodeSchema, message: z.string().min(1).max(4096), data: rpcJsonValueSchema.optional()}).strict().refine((value): boolean => checkRpcErrorConstraints(value));
export const rpcRequestSchema = z.object({id: identifier, type: z.literal('request'), method: name, params: rpcJsonValueSchema.optional(), sessionId: identifier.optional(), budget: rpcRequestBudgetSchema.optional()}).passthrough();
export const rpcSuccessResponseSchema = z.object({id: identifier, type: z.literal('response'), ok: z.literal(true), result: rpcJsonValueSchema.optional()}).passthrough().refine(value => !Object.hasOwn(value, 'error'));
export const rpcErrorResponseSchema = z.object({id: identifier, type: z.literal('response'), ok: z.literal(false), error: rpcErrorSchema}).passthrough().refine(value => !Object.hasOwn(value, 'result'));
export const rpcResponseSchema = z.union([rpcSuccessResponseSchema, rpcErrorResponseSchema]);
export const rpcEventSchema = z.object({type: z.literal('event'), event: name, payload: rpcJsonValueSchema.optional(), sessionId: identifier.optional()}).passthrough();
export const rpcMessageSchema = z.union([rpcRequestSchema, rpcResponseSchema, rpcEventSchema]);

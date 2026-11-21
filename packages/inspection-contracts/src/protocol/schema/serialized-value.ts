/** Native recursive serialized values, including explicit serializer markers. */
import {z} from 'zod';
import type {SerializedValue} from '../../values/index.js';
export const SerializedValueSchema: z.ZodType<SerializedValue> = z.lazy(() => z.union([
 z.null(), z.boolean(), z.number(), z.string(), z.array(SerializedValueSchema),
 z.record(z.string(), SerializedValueSchema).refine(value => !Object.hasOwn(value, '$type')),
 z.object({$type: z.enum(['undefined','dom-node','unsupported','max-depth','circular','unreadable','max-total','redacted'])}).catchall(SerializedValueSchema),
 z.object({$type: z.enum(['bigint','symbol','function']), value: z.string().optional()}).catchall(SerializedValueSchema),
 z.object({$type: z.enum(['number','date','regexp','truncated']), value: z.string()}).catchall(SerializedValueSchema),
 z.object({$type: z.literal('error'), message: SerializedValueSchema, name: SerializedValueSchema}).catchall(SerializedValueSchema),
 z.object({$type: z.literal('record'), entries: z.array(z.object({key: z.string(), value: SerializedValueSchema})), truncated: z.union([z.string(), z.object({$type:z.literal('max-total')})]).optional()}).catchall(SerializedValueSchema),
])) as z.ZodType<SerializedValue>;

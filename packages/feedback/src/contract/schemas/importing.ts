import {z} from 'zod';
import {bytesSchema, digestSchema, failureSchema, nonnegativeIntegerSchema, textSchema, timestampSchema} from './records.js';

export const importSourceSchema = z.strictObject({provider: textSchema, collection: textSchema});
export const importRecordSchema = z.strictObject({externalRecordId: textSchema,
  resource: z.strictObject({externalId: textSchema, label: textSchema}), version: z.strictObject({externalId: textSchema, capturedAt: timestampSchema.nullable()}),
  text: z.strictObject({name: textSchema, digest: digestSchema, byteLength: nonnegativeIntegerSchema.max(8_388_608)}),
  selection: z.strictObject({start: nonnegativeIntegerSchema, end: nonnegativeIntegerSchema}).optional(), body: textSchema,
  material: z.discriminatedUnion('state', [z.strictObject({state: z.literal('bytes'), bytes: bytesSchema.max(8_388_608)}), z.strictObject({state: z.literal('unavailable'), reason: textSchema})]),
});
export const importBatchSchema = z.strictObject({source: importSourceSchema, records: z.array(importRecordSchema).min(1).max(1000)});
export const importInputSchema = z.strictObject({directory: z.string(), batch: importBatchSchema});
export const importItemSchema = z.object({externalRecordId: z.string(), resourceId: z.string(), versionId: z.string(), address: z.string(), resource: z.string(), file: z.string(),
  state: z.enum(['new', 'existing', 'source_changed', 'conflict', 'missing']), material: z.enum(['new', 'existing', 'unavailable']), reason: z.string().optional()});
export const importPreviewSchema = z.object({version: z.string(), directory: z.string(), source: importSourceSchema, items: z.array(importItemSchema), canSubmit: z.boolean()});
export const importStepSchema = z.object({kind: z.enum(['bytes', 'resource', 'feedback']), address: z.string(), effect: z.enum(['none', 'saved', 'unknown', 'not_attempted']), error: failureSchema.optional()});
export const importDeliverySchema = z.object({ok: z.boolean(), effect: z.enum(['none', 'saved', 'partial', 'unknown']), version: z.string(),
  items: z.array(importItemSchema.extend({steps: z.array(importStepSchema)})), error: failureSchema.optional()});
export type FeedbackImportBatch = z.infer<typeof importBatchSchema>;
export type FeedbackImportDelivery = z.infer<typeof importDeliverySchema>;

import {z} from 'zod';
import {addressSchema, bytesSchema, failureSchema, jsonObjectSchema, positiveIntegerSchema, resourceRecordSchema} from './records.js';

export const resourceDescriptionSchema = z.object({address: z.string(), record: resourceRecordSchema, location: z.discriminatedUnion('kind', [
  z.object({kind: z.literal('file'), file: z.string()}), z.object({kind: z.literal('uri'), uri: z.string()}), z.object({kind: z.literal('blob'), key: z.string()}),
])});
export const resourceImportInputSchema = z.strictObject({directory: z.string(), name: z.string(), mediaType: z.string(), bytes: bytesSchema,
  source: jsonObjectSchema.optional(), description: z.string().optional(), maxBytes: positiveIntegerSchema.optional()});
export const resourceImportStepSchema = z.object({kind: z.enum(['bytes', 'resource']), address: z.string(), effect: z.enum(['not_attempted', 'none', 'saved', 'unknown']), error: failureSchema.optional()});
export const resourceImportResultSchema = z.union([
  z.object({ok: z.literal(true), value: resourceDescriptionSchema, steps: z.array(resourceImportStepSchema)}),
  z.object({ok: z.literal(false), error: failureSchema, effect: z.enum(['none', 'partial', 'unknown']), steps: z.array(resourceImportStepSchema)}),
]);
const byteContentShape = {state: z.literal('bytes'), resource: resourceDescriptionSchema, bytes: bytesSchema, byteLength: z.number().int().nonnegative(), digest: z.string(), verification: z.object({byteLength: z.boolean(), digest: z.boolean()})};
export const resourceContentSchema = z.union([
  z.object({...byteContentShape, file: z.string()}), z.object({...byteContentShape, key: z.string()}),
  z.object({state: z.literal('external'), resource: resourceDescriptionSchema, uri: z.string()}),
]);
export const resourceLinksSchema = z.object({owner: z.string(), field: z.enum(['resources', 'outputs']), complete: z.boolean(),
  items: z.array(z.object({ref: z.string(), address: z.string().optional(), resource: resourceDescriptionSchema.optional(), error: failureSchema.optional()}))});
export const resourceReadInputSchema = z.strictObject({address: addressSchema, options: z.strictObject({owner: addressSchema.optional(), maxBytes: positiveIntegerSchema.optional()}).optional()});
export const resourceAssociationSchema = z.strictObject({owner: addressSchema, resource: addressSchema});
export type FeedbackResourceContent = z.infer<typeof resourceContentSchema>;

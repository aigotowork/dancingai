/** Public editable values. Extensions are JSON data, never executable host authority. */
import {z} from 'zod';

export const jsonSchema = z.json();
export const jsonObjectSchema = z.record(z.string(), jsonSchema);
export const textSchema = z.string().regex(/\S/, 'Expected nonblank text.');
export const addressSchema = textSchema;
export const positiveIntegerSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const nonnegativeIntegerSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const digestSchema = z.string().regex(/^sha256:[a-f0-9]{64}$/);
export const timestampSchema = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/);
/** JSON transport representation; adapters alone convert to/from Uint8Array. */
export const bytesSchema = z.array(z.number().int().min(0).max(255));
export const formatSchema = z.enum(['auto', 'yaml', 'markdown']);
export const commonShape = {
  description: textSchema.exactOptional(), author: textSchema.exactOptional(), role: textSchema.exactOptional(),
  created_at: timestampSchema.exactOptional(), tags: z.array(textSchema).exactOptional(),
};
export const textQuoteSchema = z.strictObject({type: z.literal('text-quote'), exact: textSchema, prefix: z.string().exactOptional(), suffix: z.string().exactOptional()});
export const targetSchema = z.union([
  z.strictObject({kind: z.enum(['file', 'resource']), ref: textSchema, selectors: z.array(textQuoteSchema).min(1).exactOptional()}),
  z.strictObject({kind: z.literal('directory'), ref: textSchema}),
]);
const annotationObjectSchema = z.looseObject({
  ...commonShape, schema: z.literal('feedback-annotation'), target: targetSchema, status: textSchema,
  title: textSchema.exactOptional(), next_reply: positiveIntegerSchema.exactOptional(), priority: z.enum(['low', 'normal', 'high']).exactOptional(),
  related: z.array(textSchema).exactOptional(), resources: z.array(textSchema).exactOptional(),
});
const responseObjectSchema = z.looseObject({
  ...commonShape, schema: z.literal('feedback-response'), reply_to: textSchema, thread: textSchema.exactOptional(),
  sequence: positiveIntegerSchema.exactOptional(), outputs: z.array(textSchema).exactOptional(),
});
const resourceObjectSchema = z.looseObject({
  ...commonShape, schema: z.literal('feedback-resource'),
  location: z.union([z.strictObject({file: textSchema}), z.strictObject({uri: textSchema}), z.strictObject({blob: textSchema})]),
  name: textSchema.exactOptional(), mediaType: textSchema.exactOptional(), byteLength: nonnegativeIntegerSchema.exactOptional(),
  digest: digestSchema.exactOptional(), source: jsonObjectSchema.exactOptional(),
});
const reviewObjectSchema = z.looseObject({...commonShape, schema: z.literal('feedback-review'), members: z.array(textSchema)});
/** Intersect the declared shape with JSON instead of flattening optional fields into a JSON index signature. */
export const annotationSchema = annotationObjectSchema.and(jsonObjectSchema);
export const responseSchema = responseObjectSchema.and(jsonObjectSchema);
export const resourceSchema = resourceObjectSchema.and(jsonObjectSchema);
export const reviewSchema = reviewObjectSchema.and(jsonObjectSchema);
export const metadataSchema = z.discriminatedUnion('schema', [annotationObjectSchema, responseObjectSchema, resourceObjectSchema, reviewObjectSchema]).and(jsonObjectSchema);
export const currentDocumentSchema = z.object({address: addressSchema, metadata: jsonObjectSchema, content: z.string()});
export const currentRecordSchema = z.object({address: addressSchema, metadata: metadataSchema, content: z.string()});
export const resourceRecordSchema = currentRecordSchema.extend({metadata: resourceSchema});
export const annotationRecordSchema = currentRecordSchema.extend({metadata: annotationSchema});
export const currentDraftSchema = currentRecordSchema.omit({address: true});
export const annotationDraftSchema = currentDraftSchema.extend({metadata: annotationSchema});
export const currentPatchSchema = z.strictObject({metadata: z.strictObject({set: jsonObjectSchema.exactOptional(), remove: z.array(z.string()).exactOptional()}).exactOptional(), content: z.string().exactOptional()});
export const currentDiagnosticSchema = z.object({code: z.string(), message: z.string(), address: z.string(), field: z.array(z.union([z.string(), z.number()])).exactOptional(), ref: z.string().exactOptional()});
export const failureSchema = z.object({
  code: z.enum(['invalid_input', 'not_found', 'already_exists', 'invalid_document', 'out_of_scope', 'basis_conflict', 'io_error']),
  message: z.string(), address: z.string().exactOptional(), diagnostics: z.array(currentDiagnosticSchema).exactOptional(),
});
export const shareFailureSchema = failureSchema.extend({code: z.enum([...failureSchema.shape.code.options, 'conflict', 'invalid_share', 'limit_exceeded'])});
export const resultSchema = <T extends z.ZodType>(value: T) => z.union([z.object({ok: z.literal(true), value}), z.object({ok: z.literal(false), error: failureSchema})]);
export const writeResultSchema = <T extends z.ZodType>(value: T) => z.union([z.object({ok: z.literal(true), value}), z.object({ok: z.literal(false), error: failureSchema, effect: z.enum(['none', 'unknown'])})]);
export const shareResultSchema = <T extends z.ZodType>(value: T) => z.union([z.object({ok: z.literal(true), value}), z.object({ok: z.literal(false), error: shareFailureSchema})]);
export const addressValueSchema = z.object({address: z.string()});
export const currentReadSchema = z.discriminatedUnion('state', [
  z.object({state: z.literal('valid'), record: currentRecordSchema, fingerprint: z.string().exactOptional()}),
  z.object({state: z.literal('invalid'), document: currentDocumentSchema, fingerprint: z.string().exactOptional()}),
  z.object({state: z.literal('unavailable'), address: z.string(), reason: z.string()}),
]);

export type FeedbackDocument = z.infer<typeof currentDocumentSchema>;
export type FeedbackRecord = z.infer<typeof currentRecordSchema>;
export type FeedbackDraft = z.infer<typeof currentDraftSchema>;
export type FeedbackRead = z.infer<typeof currentReadSchema>;
export type FeedbackFailure = z.infer<typeof failureSchema>;

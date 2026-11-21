import {z} from 'zod';
import {annotationRecordSchema, bytesSchema, currentDocumentSchema, currentReadSchema, jsonObjectSchema, nonnegativeIntegerSchema, resourceRecordSchema, shareFailureSchema, textSchema} from './records.js';

export const reviewSelectionSchema = z.discriminatedUnion('kind', [z.strictObject({kind: z.literal('review'), address: textSchema}), z.strictObject({kind: z.literal('addresses'), addresses: z.array(textSchema)})]);
export const fixedResourceSchema = z.object({owner: z.string(), ref: z.string(), address: z.string().optional(), record: resourceRecordSchema.optional(), content: z.discriminatedUnion('state', [
  z.object({state: z.literal('copied'), asset: z.string(), digest: z.string(), byteLength: nonnegativeIntegerSchema}),
  z.object({state: z.literal('external'), uri: z.string()}), z.object({state: z.literal('unavailable'), reason: z.string()}),
])});
export const fixedContentSchema = z.object({selection: reviewSelectionSchema, review: currentReadSchema.optional(),
  members: z.array(z.object({position: nonnegativeIntegerSchema, ref: z.string(), address: z.string().optional(), read: currentReadSchema})),
  discussions: z.array(z.object({owner: z.string(), responses: z.array(currentReadSchema), complete: z.boolean(), evidence: jsonObjectSchema})),
  resources: z.array(fixedResourceSchema), coverage: z.object({complete: z.boolean(), observation: z.literal('sequential'), targets: z.literal('references-only'),
    gaps: z.array(z.object({kind: z.enum(['member', 'discussion', 'resource', 'changed_source']), address: z.string(), reason: z.string()}))}),
});
export const fixedShareSchema = z.object({format: z.literal('feedback-share/1'), createdAt: z.string(), title: z.string(), author: z.string().optional(), source: z.string(), version: z.string(), content: fixedContentSchema});
export const fixedShareReadSchema = z.object({address: z.string(), digest: z.string(), share: fixedShareSchema});
export const sharePreviewSchema = z.object({version: z.string(), content: fixedContentSchema});
export const shareSubmissionSchema = z.strictObject({selection: reviewSelectionSchema, destination: textSchema, title: z.string(), author: z.string().optional(), expectedVersion: z.string().optional()});
export const shareWriteStepSchema = z.object({kind: z.enum(['asset', 'manifest']), address: z.string(), effect: z.enum(['saved', 'none', 'unknown']), error: shareFailureSchema.optional()});
export const shareWriteResultSchema = z.union([
  z.object({ok: z.literal(true), value: fixedShareReadSchema, steps: z.array(shareWriteStepSchema)}),
  z.object({ok: z.literal(false), error: shareFailureSchema, effect: z.enum(['none', 'partial', 'unknown']), steps: z.array(shareWriteStepSchema)}),
]);
export const shareResponseResourceSchema = z.object({index: nonnegativeIntegerSchema, resource: fixedResourceSchema, availability: z.enum(['available', 'external', 'unavailable']), reason: z.string().optional()});
export const shareResponseBasisSchema = z.object({format: z.literal('feedback-share-response-basis/1'),
  share: z.object({address: z.string(), digest: z.string(), version: z.string(), source: z.string(), title: z.string(), createdAt: z.string()}),
  member: z.object({position: nonnegativeIntegerSchema, address: z.string(), record: annotationRecordSchema}), resources: z.array(shareResponseResourceSchema), inputVersion: z.string()});
export const shareResponsesDraftSchema = z.strictObject({format: z.literal('feedback-share-responses/1'), shareDigest: textSchema,
  replies: z.array(z.strictObject({position: nonnegativeIntegerSchema, address: textSchema, content: z.string(), resources: z.array(nonnegativeIntegerSchema)}))});
/** External drafts are validated by the existing finite parser, while retaining malformed JSON for its domain refusal. */
export const shareResponsesInputSchema = z.strictObject({share: textSchema, response: z.json(), author: textSchema, destinations: z.array(textSchema)});
export const shareResponseAppendSchema = z.strictObject({address: textSchema, to: textSchema, expectedTarget: currentDocumentSchema, author: textSchema, content: z.string(), basis: shareResponseBasisSchema});
export const shareResponsesPreviewSchema = z.object({version: z.string(), draft: shareResponsesDraftSchema, author: z.string(),
  entries: z.array(z.object({destination: z.string(), to: z.string(), content: z.string(), current: currentDocumentSchema,
    currentState: z.enum(['unchanged', 'changed']), basis: shareResponseBasisSchema, resources: z.array(shareResponseResourceSchema)}))});
export const shareResponseImportStepSchema = z.object({position: nonnegativeIntegerSchema, to: z.string(), address: z.string(), effect: z.enum(['not_attempted', 'saved', 'none', 'unknown']), error: shareFailureSchema.optional()});
export const shareResponsesImportResultSchema = z.union([
  z.object({ok: z.literal(true), value: z.object({addresses: z.array(z.string()), version: z.string()}), steps: z.array(shareResponseImportStepSchema)}),
  z.object({ok: z.literal(false), error: shareFailureSchema, effect: z.enum(['none', 'partial', 'unknown']), steps: z.array(shareResponseImportStepSchema)}),
]);
export const fixedAssetInputSchema = z.strictObject({reference: z.strictObject({address: textSchema, digest: textSchema}), asset: textSchema});
export const fixedAssetBytesSchema = bytesSchema;
export type FeedbackShareRead = z.infer<typeof fixedShareReadSchema>;
export type FeedbackShareResponsesInput = z.infer<typeof shareResponsesInputSchema>;

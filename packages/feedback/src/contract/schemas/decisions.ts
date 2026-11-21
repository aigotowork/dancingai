import {z} from 'zod';
import {addressSchema, commonShape, currentDocumentSchema, currentRecordSchema, failureSchema, nonnegativeIntegerSchema, responseSchema} from './records.js';

export const currentDecisionMaterialSchema = z.object({owner: z.string(), ref: z.string(), address: z.string().optional(), document: currentDocumentSchema.optional(),
  content: z.union([
    z.object({state: z.literal('verified'), digest: z.string(), byteLength: nonnegativeIntegerSchema, file: z.string()}),
    z.object({state: z.literal('verified'), digest: z.string(), byteLength: nonnegativeIntegerSchema, key: z.string()}),
    z.object({state: z.literal('external'), uri: z.string()}), z.object({state: z.literal('unavailable'), error: failureSchema}),
  ])});
export const currentDecisionBasisSchema = z.object({schema: z.literal('feedback-decision-basis/1'), observedAt: z.string(), feedback: currentDocumentSchema,
  processing: currentDocumentSchema.optional(), selectedMaterials: z.array(z.string()).max(32), materials: z.array(currentDecisionMaterialSchema).max(32),
  coverage: z.object({records: z.literal('selected-and-declared-materials'), attachmentBytes: z.literal('not-retained'), atomic: z.literal(false)})});
export const handlingSchema = z.union([
  z.object({schema: z.literal('feedback-handling/1'), basis: currentDecisionBasisSchema, kind: z.literal('processing'), statusIntent: z.literal('addressed')}),
  z.object({schema: z.literal('feedback-handling/1'), basis: currentDecisionBasisSchema, kind: z.literal('verification'), choice: z.literal('confirm'), statusIntent: z.literal('resolved')}),
  z.object({schema: z.literal('feedback-handling/1'), basis: currentDecisionBasisSchema, kind: z.literal('verification'), choice: z.literal('reopen'), statusIntent: z.literal('open')}),
]);
export const currentHandlingRecordSchema = currentRecordSchema.extend({metadata: responseSchema.and(z.looseObject({handling: handlingSchema}))});
export const currentHandlingReadSchema = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('handling'), record: currentHandlingRecordSchema}),
  z.object({kind: z.literal('ordinary'), document: currentDocumentSchema}),
  z.object({kind: z.literal('invalid'), document: currentDocumentSchema, reason: z.string()}),
]);
export const currentDecisionSelectionSchema = z.strictObject({feedback: addressSchema, processing: addressSchema.optional(), materials: z.array(addressSchema).max(32).optional()});
export const currentDecisionInputSchema = z.strictObject({address: addressSchema, basis: currentDecisionBasisSchema, author: commonShape.author.unwrap(), explanation: z.string()});
export const currentDecisionComparisonSchema = z.object({unchanged: z.boolean(),
  sources: z.array(z.object({kind: z.enum(['feedback', 'processing']), address: z.string(), state: z.enum(['unchanged', 'changed', 'unavailable']),
    change: z.enum(['status-only', 'content']).optional(), currentStatus: z.string().optional(), error: failureSchema.optional()})),
  materials: z.array(z.object({before: currentDecisionMaterialSchema, current: currentDecisionMaterialSchema, unchanged: z.boolean()})),
});
export const currentDecisionStepSchema = z.object({kind: z.enum(['record', 'status']), address: z.string(), effect: z.enum(['not_attempted', 'saved', 'none', 'unknown']), error: failureSchema.optional()});
export const currentDecisionResultSchema = z.union([
  z.object({ok: z.literal(true), value: z.object({record: currentHandlingRecordSchema}), steps: z.array(currentDecisionStepSchema)}),
  z.object({ok: z.literal(false), error: failureSchema, effect: z.enum(['none', 'partial', 'unknown']), steps: z.array(currentDecisionStepSchema)}),
]);
export type FeedbackDecisionBasis = z.infer<typeof currentDecisionBasisSchema>;
export type FeedbackDecisionInput = z.infer<typeof currentDecisionInputSchema>;
export type FeedbackDecisionResult = z.infer<typeof currentDecisionResultSchema>;

/** Conversations compose existing Reviews and independent Annotations; request effects remain observable. */
import {z} from 'zod';
import {annotationDraftSchema, addressSchema, currentRecordSchema, commonShape, textSchema, failureSchema, resultSchema, bytesSchema, jsonObjectSchema} from './records.js';
import {queryOptionsSchema, queryResponseSchema, reviewMemberSchema, currentRecordSummarySchema, currentDiscussionSchema} from './queries.js';

export const conversationAttachmentSchema = z.strictObject({name: textSchema, mediaType: textSchema, bytes: bytesSchema.max(8 * 1024 * 1024), source: jsonObjectSchema.optional()});
export const conversationAnnotationSchema = z.strictObject({id: textSchema, draft: annotationDraftSchema, attachments: z.array(conversationAttachmentSchema).max(20).optional()});
export const conversationEntrySchema = z.strictObject({
  id: textSchema, address: addressSchema.optional(), metadata: jsonObjectSchema.optional(), title: textSchema.optional(),
  annotations: z.array(conversationAnnotationSchema).min(1).max(100),
});
export const conversationSubmitSchema = z.strictObject({requestId: textSchema, directory: z.string(), metadata: jsonObjectSchema.optional(), conversations: z.array(conversationEntrySchema).min(1).max(100)});
export const conversationLookupSchema = z.strictObject({requestId: textSchema, directory: z.string()});
export const conversationCreateSchema = z.strictObject({requestId: textSchema, directory: z.string(), metadata: jsonObjectSchema.optional(), title: textSchema.optional(), annotations: conversationEntrySchema.shape.annotations});
export const conversationAppendSchema = conversationCreateSchema.omit({title: true}).extend({address: addressSchema});
export const conversationReplySchema = z.strictObject({...commonShape, requestId: textSchema, directory: z.string(), metadata: jsonObjectSchema.optional(), to: addressSchema, content: z.string(), outputs: z.array(textSchema).optional(), attachments: z.array(conversationAttachmentSchema).max(20).optional()});
export const conversationStepSchema = z.object({kind: z.enum(['annotation', 'conversation', 'reply', 'bytes', 'resource', 'sequence']), id: textSchema, address: addressSchema,
  effect: z.enum(['none', 'saved', 'unknown']), error: failureSchema.optional()});
export const conversationSubmissionSchema = z.object({requestId: textSchema, address: addressSchema, signature: textSchema,
  metadata: jsonObjectSchema.optional(), state: z.enum(['pending', 'complete', 'partial', 'unknown', 'rejected']), steps: z.array(conversationStepSchema), error: failureSchema.optional()});
export const conversationDeliverySchema = resultSchema(conversationSubmissionSchema);
export const conversationReadInputSchema = z.strictObject({address: addressSchema, options: queryOptionsSchema.optional()});
const conversationMembers = z.object({review: currentRecordSchema, members: queryResponseSchema(reviewMemberSchema),
  progress: z.object({open: z.number().int().nonnegative(), addressed: z.number().int().nonnegative(), resolved: z.number().int().nonnegative(), closed: z.number().int().nonnegative(), unclassified: z.number().int().nonnegative(), unavailable: z.number().int().nonnegative()})});
export const conversationMembersSchema = resultSchema(conversationMembers);
export const conversationReadSchema = resultSchema(conversationMembers.extend({discussion: currentDiscussionSchema}));
export const conversationListInputSchema = z.strictObject({directory: z.string(), recursive: z.boolean().optional(), options: queryOptionsSchema.optional()});
export const conversationListSchema = queryResponseSchema(currentRecordSummarySchema.extend({
  memberPreview: z.object({address: addressSchema, text: z.string().refine(text => [...text].length <= 160), truncated: z.boolean()}).exactOptional(),
}));

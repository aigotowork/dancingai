/** Local JSON transport is an explicit projection of the native conversation contract. */
import {z} from 'zod';
import * as s from '@dancingai/feedback/contract';
import {domainResult, requestIdentity} from './values.js';

const attachment = s.conversationAttachmentSchema.omit({bytes: true}).extend({base64: z.string().max(11184812)});
const compactAttachment = attachment.omit({base64: true}).extend({byteLength: z.number().int().nonnegative(), digest: z.string()});
const annotation = s.conversationAnnotationSchema.extend({attachments: z.array(attachment).max(12).optional()});
const compactAnnotation = annotation.extend({attachments: z.array(compactAttachment).max(12).optional()});
const conversation = s.conversationEntrySchema.extend({annotations: z.array(annotation).min(1).max(100)});
const compactConversation = conversation.extend({annotations: z.array(compactAnnotation).min(1).max(100)});
export const localFeedbackConversationInputSchema = s.conversationSubmitSchema.omit({directory: true}).extend({requestId: requestIdentity, conversations: z.array(conversation).min(1).max(100)});
export const localFeedbackConversationIntentSchema = localFeedbackConversationInputSchema.extend({conversations: z.array(compactConversation).min(1).max(100)});
export const localFeedbackConversationResultSchema = domainResult(s.conversationDeliverySchema, localFeedbackConversationIntentSchema);
export const localFeedbackConversationLookupSchema = z.strictObject({requestId: requestIdentity});

/** Binary HTTP upload, receipt and reference shapes shared by the SDK and host. */
import {z} from 'zod';
import {FEEDBACK_API_SUFFIX} from '../service/endpoint.js';

export const FEEDBACK_ATTACHMENT_MAX_BYTES = 8 * 1024 * 1024;
export const ATTACHMENT_UPLOAD_METHOD = 'attachment-upload';
export const ATTACHMENT_UPLOAD_PATH = FEEDBACK_API_SUFFIX + ATTACHMENT_UPLOAD_METHOD;
export const ATTACHMENT_UPLOAD_HEADER = 'x-feedback-upload';

export const uploadedAttachmentIdentity = z.strictObject({
  requestId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  spaceId: z.string().min(1).max(64),
});
const name = z.string().min(1).max(255).refine(value => !!value.trim() && !/[\u0000-\u001f\u007f\\/]/.test(value) &&
  new TextDecoder('utf-8', {ignoreBOM: true}).decode(new TextEncoder().encode(value)) === value);
const mediaType = z.string().max(127).regex(/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(?: *; *[a-z0-9!#$&^_.+-]+=(?:[a-z0-9!#$&^_.+-]+|"[\x20-\x21\x23-\x5b\x5d-\x7e]*"))*$/i);
const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const byteLength = z.number().int().min(0).max(FEEDBACK_ATTACHMENT_MAX_BYTES);
export const attachmentPurpose = z.enum(['attachment', 'context-image']);
export const attachmentUploadMetadata = uploadedAttachmentIdentity.extend({name, mediaType, byteLength, purpose: attachmentPurpose.optional(), sha256: sha256.optional()});
export const attachmentUploadIntent = attachmentUploadMetadata.extend({sha256, purpose: attachmentPurpose});
export const uploadedAttachment = attachmentUploadIntent.omit({requestId: true, spaceId: true, purpose: true}).extend({resourceId: z.string().min(1).max(16384), readUrl: z.url()});
const scope = uploadedAttachmentIdentity.extend({serverId: z.string().min(1)});
export const attachmentUploadResult = z.discriminatedUnion('state', [
  scope.extend({state: z.literal('saved'), attachment: uploadedAttachment}),
  scope.extend({state: z.literal('refused'), code: z.enum(['request-conflict', 'operation-denied']).optional(), message: z.string()}),
  scope.extend({state: z.literal('unknown')}),
]);
export const attachmentUploadLookup = z.discriminatedUnion('state', [
  z.strictObject({state: z.literal('found'), result: attachmentUploadResult}),
  z.strictObject({state: z.literal('not-found')}),
  z.strictObject({state: z.literal('unknown'), message: z.string()}),
]);

export type FeedbackAttachmentUploadResult = z.infer<typeof attachmentUploadResult>;
export type FeedbackAttachmentUploadLookup = z.infer<typeof attachmentUploadLookup>;
export type FeedbackAttachmentUploadInput = z.infer<typeof uploadedAttachmentIdentity> & {name: string; mediaType: string; bytes: Uint8Array | Blob; purpose?: z.infer<typeof attachmentPurpose>};
export type FeedbackAttachmentUploadLookupInput = z.infer<typeof uploadedAttachmentIdentity>;

export async function attachmentHash(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
}

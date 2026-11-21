/** Bind saved and uncertain attachment effects to the original admitted upload identity. */
import type {FeedbackAttachmentUploadInput, FeedbackAttachmentUploadResult, FeedbackClient} from '@dancingai/api/feedback';
export type UploadReceipt = Extract<FeedbackAttachmentUploadResult, {state: 'saved'}>['attachment'];
type UploadIntent = Pick<FeedbackAttachmentUploadInput, 'spaceId' | 'requestId' | 'name' | 'mediaType'> & {byteLength: number};
export function matchesUpload(result: FeedbackAttachmentUploadResult, serverId: string, input: UploadIntent): boolean {
  return result.serverId === serverId && result.spaceId === input.spaceId && result.requestId === input.requestId &&
    (result.state !== 'saved' || !!result.attachment.resourceId && result.attachment.name === input.name &&
      result.attachment.mediaType === input.mediaType && result.attachment.byteLength === input.byteLength &&
      /^[a-f0-9]{64}$/.test(result.attachment.sha256));
}
export function canUploadAttachment(client: Pick<FeedbackClient,'discovery'>, spaceId: string): boolean {
  const capabilities = client.discovery.spaces.find(space => space.id === spaceId)?.capabilities;
  return !!capabilities?.create && capabilities.attachmentUpload === true;
}

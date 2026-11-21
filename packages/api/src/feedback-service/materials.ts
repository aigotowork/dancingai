/** Read original uploaded material through the existing selected Feedback owner. */
import type {FeedbackActor, FeedbackServiceSpaceConfiguration} from './provider.js';
import {resolveUploadedAttachment} from './attachment-upload.js';

export async function readMaterial(space: FeedbackServiceSpaceConfiguration, serverId: string,
  input: {resourceId: string}, authorize: () => Promise<void>, actor: FeedbackActor) {
  await authorize();
  const description = await space.feedback.describeResource(input.resourceId);
  const source = description.ok ? description.value.record.metadata.source as Record<string, unknown> | undefined : undefined;
  const purpose = source?.purpose;
  if (purpose !== 'attachment' && purpose !== 'context-image') return;
  const owner = actor.projectRole === 'submit' || purpose === 'context-image' ? actor.id : source?.actorId;
  if (typeof owner !== 'string' || !await resolveUploadedAttachment(space, serverId, owner, input.resourceId, purpose, authorize)) return;
  const result = await space.feedback.readResource(input.resourceId);
  await authorize();
  if (!result.ok || result.value.state !== 'bytes' || !description.ok) return;
  return {serverId, spaceId: space.id, resourceId: input.resourceId, name: description.value.record.metadata.name!,
    mediaType: description.value.record.metadata.mediaType!, bytesBase64: Buffer.from(result.value.bytes).toString('base64')};
}

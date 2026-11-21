/** Admit a Context's original binary images through the common upload receipts. */
import type {ContextUploadAccess} from '@dancingai/inspection-contracts/context';
import {resolveUploadedAttachment} from '../feedback-service/attachment-upload.js';
import type {FeedbackActor, FeedbackServiceSpaceConfiguration} from '../feedback-service/provider.js';

export function createContextUploadAccess(space: FeedbackServiceSpaceConfiguration, serverId: string, actor: FeedbackActor,
  authenticate: () => Promise<FeedbackActor | undefined>): ContextUploadAccess {
  const authorize = async (write = false) => {
    const current = await authenticate();
    if (!current || current.id !== actor.id || current.projectRole !== actor.projectRole ||
        current.spaceIds && !current.spaceIds.includes(space.id) || write && current.capabilities?.create === false)
      throw new Error('Context upload not admitted');
  };
  return {
    async resolve(image, maxBytes) {
      const admit = () => authorize(true);
      const saved = await resolveUploadedAttachment(space, serverId, actor.id, image.resourceId, 'context-image', admit);
      if (!saved || saved.mediaType !== image.mediaType || saved.byteLength < 1 || saved.byteLength > maxBytes) return;
      const original = await space.feedback.readResource(image.resourceId, {maxBytes});
      const digest = 'sha256:' + saved.sha256;
      if (!original.ok || original.value.state !== 'bytes' || original.value.digest !== digest ||
          original.value.byteLength !== saved.byteLength || !imageSignature(saved.mediaType, original.value.bytes)) return;
      await admit();
      return {byteLength: saved.byteLength, digest};
    },
    async read(image, maxBytes) {
      // The caller has already authorized the Context manifest. An admitted
      // project manager may read images in another actor's retained Context.
      const admit = () => authorize();
      await admit();
      const resource = await space.feedback.describeResource(image.resourceId);
      if (!resource.ok) return;
      const source = resource.value.record.metadata.source as Record<string, unknown> | undefined;
      if (typeof source?.actorId !== 'string' || actor.projectRole === 'submit' && source.actorId !== actor.id) return;
      const saved = await resolveUploadedAttachment(space, serverId, source.actorId, image.resourceId, 'context-image', admit);
      if (!saved || 'sha256:' + saved.sha256 !== image.digest || saved.byteLength !== image.byteLength || saved.mediaType !== image.mediaType) return;
      const original = await space.feedback.readResource(image.resourceId, {maxBytes});
      if (!original.ok || original.value.state !== 'bytes' || original.value.digest !== image.digest ||
          original.value.byteLength !== image.byteLength || original.value.resource.record.metadata.mediaType !== image.mediaType) return;
      await admit();
      return original.value.bytes;
    },
  };
}

function imageSignature(mediaType: string, bytes: Uint8Array): boolean {
  const matches = (marker: number[], offset = 0) => marker.every((value, index) => bytes[index + offset] === value);
  switch (mediaType) {
    case 'image/png': return matches([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/jpeg': return matches([0xff, 0xd8, 0xff]);
    case 'image/webp': return matches([0x52, 0x49, 0x46, 0x46]) && matches([0x57, 0x45, 0x42, 0x50], 8);
    default: return false;
  }
}

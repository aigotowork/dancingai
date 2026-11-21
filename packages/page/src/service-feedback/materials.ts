/** Send original material only on an explicit copy or Context save action. */
import {feedbackAttachmentUploadMetadataSchema} from '@dancingai/api/feedback';
import type {FeedbackAttachmentUploadInput, FeedbackClient} from '@dancingai/api/feedback';
import type {CopyMaterial, MaterialPublisher} from '../feedback-ui/context-composer/handoff.js';
import {decodeAttachmentBytes, matchesAttachmentDigest} from './attachment-bytes.js';
import {canUploadAttachment, matchesUpload, type UploadReceipt} from './upload.js';
import {pageSessionId} from '../feedback-session/identity.js';

type Publication = {requestId: string; attempted: boolean; receipt?: UploadReceipt; pending?: Promise<UploadReceipt>};
type Purpose = NonNullable<FeedbackAttachmentUploadInput['purpose']>;
export function createMaterialUploader(document: Document, client: () => FeedbackClient | undefined, space: () => string) {
  const publications = new Map<string, Publication>();
  return async (material: CopyMaterial, purpose: Purpose, current: () => boolean = () => true, signal?: AbortSignal): Promise<UploadReceipt> => {
    const connection = client(), spaceId = space();
    if (!connection || !spaceId || !canUploadAttachment(connection, spaceId)) throw Error('请先连接允许上传的反馈空间；原图片和文件保留。');
    const {endpoint, server, actor} = connection.discovery;
    const admitted = () => current() && !signal?.aborted && connection === client() && spaceId === space() &&
      connection.discovery.endpoint === endpoint && connection.discovery.server.id === server.id && connection.discovery.actor.id === actor.id && canUploadAttachment(connection, spaceId);
    if (!admitted()) throw Error('反馈服务或空间已变化；原附件保留。');
    const bytes = decodeAttachmentBytes(material.bytesBase64);
    const key = JSON.stringify([endpoint, server.id, actor.id, spaceId, purpose, material.name, material.mediaType, material.bytesBase64]);
    let entry = publications.get(key);
    if (!entry) {entry = {requestId: pageSessionId(document), attempted: false}; publications.set(key, entry);}
    const intent = entry;
    const input = {spaceId, requestId: intent.requestId, name: material.name, mediaType: material.mediaType};
    const options = signal ? {signal} : undefined;
    if (!feedbackAttachmentUploadMetadataSchema.safeParse({...input, purpose, byteLength: bytes.byteLength}).success) throw Error(`附件 ${material.name} 的文件名或类型不受服务支持；原件保留。`);
    async function confirm() {
      if (intent.receipt) return intent.receipt;
      let result;
      if (intent.attempted) {
        const lookup = await connection!.lookupAttachmentUpload({spaceId, requestId: input.requestId}, options);
        if (lookup.state === 'found') result = lookup.result;
      } else {
        intent.attempted = true;
        result = await connection!.uploadAttachment({...input, purpose, bytes}, options);
      }
      if (!admitted()) throw Error('反馈服务或空间已变化；原上传保留。');
      if (result && matchesUpload(result, server.id, {...input, byteLength: bytes.byteLength})) {
        if (result.state === 'saved' && await matchesAttachmentDigest(bytes, result.attachment.sha256, document.defaultView!.crypto.subtle)) return (intent.receipt = result.attachment);
        if (result.state === 'refused') {publications.delete(key); throw Error(result.message);}
      }
      throw Error(`附件上传结果待核对（${input.requestId}），未重复上传。`);
    }
    if (!intent.pending) intent.pending = confirm().finally(() => {delete intent.pending;});
    const receipt = await intent.pending;
    if (!admitted()) throw Error('反馈服务或空间已变化；原上传保留。');
    return receipt;
  };
}

export function createMaterialPublisher(document: Document, client: () => FeedbackClient | undefined, space: () => string): MaterialPublisher {
  const upload = createMaterialUploader(document, client, space);
  return async materials => {
    const original = client(), destination = space();
    const current = () => client() === original && space() === destination;
    const links = [];
    for (const item of materials) {
      const {name, mediaType, readUrl} = await upload(item, 'attachment', current);
      links.push({name, mediaType, readUrl});
    }
    return links;
  };
}

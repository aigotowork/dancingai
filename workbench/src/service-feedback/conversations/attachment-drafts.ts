import {createCompactId} from '@dancingai/ui/dom';
import {FEEDBACK_ATTACHMENT_MAX_BYTES, type FeedbackAttachmentReference, type FeedbackAttachmentUploadResult} from '@dancingai/api/feedback';
import type {ServiceAdmission} from '../admission';

type Upload = {state: 'pending' | 'unknown'} | {state: 'refused'; message: string} | {state: 'saved'; resourceId: string};
export type AttachmentDraft = {requestId: string; name: string; mediaType: string; bytes: Blob | Uint8Array; sourceKey?: string; upload?: Upload};
export const attachmentSize = ({bytes}: Pick<AttachmentDraft, 'bytes'>) => bytes instanceof Uint8Array ? bytes.byteLength : bytes.size;
export function newAttachment(input: Pick<AttachmentDraft, 'name' | 'mediaType' | 'bytes' | 'sourceKey'>): AttachmentDraft {
  if (attachmentSize(input) > FEEDBACK_ATTACHMENT_MAX_BYTES) throw Error('每份附件最多 8 MiB。');
  return {...input, requestId: createCompactId()};
}
export const filesToDrafts = (files: Iterable<File>) => Array.from(files, file =>
  newAttachment({name: file.name, mediaType: file.type || 'application/octet-stream', bytes: file}));
export const needsUploadLookup = (files: readonly AttachmentDraft[]) =>
  files.some(file => file.upload?.state === 'pending' || file.upload?.state === 'unknown');

export function attachmentReferences(files: readonly AttachmentDraft[]): FeedbackAttachmentReference[] {
  return files.map(file => {
    if (file.upload?.state !== 'saved') throw Error('附件上传尚未确认。');
    return {resourceId: file.upload.resourceId};
  });
}

function intake(result: FeedbackAttachmentUploadResult, file: AttachmentDraft, admission: ServiceAdmission, spaceId: string): Upload {
  if (result.serverId !== admission.client.discovery.server.id || result.spaceId !== spaceId || result.requestId !== file.requestId) return {state: 'unknown'};
  if (result.state !== 'saved') return result.state === 'unknown' ? {state: 'unknown'} : {state: 'refused', message: result.message};
  const {name, mediaType, byteLength, resourceId} = result.attachment;
  if (!resourceId || name !== file.name || mediaType.toLowerCase() !== file.mediaType.toLowerCase() || byteLength !== attachmentSize(file)) return {state: 'unknown'};
  return {state: 'saved', resourceId};
}

/** Only a user submit starts uploads; this function never dispatches the business mutation. */
export async function uploadDraftAttachments(admission: ServiceAdmission, spaceId: string, files: readonly AttachmentDraft[],
  store: (id: string, status: Upload) => void): Promise<FeedbackAttachmentReference[] | undefined> {
  if (!admission.isCurrent() || needsUploadLookup(files) || files.some(file => file.upload?.state === 'refused')) return;
  const refs: FeedbackAttachmentReference[] = [];
  for (const file of files) {
    if (!admission.isCurrent()) return;
    if (file.upload?.state === 'saved') {refs.push({resourceId: file.upload.resourceId}); continue;}
    store(file.requestId, {state: 'pending'});
    let result: Upload;
    try {
      result = intake(await admission.client.uploadAttachment({spaceId, requestId: file.requestId, name: file.name,
        mediaType: file.mediaType, bytes: file.bytes}, {signal: admission.signal}), file, admission, spaceId);
    } catch {result = {state: 'unknown'};}
    store(file.requestId, result);
    if (result.state !== 'saved') return;
    refs.push({resourceId: result.resourceId});
  }
  if (admission.isCurrent()) return refs;
}

/** A missing receipt proves no result. Preserve the original ID and never resend it. */
export async function lookupDraftAttachments(admission: ServiceAdmission, spaceId: string, files: readonly AttachmentDraft[],
  store: (id: string, status: Upload) => void): Promise<void> {
  for (const file of files) {
    if (!admission.isCurrent()) return;
    if (!needsUploadLookup([file])) continue;
    try {
      const reply = await admission.client.lookupAttachmentUpload({spaceId, requestId: file.requestId}, {signal: admission.signal});
      if (reply.state !== 'found') continue;
      if (reply.result.state === 'saved' && globalThis.crypto?.subtle) {
        const bytes = file.bytes instanceof Uint8Array ? new Uint8Array(file.bytes) : await file.bytes.arrayBuffer();
        const sha = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        if (Array.from(sha, byte => byte.toString(16).padStart(2, '0')).join('') !== reply.result.attachment.sha256) continue;
      }
      store(file.requestId, intake(reply.result, file, admission, spaceId));
    } catch { /* Keep the original unresolved attempt. */ }
  }
}

export function replaceUpload(files: readonly AttachmentDraft[], id: string, upload: Upload) {
  return files.map(file => file.requestId === id ? {...file, upload} : file);
}

export function attachmentUploadMessage(files: readonly AttachmentDraft[]) {
  const refused = files.find(file => file.upload?.state === 'refused')?.upload;
  if (refused?.state === 'refused') return refused.message || '附件未保存。请移除后重新选择。';
  if (needsUploadLookup(files)) return '附件上传结果未知。核对原上传后再提交反馈。';
  return '';
}

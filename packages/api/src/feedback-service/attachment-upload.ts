/** Store binary attachments through the existing Feedback resource owner and exact request receipts. */
import {z} from 'zod';
import type {FeedbackAttachmentReference} from './contract.js';
import type {FeedbackServiceSpaceConfiguration} from './provider.js';
import {ATTACHMENT_UPLOAD_METHOD, attachmentUploadIntent, attachmentUploadResult, FEEDBACK_ATTACHMENT_MAX_BYTES, uploadedAttachment,
  type FeedbackAttachmentUploadLookup, type FeedbackAttachmentUploadResult} from './attachment-upload-contract.js';
import {ProjectRequestJournal} from './journal.js';

type Intent = z.infer<typeof attachmentUploadIntent>;
type UploadScope = {serverId: string; spaceId: string; actorId: string};
const sourceKind = 'portable-attachment-upload';
const scopedResult = (scope: UploadScope, requestId: string) => ({serverId: scope.serverId, spaceId: scope.spaceId, requestId});
const unknown = (scope: UploadScope, requestId: string) => ({...scopedResult(scope, requestId), state: 'unknown'} as const);

async function findReceipt(space: FeedbackServiceSpaceConfiguration, scope: UploadScope, requestId: string) {
  const journal = new ProjectRequestJournal(space, scope.serverId);
  const entry = await journal.read(requestId);
  if (!entry) return;
  if (entry.actorId !== scope.actorId || entry.method !== ATTACHMENT_UPLOAD_METHOD) throw Error('Original upload request is not admitted');
  const intent = attachmentUploadIntent.parse(await journal.original(entry));
  if (intent.spaceId !== scope.spaceId || intent.requestId !== requestId) throw Error('Original upload intent identity changed');
  const stored = journal.restore(entry, intent);
  const result = stored ? attachmentUploadResult.parse(stored) : unknown(scope, requestId);
  if (result.serverId !== scope.serverId || result.spaceId !== scope.spaceId || result.requestId !== requestId)
    throw Error('Original upload receipt identity changed');
  return {intent, result};
}

export async function lookupAttachmentUpload(space: FeedbackServiceSpaceConfiguration, scope: UploadScope, requestId: string): Promise<FeedbackAttachmentUploadLookup> {
  try {
    const receipt = await findReceipt(space, scope, requestId);
    return receipt ? {state: 'found', result: receipt.result} : {state: 'not-found'};
  } catch {return {state: 'unknown', message: 'Original attachment upload receipt unavailable'};}
}

export async function uploadAttachment(space: FeedbackServiceSpaceConfiguration, scope: UploadScope, intent: Intent,
  bytes: Uint8Array<ArrayBuffer>, readUrl: (address: string) => string, authorize: () => Promise<void>): Promise<FeedbackAttachmentUploadResult> {
  const identity = scopedResult(scope, intent.requestId);
  const journal = new ProjectRequestJournal(space, scope.serverId);
  const claim = await journal.claim(ATTACHMENT_UPLOAD_METHOD, scope.actorId, intent, authorize);
  if (claim.state === 'conflict') return {...identity, state: 'refused', code: 'request-conflict', message: 'Request ID belongs to a different immutable request'};
  if (claim.state === 'unknown') return unknown(scope, intent.requestId);
  if (claim.state === 'original') {
    return (await findReceipt(space, scope, intent.requestId))?.result ?? unknown(scope, intent.requestId);
  }
  const f = space.feedback;
  await authorize();
  const imported = await f.importResource({directory: space.directory, name: intent.name, mediaType: intent.mediaType, bytes,
    maxBytes: FEEDBACK_ATTACHMENT_MAX_BYTES, source: {kind: sourceKind, ...scope, requestId: intent.requestId, purpose: intent.purpose}});
  const result: FeedbackAttachmentUploadResult = imported.ok ? {...identity, state: 'saved', attachment: {
    resourceId: imported.value.address, name: intent.name, mediaType: intent.mediaType, byteLength: intent.byteLength, sha256: intent.sha256, readUrl: readUrl(imported.value.address),
  }} : imported.effect === 'none' ? {...identity, state: 'refused', message: imported.error.message} : unknown(scope, intent.requestId);
  await authorize();
  try {await journal.complete(claim.entry, intent.requestId, result);}
  catch {return unknown(scope, intent.requestId);}
  return result;
}

/** Resolve the completed upload for the original actor and exact project. */
export async function resolveUploadedAttachment(space: FeedbackServiceSpaceConfiguration, serverId: string, actorId: string,
  resourceId: string, purpose: Intent['purpose'], authorize: () => Promise<void>): Promise<z.infer<typeof uploadedAttachment> | undefined> {
  await authorize();
  const described = await space.feedback.describeResource(resourceId);
  if (!described.ok || described.value.location.kind === 'uri') return;
  const {metadata} = described.value.record;
  const source = metadata.source as Record<string, unknown> | undefined;
  if (source?.kind !== sourceKind || source.serverId !== serverId || source.spaceId !== space.id || source.actorId !== actorId ||
      typeof source.requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(source.requestId)) return;
  const receipt = await findReceipt(space, {serverId, spaceId: space.id, actorId}, source.requestId).catch(() => undefined);
  const saved = receipt?.result;
  if (receipt?.intent.purpose !== purpose || saved?.state !== 'saved' || saved.attachment.resourceId !== resourceId ||
      saved.attachment.name !== metadata.name || saved.attachment.mediaType !== metadata.mediaType ||
      saved.attachment.byteLength !== metadata.byteLength || 'sha256:' + saved.attachment.sha256 !== metadata.digest) return;
  await authorize();
  return saved.attachment;
}

export async function admitUploadedAttachments(space: FeedbackServiceSpaceConfiguration, serverId: string, actorId: string,
  references: readonly FeedbackAttachmentReference[] | undefined, authorize: () => Promise<void>): Promise<boolean> {
  for (const {resourceId} of references ?? [])
    if (!await resolveUploadedAttachment(space, serverId, actorId, resourceId, 'attachment', authorize)) return false;
  return true;
}

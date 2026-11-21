/** Shared raw HTTP projection for attachment storage and original upload lookup. */
import type {createFeedbackServiceProvider, FeedbackActor, FeedbackServiceProviderOptions} from './provider.js';
import {projectRequest, FeedbackProjectIdentityError} from './project-wire.js';
import {FeedbackAdmissionError} from './provider.js';
import {jsonReply, type HttpInput, type HttpReply} from '../service/http.js';
import {attachmentHash, attachmentUploadMetadata, ATTACHMENT_UPLOAD_HEADER, FEEDBACK_ATTACHMENT_MAX_BYTES,
  uploadedAttachmentIdentity, type FeedbackAttachmentUploadResult, type FeedbackAttachmentUploadLookup} from './attachment-upload-contract.js';

export async function handleAttachmentUpload(url: URL, request: HttpInput, options: FeedbackServiceProviderOptions,
  provider: ReturnType<typeof createFeedbackServiceProvider>, actorFor: () => Promise<FeedbackActor | undefined>, signal?: AbortSignal): Promise<HttpReply> {
  const reject = (status: number, error: string) => {request.discard(); return jsonReply(status, {error});};
  const writing = request.method === 'POST';
  if (!writing && request.method !== 'GET') return reject(405, 'method-not-allowed');
  if (request.header('x-feedback-server-id') !== options.server.id) return reject(409, 'server-identity-changed');
  let first: FeedbackActor | undefined;
  const authorize = async () => {
    const actor = await actorFor(), expected = request.header('x-feedback-actor-id');
    if (!actor) throw new FeedbackAdmissionError(401, 'unauthorized');
    if (expected !== undefined && expected !== actor.id || first && (first.id !== actor.id || first.projectRole !== actor.projectRole))
      throw new FeedbackAdmissionError(409, 'actor-identity-changed');
    first ??= actor;
    return actor;
  };
  const admitted = (selected: unknown) => options.projectId === undefined ? selected
    : projectRequest('attachment-upload', selected, options.projectId, false);
  let identity: {spaceId: string; requestId: string} | undefined;
  try {
    const actor = await authorize();
    if (writing && actor.capabilities?.create === false) return reject(403, 'operation-not-admitted');
    if (!options.endpoint) return reject(503, 'upload-endpoint-unavailable');
    let result;
    if (!writing) {
      const entries = [...url.searchParams.entries()];
      if (new Set(entries.map(([name]) => name)).size !== entries.length) return reject(400, 'invalid-upload-lookup');
      const selected = uploadedAttachmentIdentity.safeParse(admitted(Object.fromEntries(entries)));
      if (!selected.success) return reject(400, 'invalid-upload-lookup');
      identity = selected.data;
      result = await provider.attachment(identity, undefined, authorize, signal);
    } else {
      if (url.search || request.header('content-type') !== 'application/octet-stream' || request.header('content-encoding'))
        return reject(415, 'expected-original-binary');
      const declared = request.header('content-length');
      if (declared !== undefined && Number(declared) > FEEDBACK_ATTACHMENT_MAX_BYTES) return reject(413, 'attachment-too-large');
      const header = request.header(ATTACHMENT_UPLOAD_HEADER);
      if (!header || header.length > 4096) return reject(400, 'invalid-upload-metadata');
      const selected = attachmentUploadMetadata.safeParse(admitted(JSON.parse(decodeURIComponent(header))));
      if (!selected.success) return reject(400, 'invalid-upload-metadata');
      const {spaceId, requestId, byteLength, mediaType, purpose = 'attachment', sha256: supplied} = selected.data;
      identity = {spaceId, requestId};
      if (actor.spaceIds && !actor.spaceIds.includes(spaceId) || !options.spaces.some(space => space.id === spaceId))
        return reject(403, 'space-not-admitted');
      if (purpose === 'context-image' && !['image/png', 'image/jpeg', 'image/webp'].includes(mediaType))
        return reject(400, 'invalid-context-image-type');
      if (declared !== undefined && declared !== String(byteLength)) return reject(400, 'attachment-length-mismatch');
      const bytes = new Uint8Array(byteLength);
      let offset = 0;
      for await (const chunk of request.body()) {
        signal?.throwIfAborted();
        if (typeof chunk === 'string') return reject(400, 'expected-original-binary');
        if (offset + chunk.byteLength > bytes.byteLength) return reject(413, 'attachment-too-large');
        bytes.set(chunk, offset); offset += chunk.byteLength;
      }
      if (offset !== byteLength) return reject(400, 'attachment-length-mismatch');
      const sha256 = await attachmentHash(bytes);
      if (supplied !== undefined && supplied !== sha256) return reject(400, 'attachment-digest-mismatch');
      result = await provider.attachment(identity, {intent: {...selected.data, purpose, sha256}, bytes}, authorize, signal);
    }
    const current = await authorize();
    const reply = jsonReply(200, options.projectId === undefined ? result : projectUploadResult(result, options.projectId));
    return {...reply, headers: {...reply.headers, 'x-feedback-actor-id': current.id, 'x-feedback-request-id': identity.requestId}};
  } catch (error) {
    if (error instanceof FeedbackAdmissionError) return reject(error.status, error.message);
    if (error instanceof FeedbackProjectIdentityError) return reject(409, 'project-identity-changed');
    if (!identity && (error instanceof SyntaxError || error instanceof URIError || error instanceof TypeError)) return reject(400, 'invalid-upload-metadata');
    return reject(503, 'original-upload-unavailable');
  }
}

function projectUploadResult(value: FeedbackAttachmentUploadResult | FeedbackAttachmentUploadLookup, projectId: string): object {
  if ('spaceId' in value) {
    const {spaceId, ...fields} = value;
    if (spaceId !== projectId) throw new TypeError('Upload result scope changed');
    return {...fields, projectId};
  }
  return value.state === 'found' ? {...value, result: projectUploadResult(value.result, projectId)} : value;
}

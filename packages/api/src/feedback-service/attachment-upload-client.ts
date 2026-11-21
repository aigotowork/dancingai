/** Browser-safe attachment transport. Never repeat a write after an uncertain result. */
import {serviceUrl, FEEDBACK_API_SUFFIX, type ServiceEndpoint} from '../service/endpoint.js';
import {ServiceConnectionError, serviceAccessError, serviceRefusalCode, serviceRequestSignal} from '../service/connection.js';
import {boundedJsonFetch} from '../http-transport.js';
import {attachmentHash, attachmentUploadLookup, attachmentUploadMetadata, attachmentUploadResult, ATTACHMENT_UPLOAD_HEADER,
  ATTACHMENT_UPLOAD_PATH, FEEDBACK_ATTACHMENT_MAX_BYTES, uploadedAttachmentIdentity, type FeedbackAttachmentUploadResult} from './attachment-upload-contract.js';
import type {FeedbackCallOptions, FeedbackClient, FeedbackServiceDiscovery, FeedbackServiceOptions} from './contract.js';

export function attachmentUploadClient(endpoint: ServiceEndpoint, discovery: FeedbackServiceDiscovery, fixed: FeedbackServiceOptions & {headers: Headers}):
  Pick<FeedbackClient, 'uploadAttachment' | 'lookupAttachmentUpload'> {
  const path = serviceUrl(endpoint, ATTACHMENT_UPLOAD_PATH), project = discovery.project?.id, serverId = discovery.server.id;
  const fetcher = boundedJsonFetch(fixed.fetch ?? fetch, 128 * 1024);
  function inputIdentity(input: {spaceId: string; requestId: string}, writing = false) {
    const identity = uploadedAttachmentIdentity.parse({spaceId: input.spaceId, requestId: input.requestId});
    if (!discovery.spaces.some(space => space.id === identity.spaceId && (!writing || space.capabilities.attachmentUpload)) ||
        project && identity.spaceId !== project) throw new TypeError('Attachment upload is unavailable for this admitted scope');
    return identity;
  }
  async function send(url: string, request: RequestInit, requestId: string, options?: FeedbackCallOptions) {
    const signal = options?.signal && fixed.signal ? AbortSignal.any([options.signal, fixed.signal]) : options?.signal ?? fixed.signal;
    const headers = new Headers(fixed.headers);
    for (const [name, value] of new Headers(request.headers)) headers.set(name, value);
    headers.set('x-feedback-server-id', serverId);
    headers.set('x-feedback-actor-id', discovery.actor.id);
    const response = await fetcher(new Request(url, {...request, headers, credentials: fixed.credentials ?? 'same-origin',
      redirect: 'error', cache: 'no-store', signal: serviceRequestSignal(signal)}));
    signal?.throwIfAborted();
    if (!response.ok) throw serviceAccessError(fixed, response.status, await serviceRefusalCode(response, 'attachment-upload-refused'));
    if (response.headers.get('x-feedback-actor-id') !== discovery.actor.id)
      throw serviceAccessError(fixed, 409, 'actor-identity-changed');
    if (response.headers.get('x-feedback-request-id') !== requestId) throw Error('Attachment upload request changed');
    return await response.json() as unknown;
  }
  function normalize(raw: unknown) {
    if (!project) return raw;
    if (!raw || typeof raw !== 'object' || !('projectId' in raw) || raw.projectId !== project || 'spaceId' in raw)
      throw serviceAccessError(fixed, 409, 'project-identity-changed');
    const {projectId, ...fields} = raw;
    return {...fields, spaceId: projectId};
  }
  function verify(result: FeedbackAttachmentUploadResult, input: {spaceId: string; requestId: string}) {
    if (result.serverId !== serverId || result.spaceId !== input.spaceId || result.requestId !== input.requestId) throw Error('Attachment upload identity changed');
    if (result.state === 'saved') {
      const readUrl = new URL(serviceUrl(endpoint, FEEDBACK_API_SUFFIX + 'material'));
      readUrl.search = new URLSearchParams({resourceId: result.attachment.resourceId, ...(project ? {} : {spaceId: input.spaceId})}).toString();
      if (result.attachment.readUrl !== readUrl.href) throw Error('Attachment URL changed');
    }
    return result;
  }
  return {
    async uploadAttachment(input, options) {
      const identity = inputIdentity(input, true);
      if (!(input.bytes instanceof Uint8Array) && !(input.bytes instanceof Blob)) throw new TypeError('Expected original binary attachment');
      const length = input.bytes instanceof Blob ? input.bytes.size : input.bytes.byteLength;
      if (length > FEEDBACK_ATTACHMENT_MAX_BYTES) throw new TypeError('Attachment exceeds 8 MiB');
      const metadata = attachmentUploadMetadata.parse({...identity, name: input.name, mediaType: input.mediaType, byteLength: length,
        ...(input.purpose === undefined ? {} : {purpose: input.purpose})});
      const bytes = input.bytes instanceof Blob ? new Uint8Array(await input.bytes.arrayBuffer()) : new Uint8Array(input.bytes);
      // Web Crypto is absent on insecure private origins. The server always verifies length and computes the stored digest.
      const sha256 = globalThis.crypto?.subtle ? await attachmentHash(bytes) : undefined;
      const {spaceId, ...rest} = metadata;
      const wire = {...rest, ...(project ? {} : {spaceId}), ...(sha256 ? {sha256} : {})};
      try {
        const raw = await send(path, {method: 'POST', body: bytes, headers: {'content-type': 'application/octet-stream',
          [ATTACHMENT_UPLOAD_HEADER]: encodeURIComponent(JSON.stringify(wire))}}, identity.requestId, options);
        const result = verify(attachmentUploadResult.parse(normalize(raw)), identity);
        if (result.state === 'saved' && (result.attachment.name !== metadata.name || result.attachment.mediaType !== metadata.mediaType ||
            result.attachment.byteLength !== length || sha256 && result.attachment.sha256 !== sha256)) throw Error('Attachment upload content changed');
        return result;
      } catch (error) {
        if (error instanceof ServiceConnectionError && error.code === 'operation-not-admitted')
          return {...identity, serverId, state: 'refused', code: 'operation-denied', message: error.message};
        return {...identity, serverId, state: 'unknown'};
      }
    },
    async lookupAttachmentUpload(input, options) {
      const identity = inputIdentity(input);
      const query = new URLSearchParams({requestId: identity.requestId, ...(project ? {} : {spaceId: identity.spaceId})});
      try {
        const raw = await send(path + '?' + query, {method: 'GET'}, identity.requestId, options);
        const normalized = raw && typeof raw === 'object' && 'state' in raw && raw.state === 'found' && 'result' in raw
          ? {...raw, result: normalize(raw.result)} : raw;
        const lookup = attachmentUploadLookup.parse(normalized);
        if (lookup.state === 'found') verify(lookup.result, identity);
        return lookup;
      } catch {return {state: 'unknown', message: 'Original attachment upload receipt unavailable'};}
    },
  };
}

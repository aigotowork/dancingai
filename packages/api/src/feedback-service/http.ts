/** The original portable contract's HTTP projection, independent of a listener. */
import {createServiceLayout, FEEDBACK_API_SUFFIX} from '../service/endpoint.js';
import {BodyLimitError, jsonReply, readJsonBody, type HttpInput, type HttpReply} from '../service/http.js';
import {createFeedbackServiceProvider, FeedbackAdmissionError, type FeedbackActor, type FeedbackServiceProviderOptions} from './provider.js';
import {feedbackOperation} from './input.js';
import type {FeedbackServiceDiscovery} from './contract.js';
import {ATTACHMENT_UPLOAD_METHOD} from './attachment-upload-contract.js';
import {handleAttachmentUpload} from './attachment-upload-http.js';
import {observationGrant} from './observation-access.js';
import {discloseProject, projectRequest, projectResult, FeedbackProjectIdentityError} from './project-wire.js';

export function feedbackHttpRoute(prefix: string, pathname: string) {
  if (!pathname.startsWith(prefix)) return undefined;
  const raw = pathname.slice(prefix.length);
  const method = raw === 'read' ? 'feedback' : raw === 'attachment' ? 'attachments' : raw;
  const operation = feedbackOperation(method)?.[1]['~orpc'];
  return {method, operation, attachmentUpload: method === ATTACHMENT_UPLOAD_METHOD};
}

export type FeedbackHttpLimits = {
  maxWriteBodyBytes: number;
};

export function createFeedbackHttp(options: FeedbackServiceProviderOptions, limits?: FeedbackHttpLimits) {
  options.attachmentUpload = true;
  const provider = createFeedbackServiceProvider(options);
  const prefix = options.endpoint ? createServiceLayout(options.endpoint).feedbackPath : '/' + FEEDBACK_API_SUFFIX;
  return {prefix, provider,
    async handle(url: URL, request: HttpInput, actorFor: () => Promise<FeedbackActor | undefined>, signal?: AbortSignal): Promise<HttpReply | undefined> {
      const route = feedbackHttpRoute(prefix, url.pathname);
      if (!route) return;
      const {method, operation} = route;
      if (route.attachmentUpload) return handleAttachmentUpload(url, request, options, provider, actorFor, signal);
      const reject = (status: number, error: string) => {request.discard(); return jsonReply(status, {error});};
      if (!operation) return reject(404, 'not-found');
      const readGet = request.method === 'GET' && operation.meta.httpGet !== undefined;
      const publicRead = readGet && method !== 'discovery' && options.access?.mode === 'public';
      if (request.method !== 'POST' && !readGet) return reject(405, 'method-not-allowed');
      if (!readGet && method !== 'discovery' && request.header('x-feedback-server-id') !== options.server.id) return reject(409, 'server-identity-changed');
      const write = operation.meta.effect === 'write';
      // A bounded normalized request can always fit the default file carrier and its read budget.
      const writeLimit = write ? limits?.maxWriteBodyBytes ?? 2 * 1024 * 1024 : undefined;
      let input: {spaceId?: string; requestId?: string};
      try {
        if (request.method !== 'GET' && (!request.header('content-type')?.startsWith('application/json') || request.header('content-encoding'))) return reject(400, 'invalid-request');
        const value = request.method === 'GET' ? Object.fromEntries(url.searchParams) : await readJsonBody(request, writeLimit ?? 20 * 1024 * 1024);
        if (request.method === 'GET' && new Set(url.searchParams.keys()).size !== [...url.searchParams].length) return reject(400, 'invalid-request');
        const admitted = options.projectId === undefined ? value : projectRequest(method, value, options.projectId, false);
        operation.inputSchema!.parse(admitted);
        input = admitted as typeof input;
        // The journal serializes the parsed original request, so also bound its normalized size.
        if (writeLimit !== undefined && (jsonSize(admitted) > writeLimit || admitted !== value && jsonSize(value) > writeLimit)) throw new BodyLimitError('Body too large');
      } catch (error) {
        if (error instanceof FeedbackProjectIdentityError) return reject(409, 'project-identity-changed');
        if (writeLimit !== undefined && error instanceof BodyLimitError) return reject(413, 'feedback-write-budget-exceeded');
        return reject(400, 'invalid-request');
      }
      let initialActor: string | undefined, initialObservationGeneration: string | undefined;
      const authenticate = async () => {
        const actor = await actorFor();
        const expected = request.header('x-feedback-actor-id');
        if (actor && (expected !== undefined && expected !== actor.id || initialActor !== undefined && initialActor !== actor.id)) throw new FeedbackAdmissionError(409, 'actor-identity-changed');
        if (actor && initialActor === undefined) {
          initialActor = actor.id;
          if (method === 'observe-current') initialObservationGeneration = observationGrant(actor, input.spaceId!)?.generation;
        }
        return actor;
      };
      try {
        const value = await provider.call(method, input, authenticate, signal);
        signal?.throwIfAborted();
        const current = publicRead ? undefined : await authenticate();
        if (!current && !publicRead) throw new FeedbackAdmissionError(401, 'unauthorized');
        if (current && input.spaceId && current.spaceIds && !current.spaceIds.includes(input.spaceId)) throw new FeedbackAdmissionError(403, 'space-not-admitted');
        if (method === 'observe-current' && current) {
          const grant = observationGrant(current, input.spaceId!);
          if (!grant) throw new FeedbackAdmissionError(403, 'observation-population-not-admitted');
          if (grant.generation !== initialObservationGeneration) throw new FeedbackAdmissionError(409, 'observation-authority-changed');
        }
        const headers: Record<string, string> = {};
        if (current) headers['x-feedback-actor-id'] = current.id;
        if (write) headers['x-feedback-request-id'] = input.requestId!;
        if (readGet && operation.meta.httpGet === 'bytes') {
          const material = value as {name: string; mediaType: string; bytesBase64: string};
          const filename = encodeURIComponent(material.name || 'material').replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase());
          return {status: 200, headers: {...headers, 'content-type': material.mediaType, 'content-disposition': `attachment; filename*=UTF-8''${filename}`,
            'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; sandbox"}, body: Buffer.from(material.bytesBase64, 'base64')};
        }
        const result = options.projectId === undefined ? value : method === 'discovery'
          ? discloseProject(value as FeedbackServiceDiscovery, options.projectId, current?.projectRole !== 'submit')
          : projectResult(value, options.projectId, options.server.id, true, method);
        const reply = jsonReply(200, result);
        return {...reply, headers: {...reply.headers, ...headers}};
      } catch (error) {
        return jsonReply(error instanceof FeedbackAdmissionError ? error.status : 503, {
          error: error instanceof FeedbackAdmissionError ? error.message : 'Original operation unavailable; retain request and lookup without replay',
        });
      }
    },
  };
}

function jsonSize(value: unknown): number {return new TextEncoder().encode(JSON.stringify(value)).byteLength;}

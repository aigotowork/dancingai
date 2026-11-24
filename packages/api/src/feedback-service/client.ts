import {attachmentUploadClient} from './attachment-upload-client.js';
import * as guards from './validators.js';
import {feedbackOperation} from './input.js';
import {feedbackServiceContract} from './schema.js';
import {equalIntent} from '../service/intent.js';
import {boundedJsonFetch} from '../http-transport.js';
import {resolveServiceEndpoint, serviceUrl, FEEDBACK_API_SUFFIX, type ServiceAddress} from '../service/endpoint.js';
import {SERVICE_PROTOCOL} from '../service/descriptor.js';
import {ServiceConnectionError, serviceAccessError as accessError, serviceRefusalCode as refusalCode, serviceRequestSignal, type ServiceRequestOptions} from '../service/connection.js';
import {addressedProject} from '../service/projects.js';
import {openProjectDiscovery, projectDiscoverySchema, projectRequest, projectResult, FeedbackProjectIdentityError} from './project-wire.js';
import type {FeedbackCallOptions, FeedbackClient, FeedbackServiceOptions, FeedbackServiceDiscovery} from './contract.js';
export {feedbackServiceContract, feedbackSchemas} from './schema.js';
export {projectFeedbackContract, projectDiscoverySchema, type ProjectDiscovery} from './project-wire.js';
export * from './source-position.js';
export {FEEDBACK_ATTACHMENT_MAX_BYTES, attachmentUploadMetadata as feedbackAttachmentUploadMetadataSchema} from './attachment-upload-contract.js';
export type * from './contract.js';
export {ServiceConnectionError} from '../service/connection.js';

export async function discoverFeedbackService(options: ServiceAddress & ServiceRequestOptions & {projectId?: string}): Promise<FeedbackServiceDiscovery> {
  const endpoint = resolveServiceEndpoint(options);
  const response = await boundedJsonFetch(options.fetch ?? fetch, 1048576)(new Request(serviceUrl(endpoint, FEEDBACK_API_SUFFIX + 'discovery'), {method: 'POST', body: '{}', headers: {...Object.fromEntries(new Headers(options.headers)), 'content-type':'application/json'}, credentials: options.credentials ?? 'same-origin', redirect: 'error', cache: 'no-store', signal: serviceRequestSignal(options.signal)}));
  options.signal?.throwIfAborted();
  if (!response.ok) throw accessError(options, response.status, await refusalCode(response, 'discovery-refused'));
  const value: unknown = await response.json();
  const project = projectDiscoverySchema.safeParse(value);
  if (!project.success && !guards.validateFeedbackServiceDiscovery(value)) throw accessError(options, 409, 'unsupported-service-protocol');
  const discovery = project.success ? openProjectDiscovery(project.data) : value as FeedbackServiceDiscovery;
  const addressed = addressedProject(endpoint.url), expected = options.projectId ?? addressed;
  if (expected !== undefined && (discovery.project?.id !== expected || addressed !== undefined && addressed !== expected)) throw accessError(options, 409, 'project-identity-changed');
  if (discovery.protocol !== SERVICE_PROTOCOL || discovery.endpoint !== endpoint.url) throw accessError(options, 409, 'service-endpoint-changed');
  return structuredClone(discovery);
}

export async function openFeedbackClient(options: FeedbackServiceOptions, opening?: FeedbackCallOptions): Promise<FeedbackClient> {
  const endpoint = resolveServiceEndpoint(options);
  const fixed = {...options, headers: new Headers(options.headers)};
  const openingSignal = opening?.signal && options.signal ? AbortSignal.any([opening.signal, options.signal]) : opening?.signal ?? options.signal;
  const discovery = await discoverFeedbackService({...options, ...(openingSignal ? {signal: openingSignal} : {})});
  const serverId = fixed.serverId ?? discovery.server.id;
  const projectId = discovery.project?.id;
  if (fixed.serverId !== undefined && discovery.server.id !== fixed.serverId || options.expectedActorId !== undefined && discovery.actor.id !== options.expectedActorId) throw accessError(options, 409, 'service-identity-changed');
  const call = async <T>(method: string, input?: unknown, callOptions?: FeedbackCallOptions): Promise<T> => {
    const signal = callOptions?.signal && fixed.signal ? AbortSignal.any([callOptions.signal, fixed.signal]) : callOptions?.signal ?? fixed.signal;
    const publicRead = ['feedback', 'resources', 'attachments'].includes(method) && input && !(input as any).spaceId;
    const wireInput = projectId && input !== undefined ? projectRequest(method, input, projectId, true) : input;
    const publicPath = method;
    const query = publicRead ? '?' + new URLSearchParams(Object.entries(wireInput as Record<string, string>).map(([key, value]) => [key, value])) : '';
    const response = await boundedJsonFetch(fixed.fetch ?? fetch, 20 * 1024 * 1024)(new Request(serviceUrl(endpoint, FEEDBACK_API_SUFFIX + (publicRead ? publicPath : method)) + query, {
      method: publicRead ? 'GET' : input === undefined ? 'GET' : 'POST', headers: {...Object.fromEntries(new Headers(fixed.headers)), ...(publicRead ? {} : {'x-feedback-server-id': serverId, 'x-feedback-actor-id': discovery.actor.id}), ...(input === undefined || publicRead ? {} : {'content-type': 'application/json'})},
      ...(input === undefined || publicRead ? {} : {body: JSON.stringify(wireInput)}), credentials: fixed.credentials ?? 'same-origin', redirect: 'error', cache: 'no-store', signal: serviceRequestSignal(signal),
    }));
    signal?.throwIfAborted();
    if (!response.ok) throw accessError(fixed, response.status, await refusalCode(response, 'request-refused'));
    const raw: unknown = await response.json();
    let body;
    try {body = projectId ? projectResult(raw, projectId, serverId, false, method) : raw;}
    catch (error) {if (error instanceof FeedbackProjectIdentityError) throw accessError(fixed, 409, 'project-identity-changed'); throw error;}
    if (!publicRead && response.headers.get('x-feedback-actor-id') !== discovery.actor.id) throw accessError(fixed, 409, 'actor-identity-changed');
    if (feedbackOperation(method)?.[1]['~orpc'].meta.effect === 'write' && response.headers.get('x-feedback-request-id') !== (input as any).requestId) throw new Error('Feedback response request identity changed');
    const operation = feedbackOperation(method);
    if (!operation || !operation[1]['~orpc'].outputSchema!.safeParse(body).success) throw new Error('Invalid Feedback response');
    const value = body as any, original = input as any;
    const result = method === 'request' && value.state === 'found' ? value.result : value;
    if (method === 'discovery' && (value.server.id !== serverId || value.actor.id !== discovery.actor.id || value.endpoint !== endpoint.url) || result.serverId !== undefined && result.serverId !== serverId || result.spaceId !== undefined && result.spaceId !== original?.spaceId) throw accessError(fixed, 409, 'service-identity-changed');
    if (feedbackOperation(method)?.[1]['~orpc'].meta.effect === 'write' && result.originalRequest && !equalIntent(result.originalRequest, original)) throw new Error('Feedback original intent changed');
    if (method === 'source-builds' && value.state === 'available' && (value.items.some((item: {projectId: string; buildId: string}) => item.projectId !== value.projectId || !!original.buildId && item.buildId !== original.buildId) || !!original.buildId && (value.items.length > 1 || value.nextCursor))) throw new Error('Source build identity changed');
    if (method === 'source-build-feedback-progress' && (value.projectId !== original.projectId || value.items.length !== original.buildIds.length ||
      value.items.some((item: {buildId: string}, index: number) => item.buildId !== original.buildIds[index]))) throw new Error('Source build progress identity changed');
    if (method === 'page-feedback' && value.pageUrl !== original.pageUrl) throw new Error('Page feedback identity changed');
    if (['feedback', 'attachments', 'feedback-subject', 'feedback-discussion', 'feedback-source-positions'].includes(method) && value.feedbackId !== original.feedbackId) throw accessError(fixed, 404, 'object-unavailable');
    if ((method === 'conversation' || method === 'conversation-members') && value.ok && value.value.review.address !== original.conversationId) throw new Error('Conversation identity changed');
    if (method === 'context' && (value.resourceAddress !== original.resourceAddress || value.lane !== (original.lane ?? 'summary'))) throw new Error('Context identity changed');
    if (method === 'attachments' && value.resourceId !== original.resourceId) throw new Error('Attachment identity changed');
    if (method === 'request' && result.requestId !== undefined && result.requestId !== original.requestId) throw new Error('Request lookup changed original intent');
    if (method === 'request' && result.originalRequest && (result.originalRequest.spaceId !== original.spaceId || result.originalRequest.requestId !== original.requestId)) throw new Error('Request lookup changed original intent');
    signal?.throwIfAborted();
    return body as T;
  };
  const operations = Object.fromEntries(Object.entries(feedbackServiceContract).filter(([name]) => name !== 'discover').map(([name, operation]) => {
    const method = operation['~orpc'].route.path!.split('/').at(-1)!;
    return [name, async (input: unknown = {}, callOptions?: FeedbackCallOptions) => {
      let original;
      try {original = projectId ? projectRequest(method, projectRequest(method, input, projectId, true), projectId, false) : input;}
      catch (error) {if (error instanceof FeedbackProjectIdentityError) throw accessError(fixed, 409, 'project-identity-changed'); throw error;}
      const parsed = operation['~orpc'].inputSchema!.safeParse(original);
      if (!parsed.success) throw new TypeError('Invalid Feedback request', {cause: parsed.error});
      original = parsed.data;
      if (operation['~orpc'].meta.effect !== 'write') return call(method, original, callOptions);
      const originalRequest = structuredClone(original);
      try {return await call(method, originalRequest, callOptions);} catch (error) {
        if (error instanceof ServiceConnectionError && (error.code === 'operation-not-admitted' || error.code === 'object-unavailable')) {
          const code = error.kind === 'operation-denied' ? 'operation-denied' : 'object-unavailable';
          const scope = {serverId, spaceId: (original as {spaceId: string}).spaceId, originalRequest};
          const refusal = method === 'close-source-build-feedback' ? {...scope, state: 'refused', reason: code}
            : {...scope, state: 'refused', effect: 'none', code, message: error.message};
          const parsed = operation['~orpc'].outputSchema!.safeParse(refusal);
          if (parsed.success) return parsed.data;
          const {serverId: _server, spaceId: _space, ...portable} = refusal;
          return operation['~orpc'].outputSchema!.parse(portable);
        }
        const candidate = {state: 'unknown', originalRequest};
        const plain = operation['~orpc'].outputSchema!.safeParse(candidate);
        if (plain.success) return plain.data;
        return operation['~orpc'].outputSchema!.parse({...candidate, serverId, spaceId: (original as {spaceId: string}).spaceId});
      }
    }];
  }));
  return {discovery, discover: async (input: unknown = {}, callOptions?: FeedbackCallOptions) => {
    feedbackServiceContract.discover['~orpc'].inputSchema!.parse(input);
    const value = await discoverFeedbackService({...options, ...(callOptions?.signal ? {signal: callOptions.signal} : {})});
    if (value.server.id !== serverId || value.actor.id !== discovery.actor.id || value.project?.id !== projectId) throw accessError(options, 409, 'service-identity-changed');
    return value;
  }, ...operations, ...attachmentUploadClient(endpoint, discovery, fixed)} as unknown as FeedbackClient;
}

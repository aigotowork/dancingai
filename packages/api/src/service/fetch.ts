/** Fetch adapter for the same Portable Feedback and Context HTTP projections as the Node host. */
import {createContextHttp, isContextImport} from '../context/http.js';
import {createFeedbackHttp, feedbackHttpRoute, type FeedbackHttpLimits} from '../feedback-service/http.js';
import type {FeedbackActor, FeedbackServiceSpaceConfiguration} from '../feedback-service/provider.js';
import {createServiceLayout} from './endpoint.js';
import {isPageOrigin, jsonReply, portableCors, type HttpInput, type HttpReply} from './http.js';
import {createContextUploadAccess, feedbackContextAccess, projectContextResources} from '../context/project-resources.js';

type FetchServiceOptions = {
  endpoint: string;
  server: {id: string; name: string};
  space: FeedbackServiceSpaceConfiguration;
  allowedOrigins: readonly string[];
  authenticate(request: Request): Promise<FeedbackActor | undefined>;
  limits: FeedbackHttpLimits;
  projectId?: string;
};

export function createPortableFetchService(options: FetchServiceOptions) {
  const layout = createServiceLayout(options.endpoint);
  const context = createContextHttp({resources: options.space.feedback, directory: options.space.contextDirectory ?? 'contexts',
    prefix: layout.contextPath, origin: () => layout.origin});
  const space = options.projectId ? {...options.space, projectContext: true} : options.space;
  const feedback = createFeedbackHttp({endpoint: layout.endpoint, server: options.server, spaces: [space], ...(options.projectId ? {projectId: options.projectId} : {}),
    access: {mode: 'token'}, allowedOrigins: options.allowedOrigins}, options.limits);
  return async function handle(request: Request, write: {coordinate(request: Request): Promise<Response>} | 'coordinated'): Promise<Response | undefined> {
    const url = new URL(request.url);
    const route = feedbackHttpRoute(layout.feedbackPath, url.pathname), contextRoute = url.pathname.startsWith(layout.contextPath);
    if (!route && !contextRoute) return;
    const input = fetchHttpInput(request);
    const cors = portableCors(input, layout.origin, options.allowedOrigins);
    const send = (reply: HttpReply) => fetchReply(reply, cors.headers);
    if (cors.status) {input.discard(); return send({status: cors.status});}
    const actorFor = () => options.authenticate(request);
    const actor = await actorFor();
    if (!actor) {input.discard(); return send(jsonReply(401, {error: 'unauthorized'}));}
    if (contextRoute && input.header('x-feedback-actor-id') !== undefined && input.header('x-feedback-actor-id') !== actor.id) {
      input.discard(); return send(jsonReply(409, {error: 'actor-identity-changed'}));
    }
    if (contextRoute && actor.spaceIds && !actor.spaceIds.includes(options.space.id)) {
      input.discard(); return send(jsonReply(403, {error: 'space-not-admitted'}));
    }
    if (contextRoute && request.method === 'POST' && actor.capabilities?.create === false) {
      input.discard(); return send(jsonReply(403, {error: 'operation-not-admitted'}));
    }
    const writes = Boolean((route?.attachmentUpload || route?.operation?.meta.effect === 'write') && request.method === 'POST') ||
      isContextImport(layout.contextPath, input, url);
    try {
      if (write === 'coordinated' && !writes) return send({status: 404});
      if (write !== 'coordinated' && writes) return await write.coordinate(request);
      if (contextRoute) return send(await context.handleScoped(url, input,
        options.projectId ? projectContextResources(space.feedback, feedbackContextAccess(options.projectId, actor), async () => {
        const current = await actorFor();
        return current && (!current.spaceIds || current.spaceIds.includes(space.id)) ? feedbackContextAccess(options.projectId!, current) : undefined;
      }) : space.feedback,
        createContextUploadAccess(space, options.server.id, actor, actorFor)));
      return send((await feedback.handle(url, input, actorFor, request.signal))!);
    } catch {
      return send(jsonReply(503, {error: 'Original operation unavailable; retain request and lookup without replay'}));
    }
  };
}

export function fetchHttpInput(request: Request): HttpInput {
  return {
    method: request.method,
    header: name => request.headers.get(name) ?? undefined,
    async *body() {
      const reader = request.body?.getReader();
      if (!reader) return;
      let complete = false;
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) {complete = true; break;}
          yield chunk.value;
        }
      } finally {
        if (!complete) void reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
    },
    discard() {
      if (!request.bodyUsed && !request.body?.locked) void request.body?.cancel().catch(() => undefined);
    },
  };
}

export function fetchReply(reply: HttpReply, extraHeaders?: Record<string, string>): Response {
  return new Response(reply.body ?? null, {status: reply.status, headers: {...extraHeaders, ...reply.headers}});
}

export {isPageOrigin, jsonReply, portableCors};
export * from './projects.js';
export * from './project-configuration.js';
export * from './endpoint.js';
export * from './project-cli.js';
export {BROWSER_EXTENSION_FILENAME, BROWSER_EXTENSION_SUFFIX, createServiceLocator, insertWorkbenchBootstrap, managedServiceDescriptor, managedWorkbenchBootstrap, SERVICE_PROTOCOL, type ServiceDescriptor, type WorkbenchBootstrap} from './descriptor.js';
export * from './accounts.js';
export {inspectAccountMigration, type AccountMigrationReport} from './account-migration.js';

export {createCloudflareSourceBuildRegistry, type CloudflareSourceBuildBucket} from '../feedback-service/source-builds-cloudflare.js';
export {sourcePublicationPath} from '../feedback-service/source-position.js';

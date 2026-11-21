/** Listener-free portable APIs using the supplied native credential authority. */
import type {AuthenticatedInspectionBinding} from '../inspection/server/index.js';
import type {IncomingMessage, ServerResponse} from 'node:http';
import type {HostBinding} from '../host.js';
import {createContextUploadAccess} from '../context/project-resources.js';
import {createContextBinding, type ContextHostBinding} from '../context/node.js';
import {createFeedbackServiceBinding, type FeedbackServiceHostBinding, type FeedbackServiceSpaceConfiguration} from './binding.js';
import {isServiceOrigin} from '../service/origin.js';
import {createServiceLayout, parseServiceEndpoint} from '../service/endpoint.js';

export type AuthenticatedFeedbackBindingsOptions = {
  inspection: Pick<AuthenticatedInspectionBinding, 'service'>;
  server: {id: string; name: string};
  publicOrigin: string;
  endpoint?: string;
  projectId: string;
  space: FeedbackServiceSpaceConfiguration;
  allowedOrigins: readonly string[];
  /** Explicit service-only admission. Native ticket/WS authority is never replaced. */
  serviceAccess?: {mode: 'public' | 'token'; actor: {id: string; displayName?: string}; authorize(request: IncomingMessage): Promise<boolean>};
};
export type AuthenticatedFeedbackBindings = {feedbackService: FeedbackServiceHostBinding; context: ContextHostBinding};

/** Borrows both providers, opens no listener/repository, and never closes them. Drain and dispose both bindings before closing either provider. */
export function createAuthenticatedFeedbackBindings(options: AuthenticatedFeedbackBindingsOptions): AuthenticatedFeedbackBindings {
  if (!isServiceOrigin(options.publicOrigin) || !options.projectId) throw new TypeError('Authenticated bindings require exact HTTPS or private-network HTTP origin and native project identity');
  const {inspection, space} = options, origins = new Set(options.allowedOrigins);
  const endpoint = parseServiceEndpoint(options.endpoint ?? options.publicOrigin), layout = createServiceLayout(endpoint);
  const access = options.serviceAccess;
  if (access && (!['public', 'token'].includes(access.mode) || !access.actor?.id || access.actor.id.length > 256 ||
      typeof access.authorize !== 'function')) throw new TypeError('Explicit service actor and admission required');
  const serviceActor = access ? {...access.actor, spaceIds: [space.id], capabilities: {create: true, reply: true, setStatus: true}} : undefined;
  async function authenticate(request: IncomingMessage) {
    const raw = request.headers.authorization;
    if (request.rawHeaders.filter((_, i) => i % 2 === 0 && request.rawHeaders[i]?.toLowerCase() === 'authorization').length !== 1 || !raw?.match(/^Bearer [!-~]{1,4096}$/)) throw new Error('Native project credential required');
    if (request.headers.origin !== undefined && !origins.has(request.headers.origin)) throw new Error('Origin not admitted');
    const actor = await inspection.service.authenticate(raw.slice(7));
    if (actor.projectId !== options.projectId) throw new Error('Credential project differs');
    await inspection.service.auth.check(actor, 'history:read');
    const project = await inspection.service.projects.get(actor);
    if (request.headers.origin !== undefined && !project.allowedOrigins.includes(request.headers.origin)) throw new Error('Origin not admitted to project');
    return actor;
  }
  async function portableActor(request: IncomingMessage) {
      try {
        if (access) return await access.authorize(request) ? serviceActor : undefined;
        const actor = await authenticate(request);
        let writable = true;
        try {await inspection.service.auth.check(actor, 'issue:write');} catch {writable = false;}
        return {id: actor.principalId, spaceIds: [space.id], capabilities: {create: writable, reply: writable, setStatus: writable}};
      } catch {return undefined;}
  }
  const feedbackService = createFeedbackServiceBinding({server: options.server, endpoint: endpoint.url, allowedOrigins: options.allowedOrigins,
    ...(access ? {access: {mode: access.mode}} : {}),
    inspection: {mode: 'authenticated', profile: 'durable-v1', clientPath: layout.native.clientPath, runtimePath: layout.native.runtimePath, contextPath: layout.contextPath.slice(0,-1), ticketPath: layout.native.ticketPath, spaceBindings: [{spaceId: space.id, projectId: options.projectId}]},
    spaces: [space], actor: portableActor});
  const context = createContextBinding({resources: space.feedback, endpoint: endpoint.url, directory: space.contextDirectory ?? 'contexts', allowedOrigins: options.allowedOrigins, publicOrigin: options.publicOrigin,
    async selectStorage(request) {
      const current = await portableActor(request);
      return current ? {resources: space.feedback, uploads: createContextUploadAccess(space, options.server.id, current, () => portableActor(request))} : undefined;
    },
    async authorize(request) {try {if (access) return await access.authorize(request); const actor = await authenticate(request); if (request.method === 'POST') await inspection.service.auth.check(actor, 'issue:write'); return true;} catch {return false;}}}, () => undefined);
  // Each returned handler enforces its own policy when mounted by a different host.
  return {feedbackService: portable(feedbackService), context: portable(context, request => context.authorize(request))};

  function portable<T extends HostBinding & {allowsOrigin(origin: string): boolean}>(binding: T, authorize?: (request: IncomingMessage) => Promise<boolean>): T {
    const pending = new Set<Promise<boolean>>(); let stopped = false;
    async function drain() {while (pending.size) await Promise.allSettled([...pending]); await binding.whenDrained();}
    async function track(task: Promise<boolean>) {pending.add(task); try {return await task;} finally {pending.delete(task);}}
    return {...binding, async handle(request, response) {
      const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
      if (!binding.routes.some(route => route.match === 'exact' ? pathname === route.path : pathname.startsWith(route.path))) return false;
      return track(dispatch(request, response));
    }, stopAdmission() {stopped = true; binding.stopAdmission();}, whenDrained: drain,
    ...(authorize ? {authorize: (request: IncomingMessage) => stopped ? Promise.resolve(false) : track(authorize(request))} : {}),
    async dispose() {stopped = true; binding.stopAdmission(); await drain(); await binding.dispose();}};
    async function dispatch(request: IncomingMessage, response: ServerResponse): Promise<boolean> {
      const origin = request.headers.origin;
      const headers = ['content-type', 'authorization', 'x-feedback-server-id', 'x-feedback-actor-id', 'x-feedback-upload'];
      response.setHeader('cache-control', 'no-store'); response.setHeader('x-content-type-options', 'nosniff'); response.setHeader('referrer-policy', 'no-referrer');
      if (stopped) return refuse(503);
      if (origin !== undefined && !origins.has(origin)) return refuse(403);
      if (origin) {response.setHeader('access-control-allow-origin', origin); response.setHeader('vary', 'Origin'); response.setHeader('access-control-expose-headers', 'x-feedback-request-id, x-feedback-actor-id');}
      if (request.method === 'OPTIONS') {
        if (!origin || !['GET', 'POST'].includes(String(request.headers['access-control-request-method'])) || String(request.headers['access-control-request-headers'] ?? '').split(',').some(value => value.trim() && !headers.includes(value.trim().toLowerCase()))) return refuse(403);
        response.setHeader('access-control-allow-methods', 'GET, POST'); response.setHeader('access-control-allow-headers', headers.join(', ')); response.statusCode = 204; response.end(); return true;
      }
      if (authorize && !await authorize(request)) return refuse(401);
      return binding.handle(request, response);
      function refuse(status: number) {request.resume(); response.statusCode = status; response.setHeader('content-type', 'application/json'); response.end(JSON.stringify({error: 'unauthorized'})); return true;}
    }
  }
}

import {DurableObject} from 'cloudflare:workers';
import {composeDatabaseFeedback} from '@dancingai/feedback/database';
import {createD1FeedbackStore, createR2FeedbackBytes, MAX_D1_DOCUMENT_BYTES} from '@dancingai/feedback/storage/cloudflare';
import {createPortableFetchService, createServiceLayout, createServiceLocator, fetchHttpInput, fetchReply,
  insertWorkbenchBootstrap, jsonReply, portableCors, SERVICE_PROTOCOL, openManagedProjects, projectMount, type ManagedProjectAccess,
  managedServiceDescriptor, managedWorkbenchBootstrap, SERVICE_LOCATOR_PATH, workbenchAssetPath, WORKBENCH_UI_SUFFIX, PAGE_SCRIPT_SUFFIX,
  type ServiceDescriptor} from '@dancingai/api/service/fetch';

import {createRequestIntents} from './request-intents';
const inlineRequestBytes = Math.floor(MAX_D1_DOCUMENT_BYTES / 5);
const feedbackWriteBytes = 1024 * 1024;
const maxPendingProjectWrites = 8;
const databaseScope = (serverId: string, projectId: string) => ({serverId, spaceId: projectId});
const writeQueue = (serverId: string, projectId: string) => JSON.stringify([serverId, projectId]);

type Env = {
  ASSETS: Fetcher;
  FEEDBACK_DB: Parameters<typeof createD1FeedbackStore>[0];
  FEEDBACK_BYTES: Parameters<typeof createR2FeedbackBytes>[0];
  FEEDBACK_WRITES: DurableObjectNamespace<FeedbackWrites>;
  PUBLIC_ORIGIN: string;
  BASE_PATH?: string;
  PROJECTS_CONFIG: string;
};

function configuration(env: Env) {
  const layout = createServiceLayout(env.PUBLIC_ORIGIN + (env.BASE_PATH ?? '/'));
  if (layout.origin !== env.PUBLIC_ORIGIN || (!layout.origin.startsWith('https://') &&
      !['localhost', '127.0.0.1', '[::1]'].includes(new URL(layout.origin).hostname))) throw new TypeError('Expected HTTPS or loopback HTTP');
  const {server, projects} = openManagedProjects(JSON.parse(env.PROJECTS_CONFIG), ref => Object.hasOwn(env, ref) ? env[ref as keyof Env] : undefined);
  return {layout, server, projects};
}

function portable(env: Env, server: ReturnType<typeof configuration>['server'], endpoint: string, access: ManagedProjectAccess) {
  const {id, name, allowedOrigins} = access.project;
  const space = {id, name, directory: 'feedback', contextDirectory: 'contexts'};
  const scope = databaseScope(server.id, id);
  const bytes = createR2FeedbackBytes(env.FEEDBACK_BYTES, scope);
  const feedback = composeDatabaseFeedback({documents: createD1FeedbackStore(env.FEEDBACK_DB, scope), bytes,
    workspaceRoot: '/feedback', source: JSON.stringify([server.id, space.id])});
  return createPortableFetchService({server, endpoint, projectId: id, allowedOrigins, space: {...space, feedback, requestIntents: createRequestIntents(bytes, inlineRequestBytes, feedbackWriteBytes)},
    limits: {maxWriteBodyBytes: feedbackWriteBytes},
    async authenticate(request) {
      return access.feedbackActor(request.headers.get('authorization') ?? undefined, request.headers.get('origin') ?? undefined, env.PUBLIC_ORIGIN);
    },
  });
}

export class FeedbackWrites extends DurableObject<Env> {
  #pending = 0;
  #tail = Promise.resolve();
  async write(request: Request): Promise<Response> {
    const config = configuration(this.env);
    const url = new URL(request.url), mount = projectMount(config.layout.endpoint, url.pathname);
    const access = mount && config.projects.get(mount.id);
    if (url.origin !== config.layout.origin || !mount || access?.project.status !== 'active' ||
        this.ctx.id.toString() !== this.env.FEEDBACK_WRITES.idFromName(writeQueue(config.server.id, mount.id)).toString()) return new Response(null, {status: 403});
    if (this.#pending >= maxPendingProjectWrites) {
      const input = fetchHttpInput(request);
      input.discard();
      return fetchReply(jsonReply(503, {error: 'Write queue full; check original request without replay'}),
        {...portableCors(input, config.layout.origin, access.project.allowedOrigins).headers, 'retry-after': '1'});
    }
    this.#pending++;
    const previous = this.#tail;
    let release!: () => void;
    this.#tail = new Promise(resolve => {release = resolve;});
    try {
      await previous;
      return await portable(this.env, config.server, mount.endpoint, access)(request, 'coordinated') ?? new Response(null, {status: 404});
    } finally {this.#pending--; release();}
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const {layout, projects, server} = configuration(env), url = new URL(request.url);
      if (url.origin !== layout.origin) return new Response(null, {status: 403});
      const {pathname} = url, reading = ['GET', 'HEAD'].includes(request.method);
      const mount = projectMount(layout.endpoint, pathname);
      const access = mount && projects.get(mount.id);
      const selectedLayout = mount ? createServiceLayout(mount.endpoint) : layout;
      if (mount && access?.project.status === 'active') {
        const child = selectedLayout;
        if (pathname.startsWith(child.feedbackPath) || pathname.startsWith(child.contextPath)) return (await portable(env, server, mount.endpoint, access)(request, {
          coordinate: input => env.FEEDBACK_WRITES.getByName(writeQueue(server.id, mount.id)).write(input),
        }))!;
        if (pathname === child.descriptorPath) {
          const cors = portableCors(fetchHttpInput(request), layout.origin, access.project.allowedOrigins);
          if (cors.status) return fetchReply({status: cors.status}, cors.headers);
          if (!reading) return fetchReply({status: 405}, cors.headers);
          if (!access.feedbackActor(request.headers.get('authorization') ?? undefined, request.headers.get('origin') ?? undefined, layout.origin)) return fetchReply({status: 401}, cors.headers);
          const descriptor: ServiceDescriptor = {protocol: SERVICE_PROTOCOL, server, endpoint: child.endpoint, profile: 'feedback-only', capabilities: {feedback: true, context: true, inspection: false, observeCurrent: false}};
          const reply = jsonReply(200, descriptor);
          if (request.method === 'HEAD') delete reply.body;
          return fetchReply(reply, cors.headers);
        }
      }
      if (mount && access?.project.status !== 'active' && (pathname === selectedLayout.descriptorPath ||
          pathname.startsWith(selectedLayout.feedbackPath) || pathname.startsWith(selectedLayout.contextPath))) {
        const input = fetchHttpInput(request);
        const cors = portableCors(input, layout.origin, access?.project.allowedOrigins ?? []);
        input.discard();
        return fetchReply(cors.status ? {status: cors.status} : jsonReply(404, {error: 'project-identity-changed'}), cors.headers);
      }
      if (pathname === layout.descriptorPath || pathname === SERVICE_LOCATOR_PATH) {
        const cors = portableCors(fetchHttpInput(request), layout.origin, []);
        if (cors.status) return fetchReply({status: cors.status}, cors.headers);
        if (!reading) return fetchReply({status: 405}, cors.headers);
        const reply = jsonReply(200, pathname === layout.descriptorPath ? managedServiceDescriptor(layout.endpoint, server) : createServiceLocator([]));
        if (request.method === 'HEAD') delete reply.body;
        return fetchReply(reply, cors.headers);
      }
      if (!reading) return new Response(null, {status: 404});
      if (mount && pathname === selectedLayout.browserScriptPath && access?.project.status === 'active') {
        const asset = await env.ASSETS.fetch(new Request(new URL('/' + PAGE_SCRIPT_SUFFIX, url), {method: request.method}));
        if (!asset.ok) return asset;
        return new Response(asset.body, {headers: {'content-type': 'text/javascript; charset=utf-8', 'x-content-type-options': 'nosniff'}});
      }
      if (pathname === selectedLayout.basePath || pathname === selectedLayout.uiPath.slice(0, -1)) {
        const target = selectedLayout.uiPath;
        return new Response(null, {status: 308, headers: {location: target + url.search, 'cache-control': 'no-store'}});
      }
      if (pathname === selectedLayout.uiPath) {
        const asset = await env.ASSETS.fetch(new Request(new URL('/' + WORKBENCH_UI_SUFFIX + 'index.html', url)));
        if (!asset.ok) return new Response(null, {status: 503});
        if (request.method === 'HEAD') await asset.body?.cancel();
        const bootstrap = managedWorkbenchBootstrap(layout.endpoint, selectedLayout.endpoint, server);
        return new Response(request.method === 'HEAD' ? null : insertWorkbenchBootstrap(await asset.text(), bootstrap), {
          headers: {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'},
        });
      }
      const assetPath = mount ? '/' + mount.suffix : pathname.startsWith(layout.basePath) ? '/' + pathname.slice(layout.basePath.length) : '';
      if (assetPath === '/llms.txt' || /^\/docs\/[A-Za-z0-9_./-]+\.(?:md|json)$/.test(assetPath)) {
        return env.ASSETS.fetch(new Request(new URL(assetPath, url), {method: request.method}));
      }
      const bundleAsset = workbenchAssetPath(selectedLayout, pathname);
      if (bundleAsset) {
        const asset = await env.ASSETS.fetch(new Request(new URL('/' + WORKBENCH_UI_SUFFIX + bundleAsset.slice(1), url), {method: request.method}));
        const headers = new Headers(asset.headers); headers.set('x-content-type-options', 'nosniff');
        if (asset.ok && bundleAsset.endsWith('.js')) headers.set('content-type', 'text/javascript; charset=utf-8');
        if (asset.ok && bundleAsset.endsWith('.css')) headers.set('content-type', 'text/css; charset=utf-8');
        return new Response(asset.body, {status: asset.status, headers});
      }
      return new Response(null, {status: 404});
    } catch {return fetchReply(jsonReply(503, {error: 'Feedback service unavailable'}));}
  },
} satisfies ExportedHandler<Env>;

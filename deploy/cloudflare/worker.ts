import {DurableObject} from 'cloudflare:workers';
import {composeDatabaseFeedback} from '@dancingai/feedback/database';
import {createD1FeedbackStore, createR2FeedbackBytes, MAX_D1_DOCUMENT_BYTES} from '@dancingai/feedback/storage/cloudflare';
import {createPortableFetchService, createServiceLayout, createServiceLocator, fetchHttpInput, fetchReply,
  feedbackProjectActor, insertWorkbenchBootstrap, jsonReply, managedProjectsSchema, openAccountService, openManagedProjects,
  portableCors, projectMount, SERVICE_PROTOCOL, type ManagedProjectAccess,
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
  FEEDBACK_DB: D1Database;
  FEEDBACK_BYTES: Parameters<typeof createR2FeedbackBytes>[0];
  FEEDBACK_WRITES: DurableObjectNamespace<FeedbackWrites>;
  PUBLIC_ORIGIN: string;
  BASE_PATH?: string;
  PROJECTS_CONFIG: string;
  DANCINGAI_ADMIN_PASSWORD?: string;
};

function configuration(env: Env) {
  const layout = createServiceLayout(env.PUBLIC_ORIGIN + (env.BASE_PATH ?? '/'));
  if (layout.origin !== env.PUBLIC_ORIGIN || (!layout.origin.startsWith('https://') &&
      !['localhost', '127.0.0.1', '[::1]'].includes(new URL(layout.origin).hostname))) throw new TypeError('Expected HTTPS or loopback HTTP');
  const manifest = JSON.parse(env.PROJECTS_CONFIG);
  const server = managedProjectsSchema.shape.server.parse(manifest?.server);
  const resolveSecret = (ref: string) => Object.hasOwn(env, ref) ? env[ref as keyof Env] : undefined;
  return {layout, server, async access() {
    const accounts = await openAccountService({db: d1Accounts(env.FEEDBACK_DB), endpoint: layout.endpoint,
      configuration: manifest, resolveSecret, adminPassword: env.DANCINGAI_ADMIN_PASSWORD, publication: false});
    const legacy = accounts ? undefined : openManagedProjects(manifest, resolveSecret).projects;
    return {accounts, async project(id: string, request: Request): Promise<ProjectAccess | undefined> {
      if (accounts) {
        const selection = await accounts.project(id, request);
        if (!selection) return;
        const {project, role, denied, storageId} = selection;
        return {project, storageId, denied, actor: !denied && project.status === 'active' && (role === 'manage' || role === 'submit')
          ? feedbackProjectActor(id, role) : undefined};
      }
      const access = legacy?.get(id);
      return access && {project: access.project, storageId: id, denied: false,
        actor: access.feedbackActor(request.headers.get('authorization') ?? undefined, request.headers.get('origin') ?? undefined, layout.origin)};
    }};
  }};
}

type ProjectAccess = {
  project: Pick<ManagedProjectAccess['project'], 'id' | 'name' | 'status' | 'allowedOrigins'>;
  storageId: string;
  denied: boolean;
  actor: ReturnType<ManagedProjectAccess['feedbackActor']>;
};

function d1Accounts(database: D1Database): Parameters<typeof openAccountService>[0]['db'] {
  // Calls on the binding itself always reach the D1 primary, including repeated authorization checks.
  const statement = (sql: string, args: unknown[] = []) => database.prepare(sql).bind(...args);
  return {
    async first<T>(sql: string, args?: unknown[]) {return (await statement(sql, args).first<T>()) ?? undefined;},
    async all<T>(sql: string, args?: unknown[]) {return (await statement(sql, args).all<T>()).results;},
    async batch(statements) {await database.batch(statements.map(({sql, args}) => statement(sql, args)));},
  };
}

function unavailableProject(request: Request, origin: string, legacyOrigins?: readonly string[]) {
  const input = fetchHttpInput(request);
  const cors = legacyOrigins && portableCors(input, origin, legacyOrigins);
  input.discard();
  const reply = cors?.status ? {status: cors.status} : jsonReply(404, {error: 'project-identity-changed'});
  if (request.method === 'HEAD' && 'body' in reply) delete reply.body;
  return fetchReply(reply, cors?.headers);
}

function portable(env: Env, server: ReturnType<typeof configuration>['server'], endpoint: string, {project, storageId}: ProjectAccess,
    authenticate: () => Promise<ProjectAccess['actor']>) {
  const {id, name, allowedOrigins} = project;
  const space = {id, name, directory: 'feedback', contextDirectory: 'contexts'};
  const scope = databaseScope(server.id, storageId);
  const bytes = createR2FeedbackBytes(env.FEEDBACK_BYTES, scope);
  const feedback = composeDatabaseFeedback({documents: createD1FeedbackStore(env.FEEDBACK_DB, scope), bytes,
    workspaceRoot: '/feedback', source: JSON.stringify([server.id, storageId])});
  return createPortableFetchService({server, endpoint, projectId: id, allowedOrigins, space: {...space, feedback, requestIntents: createRequestIntents(bytes, inlineRequestBytes, feedbackWriteBytes)},
    limits: {maxWriteBodyBytes: feedbackWriteBytes},
    authenticate,
  });
}

export class FeedbackWrites extends DurableObject<Env> {
  #pending = 0;
  #tail = Promise.resolve();
  async write(request: Request): Promise<Response> {
    const config = configuration(this.env);
    const url = new URL(request.url), mount = projectMount(config.layout.endpoint, url.pathname);
    if (url.origin !== config.layout.origin || !mount ||
        this.ctx.id.toString() !== this.env.FEEDBACK_WRITES.idFromName(writeQueue(config.server.id, mount.id)).toString()) return new Response(null, {status: 403});
    if (this.#pending >= maxPendingProjectWrites) {
      const registry = await config.access();
      const access = await registry.project(mount.id, request);
      if (!access || access.denied || access.project.status !== 'active') return unavailableProject(request, config.layout.origin);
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
      const registry = await config.access();
      const resolve = () => registry.project(mount.id, request);
      const access = await resolve();
      if (!access || access.denied || access.project.status !== 'active') return unavailableProject(request, config.layout.origin);
      return await portable(this.env, config.server, mount.endpoint, access, async () => (await resolve())?.actor)(request, 'coordinated') ?? new Response(null, {status: 404});
    } finally {this.#pending--; release();}
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const config = configuration(env), {layout, server} = config, url = new URL(request.url);
      if (url.origin !== layout.origin) return new Response(null, {status: 403});
      const {pathname} = url, reading = ['GET', 'HEAD'].includes(request.method);
      const mount = projectMount(layout.endpoint, pathname);
      const selectedLayout = mount ? createServiceLayout(mount.endpoint) : layout;
      const dataRoute = Boolean(mount && (pathname === selectedLayout.descriptorPath || pathname.startsWith(selectedLayout.feedbackPath) || pathname.startsWith(selectedLayout.contextPath)));
      const shellRoute = reading && (pathname === selectedLayout.basePath || pathname === selectedLayout.uiPath.slice(0, -1) || pathname === selectedLayout.uiPath);
      const browserScript = reading && mount && pathname === selectedLayout.browserScriptPath;
      const accountRoute = pathname.startsWith(layout.basePath + 'account/');
      const registry = dataRoute || shellRoute || browserScript || accountRoute || pathname === layout.descriptorPath ? await config.access() : undefined;
      if (accountRoute) return await registry?.accounts?.handle(request) ?? new Response(null, {status: 404});
      const access = mount && registry && await registry.project(mount.id, request);
      if (mount && dataRoute && registry) {
        if (!access || access.denied || access.project.status !== 'active')
          return unavailableProject(request, layout.origin, registry.accounts ? undefined : access?.project.allowedOrigins ?? []);
        if (pathname !== selectedLayout.descriptorPath) return (await portable(env, server, mount.endpoint, access,
          async () => (await registry.project(mount.id, request))?.actor)(request, {
          coordinate: input => env.FEEDBACK_WRITES.getByName(writeQueue(server.id, mount.id)).write(input),
        }))!;
        const input = fetchHttpInput(request);
        const cors = portableCors(input, layout.origin, access.project.allowedOrigins);
        input.discard();
        if (cors.status) return fetchReply({status: cors.status}, cors.headers);
        if (!reading) return fetchReply({status: 405}, cors.headers);
        if (!access.actor) return fetchReply({status: 401, headers: {'cache-control': 'no-store'}}, cors.headers);
        const descriptor: ServiceDescriptor = {protocol: SERVICE_PROTOCOL, server, endpoint: selectedLayout.endpoint, profile: 'feedback-only', capabilities: {feedback: true, context: true, inspection: false, observeCurrent: false}};
        const reply = jsonReply(200, descriptor);
        if (request.method === 'HEAD') delete reply.body;
        return fetchReply(reply, cors.headers);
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
      if (browserScript && access?.project.status === 'active' && !access.denied) {
        const asset = await env.ASSETS.fetch(new Request(new URL('/' + PAGE_SCRIPT_SUFFIX, url), {method: request.method}));
        if (!asset.ok) return asset;
        return new Response(asset.body, {headers: {'content-type': 'text/javascript; charset=utf-8', 'x-content-type-options': 'nosniff'}});
      }
      if (shellRoute && mount && registry?.accounts && (request.headers.has('authorization') || access?.actor?.projectRole !== 'manage'))
        return unavailableProject(request, layout.origin);
      if (pathname === selectedLayout.basePath || pathname === selectedLayout.uiPath.slice(0, -1)) {
        const target = selectedLayout.uiPath;
        return new Response(null, {status: 308, headers: {location: target + url.search, 'cache-control': 'no-store'}});
      }
      if (pathname === selectedLayout.uiPath) {
        const asset = await env.ASSETS.fetch(new Request(new URL('/' + WORKBENCH_UI_SUFFIX + 'index.html', url)));
        if (!asset.ok) return new Response(null, {status: 503});
        if (request.method === 'HEAD') await asset.body?.cancel();
        const bootstrap = managedWorkbenchBootstrap(layout.endpoint, selectedLayout.endpoint, server, !!registry?.accounts);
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

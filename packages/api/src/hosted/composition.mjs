/** Listener-free central composition. The host owns the listener; public portable composition owns its adapters. */
import {realpath, readdir} from 'node:fs/promises';
import {resolve, dirname, basename, isAbsolute} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {createAuthenticatedInspectionBinding} from '../inspection/server/index.js';
import {createInspectionServiceBinding, pathOf} from './binding/service.mjs';
import {createSavedRecordBinding} from './binding/saved-records.mjs';
import {createProjectContractBinding, parseServiceEndpoint, createServiceLayout, readWorkbenchAssets} from '../service/build-source.js';
import {createServiceAccess} from './access.mjs';
import {createDevelopmentLanInspection} from './lan-inspection.mjs';
import {readAgentDocumentation} from '../../assets/agent-docs/index.mjs';
import {Refusal, json} from './http.mjs';

export async function createHostedComposition(options, startup) {
  const publicOrigin = options.publicOrigin;
  const endpoint = parseServiceEndpoint(publicOrigin + (options.basePath ?? '/'));
  const layout = createServiceLayout(endpoint);
  if (options.inspection.mode !== 'hosted' || options.inspection.profile !== 'durable-v1') throw new Refusal('hosted-durable-profile-required');
  const portable = options.portable;
  if (portable && (!portable.server?.id || !portable.server?.name || !portable.space?.id || !portable.space?.name ||
      !portable.space.directory || !Array.isArray(portable.allowedOrigins))) throw new Refusal('invalid-portable-configuration');
  if (!Array.isArray(options.projects) || options.projects.length < 1 || options.projects.length > 100) throw new Refusal('invalid-projects');
  const projects = new Map(); const databasePaths = new Set();
  for (const project of options.projects) {
    if (!/^[A-Za-z0-9_-]{1,256}$/.test(project.projectId) || projects.has(project.projectId)) throw new Refusal('invalid-project');
    if (!isAbsolute(project.database) || !isAbsolute(project.workspaceRoot)) throw new Refusal('absolute-storage-required');
    const workspaceRoot = await realpath(project.workspaceRoot);
    // Empty owned target roots cannot expose developer sources, databases or host files.
    if ((await readdir(workspaceRoot)).length) throw new Refusal('empty-target-root-required');
    let database;
    try {database = await realpath(project.database);} catch (error) {
      if (error.code !== 'ENOENT') throw error;
      database = resolve(await realpath(dirname(project.database)), basename(project.database));
    }
    if (database.startsWith(workspaceRoot + '/') || databasePaths.has(database)) throw new Refusal('distinct-store-required');
    databasePaths.add(database);
    projects.set(project.projectId, {...project, workspaceRoot, database});
  }
  if (portable && !projects.has(portable.projectId)) throw new Refusal('portable-project-not-configured');
  startup('inspection-binding');
  const native = createAuthenticatedInspectionBinding({...options.inspection, basePath: layout.basePath});
  const inspection = options.developmentLan === true ? createDevelopmentLanInspection(native, {...options, basePath: layout.basePath}) : native;
  const feedbacks = new Map(), bindings = [], pending = new Set();
  let shared, assets = new Map(), accepting = false, closing;
  const matches = (path, routes) => routes.some(route => route.match === 'exact' ? path === route.path : path.startsWith(route.path));
  try {
    startup('inspection-open'); await inspection.open();
    startup('feedback-open');
    const operator = inspection.service.authenticateOperator(options.inspection.foundation.operatorSecret);
    for (const [projectId, project] of projects) {
      await inspection.service.projects.get(await inspection.service.forProject(operator, projectId));
      const bytes = options.feedbackBytes?.(projectId);
      feedbacks.set(projectId, await createFeedback({cwd: project.workspaceRoot, workspaceRoot: project.workspaceRoot, configFile: false, storage: {kind: 'sqlite', database: project.database}, maxRecords: project.maxRecords ?? 10000}, bytes ? {bytes} : undefined));
    }
    if (portable) {
      startup('portable-bindings');
      const serviceAccess = createServiceAccess(portable.access, {service: inspection.service,
        getOperator: () => inspection.service.authenticateOperator(options.inspection.foundation.operatorSecret), projectId: portable.projectId, allowedOrigins: portable.allowedOrigins});
      const access = serviceAccess ? {mode: serviceAccess.mode,
        async authenticate(request) {return await serviceAccess.authorize(request) ? serviceAccess.actor : undefined;},
        async authorize(request) {return await serviceAccess.authorize(request) ? {read: true, create: true, reply: true, setStatus: true} : undefined;},
      } : {mode: 'native', async authenticate(request) {
        try {const principal = await authenticate(request, portable.projectId, 'history:read'); return {id: principal.principalId};} catch {return undefined;}
      }, async authorize(request, principal) {
        try {
          const current = await authenticate(request, portable.projectId, 'history:read');
          if (current.principalId !== principal.id) return undefined;
          let write = true; try {await inspection.service.auth.check(current, 'issue:write');} catch {write = false;}
          // Original native project/read credentials do not imply observation population disclosure.
          return {read: true, create: write, reply: write, setStatus: write};
        } catch {return undefined;}
      }};
      shared = await createInspectionServiceBinding({mount: {publicOrigin, basePath: layout.basePath}, server: portable.server,
        feedback: {kind: 'borrowed', owner: feedbacks.get(portable.projectId), space: portable.space}, access,
        ...(portable.sourceBuilds ? {sourceBuilds: {...portable.sourceBuilds, projectId: portable.projectId}} : {}),
        inspection: {kind: 'borrowed', binding: inspection, projectId: portable.projectId, ...(options.developmentLan === true ? {connectionMode: 'local'} : {})}, allowedOrigins: portable.allowedOrigins,
        ...(options.workbench ? {workbench: {kind: 'directory', directory: options.workbench.directory}} : {}),
        maxPendingRequests: inspection.limits.maxPendingRequests, logger: options.logger});
    } else if (options.workbench) {
      startup('workbench-assets');
      if (!isAbsolute(options.workbench.directory)) throw new Refusal('absolute-storage-required');
      assets = await readWorkbenchAssets(options.workbench.directory);
      for (const path of assets.keys()) if (['/api', '/records', '/hosted-assets', '/client', '/runtime', '/health', '/devtools', '/workbench'].some(prefix => path === prefix || path.startsWith(prefix + '/'))) throw new Refusal('workbench-route-conflict');
    }
    if (!shared) for (const [path, asset] of await readAgentDocumentation()) assets.set('/' + path, asset);
    // The common binding handles its mapped project. Additional existing native
    // projects retain the original public contracts, with the same credential authority.
    const remaining = [...projects.keys()].filter(id => id !== portable?.projectId);
    if (remaining.length) {
      bindings.push(createSavedRecordBinding({endpoint: endpoint.url, inspection, projects: new Map(remaining.map(id => [id, feedbacks.get(id)])), authenticate, logger: options.logger}));
      bindings.push(createProjectContractBinding({basePath: layout.basePath, projects: remaining.map(projectId => ({projectId, feedback: feedbacks.get(projectId)})),
        async allowsOrigin(origin, projectId) {const project = await inspection.service.projects.get(await inspection.service.forProject(inspection.service.authenticateOperator(options.inspection.foundation.operatorSecret), projectId)); return origin === publicOrigin || project.allowedOrigins.includes(origin);},
        async authorize(request, projectId, effect, operation) {
          await authenticate(request, projectId, effect === 'write' ? 'issue:write' : 'history:read');
          if (operation === 'observeCurrent') throw new Refusal('observation-population-not-admitted', 403);
        }}));
    }
    accepting = true;
    return {endpoint: endpoint.url, layout, limits: inspection.limits, service: inspection.service,
      async handleRequest(request, response) {
        const path = pathOf(request);
        if (!path || !path.startsWith(layout.basePath)) return false;
        if (!accepting) {request.resume(); json(response, 503, {state: 'refused', code: 'closed'}); return true;}
        const task = dispatch(request, response, path); pending.add(task);
        try {return await task;} finally {pending.delete(task);}
      },
      handleUpgrade(request, socket, head) {
        if (!accepting || request.headers.host !== new URL(publicOrigin).host) return false;
        const path = pathOf(request); if (!path || !inspection.websocketPaths.includes(path)) return false;
        return shared ? shared.handleUpgrade(request, socket, head) : inspection.handleUpgrade(request, socket, head);
      },
      close: () => closing ??= close(),
    };
  } catch (error) {await close().catch(() => undefined); throw error;}
  async function authenticate(request, projectId, permission = 'history:read') {
    const header = request.headers.authorization;
    if (typeof header !== 'string' || !/^Bearer [!-~]{1,4096}$/.test(header) || request.rawHeaders.filter((value, index) => index % 2 === 0 && value.toLowerCase() === 'authorization').length !== 1) throw new Refusal('unauthenticated', 401);
    const context = await inspection.service.authenticate(header.slice(7));
    if (context.projectId !== projectId) throw new Refusal('forbidden', 403);
    await inspection.service.auth.check(context, permission ?? undefined);
    const project = await inspection.service.projects.get(context);
    if (request.headers.origin !== undefined && request.headers.origin !== publicOrigin && !project.allowedOrigins.includes(request.headers.origin)) throw new Refusal('origin', 403);
    return context;
  }
  async function dispatch(request, response, path) {
    if (request.headers.host !== new URL(publicOrigin).host) {request.resume(); json(response, 403, {state: 'refused', code: 'host'}); return true;}
    if (shared && path === layout.basePath && ['GET', 'HEAD'].includes(request.method)) {response.writeHead(308, {location: layout.uiPath, 'cache-control': 'no-store'}).end(); return true;}
    for (const binding of bindings) {
      // Do not let additional-project contract prefixes intercept the mapped project.
      if (path.startsWith(layout.contractsPath) && !remainingProject(path.slice(layout.contractsPath.length).split('/')[0])) continue;
      if (matches(path, binding.routes) && await binding.handle(request, response)) return true;
    }
    if (shared) return shared.handleRequest(request, response);
    const asset = assets.get(path === layout.basePath ? '/index.html' : '/' + path.slice(layout.basePath.length));
    if (asset && ['GET', 'HEAD'].includes(request.method)) {
      const navigation = asset.contentType.startsWith('text/html') && request.headers['sec-fetch-mode'] === 'navigate' && request.headers['sec-fetch-dest'] === 'document';
      if (!navigation && (request.headers.origin !== undefined && request.headers.origin !== publicOrigin || request.headers['sec-fetch-site'] === 'cross-site')) {request.resume(); json(response, 403, {state: 'refused', code: 'origin'}); return true;}
      response.writeHead(200, {'content-type': asset.contentType, 'content-length': asset.body.byteLength, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff'}).end(request.method === 'HEAD' ? undefined : asset.body); return true;
    }
    return inspection.handleRequest(request, response);
  }
  function remainingProject(id) {return projects.has(id) && id !== portable?.projectId;}
  async function close() {
    accepting = false;
    for (const binding of bindings) binding.stopAdmission();
    // Begin cancellation before waiting for reads so close reaches the real source.
    const sharedClose = shared?.close();
    await Promise.allSettled([...pending]);
    const drained = await Promise.allSettled([...(sharedClose ? [sharedClose] : []), ...bindings.map(async binding => {await binding.whenDrained(); await binding.dispose();})]);
    const released = await Promise.allSettled([inspection.close(), ...[...feedbacks.values()].map(owner => owner.close())]);
    const failed = [...drained, ...released].find(result => result.status === 'rejected');
    if (failed) throw failed.reason;
  }
}

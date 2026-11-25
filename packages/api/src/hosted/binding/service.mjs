/** @aiPurpose Compose one listener-free Feedback/Context/Workbench service with optional native Inspection. @aiUsage The caller owns the HTTP listener and invokes the complete external request URL. */
import {readFile} from 'node:fs/promises';
import {createFeedback} from '@dancingai/feedback/node';
import {bundledWorkbenchDirectory} from '../../../assets/workbench/index.mjs';
import {readAgentDocumentation} from '../../../assets/agent-docs/index.mjs';
import {isPrivateNetworkOrigin} from '@dancingai/inspection-contracts/protocol';
import {createAuthenticatedInspectionBinding, createLocalInspectionBinding} from '../../inspection/server/index.js';
import {createFeedbackServiceBinding, createContextBinding, createProjectContractBinding, readWorkbenchAssets,
  createServiceLayout, normalizeServiceBasePath, parseServiceEndpoint, isServiceOrigin,
  SERVICE_PROTOCOL, insertWorkbenchBootstrap, projectContextResources, feedbackContextAccess} from '../../service/build-source.js';
import {createSavedRecordBinding} from './saved-records.mjs';
import {createSourceFilesBinding} from '../../local-source/node.js';
import {createSourceBuildRegistry} from '../../feedback-service/source-builds.js';
import {sourcePublicationPath} from '../../feedback-service/source-position.js';
import {portableCors} from '../../service/http.js';
import {nodeHttpInput} from '../../service/node-http.js';
import {createContextUploadAccess} from '../../context/project-resources.js';

/** @aiPurpose Acquire providers and return a ready binding; startup never acquires a listener or process signal handler. */
export async function createInspectionServiceBinding(options) {
  if (!isServiceOrigin(options.mount.publicOrigin)) throw new TypeError('mount.publicOrigin must be an exact service origin');
  const origin = options.mount.publicOrigin;
  const endpoint = origin + normalizeServiceBasePath(options.mount.basePath ?? '/_inspection/');
  const parsed = parseServiceEndpoint(endpoint), layout = createServiceLayout(parsed);
  const space = options.feedback.space;
  const projectId = options.projectId;
  if (projectId !== undefined && (projectId !== space.id || options.inspection && options.inspection.projectId !== projectId)) throw new TypeError('Project identities must agree');
  if (!options.server.id || !options.server.name || !space.id || !options.access?.authenticate || !options.access.authorize) throw new TypeError('Service identity, space and host access are required');
  if (options.maxPendingRequests !== undefined && (!Number.isSafeInteger(options.maxPendingRequests) || options.maxPendingRequests < 1)) throw new TypeError('Positive pending request limit required');
  const allowedOrigins = Object.freeze([...(options.allowedOrigins ?? [])]);
  const localInspection = options.inspection?.kind === 'local';
  const ownsInspection = localInspection || options.inspection?.kind === 'owned';
  if (localInspection && (options.access.mode !== 'public' || ![origin, ...allowedOrigins].every(isPrivateNetworkOrigin)))
    throw new TypeError('Local Runtime requires an explicitly public private-network service');
  let owner, feedback;
  let inspection;
  const bindings = [];
  let accepting = false, closing;
  const pending = new Set(), upgraded = new Set();
  try {
    if (options.feedback.kind === 'owned') {owner = await createFeedback(options.feedback.input, options.feedback.bytes ? {bytes: options.feedback.bytes} : undefined); feedback = owner;}
    else feedback = options.feedback.owner;
    if (localInspection) inspection = createLocalInspectionBinding({...options.inspection.options, projectId: options.inspection.projectId, basePath: layout.basePath});
    else if (options.inspection?.kind === 'owned') inspection = createAuthenticatedInspectionBinding({...options.inspection.options, basePath: layout.basePath});
    else inspection = options.inspection?.binding;
    if (inspection) {
      if (!inspection.websocketPaths.includes(layout.native.clientPath) || !inspection.websocketPaths.includes(layout.native.runtimePath)) throw new TypeError('Borrowed native binding paths differ from the service mount');
      if (ownsInspection) await inspection.open();
    }
    const actor = async (request) => {
      const principal = await options.access.authenticate(request);
      if (!principal) return undefined;
      const grant = await options.access.authorize(request, principal, space.id);
      if (!grant?.read) return undefined;
      return {...(grant.observation ? {observationGrants: {[space.id]: grant.observation}} : {}), id: principal.id, ...(principal.displayName ? {displayName: principal.displayName} : {}), ...(principal.projectRole ? {projectRole: principal.projectRole} : {}), spaceIds: [space.id], capabilities: {create: grant.create, reply: grant.reply, setStatus: grant.setStatus, observeCurrent: grant.observeCurrent !== false && grant.read}};
    };
    // Only an explicit local host policy may disclose selected read values to this exact Feedback target.
    const feedbackExport = localInspection && options.inspection.feedbackExport;
    if (feedbackExport && (!Array.isArray(feedbackExport.fields) || !feedbackExport.fields.length ||
      feedbackExport.fields.length > 3 || new Set(feedbackExport.fields).size !== feedbackExport.fields.length ||
      feedbackExport.fields.some(field => !['identity', 'state', 'source'].includes(field)))) throw new TypeError('Invalid Native Feedback export fields');
    const publicInspection = inspection && options.discloseInspection !== false;
    const sourceBuilds = options.sourceBuilds && await createSourceBuildRegistry(options.sourceBuilds);
    if (sourceBuilds) bindings.push({routes: [{path: layout.basePath + sourcePublicationPath, match: 'exact'}], handle: sourceBuilds.handle,
      stopAdmission() {}, async whenDrained() {}, async dispose() {}});
    const scoped = {...space, feedback};
    const portable = createFeedbackServiceBinding({endpoint: parsed.url, server: options.server, allowedOrigins, actor, projectId, spaces: [{...scoped, get name() {return space.name;}, ...(options.managed ? {projectContext: true} : {}), ...(sourceBuilds ? {resolveSourcePositions: sourceBuilds.resolve, readSourceBuilds: sourceBuilds.readBuilds} : {})}], access: {mode: options.access.mode},
      ...(publicInspection ? {inspection: localInspection || options.inspection.connectionMode === 'local' ? {mode: 'local', clientPath: layout.native.clientPath, contextPath: layout.contextPath.slice(0, -1),
        ...(feedbackExport ? {feedbackExport: {projectId: options.inspection.projectId, spaceId: space.id, fields: [...feedbackExport.fields]}} : {})} : {mode: 'authenticated', profile: 'durable-v1', clientPath: layout.native.clientPath, runtimePath: layout.native.runtimePath, contextPath: layout.contextPath.slice(0, -1), ticketPath: layout.native.ticketPath, spaceBindings: [{spaceId: space.id, projectId: options.inspection.projectId}]}} : {})});
    const protectedBindings = new Set([portable]);
    bindings.push(portable);
    // The managed bearer host handles wildcard CORS before calling the Context binding.
    const context = createContextBinding({endpoint: parsed.url, publicOrigin: origin, resources: feedback, directory: space.contextDirectory ?? 'contexts',
      allowedOrigins: options.managed ? allowedOrigins.filter(value => value !== '*') : allowedOrigins,
      async selectStorage(request) {
        const current = await actor(request), expected = request.headers['x-feedback-actor-id'];
        if (!current || expected !== undefined && expected !== current.id) return undefined;
        const resources = options.managed ? projectContextResources(feedback, feedbackContextAccess(projectId, current), async () => {
          const latest = await actor(request);
          return latest && feedbackContextAccess(projectId, latest);
        }) : feedback;
        return {resources, uploads: createContextUploadAccess(scoped, options.server.id, current, () => actor(request))};
      },
      async authorize(request) {const principal = await options.access.authenticate(request); if (!principal) return false; const grant = await options.access.authorize(request, principal, space.id); return Boolean(grant && (request.method === 'POST' ? grant.create : grant.read));}}, () => origin);
    bindings.push(context);
    protectedBindings.add(context);
    if (inspection && !localInspection) {
      const native = inspection;
      const authenticateNative = async (request, projectId, permission) => {
        if (options.currentProject && (await options.currentProject(request))?.status !== 'active') throw Object.assign(new Error('not-found'), {status: 404});
        const bearer = request.headers.authorization;
        if (typeof bearer !== 'string' || !/^Bearer [!-~]{1,4096}$/.test(bearer) || request.rawHeaders.filter((value, index) => index % 2 === 0 && value.toLowerCase() === 'authorization').length !== 1) throw Object.assign(new Error('unauthenticated'), {status: 401});
        const principal = await native.service.authenticate(bearer.slice(7));
        if (principal.projectId !== projectId) throw Object.assign(new Error('forbidden'), {status: 403});
        await native.service.auth.check(principal, permission ?? undefined);
        const selectedProject = await native.service.projects.get(principal);
        const suppliedOrigin = request.headers.origin;
        if (suppliedOrigin !== undefined && suppliedOrigin !== origin && !selectedProject.allowedOrigins.includes(suppliedOrigin)) throw Object.assign(new Error('forbidden'), {status: 403});
        return principal;
      };
      const project = createProjectContractBinding({basePath: layout.basePath, ...(options.managed ? {projectId} : {}), projects: [{projectId: options.inspection.projectId, feedback, ...(space.contextDirectory ? {contextDirectory: space.contextDirectory} : {})}],
        async allowsOrigin(value) {return value === origin || allowedOrigins.includes(value);},
        ...(options.managed ? {async contextResources(request, selected, effect) {
          const authenticate = async () => {
            const principal = await authenticateNative(request, selected, effect === 'write' ? 'issue:write' : 'history:read');
            return {projectId: selected, subject: {id: principal.principalId}, permissions: {read: 'project', import: effect === 'write'}};
          };
          return projectContextResources(feedback, await authenticate(), authenticate);
        }} : {}),
        async contextUploads(request, selected) {
          const actor = async () => {
            const principal = await authenticateNative(request, selected, 'history:read');
            return {id: principal.principalId, spaceIds: [space.id], projectRole: 'manage'};
          };
          return createContextUploadAccess(scoped, options.server.id, await actor(), actor);
        },
        async authorize(request, projectId, effect, operation) {
          await authenticateNative(request, projectId, effect === 'write' ? 'issue:write' : 'history:read');
          // Native Project RPC has no complete-population/generation mapping.
          // Only the explicitly admitted portable observation entry is enabled.
          if (operation === 'observeCurrent') throw Object.assign(new Error('observation-population-not-admitted'), {status: 403});
        }});
      bindings.push(createSavedRecordBinding({endpoint: parsed.url, inspection: native, projects: new Map([[options.inspection.projectId, feedback]]), authenticate: authenticateNative, logger: options.logger}));
      bindings.push(project); protectedBindings.add(project);
    }
    if (inspection) {
      const native = inspection;
      bindings.push({routes: native.httpRoutes, async handle(request, response) {
        // The native handler reports dispatch synchronously. Keep this host slot
        // until its response finishes, including native async authentication.
        let finish; const completed = new Promise(resolve => {finish = resolve;});
        response.once('finish', finish); response.once('close', finish);
        try {const handled = native.handleRequest(request, response); if (handled) await completed; return handled;}
        finally {response.removeListener('finish', finish); response.removeListener('close', finish);}
      }, stopAdmission() {}, whenDrained: async () => {}, dispose: async () => {}});
    }
    if (options.sourceFiles) {
      if (!localInspection || options.access.mode !== 'public') throw new TypeError('Project Source requires the private local development profile');
      bindings.push(createSourceFilesBinding({
        ...options.sourceFiles,
        prefix: `${layout.basePath}api/workbench/source-files`,
        origin: () => origin,
        async authorize(request) {const principal = await options.access.authenticate(request); return Boolean(principal && (await options.access.authorize(request, principal, space.id))?.read);},
      }));
    }
    const assets = await loadAssets(options.workbench);
    const descriptor = {protocol: SERVICE_PROTOCOL, endpoint: parsed.url, server: options.server, profile: publicInspection ? 'inspection' : 'feedback-only', capabilities: {feedback: true, context: true, inspection: Boolean(publicInspection), observeCurrent: !options.managed}};
    const bootstrap = {protocol: SERVICE_PROTOCOL, endpoint: parsed.url, uiBase: layout.uiPath, server: options.server, profile: descriptor.profile, access: {mode: options.access.mode}};
    const documentation = await readAgentDocumentation();
    const staticBinding = createStaticBinding(layout, assets, bootstrap, descriptor, documentation);
    bindings.push(staticBinding);
    const claims = [{path: layout.basePath, match: 'prefix'}];
    const websocketPaths = inspection ? [...inspection.websocketPaths] : [];
    accepting = true;
    return {endpoint: parsed.url, layout, descriptor, bootstrap, httpRoutes: claims, websocketPaths,
      async handleRequest(request, response) {
        const pathname = pathOf(request);
        if (!pathname || !pathname.startsWith(layout.basePath)) return false;
        if (pending.size >= (options.maxPendingRequests ?? 100)) {request.resume(); response.writeHead(503).end(); return true;}
        const task = dispatch(request, response); pending.add(task); try {return await task;} finally {pending.delete(task);}
      },
      handleUpgrade(request, socket, head) {
        if (!inspection || !accepting || request.headers.host !== new URL(origin).host) return false;
        const pathname = pathOf(request);
        if (!pathname || !pathname.startsWith(layout.basePath)) return false;
        if (!inspection.websocketPaths.includes(pathname)) return false;
        if (localInspection) {
          const single = name => request.rawHeaders.filter((_, index) => index % 2 === 0 && request.rawHeaders[index].toLowerCase() === name).length === 1;
          if (!single('host') || !single('origin') || ![origin, ...allowedOrigins].includes(request.headers.origin) ||
              request.headers.authorization !== undefined || request.headers['sec-websocket-protocol'] !== undefined || request.url?.includes('?')) {
            socket.destroy(); return true;
          }
        }
        const handled = inspection.handleUpgrade(request, socket, head);
        if (handled) {upgraded.add(socket); socket.once('close', () => upgraded.delete(socket));}
        return handled;
      },
      close: () => closing ??= closeAll(),
    };
    async function dispatch(request, response) {
      const pathname = pathOf(request);
      if (!pathname || !pathname.startsWith(layout.basePath)) return false;
      if (!accepting) {request.resume(); response.writeHead(503).end(); return true;}
      if (request.headers.host !== new URL(origin).host) {request.resume(); response.writeHead(403).end(); return true;}
      if (inspection && pathname === layout.native.ticketPath) {
        const supplied = request.headers.origin;
        const ticketOrigins = options.currentProject ? (await options.currentProject(request))?.allowedOrigins ?? [] : allowedOrigins;
        if (supplied !== undefined && supplied !== origin && !ticketOrigins.includes(supplied)) {request.resume(); response.writeHead(403).end(); return true;}
        if (supplied) {response.setHeader('access-control-allow-origin', supplied); response.setHeader('vary', 'Origin');}
        if (request.method === 'OPTIONS') {
          if (!supplied || request.headers['access-control-request-method'] !== 'POST' || String(request.headers['access-control-request-headers'] ?? '').split(',').some(header => header.trim() && !['authorization', 'content-type'].includes(header.trim().toLowerCase()))) {request.resume(); response.writeHead(403).end(); return true;}
          response.writeHead(204, {'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'authorization, content-type'}).end(); return true;
        }
      }
      for (const binding of bindings) if (binding !== staticBinding && binding.routes.some(route => route.match === 'exact' ? pathname === route.path : pathname.startsWith(route.path))) {
        if (protectedBindings.has(binding) && !(options.externalPortableCors && (binding === portable || binding === context))) {
          const cors = portableCors(nodeHttpInput(request), origin, allowedOrigins, options.allowCredentials);
          for (const [name, value] of Object.entries(cors.headers)) response.setHeader(name, value);
          if (cors.status) {request.resume(); response.writeHead(cors.status).end(); return true;}
        }
        if (binding === context && request.method !== 'OPTIONS') {
          const current = await actor(request), expected = request.headers['x-feedback-actor-id'];
          const refusal = !current ? [401, 'unauthorized'] : expected !== undefined && expected !== current.id ? [409, 'actor-identity-changed']
            : request.method === 'POST' && !current.capabilities.create ? [403, 'operation-not-admitted'] : undefined;
          if (refusal) {request.resume(); response.writeHead(refusal[0], {'content-type': 'application/json'}).end(JSON.stringify({error: refusal[1]})); return true;}
        }
        return await binding.handle(request, response);
      }
      if (!options.managed && pathname === layout.descriptorPath && request.headers.origin) {
        const supplied = request.headers.origin;
        if (supplied !== origin && !allowedOrigins.includes(supplied)) {request.resume(); response.writeHead(403).end(); return true;}
        response.setHeader('access-control-allow-origin', supplied); response.setHeader('vary', 'Origin');
        if (options.allowCredentials) response.setHeader('access-control-allow-credentials', 'true');
      }
      if (staticBinding.routes.some(route => route.match === 'exact' ? pathname === route.path : pathname.startsWith(route.path))) return await staticBinding.handle(request, response);
      request.resume(); response.writeHead(404).end(); return true;
    }
    async function closeAll() {
      accepting = false;
      for (const socket of upgraded) socket.destroy();
      // Outer admission is closed. Interrupt long polling, but let accepted reads and writes finish their authority checks.
      portable.interruptObservations();
      await Promise.allSettled([...pending]);
      for (const binding of bindings) binding.stopAdmission();
      const drained = await Promise.allSettled(bindings.map(async binding => {await binding.whenDrained(); await binding.dispose();}));
      const released = await Promise.allSettled([
        ...(ownsInspection && inspection ? [inspection.close()] : []),
        ...(owner ? [owner.close()] : []),
      ]);
      const failed = [...drained, ...released].find(result => result.status === 'rejected');
      if (failed?.status === 'rejected') throw failed.reason;
    }
  } catch (error) {
    for (const binding of bindings) binding.stopAdmission();
    await Promise.allSettled(bindings.map(binding => binding.dispose()));
    if (inspection && ownsInspection) await inspection.close().catch(() => undefined);
    if (owner) await owner.close().catch(() => undefined);
    throw error;
  }
}

export function pathOf(request) {
  const raw = request.url;
  if (!raw?.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || raw.includes('#')) return undefined;
  try {const path = raw.split('?')[0]; return path === new URL(raw, 'http://service.local').pathname ? path : undefined;} catch {return undefined;}
}
async function loadAssets(workbench) {
  if (workbench === false) return new Map();
  if (!workbench || workbench.kind === 'bundled') return readWorkbenchAssets(bundledWorkbenchDirectory());
  if (workbench.kind === 'assets') return workbench.assets;
  return readWorkbenchAssets(workbench.directory);
}
function createStaticBinding(layout, assets, bootstrap, descriptor, documentation) {
  const byPath = new Map([...documentation].map(([path, asset]) => [layout.basePath + path, asset]));
  const browserPath = layout.browserScriptPath;
  let browserAsset;
  const readBrowser = () => browserAsset ??= readFile(new URL('../../../assets/browser/dancingai.js', import.meta.url));
  const index = assets.get('/index.html');
  if (index) {
    const body = insertWorkbenchBootstrap(Buffer.from(index.body).toString('utf8'), bootstrap);
    byPath.set(layout.uiPath, {contentType: index.contentType, body: Buffer.from(body)});
  }
  for (const [path, asset] of assets) if (path !== '/index.html') byPath.set(layout.uiPath + path.slice(1), asset);
  return {routes: [{path: layout.basePath + 'llms.txt', match: 'exact'}, {path: layout.basePath + 'docs/', match: 'prefix'}, {path: layout.descriptorPath, match: 'exact'}, {path: layout.uiPath.slice(0, -1), match: 'exact'}, {path: layout.uiPath, match: 'prefix'}, {path: browserPath, match: 'exact'}],
    async handle(request, response) {
      const path = pathOf(request);
      if (!['GET', 'HEAD'].includes(request.method ?? '')) {request.resume(); response.writeHead(405).end(); return true;}
      if (path === browserPath) {
        try {const body = await readBrowser(); response.writeHead(200, {'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'}).end(request.method === 'HEAD' ? undefined : body);}
        catch (error) {browserAsset = undefined; if (error.code !== 'ENOENT') throw error; response.writeHead(404).end();}
        return true;
      }
      if (path === layout.descriptorPath) {
        response.writeHead(200, {'content-type': 'application/json', 'cache-control': 'no-store'}).end(request.method === 'HEAD' ? undefined : JSON.stringify(descriptor)); return true;
      }
      if (index && path === layout.uiPath.slice(0, -1)) {
        response.writeHead(308, {location: layout.uiPath + new URL(request.url, layout.origin).search, 'cache-control': 'no-store'}).end(); return true;
      }
      const asset = byPath.get(path ?? '');
      if (!asset) {request.resume(); response.writeHead(404).end(); return true;}
      response.writeHead(200, {'content-type': asset.contentType, 'content-length': asset.body.byteLength, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'}).end(request.method === 'HEAD' ? undefined : asset.body); return true;
    }, stopAdmission() {}, async whenDrained() {}, async dispose() {}};
}

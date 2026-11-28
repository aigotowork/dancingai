import {createHash} from 'node:crypto';
import {lstat, mkdir, readFile, realpath, stat} from 'node:fs/promises';
import {join, isAbsolute} from 'node:path';
import {createInspectionPaths} from '@dancingai/inspection-contracts/protocol';
import {bundledWorkbenchDirectory} from '../../assets/workbench/index.mjs';
import {createAuthenticatedInspectionBinding, createServerServiceFoundation} from '../inspection/server/index.js';
import {createInspectionServiceBinding, pathOf} from './binding/service.mjs';
import {createServiceLayout, readWorkbenchAssets, insertWorkbenchBootstrap, openManagedProjects,
  projectEndpoint, projectMount, createServiceLocator, managedServiceDescriptor, managedWorkbenchBootstrap, SERVICE_LOCATOR_PATH, workbenchAssetPath} from '../service/build-source.js';
import {feedbackProjectActor, managedProjectsSchema} from '../service/project-configuration.js';
import {projectIdPattern, SUBMIT_SESSION_SUFFIX, REVOKE_SUBMIT_SESSION_SUFFIX} from '../service/projects.js';
import {allowsProjectToolDownload, projectTool, projectToolHeaders, projectToolNotModified} from '../service/project-cli.js';
import {sourcePublicationPath} from '../feedback-service/source-position.js';
import {json} from './http.mjs';
import {portableCors} from '../service/http.js';
import {nodeHttpInput} from '../service/node-http.js';
import {openSqliteAccounts} from './account-sqlite.mjs';
import {accountRequest, sendAccountResponse} from './account-http.mjs';

const managedListenerLimits = Object.freeze({maxPendingRequests: 100, maxConnections: 100, requestTimeoutMs: 10_000});
const feedbackRole = role => role === 'submit' || role === 'manage';
const nativeHttpRoutes = createInspectionPaths().httpRoutes;
const singleAuthorization = request => request.headersDistinct.authorization?.length === 1;
const notFound = (request, response) => refuse(request, response, 404, 'project-identity-changed');
function refuse(request, response, status, error) {request.resume(); json(response, status, {error}); return true;}
function admitCors(request, response, origin, origins) {
  const cors = portableCors(nodeHttpInput(request), origin, origins);
  for (const [key, value] of Object.entries(cors.headers)) response.setHeader(key, value);
  if (!cors.status) return true;
  request.resume(); response.writeHead(cors.status).end(); return false;
}
async function ownDirectory(parent, segment) {
  const directory = join(parent, segment);
  await mkdir(directory, {mode: 0o700}).catch(error => {if (error.code !== 'EEXIST') throw error;});
  if (directory !== await realpath(directory) || !(await stat(directory)).isDirectory()) throw new TypeError('Project storage directory must be owned by this project');
  return directory;
}

export async function createManagedComposition(options, startup) {
  const {publicOrigin, managed} = options;
  if (options.portable || options.developmentLan || options.projects?.length || !isAbsolute(managed.dataDirectory)) throw new TypeError('Managed projects require their own data directory and configuration');
  const layout = createServiceLayout(publicOrigin + (options.basePath ?? '/'));
  const host = new URL(publicOrigin).host;
  const inspection = options.inspection && createServerServiceFoundation(options.inspection.foundation);
  const mounts = new Map(), requests = new Set(), requestMetadata = new WeakMap();
  const nativeSockets = new Map(), nativeGeneration = new Map();
  const disconnectNative = id => {
    nativeGeneration.set(id, (nativeGeneration.get(id) ?? 0) + 1);
    for (const socket of nativeSockets.get(id) ?? []) socket.destroy();
  };
  let closing, accounts;
  const close = () => closing ??= (async () => {
    const results = await Promise.allSettled([...mounts.values()].map(async pending => (await pending).close()));
    await Promise.allSettled([...requests]);
    try {if (inspection) await inspection.dispose();}
    finally {accounts?.close();}
    const failed = results.find(result => result.status === 'rejected');
    if (failed) throw failed.reason;
  })();
  const track = async start => {
    if (closing) return false;
    const pending = start(); requests.add(pending);
    try {return await pending;} finally {requests.delete(pending);}
  };
  const metadata = request => {
    if (!requestMetadata.has(request)) requestMetadata.set(request, accountRequest(request, publicOrigin));
    return requestMetadata.get(request);
  };
  try {
    const root = await realpath(managed.dataDirectory);
    startup('managed-accounts');
    accounts = await openSqliteAccounts(root, {endpoint: layout.endpoint, configuration: managed.configuration,
      resolveSecret: managed.resolveSecret, adminPassword: managed.adminPassword, projectTokenKey: managed.projectTokenKey, onProjectDisabled: disconnectNative});
    const registry = accounts ? undefined : openManagedProjects(managed.configuration, managed.resolveSecret);
    const server = registry?.server ?? managedProjectsSchema.shape.server.parse(managed.configuration.server);
    if (inspection) await inspection.open();
    const assets = await readWorkbenchAssets(options.workbench?.directory ?? bundledWorkbenchDirectory());
    const index = assets.get('/index.html');
    if (!index) throw new Error('Managed Workbench assets are missing');
    const projectsDirectory = await ownDirectory(root, 'projects');
    const toolAssets = new Map();
    async function readTool(tool) {
      if (!toolAssets.has(tool.asset)) {
        toolAssets.set(tool.asset, readFile(new URL('../../assets/' + tool.asset, import.meta.url))
          .then(body => ({body, etag: '"' + createHash('sha256').update(body).digest('hex') + '"'}))
          .catch(error => {toolAssets.delete(tool.asset); if (error.code !== 'ENOENT') throw error;}));
      }
      return toolAssets.get(tool.asset);
    }
    const accessFor = (id, request) => accounts.service.project(id, metadata(request));
    async function authenticate(id, request) {
      if (accounts) {
        const access = await accessFor(id, request);
        if (access?.project.status === 'active' && !access.denied && feedbackRole(access.role)) return feedbackProjectActor(id, access.role);
      } else if (singleAuthorization(request)) {
        return registry.projects.get(id)?.feedbackActor(request.headers.authorization, request.headers.origin, publicOrigin);
      }
    }
    async function openProject(project, storageId) {
      startup('managed-project');
      let displayName = project.name;
      if (typeof storageId !== 'string' || !projectIdPattern.test(storageId)) throw new TypeError('Invalid project storage ID');
      const directory = await ownDirectory(projectsDirectory, storageId);
      const database = join(directory, 'feedback.sqlite');
      const file = await lstat(database).catch(error => {if (error.code !== 'ENOENT') throw error;});
      if (file && (!file.isFile() || file.nlink !== 1)) throw new TypeError('Feedback database must be project-owned');
      const workspaceRoot = await ownDirectory(directory, 'workspace');
      const basePath = createServiceLayout(projectEndpoint(layout.endpoint, project.id)).basePath;
      const sourceBuilds = {projectId: project.id, directory: await ownDirectory(directory, 'source-builds'),
        async authorize(request) {
          const role = accounts ? (await accessFor(project.id, request))?.role :
            registry.projects.get(project.id)?.publicationRole(request.headers.authorization, publicOrigin);
          return role === 'manage' || role === 'publish';
        }};
      let transport, native, discloseInspection = false;
      try {
        if (project.inspection && inspection) {
          const operator = inspection.authenticateOperator(options.inspection.foundation.operatorSecret);
          try {discloseInspection = (await inspection.projects.get(await inspection.forProject(operator, project.id))).status === 'active';}
          catch (error) {if (error.code !== 'not-found') throw error;}
          // Native tickets and credentials remain independent of account sessions and project tokens.
          transport = createAuthenticatedInspectionBinding({...options.inspection, basePath}, {service: inspection, projectId: project.id});
          await transport.open();
          native = {kind: 'borrowed', binding: transport, projectId: project.id};
        }
        const binding = await createInspectionServiceBinding({mount: {publicOrigin, basePath}, server, projectId: project.id, managed: true,
          feedback: {kind: 'owned', input: {cwd: workspaceRoot, workspaceRoot, configFile: false, storage: {kind: 'sqlite', database}}, space: {id: project.id, get name() {return displayName;}, directory: 'feedback', contextDirectory: 'contexts'},
            ...(options.feedbackBytes ? {bytes: options.feedbackBytes(storageId)} : {})},
          allowedOrigins: project.allowedOrigins, workbench: false, inspection: native, discloseInspection, logger: options.logger,
          sourceBuilds, ...(accounts ? {
            externalPortableCors: true,
            async currentProject(request) {return (await accessFor(project.id, request))?.project;},
          } : {}),
          access: {mode: 'token', async authenticate(request) {return authenticate(project.id, request);}, async authorize(request, principal, requested) {
            const actor = requested === project.id && await authenticate(project.id, request);
            return actor?.id === principal.id ? {read: true, create: true, reply: actor.capabilities.reply, setStatus: actor.capabilities.setStatus, observeCurrent: false} : undefined;
          }},
        });
        return {binding, rename(name) {displayName = name;}, async close() {
          const result = await Promise.allSettled([binding.close(), ...(transport ? [transport.close()] : [])]);
          const failure = result.find(item => item.status === 'rejected');
          if (failure) throw failure.reason;
        }};
      } catch (error) {await transport?.close().catch(() => undefined); throw error;}
    }
    function mount(project, access) {
      let pending = mounts.get(project.id);
      if (!pending && !closing) {
        pending = openProject(project, accounts ? access?.storageId : project.id);
        mounts.set(project.id, pending);
        void pending.catch(() => {mounts.delete(project.id);});
      }
      return pending;
    }
    if (registry) for (const {project} of registry.projects.values()) if (project.status === 'active') await mount(project);
    function shell(request, response, endpoint) {
      const bootstrap = managedWorkbenchBootstrap(layout.endpoint, endpoint, server, Boolean(accounts));
      const html = insertWorkbenchBootstrap(index.body.toString('utf8'), bootstrap);
      response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer'}).end(request.method === 'HEAD' ? undefined : html);
      return true;
    }
    const redirect = (response, path) => {response.writeHead(308, {location: path, 'cache-control': 'no-store'}).end(); return true;};
    return {endpoint: layout.endpoint, layout, service: inspection, projectCount: registry?.projects.size ?? 0, limits: managedListenerLimits,
      handleRequest(request, response) {return track(async () => {
        const path = pathOf(request);
        if (!path || request.headers.host !== host) return false;
        const reading = request.method === 'GET' || request.method === 'HEAD';
        if (reading) {
          if (path === layout.basePath || path === layout.uiPath.slice(0, -1)) return redirect(response, layout.uiPath);
          if (path === layout.uiPath) return shell(request, response, layout.endpoint);
          if (path === layout.native.healthPath) {json(response, 200, {ok: true}); return true;}
          if (path === layout.descriptorPath) {json(response, 200, managedServiceDescriptor(layout.endpoint, server)); return true;}
          if (path === SERVICE_LOCATOR_PATH) {json(response, 200, createServiceLocator([])); return true;}
        }
        if (accounts && path.startsWith(layout.basePath + 'account/')) {
          const reply = await accounts.service.handle(accountRequest(request, publicOrigin, true));
          request.resume();
          return reply ? sendAccountResponse(request, response, reply) : false;
        }
        const selection = projectMount(layout.endpoint, path);
        if (selection && [SUBMIT_SESSION_SUFFIX, REVOKE_SUBMIT_SESSION_SUFFIX].includes(selection.suffix)) {
          request.resume();
          return sendAccountResponse(request, response, await accounts?.service.submitSession(selection.id, metadata(request), selection.suffix === REVOKE_SUBMIT_SESSION_SUFFIX) ?? new Response(null, {status:404}));
        }
        const tool = projectTool(selection?.suffix);
        if (tool) {
          request.resume();
          const refuseDownload = (status, headers) => {response.writeHead(status, {'cache-control': 'no-store', ...headers}).end(); return true;};
          if (!reading) return refuseDownload(405, {allow: 'GET, HEAD'});
          if (!allowsProjectToolDownload(publicOrigin, request.headers.origin, request.headers['sec-fetch-site'])) return refuseDownload(403);
          const active = accounts ? await accounts.service.isProjectActive(selection.id) : registry.projects.get(selection.id)?.project.status === 'active';
          if (!active) return refuseDownload(404);
          const asset = await readTool(tool);
          if (!asset) return refuseDownload(503);
          const {body, etag} = asset;
          const headers = projectToolHeaders(tool, etag);
          if (projectToolNotModified(request.headers['if-none-match'], etag)) response.writeHead(304, headers).end();
          else response.writeHead(200, {...headers, 'content-length': body.byteLength}).end(request.method === 'GET' ? body : undefined);
          return true;
        }
        const selectedLayout = selection ? createServiceLayout(selection.endpoint) : layout;
        const assetName = workbenchAssetPath(selectedLayout, path);
        const asset = assetName && assets.get(assetName);
        if (asset && reading) {
          response.writeHead(200, {'content-type': asset.contentType, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff'}).end(request.method === 'HEAD' ? undefined : asset.body);
          return true;
        }
        if (!selection) return false;
        const legacy = registry?.projects.get(selection.id);
        const access = accounts && await accessFor(selection.id, request);
        const project = access?.project ?? legacy?.project;
        if (reading && [selectedLayout.basePath, selectedLayout.uiPath.slice(0, -1), selectedLayout.uiPath].includes(path)) {
          if (accounts && (project?.status !== 'active' || request.headers.authorization !== undefined || access?.role !== 'manage')) return notFound(request, response);
          return path === selectedLayout.uiPath ? shell(request, response, selection.endpoint) : redirect(response, selectedLayout.uiPath);
        }
        const descriptor = path === selectedLayout.descriptorPath;
        const portable = descriptor || path.startsWith(selectedLayout.feedbackPath) || path.startsWith(selectedLayout.contextPath);
        const publication = selection.suffix === sourcePublicationPath;
        if (portable || (publication && accounts)) {
          if (project?.status !== 'active' || access?.denied) return notFound(request, response);
          if (accounts && portable) response.setHeader('cache-control', 'no-store');
          if (((accounts && portable) || descriptor) && !admitCors(request, response, publicOrigin, project.allowedOrigins)) return true;
          if ((accounts && portable && !feedbackRole(access?.role)) || (!accounts && descriptor && !await authenticate(selection.id, request)))
            return refuse(request, response, 401, 'unauthorized');
        }
        if (project?.status !== 'active') return false;
        if (accounts && !portable && !publication) {
          const documentation = selection.suffix === 'dancingai.js' || selection.suffix === 'llms.txt' || selection.suffix.startsWith('docs/');
          const nativeRoute = project.inspection && inspection && (Object.hasOwn(nativeHttpRoutes, '/' + selection.suffix) ||
            /^(?:health$|devtools(?:\/|$)|records\/|hosted-assets\/|api\/(?:feedback\/|records\/|contracts\/))/.test(selection.suffix));
          // A login cookie sent on a same-site script tag does not authorize data, nor block the public asset.
          const publicScript = reading && path === selectedLayout.browserScriptPath;
          if (!publicScript && !nativeRoute && (!documentation || access?.denied)) return false;
        }
        const mounted = await mount(project, access);
        if (!mounted) return false;
        if (accounts && (descriptor || (!portable && !publication))) {
          const current = await accessFor(selection.id, request);
          if (current?.project.status !== 'active') return notFound(request, response);
          if (descriptor && (current.denied || !feedbackRole(current.role))) return current.denied ? notFound(request, response) : refuse(request, response, 401, 'unauthorized');
        }
        mounted.rename(project.name);
        return mounted.binding.handleRequest(request, response);
      });},
      handleUpgrade(request, socket, head) {return track(async () => {
        const path = pathOf(request);
        if (!path || request.headers.host !== host) return false;
        const selection = projectMount(layout.endpoint, path);
        if (!selection || !['client', 'runtime'].includes(selection.suffix)) return false;
        const access = accounts && await accessFor(selection.id, request);
        const project = access?.project ?? registry?.projects.get(selection.id)?.project;
        if (project?.status !== 'active' || !project.inspection || !inspection || socket.destroyed) return false;
        const mounted = await mount(project, access);
        const generation = nativeGeneration.get(selection.id);
        if (accounts && (await accessFor(selection.id, request))?.project.status !== 'active') return false;
        if (closing || socket.destroyed || generation !== nativeGeneration.get(selection.id) || !mounted?.binding.handleUpgrade(request, socket, head)) return false;
        const sockets = nativeSockets.get(selection.id) ?? new Set();
        sockets.add(socket); nativeSockets.set(selection.id, sockets);
        socket.once('close', () => {sockets.delete(socket); if (!sockets.size) nativeSockets.delete(selection.id);});
        return true;
      });}, close,
    };
  } catch (error) {await close().catch(() => undefined); throw error;}
}

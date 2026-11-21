import {mkdir, realpath, stat} from 'node:fs/promises';
import {join, isAbsolute} from 'node:path';
import {bundledWorkbenchDirectory} from '../../assets/workbench/index.mjs';
import {createAuthenticatedInspectionBinding, createServerServiceFoundation} from '../inspection/server/index.js';
import {createInspectionServiceBinding, pathOf} from './binding/service.mjs';
import {createServiceLayout, parseServiceEndpoint, readWorkbenchAssets, insertWorkbenchBootstrap, openManagedProjects,
  projectEndpoint, projectMount, createServiceLocator, managedServiceDescriptor, managedWorkbenchBootstrap, SERVICE_LOCATOR_PATH, workbenchAssetPath} from '../service/build-source.js';
import {json} from './http.mjs';
import {portableCors} from '../service/http.js';
import {nodeHttpInput} from '../service/node-http.js';

const managedListenerLimits = Object.freeze({maxPendingRequests: 100, maxConnections: 100, requestTimeoutMs: 10_000});
function feedbackActor(access, request, origin) {
  if (request.rawHeaders.filter((value, index) => index % 2 === 0 && value.toLowerCase() === 'authorization').length !== 1) return;
  return access.feedbackActor(request.headers.authorization, request.headers.origin, origin);
}

export async function createManagedComposition(options, startup) {
  const {publicOrigin, managed} = options;
  if (options.portable || options.developmentLan || options.projects?.length || !isAbsolute(managed.dataDirectory)) throw new TypeError('Managed projects require their own data directory and configuration');
  const layout = createServiceLayout(publicOrigin + (options.basePath ?? '/'));
  const registry = openManagedProjects(managed.configuration, managed.resolveSecret);
  const {server} = registry;
  const mounts = new Map(), transports = new Map(), paths = new Set();
  const inspection = options.inspection && createServerServiceFoundation(options.inspection.foundation);
  let closing;
  const close = () => closing ??= (async () => {
    const results = await Promise.allSettled([...mounts.values()].map(binding => binding.close()));
    results.push(...await Promise.allSettled([...transports.values()].map(binding => binding.close())));
    if (inspection) await inspection.dispose();
    const failed = results.find(result => result.status === 'rejected');
    if (failed) throw failed.reason;
  })();
  try {
    if (inspection) await inspection.open();
    const assets = await readWorkbenchAssets(options.workbench?.directory ?? bundledWorkbenchDirectory());
    const index = assets.get('/index.html');
    if (!index) throw new Error('Managed Workbench assets are missing');
    const root = await realpath(managed.dataDirectory);
    const ownDirectory = async (parent, segment) => {
      const directory = join(parent, segment);
      await mkdir(directory, {mode: 0o700}).catch(error => {if (error.code !== 'EEXIST') throw error;});
      if (directory !== await realpath(directory) || !(await stat(directory)).isDirectory()) throw new TypeError('Project storage directory must be owned by this project');
      return directory;
    };
    const projectsDirectory = await ownDirectory(root, 'projects');
    for (const access of registry.projects.values()) {
      const {project, publicationSecret} = access;
      if (project.status !== 'active') continue;
      startup('managed-project');
      const directory = await ownDirectory(projectsDirectory, project.id);
      const database = join(directory, 'feedback.sqlite');
      try {
        const file = await stat(database);
        if (!file.isFile() || file.nlink !== 1 || (await realpath(database)) !== database) throw new TypeError('Feedback database must be project-owned');
      } catch (error) {if (error.code !== 'ENOENT') throw error;}
      const workspaceRoot = await ownDirectory(directory, 'workspace');
      const endpoint = projectEndpoint(layout.endpoint, project.id), basePath = parseServiceEndpoint(endpoint).basePath;
      let native, discloseInspection = false;
      if (project.inspection && inspection) {
        const operator = inspection.authenticateOperator(options.inspection.foundation.operatorSecret);
        try {discloseInspection = (await inspection.projects.get(await inspection.forProject(operator, project.id))).status === 'active';}
        catch (error) {if (error.code !== 'not-found') throw error;}
        // Mount the Native routes independently. Their ticket, transport and history admission remain Native decisions.
        const binding = createAuthenticatedInspectionBinding({...options.inspection, basePath}, {service: inspection, projectId: project.id});
        transports.set(project.id, binding);
        await binding.open();
        native = {kind: 'borrowed', binding, projectId: project.id};
      }
      const secret = publicationSecret();
      const authenticate = request => feedbackActor(access, request, publicOrigin);
      const binding = await createInspectionServiceBinding({mount: {publicOrigin, basePath}, server, projectId: project.id, managed: true,
        feedback: {kind: 'owned', input: {cwd: workspaceRoot, workspaceRoot, configFile: false, storage: {kind: 'sqlite', database}}, space: {id: project.id, name: project.name, directory: 'feedback', contextDirectory: 'contexts'},
          ...(options.feedbackBytes ? {bytes: options.feedbackBytes(project.id)} : {})},
        allowedOrigins: project.allowedOrigins, workbench: false, inspection: native, discloseInspection, logger: options.logger,
        ...(secret ? {sourceBuilds: {projectId: project.id, directory: await ownDirectory(directory, 'source-builds'), publishToken: secret}} : {}),
        access: {mode: 'token', async authenticate(request) {return authenticate(request);}, async authorize(request, principal, requested) {
          const actor = authenticate(request);
          return requested === project.id && actor?.id === principal.id ? {read: true, create: true, reply: actor.capabilities.reply, setStatus: actor.capabilities.setStatus, observeCurrent: false} : undefined;
        }},
      });
      mounts.set(project.id, binding);
      for (const path of binding.websocketPaths) paths.add(path);
    }
    function shell(request, response, endpoint) {
      const bootstrap = managedWorkbenchBootstrap(layout.endpoint, endpoint, server);
      const html = insertWorkbenchBootstrap(index.body.toString('utf8'), bootstrap);
      response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer'}).end(request.method === 'HEAD' ? undefined : html);
      return true;
    }
    return {endpoint: layout.endpoint, layout, service: inspection, projectCount: registry.projects.size,
      limits: managedListenerLimits,
      async handleRequest(request, response) {
        const path = pathOf(request);
        if (!path || request.headers.host !== new URL(publicOrigin).host) return false;
        if (request.method === 'GET' || request.method === 'HEAD') {
          if (path === layout.basePath || path === layout.uiPath.slice(0, -1)) {response.writeHead(308, {location: layout.uiPath}).end(); return true;}
          if (path === layout.uiPath) return shell(request, response, layout.endpoint);
          if (path === layout.native.healthPath) {json(response, 200, {ok: true}); return true;}
          if (path === layout.descriptorPath) {json(response, 200, managedServiceDescriptor(layout.endpoint, server)); return true;}
          if (path === SERVICE_LOCATOR_PATH) {json(response, 200, createServiceLocator([])); return true;}
        }
        const selection = projectMount(layout.endpoint, path);
        const selectedLayout = selection ? createServiceLayout(selection.endpoint) : layout;
        const reading = request.method === 'GET' || request.method === 'HEAD';
        if (selection && reading && [selectedLayout.basePath, selectedLayout.uiPath.slice(0, -1)].includes(path)) {response.writeHead(308, {location: selectedLayout.uiPath}).end(); return true;}
        if (selection && reading && path === selectedLayout.uiPath) return shell(request, response, selection.endpoint);
        const assetName = workbenchAssetPath(selectedLayout, path);
        const asset = assetName && assets.get(assetName);
        if (asset && ['GET', 'HEAD'].includes(request.method)) {
          response.writeHead(200, {'content-type': asset.contentType, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff'}).end(request.method === 'HEAD' ? undefined : asset.body);
          return true;
        }
        const child = selection && mounts.get(selection.id);
        if (!child) {
          if (selection && (path === selectedLayout.descriptorPath || path.startsWith(selectedLayout.feedbackPath) || path.startsWith(selectedLayout.contextPath))) {
            request.resume();
            json(response, 404, {error: 'project-identity-changed'});
            return true;
          }
          return false;
        }
        if (path === selectedLayout.descriptorPath) {
          const access = registry.projects.get(selection.id);
          const cors = portableCors(nodeHttpInput(request), publicOrigin, access.project.allowedOrigins);
          for (const [key, value] of Object.entries(cors.headers)) response.setHeader(key, value);
          if (cors.status) {request.resume(); response.writeHead(cors.status).end(); return true;}
          if (!feedbackActor(access, request, publicOrigin)) {request.resume(); json(response, 401, {error: 'unauthorized'}); return true;}
        }
        return child.handleRequest(request, response);
      },
      handleUpgrade(request, socket, head) {
        const path = pathOf(request);
        if (!path || !paths.has(path) || request.headers.host !== new URL(publicOrigin).host) return false;
        const selection = projectMount(layout.endpoint, path);
        return !!selection && (mounts.get(selection.id)?.handleUpgrade(request, socket, head) ?? false);
      }, close,
    };
  } catch (error) {await close().catch(() => undefined); throw error;}
}

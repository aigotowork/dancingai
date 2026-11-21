/** Public-package recipe: one existing Node listener hosts business routes and a listener-free Feedback service. */
import {createServer} from 'node:http';
import {isAbsolute, join} from 'node:path';
import {createInspectionServiceBinding, createServiceLocator, serviceMetadata} from '@dancingai/api/binding';

// This recipe is an explicitly public, dedicated Feedback workspace. A session
// host instead supplies its existing authenticate/authorize policy at this seam.
const workspace = process.env.INSPECTION_EMBEDDED_WORKSPACE;
if (!workspace || !isAbsolute(workspace) || process.env.INSPECTION_EMBEDDED_PUBLIC !== 'owner-population') throw new TypeError('Select an absolute dedicated workspace and explicit public owner-population policy');
const kind = process.env.INSPECTION_EMBEDDED_STORAGE;
if (!['files', 'sqlite'].includes(kind)) throw new TypeError('Select files or sqlite storage');
const port = Number(process.env.INSPECTION_EMBEDDED_PORT ?? '8823');
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new TypeError('Invalid listener port');
const serverId = process.env.INSPECTION_EMBEDDED_SERVER_ID;
if (!serverId) throw new TypeError('Configure a stable identity for this dedicated data authority');
let service;
const host = createServer((request, response) => {
  void (async () => {
    if (service && await service.handleRequest(request, response)) return;
    if (request.method === 'GET' && request.url === '/.well-known/inspection' && service) {
      response.writeHead(200, {'content-type': 'application/json', 'cache-control': 'no-store'}).end(JSON.stringify(createServiceLocator([service.endpoint]))); return;
    }
    if (request.method === 'GET' && request.url === '/host/health') {response.end('host alive'); return;}
    if (request.method === 'GET' && request.url === '/' && service) {
      response.writeHead(200, {'content-type': 'text/html; charset=utf-8'}).end(`<!doctype html><html><head>${serviceMetadata(service.endpoint)}</head><body><p>Host application</p><a href="${service.layout.uiPath}">Open feedback</a></body></html>`); return;
    }
    request.resume(); response.writeHead(404).end();
  })().catch(() => {if (!response.headersSent) response.writeHead(503); response.end();});
});
try {
  await new Promise((resolve, reject) => {host.once('error', reject); host.listen(port, '127.0.0.1', () => {host.off('error', reject); resolve();});});
  const origin = `http://127.0.0.1:${host.address().port}`;
  service = await createInspectionServiceBinding({mount: {publicOrigin: origin, basePath: process.env.INSPECTION_EMBEDDED_BASE_PATH ?? '/team/tools/inspect/'},
    server: {id: serverId, name: 'Embedded feedback'},
    feedback: {kind: 'owned', input: {cwd: workspace, workspaceRoot: workspace, configFile: false,
      storage: kind === 'files' ? {kind} : {kind, database: join(workspace, 'feedback.sqlite')}},
      space: {id: 'review', name: 'Review', directory: 'annotations', contextDirectory: 'contexts'}},
    access: {mode: 'public', async authenticate() {return {id: 'service:embedded-public'};}, async authorize(_request, _principal, spaceId) {
      return spaceId === 'review' ? {read: true, create: true, reply: true, setStatus: true,
        // This recipe intentionally grants the complete dedicated owner, not a
        // prefix or the set of records carrying an API space marker.
        observation: {population: 'owner', generation: 'public-dedicated-owner/1'}} : undefined;
    }},
  });
  console.log(JSON.stringify({endpoint: service.endpoint, workbench: origin + service.layout.uiPath, hostHealth: origin + '/host/health'}));
  let closing;
  const close = () => closing ??= (async () => {
    await service.close();
    await new Promise((resolve, reject) => host.close(error => error ? reject(error) : resolve()));
  })().catch(() => {process.exitCode = 1;});
  process.once('SIGINT', close); process.once('SIGTERM', close);
} catch (error) {
  await service?.close().catch(() => undefined);
  if (host.listening) await new Promise(resolve => host.close(resolve));
  throw error;
}

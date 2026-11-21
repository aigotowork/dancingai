/** Existing-listener composition: business assets plus the public listener-free service. */
import {createServer} from 'node:http';
import {mkdir, readFile} from 'node:fs/promises';
import {isAbsolute, join, resolve, sep} from 'node:path';
import {createInspectionServiceBinding, createServiceLocator, serviceMetadata} from '@dancingai/api/binding';
import {scenarios} from './test/e2e/scenarios.mjs';
import {bundledWorkbenchDirectory} from '@dancingai/api/workbench/assets';

export async function startExample({port = Number(process.env.PORT ?? 8830), host = process.env.INSPECTION_EXAMPLE_HOST ?? '127.0.0.1', publicOrigin = process.env.INSPECTION_EXAMPLE_ORIGIN, workspace = resolve(process.env.INSPECTION_EXAMPLE_DATA ?? '.local/data'), serverId = process.env.INSPECTION_EXAMPLE_ID ?? 'inspection-service-example'} = {}) {
  if (!isAbsolute(workspace) || !Number.isInteger(port) || port < 0 || port > 65535 || !serverId || typeof host !== 'string' || !host || host === '0.0.0.0' || host === '::') throw new TypeError('Invalid example configuration; host must be a concrete local address');
  await mkdir(workspace, {recursive: true, mode: 0o700});
  let binding;
  const server = createServer((request, response) => {
    void (async () => {
      if (binding && await binding.handleRequest(request, response)) return;
      const path = new URL(request.url, 'http://localhost').pathname;
      if (request.method !== 'GET') {request.resume(); response.writeHead(404).end(); return;}
      if (path === '/host/health') {response.writeHead(200, {'content-type': 'application/json'}).end(JSON.stringify({ready: Boolean(binding)})); return;}
      if (path === '/.well-known/inspection' && binding) {response.writeHead(200, {'content-type': 'application/json'}).end(JSON.stringify(createServiceLocator([binding.endpoint]))); return;}
      if ((path === '/' || path === '/lab.html') && binding) {
        response.writeHead(200, {'content-type': 'text/html; charset=utf-8'}).end(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Inspection 完整示例</title>${serviceMetadata(binding.endpoint)}<link rel="stylesheet" href="/assets/main.css"></head><body><div id="root"></div><script type="module" src="/assets/main.js"></script><script type="module" src="/assets/inspection.js"></script></body></html>`); return;
      }
      if (path.startsWith('/assets/')) {
        const base = join(import.meta.dirname, 'assets'), file = resolve(base, '.' + path.slice('/assets'.length));
        if (!file.startsWith(base + sep)) {response.writeHead(404).end(); return;}
        try {const bytes = await readFile(file); response.writeHead(200, {'content-type': file.endsWith('.css') ? 'text/css' : file.endsWith('.json') ? 'application/json' : 'text/javascript'}).end(bytes);}
        catch (error) {if (error.code !== 'ENOENT') throw error; response.writeHead(404).end();} return;
      }
      if (path === '/scenarios/catalog.json') {response.writeHead(200, {'content-type':'application/json; charset=utf-8'}).end(JSON.stringify(scenarios)); return;}
      if (path === '/scenarios/history.json') {
        try {response.writeHead(200, {'content-type':'application/json'}).end(await readFile(resolve(process.env.INSPECTION_EXAMPLE_REPORTS ?? resolve(import.meta.dirname,'.local/e2e'),'index.json')));}
        catch(error) {if(error.code!=='ENOENT') throw error; response.writeHead(200, {'content-type':'application/json'}).end('{"runs":[]}');} return;
      }
      if (path.startsWith('/scenarios/')) {
        const runs = path.startsWith('/scenarios/runs/');
        const base = runs ? resolve(process.env.INSPECTION_EXAMPLE_REPORTS ?? resolve(import.meta.dirname,'.local/e2e'),'runs') : resolve(import.meta.dirname,'test/report');
        const name = runs ? path.slice('/scenarios/runs/'.length) : path.slice('/scenarios/'.length) || 'index.html';
        let decoded; try {decoded=decodeURIComponent(name);} catch {response.writeHead(400).end(); return;}
        const file=resolve(base,decoded);
        if(!file.startsWith(base+sep)||decoded.includes('\\')||decoded.includes('\0')){response.writeHead(404).end(); return;}
        const types={html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',json:'application/json',png:'image/png',zip:'application/zip',svg:'image/svg+xml'};
        try {const bytes=await readFile(file);response.writeHead(200,{'content-type':types[file.split('.').at(-1)]??'application/octet-stream','cache-control':'no-store'}).end(bytes);}
        catch(error){if(!['ENOENT','EISDIR','ENOTDIR'].includes(error.code))throw error;response.writeHead(404).end();}return;
      }
      if (path === '/favicon.ico') {response.writeHead(204).end(); return;}
      response.writeHead(404).end();
    })().catch(error => {console.error(error); if (!response.headersSent) response.writeHead(500); response.end('Example request failed');});
  });
  try {
    await new Promise((yes, no) => {server.once('error', no); server.listen(port, host, () => {server.off('error', no); yes();});});
    const origin = publicOrigin ?? `http://${host.includes(':') ? `[${host}]` : host}:${server.address().port}`;
    binding = await createInspectionServiceBinding({mount: {publicOrigin: origin, basePath: '/team/tools/inspect/'}, server: {id: serverId, name: 'Inspection 完整示例'}, workbench: {kind: 'directory', directory: bundledWorkbenchDirectory()},
      feedback: {kind: 'owned', input: {cwd: workspace, workspaceRoot: workspace, configFile: false, storage: {kind: 'files'}}, space: {id: 'review', name: '示例反馈', directory: 'annotations', contextDirectory: 'contexts'}},
      access: {mode: 'public', async authenticate() {return {id: 'service:inspection-example'};}, async authorize(_request, _actor, space) {return space === 'review' ? {read: true, create: true, reply: true, setStatus: true, observation: {population: 'owner', generation: 'inspection-example/1'}} : undefined;}},
    });
    let closing;
    const close = () => closing ??= (async () => {await binding.close(); await new Promise((yes, no) => server.close(error => error ? no(error) : yes()));})();
    return {origin, endpoint: binding.endpoint, management: origin + binding.layout.uiPath, serverId, workspace, close};
  } catch (error) {
    await binding?.close();
    if (server.listening) await new Promise(yes => server.close(yes));
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const app = await startExample();
  console.log(JSON.stringify({ready: true, ...Object.fromEntries(Object.entries(app).filter(([key]) => key !== 'close'))}));
  const stop = () => {void app.close().catch(error => {console.error(error); process.exitCode = 1;});};
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
}

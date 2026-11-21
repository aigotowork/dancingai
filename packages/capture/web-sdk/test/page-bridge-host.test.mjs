import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

test('actual Chrome publishes, reads and releases actual C01 registration lifetimes', { timeout: 30000 }, async t => {
  const root = process.env.ICOMMENT_WEB_PUBLISHER_HOST_ROOT;
  assert.match(root ?? '', /^\/tmp\/icomment-ws-codec-keri-[a-zA-Z0-9-]+$/, 'Provide the exact private root recorded in WS-C02 before the run.');
  const chrome = process.env.ICOMMENT_WEB_PUBLISHER_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const browserVersion = execFileSync(chrome, ['--version'], { encoding: 'utf8' }).trim();
  const publicRoot = path.dirname(fileURLToPath(import.meta.resolve('@icomment/sources/web-sdk')));
  const assets = new Map([['/', { type: 'text/html', body: await readFile(new URL('./pages/descriptor-bridge.html', import.meta.url), 'utf8') }]]);
  for (const name of await readdir(publicRoot)) {
    if (name.endsWith('.js')) assets.set(`/sdk/${name}`, { type: 'text/javascript', body: await readFile(path.join(publicRoot, name), 'utf8') });
  }
  assert.match(assets.get('/sdk/index.js').body, /register/, 'The actual C01 public callable is required.');
  const privateModule = process.env.WEB_IDENTITY_PUBLISHER_MODULE;
  assets.set('/publisher.js', {
    type: 'text/javascript',
    body: privateModule ? await readFile(privateModule, 'utf8') : "export { createWebIdentityPublisher } from '/sdk/index.js';",
  });
  for (const name of ['contracts.js', 'descriptor.js']) assets.set(`/${name}`, assets.get(`/sdk/${name}`));

  // Exclusive creation prevents borrowing or deleting any existing profile.
  await mkdir(root);
  const resources = { root, nodePid: process.pid, chromePid: null, port: null, browserVersion, publicRoot, privatePublisher: Boolean(privateModule) };
  const record = () => writeFile(path.join(root, 'runtime.json'), JSON.stringify(resources));
  let child, childClosed, timer, openPage;
  const pageReady = new Promise(resolve => { openPage = resolve; });
  let resolveResult, rejectResult;
  const completed = new Promise((resolve, reject) => { resolveResult = resolve; rejectResult = reject; });
  const server = createServer(async (request, response) => {
    try {
      if (request.url === '/result' && request.method === 'POST') {
        let size = 0, body = '';
        for await (const chunk of request) {
          size += chunk.byteLength;
          if (size > 65536) throw new Error('Page result exceeds 64 KiB.');
          body += chunk;
        }
        const result = JSON.parse(body);
        response.writeHead(204); response.end(); resolveResult(result); return;
      }
      const asset = assets.get(request.url);
      if (!asset) { response.writeHead(404); response.end(); return; }
      await pageReady;
      response.writeHead(200, { 'content-type': `${asset.type}; charset=utf-8`, 'cache-control': 'no-store' });
      response.end(asset.body);
    } catch (error) {
      response.writeHead(500); response.end(); rejectResult(error);
    }
  });
  try {
    await record();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    resources.port = server.address().port;
    await record();
    child = spawn(chrome, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--disable-background-networking', '--disable-component-update', '--disable-sync',
      '--password-store=basic', '--use-mock-keychain', `--user-data-dir=${path.join(root, 'profile')}`,
      `http://127.0.0.1:${resources.port}/`,
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    childClosed = once(child, 'close');
    resources.chromePid = child.pid;
    await record();
    t.diagnostic(`Owned host resources: ${JSON.stringify(resources)}`);
    openPage();
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-8000); });
    timer = setTimeout(() => rejectResult(new Error(`No page result within 20 seconds. ${stderr}`)), 20000);
    const result = await Promise.race([
      completed,
      childClosed.then(([code, signal]) => { throw new Error(`Chrome exited before returning results: ${code}/${signal}. ${stderr}`); }),
    ]);
    clearTimeout(timer);
    t.diagnostic(JSON.stringify(result));
    assert.equal(result.status, 'passed', JSON.stringify(result.errors));
    assert.equal(result.cases.length, 15);
    assert.deepEqual(result.cleanup, { fixtureNodes: 0, frames: 0, ownedRootAttribute: false, ownedNodeAttributes: 0 });
  } finally {
    clearTimeout(timer);
    openPage();
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      const forceExit = setTimeout(() => child.kill('SIGKILL'), 3000);
      try { await childClosed; } finally { clearTimeout(forceExit); }
    }
    if (server.listening) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await rm(root, { recursive: true });
    t.diagnostic(`Cleanup complete: Chrome and loopback server closed; removed ${root}`);
  }
});

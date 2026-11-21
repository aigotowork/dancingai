import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';

test('real Chrome page exercises C01 identity lifetimes and cleans owned resources', { timeout: 30000 }, async t => {
  const root = process.env.ICOMMENT_WEB_IDENTITY_HOST_ROOT;
  assert.match(root ?? '', /^\/tmp\/icomment-ws-c01-lupo-[a-zA-Z0-9-]+$/, 'Provide the exact pre-recorded private host root.');
  const chrome = process.env.ICOMMENT_WEB_IDENTITY_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const browserVersion = execFileSync(chrome, ['--version'], { encoding: 'utf8' }).trim();
  const source = await readFile(new URL('../src/identity.js', import.meta.url), 'utf8');
  const module = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  const page = await readFile(new URL('./pages/identity-lifecycle.html', import.meta.url), 'utf8');
  // Exclusive root creation is intentional: never delete or borrow a preexisting profile.
  await mkdir(root);
  const resources = { root, nodePid: process.pid, chromePid: null, port: null, browserVersion };
  const manifest = path.join(root, 'runtime.json');
  const record = () => writeFile(manifest, JSON.stringify(resources));
  let child, childClosed, timer;
  let resolveResult, rejectResult;
  const completed = new Promise((resolve, reject) => { resolveResult = resolve; rejectResult = reject; });
  const server = createServer(async (request, response) => {
    const route = request.url;
    if (route === '/result' && request.method === 'POST') {
      try {
        let body = '';
        for await (const chunk of request) { body += chunk; if (body.length > 65536) throw new Error('Oversized page result'); }
        const result = JSON.parse(body);
        response.writeHead(204); response.end(); resolveResult(result);
      } catch (error) { response.writeHead(400); response.end(); rejectResult(error); }
      return;
    }
    if (route !== '/' && route !== '/identity.js') { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { 'content-type': route === '/' ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
    response.end(route === '/' ? page : module);
  });
  try {
    await record();
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    resources.port = server.address().port;
    await record();
    const url = `http://127.0.0.1:${resources.port}/`;
    const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--password-store=basic', '--use-mock-keychain', `--user-data-dir=${path.join(root, 'profile')}`, url];
    child = spawn(chrome, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    childClosed = once(child, 'close');
    resources.chromePid = child.pid;
    await record();
    t.diagnostic(`Owned host resources: ${JSON.stringify(resources)}`);
    let stderr = '';
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.resume();
    child.stderr.on('data', text => { stderr = (stderr + text).slice(-12000); });
    timer = setTimeout(() => rejectResult(new Error(`Chrome did not return the page result within 20 seconds. ${stderr}`)), 20000);
    const result = await Promise.race([completed, childClosed.then(([code, signal]) => { throw new Error(`Chrome exited before reporting: ${code}/${signal}. ${stderr}`); })]);
    clearTimeout(timer);
    t.diagnostic(JSON.stringify(result));
    assert.equal(result.status, 'passed', JSON.stringify(result.errors));
    assert.equal(result.cases.length, 9);
    assert.deepEqual(result.cleanup, { retainedRegistrations: 0, frames: 0 });
  } finally {
    clearTimeout(timer);
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      const forceExit = setTimeout(() => child.kill('SIGKILL'), 3000);
      try { await childClosed; } finally { clearTimeout(forceExit); }
    }
    if (server.listening) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await rm(root, { recursive: true });
    t.diagnostic(`Cleanup complete: child closed, loopback server closed, removed ${root}`);
  }
});

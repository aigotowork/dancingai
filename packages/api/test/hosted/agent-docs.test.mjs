/** Actual packaged public docs under two mounts; no source checkout files are served. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, rm, cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createFeedback} from '@dancingai/feedback/node';
import {createInspectionServiceBinding} from '@dancingai/api/binding';

for (const basePath of ['/', '/dancingai/']) test(`packaged Agent documentation at ${basePath}`, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'dancingai-docs-'));
  const owner = await createFeedback({cwd: directory, workspaceRoot: directory, configFile: false, storage: {kind: 'files'}});
  let binding;
  const server = createServer((request, response) => void binding.handleRequest(request, response).then(handled => {if (!handled) response.writeHead(404).end();}).catch(error => response.writeHead(500).end(error.message)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {await binding?.close(); await new Promise(resolve => server.close(resolve)); await owner.close(); await rm(directory, {recursive: true, force: true});});
  binding = await createInspectionServiceBinding({mount: {publicOrigin: origin, basePath}, server: {id: 'docs', name: 'Docs'},
    feedback: {kind: 'borrowed', owner, space: {id: 'docs', name: 'Docs', directory: '.'}}, workbench: false,
    access: {mode: 'session', authenticate: async () => undefined, authorize: async () => undefined},
  });
  const pending = [binding.endpoint + 'llms.txt'], visited = new Set();
  while (pending.length) {
    const url = pending.pop();
    if (visited.has(url)) continue;
    visited.add(url);
    assert.ok(new URL(url).pathname.startsWith(basePath));
    const response = await fetch(url);
    assert.equal(response.status, 200, url);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    const body = await response.text();
    const head = await fetch(url, {method: 'HEAD'});
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    assert.equal(head.headers.get('content-length'), response.headers.get('content-length'));
    if (url.endsWith('.json')) {
      assert.match(response.headers.get('content-type'), /^application\/json/);
      JSON.parse(body);
    } else {
      assert.match(response.headers.get('content-type'), url.endsWith('.txt') ? /^text\/plain/ : /^text\/markdown/);
      for (const match of body.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
        if (/^(?:[a-z][a-z\d+.-]*:|#)/i.test(match[1])) continue;
        const next = new URL(match[1], url); next.hash = '';
        assert.ok(next.pathname.startsWith(basePath + 'docs/') || next.pathname === basePath + 'llms.txt', next.href);
        pending.push(next.href);
      }
    }
  }
  assert.ok(visited.has(binding.endpoint + 'docs/guides/global-inspection.md'));
  assert.ok(visited.has(binding.endpoint + 'docs/guides/custom-adapters.md'));
  assert.ok(visited.has(binding.endpoint + 'docs/guides/feedback-workflow.md'));
  assert.ok(visited.has(binding.endpoint + 'docs/api/feedback.openapi.json'));
  const pageGuide = await (await fetch(binding.endpoint + 'docs/page/client.md')).text();
  assert.match(pageGuide, /\]\(\.\.\/guides\/global-inspection\.md\)/);
  const apiGuide = await (await fetch(binding.endpoint + 'docs/api/feedback-service.md')).text();
  assert.match(apiGuide, /\]\(\.\.\/guides\/feedback-workflow\.md\)/);
  for (const path of ['docs/no-such.md', 'docs/AGENTS.md', 'docs/page/global-inspection.md', 'docs/api/feedback-workflow.md', 'docs/packages/api/src/feedback-service/schema.ts', 'docs/%2e%2e/AGENTS.md']) {
    assert.equal((await fetch(binding.endpoint + path)).status, 404, path);
  }
  assert.equal((await fetch(binding.endpoint + 'llms.txt', {method: 'POST'})).status, 405);
  assert.equal((await fetch(binding.endpoint + 'api/v1/feedback-service/discovery', {method: 'POST', headers: {'content-type': 'application/json'}, body: '{}'})).status, 401);
});

test('documentation assets remain readable after relocating outside the checkout', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'dancingai-docs-package-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  await cp(new URL('../../assets/agent-docs/', import.meta.url), directory, {recursive: true});
  const {readAgentDocumentation} = await import(pathToFileURL(join(directory, 'index.mjs')).href);
  const files = await readAgentDocumentation();
  assert.match(files.get('llms.txt').body.toString(), /docs\/guides\/global-inspection.md/);
  assert.equal(JSON.parse(files.get('docs/api/feedback.openapi.json').body.toString()).openapi, '3.1.0');
  assert.equal(files.has('docs/maintaining-agent-docs.md'), false);
});

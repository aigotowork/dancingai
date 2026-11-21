import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, rm, readdir, readFile, symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLocalFeedbackApplication} from '../dist/local-feedback/node.js';
import {createContextClient} from '../dist/context/client.js';
const page = 'https://context.example';
const snapshot = {kind: 'component', basis: 'runtime', page: {url: page + '/original', title: 'Original'}, capturedAt: '2026-10-30T12:00:00.000Z', component: {id: 'button-1', displayName: 'Save', source: {file: 'src/button.tsx', line: 12}}, scope: {sessionId: 'gone-session'}, state: {count: 3}, gaps: ['State and structure observed independently']};
const capture = {snapshot, structure: {basis: 'runtime', capturedAt: snapshot.capturedAt, nodes: [{id: 'button-1', label: 'Save'}], gaps: []}};
const pageFetch = async request => {const headers = new Headers(request.headers); headers.set('origin', page); return fetch(new Request(request, {headers}));};

test('standalone context HTTP retains original nonvisual lanes across restart', async t => {
  const root = await mkdtemp(join(tmpdir(), 'context-api-')); await mkdir(join(root, 'contexts'));
  const hosts = [];
  t.after(async () => {for (const host of hosts) {await host.close(); assert.equal((await host.whenClosed()).providersClosed, true);} await rm(root, {recursive: true, force: true});});
  const open = async port => {const host = await createLocalFeedbackApplication({roots: [{directory: root}], context: {rootDirectory: root, directory: 'contexts', allowedOrigins: [page]}, ...(port ? {port} : {})}); hosts.push(host); return {host, origin: await host.start()};};
  const first = await open();
  const client = createContextClient({origin: first.origin, fetch: pageFetch});
  const imported = await client.importCapture({capture});
  assert.equal(imported.result.state, 'saved', JSON.stringify(imported));
  const resourceAddress = imported.result.reference.resourceAddress;
  assert.equal(new URL(imported.readUrl).origin, first.origin);
  const summary = await (await fetch(imported.readUrl)).json();
  assert.equal(summary.lane, 'summary'); assert.equal(summary.value.label, 'Save'); assert.equal(summary.value.state, undefined);
  assert.equal((await fetch(first.origin + '/api/v1/context/import', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({capture})})).status, 403);
  assert.equal((await fetch(imported.readUrl, {headers: {origin: 'https://evil.example'}})).status, 403);
  assert.equal((await fetch(first.origin + '/api/v1/context/import', {method: 'OPTIONS', headers: {origin: page, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type'}})).status, 204);
  assert.equal((await fetch(first.origin + '/api/v1/context/read?resourceAddress=../escape')).status, 400);
  await first.host.close(); await first.host.whenClosed();
  const second = await open(Number(new URL(first.origin).port));
  const reader = createContextClient({origin: second.origin});
  for (const [lane, expected] of [['snapshot', snapshot], ['structure', capture.structure], ['state', snapshot.state], ['source', snapshot.component.source]]) {
    const value = await reader.read({resourceAddress, lane}); assert.equal(value.state, 'available', JSON.stringify(value)); assert.deepEqual(value.value, expected);
  }
  assert.equal((await reader.read({resourceAddress: 'contexts/missing.yaml'})).state, 'not-found');
  assert.equal((await reader.read({resourceAddress: 'other/resource.yaml'})).state, 'unavailable');
  const files = await readdir(root, {recursive: true});
  const descriptions = await Promise.all(files.filter(file => file.endsWith('.yaml')).map(file => readFile(join(root, file), 'utf8')));
  assert.ok(descriptions.length >= 1); assert.ok(descriptions.every(text => !/feedback-annotation|feedback-response/.test(text)));
  const rejected = await fetch(second.origin + '/api/v1/context/import', {method: 'POST', headers: {origin: page, 'content-type': 'application/json'}, body: JSON.stringify({capture: {...capture, structure: {...capture.structure, nodes: Array.from({length: 2001}, (_, id) => ({id: String(id), label: 'x'}))}}})});
  assert.equal(rejected.status, 400);
});

test('context setup rejects symlink storage and absent original roots', async t => {
  const root = await mkdtemp(join(tmpdir(), 'context-path-')); t.after(() => rm(root, {recursive: true, force: true}));
  await mkdir(join(root, 'actual')); await symlink(join(root, 'actual'), join(root, 'contexts'));
  await assert.rejects(createLocalFeedbackApplication({roots: [{directory: root}], context: {rootDirectory: root, directory: 'contexts'}}), /Symlink/);
  await assert.rejects(createLocalFeedbackApplication({roots: [], context: {rootDirectory: root, directory: 'contexts'}}), /original configured/);
});

test('original host bounded close waits for admitted context import before disposing resources', async () => {
  const {createApiHost} = await import('../dist/host.js');
  const {createContextBinding} = await import('../dist/context/node.js');
  let entered, release, disposed = false;
  const enteredPromise = new Promise(resolve => {entered = resolve;});
  const held = new Promise(resolve => {release = resolve;});
  let host;
  const binding = createContextBinding({directory: 'contexts', allowedOrigins: [page], resources: {
    async importResource() {entered(); await held; assert.equal(disposed, false); return {ok: true, value: {address: 'contexts/original.yaml'}, steps: []};},
    async readResource() {throw new Error('unused');},
  }}, () => host.origin());
  host = createApiHost({context: binding, closeTimeoutMs: 10, history: {routes: [], async handle() {return false;}, stopAdmission() {}, async whenDrained() {}, async dispose() {disposed = true;}}});
  const origin = await host.start();
  const request = fetch(origin + '/api/v1/context/import', {method: 'POST', headers: {origin: page, 'content-type': 'application/json'}, body: JSON.stringify({capture: {snapshot}})}).catch(() => undefined);
  await enteredPromise;
  assert.equal((await host.close()).drained, false); assert.equal(disposed, false);
  release(); const closed = await host.whenClosed(); await request;
  assert.equal(closed.drained, true); assert.equal(disposed, true);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp, mkdir, writeFile, rm, realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {createCurrentFeedbackBinding} from '@dancingai/api/current-feedback';
import {createApiHost} from '../dist/host.js';

function providers() {
  const counts = {open: 0, close: 0, dispose: 0};
  const inspection = {httpRoutes: [], websocketPaths: [], open: async () => {counts.open++;}, close: async () => {counts.close++;}, handleRequest: () => false, handleUpgrade: () => false, listSessions: () => []};
  const history = {routes: [], handle: async () => false, stopAdmission() {}, whenDrained: async () => {}, dispose: async () => {counts.dispose++;}};
  return {inspection, history, counts};
}

test('startup bind failure releases every provider once and remains terminal', async t => {
  const occupied = createServer(); occupied.listen(0, '127.0.0.1'); await once(occupied, 'listening');
  t.after(() => new Promise(resolve => occupied.close(resolve)));
  const ports = providers(), host = createApiHost({...ports, port: occupied.address().port});
  await assert.rejects(host.start(), {code: 'EADDRINUSE'});
  await Promise.all([host.close(), host.close(), host.whenClosed()]);
  assert.deepEqual(ports.counts, {open: 1, close: 1, dispose: 1});
  await assert.rejects(host.start(), /terminal/);
});

test('close during startup is bounded and waits for actual acquisition before one disposal', async () => {
  const gate = Promise.withResolvers(), ports = providers();
  ports.inspection.open = async () => {ports.counts.open++; await gate.promise;};
  const host = createApiHost({...ports, closeTimeoutMs: 10});
  const start = host.start(), rejected = assert.rejects(start, /closed during startup/);
  assert.equal(host.start(), start);
  const close = host.close(); assert.equal(host.close(), close);
  assert.equal((await close).providersClosed, false);
  assert.equal(ports.counts.dispose, 0);
  gate.resolve(); await rejected;
  assert.equal((await host.whenClosed()).providersClosed, true);
  assert.deepEqual(ports.counts, {open: 1, close: 1, dispose: 1});
});

test('current file HTTP read outlives request abort and close deadline before binding drain and provider disposal', {timeout: 30000}, async t => {
  const entered = Promise.withResolvers(), gate = Promise.withResolvers(), ports = providers();
  const root = await realpath(await mkdtemp(join(tmpdir(), 'api-current-drain-')));
  let origin, owner, host, readFinished = false, drained = false;
  t.after(async () => {
    gate.resolve();
    if (host) {await host.close(); await host.whenClosed();}
    await owner?.close();
    await rm(root, {recursive: true, force: true});
  });
  await mkdir(join(root, '.comments')); await writeFile(join(root, 'source.txt'), 'Original source');
  owner = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false,
    placement: {directory: '.comments', base: 'scope-directory', filename_prefix: '', format: 'markdown'},
    scan: {include: ['.comments', 'source.txt'], exclude: [], ignore: 'none'},
  });
  assert.equal((await owner.service.create('.comments/opinion.md', {metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: 'source.txt'}}, content: 'Original opinion'})).ok, true);
  const binding = createCurrentFeedbackBinding({origin: () => origin, projectId: 'project', instanceId: 'original', projectRoot: root,
    feedback: {...owner, service: {...owner.service, queries: {...owner.service.queries, async read(...args) {
      entered.resolve(); await gate.promise;
      assert.equal(ports.counts.dispose, 0); assert.equal(ports.counts.close, 0);
      const result = await owner.service.queries.read(...args);
      assert.equal(result.items[0].state, 'valid'); assert.equal(result.items[0].record.content.trim(), 'Original opinion');
      readFinished = true; return result;
    }}}},
    writable: false, admit: async () => true,
    async dispose() {assert.equal(readFinished, true); await owner.close(); ports.counts.dispose++;},
  });
  host = createApiHost({inspection: ports.inspection, currentFeedback: binding, closeTimeoutMs: 10});
  origin = await host.start();
  const abort = new AbortController();
  const request = fetch(origin + '/api/v1/current-feedback/rpc', {method: 'POST', headers: {origin, 'content-type': 'application/json', 'x-icomment-instance': 'original'}, body: JSON.stringify({protocol: 'current-feedback/v2', callId: 'drain', method: 'read', input: {address: '.comments/opinion.md'}}), signal: abort.signal}).catch(() => undefined);
  await entered.promise; abort.abort(); await request;
  const pendingDrain = binding.whenDrained().then(() => {drained = true;});
  const close = await host.close();
  assert.equal(close.drained, false); assert.equal(close.providersClosed, false); assert.equal(drained, false);
  assert.equal(ports.counts.dispose, 0); assert.equal(ports.counts.close, 0);
  await assert.rejects(fetch(origin + '/api/v1/session'));
  gate.resolve(); await pendingDrain;
  const closed = await host.whenClosed(); assert.equal(closed.drained, true); assert.equal(closed.providersClosed, true);
  assert.equal(readFinished, true); assert.equal(drained, true);
  assert.deepEqual(ports.counts, {open: 1, close: 1, dispose: 1});
});

test('inspection handler failure remains unavailable rather than an empty observation', async () => {
  const ports = providers();
  ports.inspection.httpRoutes = [{path: '/inspection-failure', match: 'exact'}];
  ports.inspection.handleRequest = () => {throw Error('offline');};
  const host = createApiHost(ports), origin = await host.start();
  try {const response = await fetch(origin + '/inspection-failure'); assert.equal(response.status, 503); assert.equal((await response.json()).error.code, 'unavailable');}
  finally {await host.close();}
});

test('original-address lookup drains before its borrowed directory provider closes', async () => {
  const gate=Promise.withResolvers(),ports=providers();let directoryClosed=false;
  const binding={routes:[],handle:async()=>false,stopAdmission(){},whenDrained:async()=>{},dispose:async()=>{}};
  const host=createApiHost({...ports,closeTimeoutMs:10,
    currentFeedback:{...binding,whenDrained:()=>gate.promise,dispose:async()=>{assert.equal(directoryClosed,false);}},
    localFeedback:{...binding,dispose:async()=>{directoryClosed=true;}},
  });
  await host.start();
  try {assert.equal((await host.close()).drained,false);assert.equal(directoryClosed,false);}
  finally {gate.resolve();await host.whenClosed();}
  assert.equal(directoryClosed,true);assert.equal(ports.counts.close,1);
});

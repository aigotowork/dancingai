import test from 'node:test';
import assert from 'node:assert/strict';
import {watchCurrentFeedback, FeedbackWatchError} from '@dancingai/api/sdk/watch';
import {openApiClient} from '@dancingai/api/sdk/node';
import {openRemoteApiClient} from '@dancingai/api/sdk';
import {createFeedback} from '@dancingai/feedback/node';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';
import {createServer} from 'node:http';
import {mkdtemp, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const page = (spaceId, continuation, roundEnd = false) => ({state: 'page', serverId: 'server', spaceId,
  items: [], continuation, roundEnd, scanned: 0, observedAt: new Date().toISOString(),
  binding: {epoch: 'epoch', scope: 'scope'}, coverage: {selection: {include: [], exclude: []}, complete: true, truncated: false,
    observation: 'database', formats: [], omissions: [], ignore: {policy: 'none', sources: []}, freshness: 'database-read', change_detection: 'database'}, diagnostics: []});

test('watch waits for page backpressure, resumes continuation and closes the actual read', async () => {
  const controller = new AbortController(), calls = [], releases = [], order = [];
  const client = {portable: {feedback: {observeCurrent: async (input, options) => {
    calls.push({input, signal: options.signal});
    if (calls.length === 1) return page('space', 'next');
    return page('space', undefined, true);
  }}}};
  const watch = watchCurrentFeedback({client, input: {spaceId: 'space'}, idleMs: 1,
    onPage: async current => {order.push(current.continuation ?? 'end'); if (order.length === 1) await new Promise(resolve => releases.push(resolve)); else controller.abort();}, signal: controller.signal});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1);
  assert.deepEqual(order, ['next']);
  releases[0]();
  await watch.done;
  assert.equal(calls.length, 2);
  assert.equal(calls[1].input.continuation, 'next');
  assert.ok(calls.every(call => call.signal instanceof AbortSignal));
});

test('watch resets traversal and exposes source errors without inventing completion', async () => {
  const controller = new AbortController(), diagnostics = [], calls = [];
  const client = {portable: {feedback: {observeCurrent: async input => {
    calls.push(input);
    if (calls.length === 1) return {serverId: 'server', spaceId: 'space', state: 'reset', reason: 'binding_changed', binding: {epoch: 'new', scope: 'scope'}};
    return {serverId: 'server', spaceId: 'space', state: 'error', code: 'budget_exceeded', message: 'narrow the page'};
  }}}};
  const watch = watchCurrentFeedback({client, input: {spaceId: 'space', continuation: 'stale'}, idleMs: 1, retryMaxMs: 1,
    onPage: () => {}, onDiagnostic: diagnostic => diagnostics.push(diagnostic)});
  await assert.rejects(watch.done, FeedbackWatchError);
  assert.equal(calls[1].continuation, undefined);
  assert.deepEqual(diagnostics.map(item => item.kind), ['reset', 'source-error']);
  controller.abort();
});

test('close aborts the actual read and waits for its drain', async () => {
  let entered, cancel, drain;
  const started = new Promise(resolve => {entered = resolve;});
  const cancelled = new Promise(resolve => {cancel = resolve;});
  const raw = new Promise(resolve => {drain = resolve;});
  const watch = watchCurrentFeedback({client: {portable: {feedback: {observeCurrent: async (_input, {signal}) => {
    signal.addEventListener('abort', cancel, {once: true}); entered();
    await raw; return page('space', undefined, true);
  }}}}, input: {spaceId: 'space'}, onPage: () => assert.fail('Cancelled read must not deliver a new page')});
  await started;
  let closed = false;
  const closing = watch.close().then(() => {closed = true;});
  await cancelled;
  assert.equal(closed, false);
  drain(); await closing; assert.equal(closed, true);
});

for (const kind of ['files', 'sqlite']) test(`${kind}: public local and prefixed HTTP Clients enumerate the same current work`, async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-watch-public-'));
  const feedback = {cwd: root, workspaceRoot: root, configFile: false,
    storage: kind === 'files' ? {kind} : {kind, database: join(root, 'feedback.sqlite')}};
  let local, owner, binding, server, remote;
  t.after(async () => {
    await remote?.close();
    binding?.stopAdmission(); await binding?.whenDrained(); await binding?.dispose();
    if (server) await new Promise(resolve => server.close(resolve));
    await owner?.close(); await local?.close(); await rm(root, {recursive: true, force: true});
  });
  local = await openApiClient({mode: 'in-process', feedback, portable: {
    server: {id: 'server', name: 'Server'}, space: {id: 'space', name: 'Space', directory: '.'},
    actor: {id: 'actor', observationGrants: {space: {population: 'owner', generation: 'fixture-v1'}}},
  }});
  const expected = [];
  for (let index = 0; index < 3; index++) {
    const saved = await local.client.portable.feedback.createFeedback({spaceId: 'space', requestId: 'seed-' + index,
      body: 'Current work ' + index, contextRefs: []});
    assert.equal(saved.state, 'saved'); expected.push(saved.feedbackId);
  }
  const first = await local.client.portable.feedback.observeCurrent({spaceId: 'space', limits: {maxItems: 1}});
  assert.equal(first.state, 'page'); assert.equal(first.items.length, 1); assert.equal(first.roundEnd, false);
  await local.close(); local = undefined;
  owner = await createFeedback(feedback);
  server = createServer((request, response) => {
    void binding.handle(request, response).then(handled => {if (!handled) {response.writeHead(404); response.end();}});
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}/team/tools/inspect/`;
  let allowed = true, generation = 'fixture-v1', grant = true, withdrawAfterRead = false, sourceReads = 0;
  // The grant covers this temporary owner's entire source population, including
  // evidence outside per-record membership. The wrapper still reads that owner.
  const observedOwner = {...owner, observeCurrent: async (...args) => {
    sourceReads++;
    const result = await owner.observeCurrent(...args);
    if (withdrawAfterRead) grant = false;
    return result;
  }};
  binding = createFeedbackServiceBinding({endpoint, server: {id: 'server', name: 'Server'}, actor: async () => allowed ? {
    id: 'actor', ...(grant ? {observationGrants: {space: {population: 'owner', generation}}} : {}),
  } : undefined, spaces: [{id: 'space', name: 'Space', directory: '.', feedback: observedOwner}]});
  remote = await openRemoteApiClient({endpoint, spaceId: 'space'});
  const controller = new AbortController(), found = [], pages = [];
  const watch = watchCurrentFeedback({client: remote.client, input: {spaceId: 'space', limits: {maxItems: 1}}, signal: controller.signal,
    onPage: async value => {
      pages.push(value); found.push(...value.items.map(item => item.address));
      if (value.roundEnd) controller.abort();
    }});
  await watch.done;
  assert.deepEqual(found.sort(), expected.sort()); assert.equal(pages.length, 3);
  assert.ok(pages.every(value => value.serverId === 'server' && value.spaceId === 'space' && value.binding.scope && value.coverage));
  const reset = await remote.client.portable.feedback.observeCurrent({spaceId: 'space', continuation: first.continuation});
  assert.equal(reset.state, 'reset');
  const beforeRotation = await remote.client.portable.feedback.observeCurrent({spaceId: 'space', limits: {maxItems: 1}});
  assert.equal(beforeRotation.state, 'page'); assert.ok(beforeRotation.continuation);
  generation = 'fixture-v2';
  const rotated = await remote.client.portable.feedback.observeCurrent({spaceId: 'space', continuation: beforeRotation.continuation});
  assert.equal(rotated.state, 'reset');
  const beforeRefusal = sourceReads;
  grant = false;
  await assert.rejects(remote.client.portable.feedback.observeCurrent({spaceId: 'space'}), error => error.status === 403);
  assert.equal(sourceReads, beforeRefusal, 'ordinary space access cannot enter the source observation');
  grant = true; generation = ' '; // malformed authority also fails before source access
  await assert.rejects(remote.client.portable.feedback.observeCurrent({spaceId: 'space'}), error => error.status === 403);
  assert.equal(sourceReads, beforeRefusal);
  generation = 'fixture-v3'; withdrawAfterRead = true;
  await assert.rejects(remote.client.portable.feedback.observeCurrent({spaceId: 'space'}), error => error.status === 403);
  assert.equal(sourceReads, beforeRefusal + 1, 'a completed real source read cannot escape revoked authority');
  allowed = false;
  await assert.rejects(remote.client.portable.feedback.observeCurrent({spaceId: 'space'}), error => error.status === 401);
});

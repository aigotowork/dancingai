/** S5/C1,C5,C6: real owner population admission, independent of item membership and query prefix. Authored; integration executes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createFeedback} from '@dancingai/feedback/node';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';
import {openFeedbackClient, ServiceConnectionError} from '@dancingai/api/feedback';
import {openRemoteApiClient} from '@dancingai/api/sdk';

async function fixture(t, kind, {setStatus = false} = {}) {
  const root = await mkdtemp(join(tmpdir(), 'api-observation-admission-'));
  const owner = await createFeedback({cwd: root, workspaceRoot: root, configFile: false,
    storage: kind === 'files' ? {kind} : {kind, database: join(root, 'feedback.sqlite')}});
  let binding, server;
  t.after(async () => {
    binding?.stopAdmission(); await binding?.whenDrained(); await binding?.dispose();
    if (server) await new Promise(resolve => server.close(resolve));
    await owner.close(); await rm(root, {recursive: true, force: true});
  });
  for (const directory of ['one', 'two']) {
    if (kind === 'files') await mkdir(join(root, directory));
    for (const name of ['a', 'b']) {
      const created = await owner.service.create(`${directory}/${name}.yaml`, {metadata: {
        schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'},
        feedbackService: {serverId: 'server', spaceId: directory},
      }, content: `${directory} current work ${name}`});
      assert.equal(created.ok, true);
    }
  }
  if (kind === 'files') await writeFile(join(root, 'two/invalid.yaml'), 'metadata: [invalid: yaml');
  let grants, sourceReads = 0, afterSource, beforeActor;
  const feedback = {...owner, async observeCurrent(input, options) {
    sourceReads++;
    const result = await owner.observeCurrent(input, options);
    await afterSource?.();
    return result;
  }};
  server = createServer((request, response) => {
    void binding.handle(request, response).then(handled => {if (!handled) response.writeHead(404).end();});
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}/team/tools/inspect/`;
  binding = createFeedbackServiceBinding({endpoint, server: {id: 'server', name: 'Server'},
    actor: async request => {await beforeActor?.(request); return {id: 'reader', spaceIds: ['one'], capabilities: {create: false, reply: false, setStatus, observeCurrent: true},
      ...(grants ? {observationGrants: {one: grants}} : {})};},
    spaces: ['one', 'two'].map(id => ({id, name: id, directory: id, feedback})),
  });
  const withdrawals = [];
  const client = await openFeedbackClient({endpoint, serverId: 'server', onAccessError: error => withdrawals.push(error)});
  return {client, owner, withdrawals, endpoint, get sourceReads() {return sourceReads;},
    setGrant(value) {grants = value;}, beforeActor(callback) {beforeActor = callback;}, afterSource(callback) {afterSource = callback;}};
}

for (const kind of ['files', 'sqlite']) {
  test(`${kind}: admitted space and prefix never authorize the owner's global evidence`, async t => {
    const f = await fixture(t, kind);
    assert.equal(f.client.discovery.spaces[0].capabilities.observeCurrent, false);
    for (const selection of [undefined, {prefix: 'one'}, {prefix: 'two'}]) {
      await assert.rejects(f.client.observeCurrent({spaceId: 'one', ...(selection ? {selection} : {})}),
        error => error instanceof ServiceConnectionError && error.status === 403 && error.code === 'observation-population-not-admitted');
    }
    for (const grant of [{population: 'prefix', generation: 'one'}, {population: 'owner', generation: ''}, {population: 'owner', generation: '界'.repeat(43)}]) {
      f.setGrant(grant);
      assert.equal((await f.client.discover()).spaces[0].capabilities.observeCurrent, false);
      await assert.rejects(f.client.observeCurrent({spaceId: 'one'}), error => error.status === 403);
    }
    assert.deepEqual(f.withdrawals, []);
    assert.equal(f.sourceReads, 0, 'No source enumeration, evidence or position may be disclosed without full population authority');
  });

  test(`${kind}: full source grant preserves source evidence while space membership still filters records`, async t => {
    const f = await fixture(t, kind);
    f.setGrant({population: 'owner', generation: 'authority-1'});
    assert.equal((await f.client.discover()).spaces[0].capabilities.observeCurrent, true);
    const result = await f.client.observeCurrent({spaceId: 'one', selection: {prefix: 'one'}, limits: {maxItems: 1}});
    assert.equal(result.state, 'page'); assert.equal(result.items.length, 1);
    assert.ok(result.items.every(item => item.address.startsWith('one/')));
    assert.ok(result.coverage); assert.ok(Array.isArray(result.diagnostics));
    if (kind === 'files') {
      assert.ok(result.observations?.length, 'The authorized source evidence is retained');
      assert.deepEqual(result.coverage.selection.include, ['.'], 'The query prefix has not become source admission');
      assert.equal(result.coverage.complete, false, 'Other invalid sources remain visible as partial evidence to the fully admitted actor');
    }
    assert.equal(result.roundEnd, false); assert.ok(result.continuation);
    f.setGrant({population: 'owner', generation: 'authority-2'});
    const reset = await f.client.observeCurrent({spaceId: 'one', selection: {prefix: 'one'}, continuation: result.continuation});
    assert.equal(reset.state, 'reset'); assert.equal(reset.reason, 'binding_changed');
    await assert.rejects(f.client.readFeedback({spaceId: 'one', feedbackId: 'two/a.yaml'}), error => error.status === 404 && error.kind === 'object-unavailable');
    assert.deepEqual(f.withdrawals, []);
  });

  test(`${kind}: withdrawal or authority change during the real source read withholds the complete late result`, async t => {
    const f = await fixture(t, kind);
    f.setGrant({population: 'owner', generation: 'before'});
    f.afterSource(() => f.setGrant(undefined));
    await assert.rejects(f.client.observeCurrent({spaceId: 'one'}), error => error.status === 403);
    assert.equal(f.sourceReads, 1);
    f.setGrant({population: 'owner', generation: 'before'});
    f.afterSource(() => f.setGrant({population: 'owner', generation: 'after'}));
    await assert.rejects(f.client.observeCurrent({spaceId: 'one'}), error => error.status === 409 && error.kind === 'basis-conflict');
    assert.deepEqual(f.withdrawals, []);
    assert.equal(f.sourceReads, 2);
  });
}

for (const kind of ['files', 'sqlite']) test(`${kind}: cancelling one real prefixed SDK discovery leaves concurrent and later callers available`, async t => {
  const f = await fixture(t, kind); f.setGrant({population: 'owner', generation: 'current'});
  let enter, release, first = true;
  const entered = new Promise(resolve => {enter = resolve;});
  const gate = new Promise(resolve => {release = resolve;});
  f.beforeActor(async () => {if (first) {first = false; enter(); await gate;}});
  const connection = await openRemoteApiClient({endpoint: f.endpoint});
  const abort = new AbortController();
  try {
    const interrupted = connection.client.portable.feedback.observeCurrent({spaceId: 'one'}, {signal: abort.signal}).then(value => ({value}), error => ({error}));
    await entered; abort.abort();
    assert.ok((await interrupted).error, 'The interrupted caller receives its own cancellation');
    const concurrent = await connection.client.portable.feedback.observeCurrent({spaceId: 'one'});
    assert.equal(concurrent.state, 'page');
    release();
    const later = await connection.client.portable.feedback.observeCurrent({spaceId: 'one'});
    assert.equal(later.state, 'page');
  } finally {release(); await connection.close();}
});

test('sqlite: observed long identities remain exact through public SDK detail and portable receipts', async t => {
  const f = await fixture(t, 'sqlite', {setStatus: true});
  f.setGrant({population: 'owner', generation: 'long-identity'});
  // These are logical database keys, not physical file paths. UTF-16 length and UTF-8 bytes differ.
  const addresses = ['one/' + 'a'.repeat(4093), 'one/' + 'b'.repeat(16380), 'one/' + '😀'.repeat(4095),
    'one/caf\u00e9%2F literal', 'one/cafe\u0301%2F literal'];
  assert.equal(addresses[0].length, 4097);
  assert.equal(Buffer.byteLength(addresses[1]), 16384);
  assert.equal(Buffer.byteLength(addresses[2]), 16384); assert.ok(addresses[2].length < 16384);
  for (const [index, address] of addresses.entries()) {
    const created = await f.owner.service.create(address, {metadata: {schema: 'feedback-annotation', status: 'open',
      target: {kind: 'directory', ref: '.'}, feedbackService: {serverId: 'server', spaceId: 'one'}}, content: `Original body ${index}`});
    assert.equal(created.ok, true, JSON.stringify(created));
  }
  const page = await f.client.observeCurrent({spaceId: 'one', selection: {prefix: 'one'}, limits: {maxBytes: 1048576}});
  assert.equal(page.state, 'page', JSON.stringify(page)); assert.equal(page.roundEnd, true);
  for (const address of addresses) assert.ok(page.items.some(item => item.address === address), 'The original candidate key is retained');
  const connection = await openRemoteApiClient({endpoint: f.endpoint});
  try {
    for (const [index, address] of addresses.entries()) {
      const detail = await connection.client.portable.feedback.readFeedback({spaceId: 'one', feedbackId: address});
      assert.equal(detail.feedbackId, address); assert.equal(detail.record.state, 'valid');
      assert.equal(detail.record.record.address, address); assert.equal(detail.record.record.content, `Original body ${index}`);
      assert.equal(detail.discussion.record.items[0].record.address, address);
    }
  } finally {await connection.close();}
  const original = {spaceId: 'one', feedbackId: addresses[2], requestId: 'long-identity-status', status: 'addressed'};
  const saved = await f.client.setStatus(original);
  assert.equal(saved.state, 'saved'); assert.equal(saved.feedbackId, original.feedbackId);
  assert.deepEqual(await f.client.lookupRequest({spaceId: 'one', requestId: original.requestId}), {state: 'found', result: saved});
  assert.equal((await f.client.readFeedback({spaceId: 'one', feedbackId: original.feedbackId})).record.record.metadata.status, 'addressed');

  let dispatchedReads = 0;
  const checked = await openFeedbackClient({endpoint: f.endpoint, serverId: 'server', fetch: async incoming => {
    if (new URL(incoming.url).pathname.endsWith('/read')) dispatchedReads++;
    return fetch(incoming);
  }});
  for (const feedbackId of ['one/' + 'c'.repeat(16381), 'one/' + '界'.repeat(5461), 'one/\ud800', 'one/\udc00']) {
    await assert.rejects(checked.readFeedback({spaceId: 'one', feedbackId}), /Invalid Feedback request/);
    const response = await fetch(f.endpoint + 'api/v1/feedback-service/read', {method: 'POST',
      headers: {'content-type': 'application/json', 'x-feedback-server-id': 'server'}, body: JSON.stringify({spaceId: 'one', feedbackId})});
    assert.equal(response.status, 400, 'Direct HTTP applies the same byte and exact Unicode boundary');
  }
  assert.equal(dispatchedReads, 0, 'The Client refuses invalid identities before network dispatch');
});

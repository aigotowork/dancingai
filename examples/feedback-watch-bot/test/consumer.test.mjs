import test from 'node:test';
import assert from 'node:assert/strict';
import {openPageConsumer, UnknownDispatchError} from '../consumer.mjs';

const endpoint = 'http://127.0.0.1:43210/team/inspect/';
const coverage = {selection: {include: ['.'], exclude: []}, complete: false, truncated: true, observation: 'database', formats: [], omissions: [],
  ignore: {policy: 'none', sources: []}, freshness: 'database-read', change_detection: 'database'};
const page = () => ({state: 'page', serverId: 'server', spaceId: 'space', items: [{kind: 'summary', address: 'feedback/a.md', schema: 'feedback-annotation', model: 'supported', omittedFields: []}],
  roundEnd: true, scanned: 1, observedAt: new Date().toISOString(), binding: {epoch: 'epoch', scope: 'opaque'}, coverage, diagnostics: []});
const detail = (fingerprint = 'original') => ({serverId: 'server', spaceId: 'space', feedbackId: 'feedback/a.md',
  record: {state: 'valid', fingerprint, record: {address: 'feedback/a.md', metadata: {schema: 'feedback-annotation', status: 'open'}, content: '[backend] Check actual body'}},
  attachments: {items: [{ref: 'evidence.json', resourceId: 'feedback/evidence.json'}], complete: false}, discussion: {}});
function fixture({read = async () => detail(), dispatch = async () => ({state: 'accepted'}), probe = async () => page(), maxKeys} = {}) {
  const events = [], deliveries = [], reads = [];
  const client = {portable: {feedback: {
    discover: async () => ({endpoint, server: {id: 'server'}, actor: {id: 'actor'}, spaces: [{id: 'space', capabilities: {observeCurrent: true}}]}),
    observeCurrent: probe,
    readFeedback: async (input, options) => {reads.push({input, options}); return read();},
  }}};
  const adapter = {route: task => ({ruleId: 'body-v1', target: task.detail.record.record.content.includes('[backend]') ? 'backend' : 'triage', inputVersion: task.detail.record.fingerprint}),
    dispatch: async (delivery, options) => {deliveries.push(delivery); return dispatch(delivery, options);}};
  return {events, deliveries, reads, open: signal => openPageConsumer({client, endpoint, spaceId: 'space', adapter, signal, maxKeys, onEvent: event => {events.push(event);}})};
}

test('unversioned summary uses real detail; routing/dedup retain partial coverage and material gaps', async () => {
  const f = fixture(), consumer = await f.open();
  await consumer.consumePage(page()); await consumer.consumePage(page());
  assert.equal(f.deliveries.length, 1); assert.equal(f.deliveries[0].target, 'backend');
  assert.equal(f.deliveries[0].task.detail.attachments.complete, false);
  assert.deepEqual(f.deliveries[0].task.observation.coverage, coverage);
  assert.equal(f.events.at(-1).kind, 'duplicate');
  assert.equal(f.reads.length, 3, 'duplicate candidates are re-read but not dispatched again');
});

test('same address with changed input routes again; summary/detail and pre-dispatch changes skip safely', async () => {
  let version = 'first'; const f = fixture({read: async () => detail(version)}), consumer = await f.open();
  await consumer.consumePage(page()); version = 'second'; await consumer.consumePage(page());
  assert.equal(f.deliveries.length, 2); assert.notEqual(f.deliveries[0].key, f.deliveries[1].key);
  const stale = page(); stale.items[0].fingerprint = 'stale'; await consumer.consumePage(stale);
  assert.equal(f.deliveries.length, 2); assert.equal(f.events.at(-1).reason, 'changed-since-page');
  let reads = 0; const changed = fixture({read: async () => detail(++reads === 1 ? 'first' : 'changed')});
  await (await changed.open()).consumePage(page());
  assert.equal(changed.deliveries.length, 0); assert.equal(changed.events.at(-1).reason, 'changed-before-dispatch');
});

test('unknown dispatch stops with original key and is never automatically replayed', async () => {
  const f = fixture({dispatch: async () => {throw new Error('Lost response');}}), consumer = await f.open();
  await assert.rejects(consumer.consumePage(page()), error => error instanceof UnknownDispatchError && error.key === f.deliveries[0].key);
  assert.equal(f.events.at(-1).receipt.state, 'unknown');
  await consumer.consumePage(page()); assert.equal(f.deliveries.length, 1);
});

test('foreign or withdrawn opaque binding is refused before detail/dispatch', async () => {
  const f = fixture({probe: async () => ({...page(), binding: {epoch: 'epoch', scope: 'another-authority'}})});
  await assert.rejects((await f.open()).consumePage(page()), /binding/);
  assert.equal(f.reads.length, 0); assert.equal(f.deliveries.length, 0);
});

test('cancellation reaches an entered dispatch and keeps unknown truthful', async () => {
  const stop = new AbortController(); let entered;
  const started = new Promise(resolve => {entered = resolve;});
  const f = fixture({dispatch: async (_delivery, {signal}) => {
    entered(); await new Promise(resolve => signal.addEventListener('abort', resolve, {once: true})); throw signal.reason;
  }});
  const consumer = await f.open(stop.signal), pending = consumer.consumePage(page());
  const rejected = assert.rejects(pending, UnknownDispatchError);
  await started; stop.abort(); await rejected;
  assert.equal(f.deliveries.length, 1); assert.equal(f.events.at(-1).receipt.state, 'unknown');
  assert.ok(f.reads.every(call => call.options.signal === stop.signal));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {openPageConsumer} from '../consumer.mjs';

// These controlled ports isolate rule/effect boundaries. Real SDK/CLI/HTTP
// source wiring remains covered by the separately accepted public.test.mjs.
async function controlled({route, dispatch = async () => ({state: 'accepted'}), maxKeys = 1000} = {}) {
  const endpoint = 'http://127.0.0.1:43210/team/inspect/', events = [], entered = [];
  let version = 'input-1';
  const page = {state: 'page', serverId: 'source', spaceId: 'space', items: [{kind: 'summary', address: 'a.md',
    schema: 'feedback-annotation', model: 'supported', omittedFields: []}], roundEnd: true, scanned: 1,
    observedAt: new Date().toISOString(), binding: {epoch: 'epoch', scope: 'opaque'}, diagnostics: [],
    coverage: {selection: {include: ['.'], exclude: []}, complete: true, truncated: false, observation: 'database', formats: [], omissions: [],
      ignore: {policy: 'none', sources: []}, freshness: 'database-read', change_detection: 'database'}};
  const client = {portable: {feedback: {
    discover: async () => ({endpoint, server: {id: 'source'}, actor: {id: 'reader'}, spaces: [{id: 'space', capabilities: {observeCurrent: true}}]}),
    observeCurrent: async () => page,
    readFeedback: async () => ({serverId: 'source', spaceId: 'space', feedbackId: 'a.md', record: {state: 'valid', fingerprint: version,
      record: {address: 'a.md', metadata: {schema: 'feedback-annotation', status: 'open'}, content: 'Actual rule input'}}}),
  }}};
  const adapter = {route: route ?? (task => ({ruleId: 'my-rule', target: 'my-agent', inputVersion: task.detail.record.fingerprint})),
    dispatch: async (delivery, options) => {entered.push(delivery); return dispatch(delivery, options);}};
  const consumer = await openPageConsumer({client, endpoint, spaceId: 'space', adapter, maxKeys, onEvent: event => {events.push(event);}});
  return {events, entered, consume: () => consumer.consumePage(page), change: next => {version = next;}};
}

test('nonmatching rules and invalid targets leave the dispatcher untouched and do not consume the input', async () => {
  let choice = 'no-match';
  const f = await controlled({route: task => choice === 'no-match' ? null : {
    ruleId: 'my-rule', target: choice === 'invalid' ? '  ' : 'my-agent', inputVersion: task.detail.record.fingerprint,
  }});
  await f.consume();
  assert.equal(f.events.at(-1).reason, 'no-rule'); assert.equal(f.entered.length, 0);
  choice = 'invalid';
  await assert.rejects(f.consume(), error => error instanceof TypeError && /target/.test(error.message));
  assert.equal(f.entered.length, 0, 'invalid local target cannot enter an external effect');
  choice = 'valid';
  await f.consume();
  assert.equal(f.entered.length, 1, 'the original input can still match after a no-effect rule decision');
});

test('a caller refuses an unknown target explicitly without replacement, changed key or automatic replay', async () => {
  const refusal = {state: 'refused', reason: 'target-not-managed-by-caller'};
  const f = await controlled({route: task => ({ruleId: 'my-rule', target: 'unknown-to-my-dispatcher', inputVersion: task.detail.record.fingerprint}),
    dispatch: async () => refusal});
  await f.consume();
  const event = f.events.at(-1), key = f.entered[0].key;
  assert.equal(event.kind, 'dispatch'); assert.deepEqual(event.receipt, refusal);
  assert.equal(event.key, key); assert.equal(event.target, 'unknown-to-my-dispatcher');
  await f.consume();
  assert.equal(f.entered.length, 1); assert.equal(f.events.at(-1).kind, 'duplicate');
  assert.equal(f.events.at(-1).key, key, 'a refusal never turns into a new request or fallback target');
});

test('capacity stops before a new effect without evicting the already admitted original key', async () => {
  const f = await controlled({maxKeys: 1});
  await f.consume();
  const key = f.entered[0].key;
  f.change('input-2');
  await assert.rejects(f.consume(), /memory key limit reached/);
  assert.equal(f.entered.length, 1, 'capacity failure must precede any new external effect');
  f.change('input-1'); await f.consume();
  assert.equal(f.entered.length, 1); assert.equal(f.events.at(-1).kind, 'duplicate');
  assert.equal(f.events.at(-1).key, key, 'capacity pressure cannot discard original admission and replay it');
});

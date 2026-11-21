/** Host waiter/exit tests use a fake owned child and existing deadlines, without starting a provider. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {EventEmitter} from 'node:events';
import {setImmediate as turn} from 'node:timers/promises';
import {FileFeedbackSession} from '../../dist/file-feedback/session.js';
import {FILE_LIMITS} from '../../dist/file-feedback/protocol.js';

class Child extends EventEmitter {
  connected = true; pid = 123; sent = []; kills = [];
  send(value, done) {this.sent.push(value); done?.(); if (value.operation === 'close') queueMicrotask(() => this.emit('message', {id: value.id, ok: true, value: null}));}
  disconnect() {this.connected = false; this.emit('disconnect');}
  kill(signal) {this.kills.push(signal); queueMicrotask(() => this.emit('exit', null, signal)); return true;}
}
const progress = (id, seq, patch = {}) => ({kind: 'progress', id, seq, suppressed: 0, dropped: 0,
  progress: {phase: 'view', view: 'current-annotations', progress: {contextId: 'context', epoch: 'epoch', attempt: 1, sequence: seq,
    kind: 'maintenance', stage: 'acquisition', position: 'checkpoint', elapsedMs: 1, omittedCounters: 0, suppressed: 0, ...patch}}});
async function setup(t, logger) {
  const child = new Child(), logs = [];
  const session = new FileFeedbackSession(child, () => ({}), (event, detail) => {logs.push({event, ...detail}); return logger?.(event, detail);});
  child.emit('message', {id: 0, ok: true, value: {root: '/fixture', configuration: {state: 'valid', workspace: {}}}}); await session.connection;
  t.after(async () => {child.emit('exit', 0, null); await session.close().catch(() => undefined);});
  return {child, logs, session};
}
const result = {items: [], coverage: {complete: true, truncated: false}, diagnostics: [], evidence: {diagnostics: {total: 0}},
  observations: [{receipt: {contextId: 'context', epoch: 'epoch', generation: 1, completedAt: 'earlier'}}]};

test('progress never settles a request; stale, malformed and other-epoch frames do not replace latest', async t => {
  const {child, logs, session} = await setup(t, event => {if (event === 'query.progress') throw new Error('log observer');});
  let settled = false;
  const request = session.call('all', {limit: 50}).then(value => {settled = true; return value;});
  child.emit('message', progress(1, 1));
  child.emit('message', progress(1, 1)); child.emit('message', progress(1, 2, {epoch: 'different'}));
  child.emit('message', progress(99, 2)); child.emit('message', progress(1, 2, {generation: 2}));
  await turn(); assert.equal(settled, false); assert.equal(logs.filter(item => item.event === 'query.progress').length, 1);
  child.emit('message', {id: 1, ok: true, value: result}); assert.deepEqual(await request, result);
  child.emit('message', progress(1, 3)); assert.equal(session.available, true);
  const next = session.call('relative', {path: '/fixture/file.md'});
  child.emit('message', progress(1, 4)); child.emit('message', {id: 2, ok: true, value: 'file.md'});
  assert.equal(await next, 'file.md');
});

test('timeout keeps last actually received attempt apart from accepted generation and confirms forced exit', async t => {
  t.mock.timers.enable({apis: ['setTimeout', 'Date'], now: 0});
  const {child, logs, session} = await setup(t);
  const first = session.call('all', {limit: 50}); child.emit('message', {id: 1, ok: true, value: result}); await first;
  const second = session.call('all', {limit: 50}), failed = assert.rejects(second, /读取超时/);
  child.emit('message', progress(2, 1)); t.mock.timers.tick(60_000);
  child.emit('message', progress(2, 2, {attempt: 2})); t.mock.timers.tick(60_000); await failed;
  const timeout = logs.find(item => item.event === 'request.timeout');
  assert.equal(timeout.elapsedMs, FILE_LIMITS.scanMs); assert.equal(timeout.attemptedWork.status, 'received');
  assert.equal(timeout.attemptedWork.frame.progress.progress.attempt, 2);
  assert.deepEqual(timeout.lastObservedAcceptedReceipt, result.observations[0].receipt);
  assert.equal('generation' in timeout.attemptedWork.frame.progress.progress, false);
  child.emit('message', progress(2, 3)); await assert.rejects(session.call('all', {limit: 50}), /closed/);
  const closing = session.close(), closeFailed = assert.rejects(closing, /已确认终止/);
  await turn(); assert.equal(child.kills.length, 0); t.mock.timers.tick(FILE_LIMITS.closeMs); await turn(); await closeFailed;
  assert.deepEqual(child.kills, ['SIGKILL']); assert.equal(session.hasExited, true);
  assert.equal(child.sent.some(item => item.operation === 'close'), false);
  assert.ok(logs.some(item => item.event === 'child.exit' && item.signal === 'SIGKILL'));
});

test('timeout with no progress reports unavailable without manufacturing counters', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const {child, logs, session} = await setup(t);
  const request = assert.rejects(session.call('relative', {path: '/fixture/file.md'}), /读取超时/);
  t.mock.timers.tick(FILE_LIMITS.requestMs); await request;
  const event = logs.find(item => item.event === 'request.timeout');
  assert.deepEqual(event.attemptedWork, {status: 'unavailable', discarded: 0}); assert.equal(event.lastObservedAcceptedReceipt, null);
  child.emit('exit', 0, null); await session.close();
});

test('scope close cancels an owned read and expires its child without dispatching another request', async t => {
  const {child, session} = await setup(t);
  const request = assert.rejects(session.call('all', {limit: 50}), /原读取已取消/);
  const closing = session.close();
  assert.equal(child.connected, false);
  child.emit('exit', 0, null);
  await Promise.all([request, closing]);
  assert.deepEqual(child.sent.map(value => value.operation), ['all']);
  await assert.rejects(session.call('all', {limit: 50}), /closed/);
});

test('scope close drains an admitted unknown write once without cancelling or replaying it', async t => {
  const {child, session} = await setup(t);
  const request = assert.rejects(session.call('status', {address: 'comment.yaml', status: 'resolved'}), /unknown effect/);
  const closing = session.close();
  assert.equal(child.connected, true);
  child.emit('message', {id: 1, ok: false, error: 'unknown effect'});
  await request; await turn();
  child.emit('exit', 0, null); await closing;
  assert.deepEqual(child.sent.map(value => value.operation), ['status', 'close']);
});

test('parallel calls retain independent progress and a direct result settles before an indexed response', async t => {
  const {child, logs, session} = await setup(t);
  const replies = session.call('responses', {address: 'owner.yaml'}), list = session.call('all', {limit: 50});
  const direct = session.call('read', {address: 'owner.yaml'});
  child.emit('message', progress(1, 1)); child.emit('message', progress(2, 1, {contextId: 'other-context'}));
  child.emit('message', {id: 3, ok: true, value: {address: 'owner.yaml'}});
  assert.deepEqual(await direct, {address: 'owner.yaml'});
  assert.deepEqual(logs.filter(item => item.event === 'query.progress').map(item => [item.frame.id, item.frame.progress.progress.contextId]), [[1, 'context'], [2, 'other-context']]);
  child.emit('message', {id: 2, ok: true, value: result}); child.emit('message', {id: 1, ok: true, value: result});
  await Promise.all([replies, list]);
});

test('closing concurrent reads and a write drains the write before cancelling reads without replay', async t => {
  const {child, session} = await setup(t);
  const reading = assert.rejects(session.call('all', {limit: 50}), /原读取已取消/);
  const writing = session.call('status', {address: 'owner.yaml', status: 'resolved'});
  const closing = session.close();
  assert.equal(child.connected, true);
  child.emit('message', {id: 2, ok: true, value: {ok: true, value: {address: 'owner.yaml'}}});
  assert.equal((await writing).ok, true); await turn();
  assert.equal(child.connected, false); child.emit('exit', 0, null);
  await Promise.all([reading, closing]); assert.deepEqual(child.sent.map(item => item.operation), ['all', 'status']);
});

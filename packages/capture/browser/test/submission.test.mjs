import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runtime, intent, memoryStore, session } from './fixtures/project-c04-fenu.mjs';

test('first dispatch stages exact acquired bytes, invokes injected verifier, and never submits Review', async () => {
  const original = intent({ size: 4096 }), store = memoryStore(), active = session(original);
  await store.add(original);
  const result = await runtime.dispatchBrowserCapture(store, active, original.id);
  assert.equal(result.status, 'committed'); assert.equal(result.localRecord, 'saved');
  assert.deepEqual(active.calls.stage[0].bytes, original.facts.attachments[0].bytes);
  assert.equal(active.calls.submit.length, 1); assert.equal(active.calls.verify.length, 1);
  assert.equal(active.calls.submit[0].clientMutationId, original.key.clientMutationId);
  assert.equal(active.calls.actions.length, 0);
});
test('concurrent UIs admit at most one original capture dispatch', async () => {
  const original = intent(), store = memoryStore(), active = session(original); await store.add(original);
  await Promise.all([runtime.dispatchBrowserCapture(store, active, original.id), runtime.dispatchBrowserCapture(store, active, original.id)]);
  assert.equal(active.calls.submit.length, 1);
});
test('lost commit reply and worker restart recover only the original receipt', async () => {
  const original = intent({ size: 1024 }), store = memoryStore();
  const active = session(original, { async submitCapture() { throw new Error('native disconnected after commit'); } });
  await store.add(original); assert.equal((await runtime.dispatchBrowserCapture(store, active, original.id)).status, 'unknown');
  const restarted = session(original);
  const result = await runtime.recoverBrowserCapture(store, restarted, original.id);
  assert.equal(result.status, 'committed'); assert.equal(restarted.calls.submit.length, 0); assert.equal(restarted.calls.stage.length, 0);
  assert.deepEqual(restarted.calls.lookup[0], original.key);
  assert.deepEqual((await store.get(original.id)).intent, original);
});
test('not-found, expired and unavailable preserve unknown without restage or replay', async () => {
  for (const status of ['not-found', 'expired', 'unavailable']) {
    const original = intent({ size: 24, id: `original-${status}` }), store = memoryStore(), record = await store.add(original);
    await store.compare(original.id, record.revision, { status: 'dispatching', stages: [] });
    const active = session(original, { async lookupReceipt() { return { ok: true, value: { status, key: original.key, reason: 'retention expired', replaySafeUntil: '2027-01-01T00:00:00.000Z' } }; } });
    assert.equal((await runtime.recoverBrowserCapture(store, active, original.id)).status, 'unknown');
    assert.equal(active.calls.submit.length + active.calls.stage.length, 0);
    assert.deepEqual((await store.get(original.id)).intent, original);
  }
});
test('mismatched verifier receipt stays unknown; verifier semantics are not copied', async () => {
  const original = intent(), store = memoryStore(), active = session(original); await store.add(original);
  active.verifyCaptureReceipt = () => ({ ok: false, error: { code: 'validation', message: 'original signature does not match' } });
  assert.equal((await runtime.dispatchBrowserCapture(store, active, original.id)).status, 'unknown');
  assert.notEqual((await store.get(original.id)).delivery.status, 'committed');
});
test('authoritative committed with local recording failure stays committed and recoverable', async () => {
  const original = intent(), store = memoryStore(), active = session(original); await store.add(original); store.fault.commit = true;
  const result = await runtime.dispatchBrowserCapture(store, active, original.id);
  assert.equal(result.status, 'committed'); assert.equal(result.localRecord, 'failed');
  store.fault.commit = false;
  assert.equal((await runtime.recoverBrowserCapture(store, active, original.id)).status, 'committed');
  assert.equal(active.calls.submit.length, 1);
});
test('wrong full actor/provider target, pre-dispatch cancel and expired stage never produce a capture write', async () => {
  const original = intent({ size: 20 }), store = memoryStore(), active = session(original); await store.add(original);
  active.target.actor.displayName = 'not-original';
  assert.equal((await runtime.dispatchBrowserCapture(store, active, original.id)).status, 'not-dispatched');
  active.target = structuredClone(original.target);
  assert.equal((await runtime.dispatchBrowserCapture(store, active, original.id, AbortSignal.abort())).status, 'not-dispatched');
  active.client.stageAttachment = async input => ({ ok: true, value: { status: 'expired', stageKey: input.stageKey, reason: 'Expired original stage' } });
  assert.equal((await runtime.dispatchBrowserCapture(store, active, original.id)).status, 'unknown');
  assert.equal(active.calls.submit.length, 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { callClientCommand, callClientQuery, parseClientReceiptLookup, parseClientCommandRequest } from '@dancingai/feedback/clients';
import { key, initialization, receipt, committed, value } from './boundary-fixtures.mjs';

const ok = input => ({ ok: true, value: input });
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const flush = () => new Promise(resolve => setImmediate(resolve));
const listeners = controller => getEventListeners(controller.signal, 'abort').length;

test('pre-dispatch command/query cancellation never calls the injected callback', async () => {
  const controller = new AbortController(); controller.abort();
  let count = 0;
  const dispatch = async () => { count++; throw Error('not reached'); };
  const command = await callClientCommand(key('initializeProject'), dispatch, { signal: controller.signal });
  assert.equal(command.status, 'rejected'); assert.equal(command.error.code, 'cancelled');
  const query = await callClientQuery(dispatch, ok, { signal: controller.signal });
  assert.equal(query.ok, false); assert.equal(query.error.code, 'cancelled');
  assert.equal(count, 0); assert.equal(listeners(controller), 0);
});

test('confirmed command values and canonical rejections pass through exactly once', async () => {
  const results = [committed('initializeProject', initialization), { status: 'unknown', key: key('initializeProject'), cause: 'commit-unconfirmed' }, { status: 'rejected', error: { kind: 'domain', error: { code: 'version-conflict', message: 'exists', retryable: false, details: { expected: 'absent', actual: 'exists' } } } }, { status: 'rejected', error: { kind: 'application', code: 'stage-not-ready', message: 'pending', retryable: true } }];
  for (const result of results) {
    let calls = 0;
    const controller = new AbortController();
    assert.deepEqual(await callClientCommand(key('initializeProject'), async () => { calls++; return result; }, { signal: controller.signal }), result);
    assert.equal(calls, 1); assert.equal(listeners(controller), 0);
  }
});

test('throws and promise rejection after callback entry are unknown, without retry', async () => {
  for (const dispatch of [() => { throw Error('sync'); }, () => Promise.reject(Error('async'))]) {
    let calls = 0;
    const result = await callClientCommand(key('initializeProject'), () => { calls++; return dispatch(); });
    assert.deepEqual(result, { status: 'unknown', key: key('initializeProject'), cause: 'transport' });
    assert.equal(calls, 1);
  }
});

test('malformed response and wrong-scope receipt are invalid-response after possible commit', async () => {
  const wrong = committed('initializeProject', initialization); wrong.receipt.key.projectId = 'foreign';
  for (const response of [{ status: 'committed' }, wrong, { status: 'rejected', error: 'server stack' }]) {
    const result = await callClientCommand(key('initializeProject'), async () => response);
    assert.deepEqual(result, { status: 'unknown', key: key('initializeProject'), cause: 'invalid-response' });
  }
});

test('post-dispatch abort settles unknown, releases listener and observes a late rejection', async () => {
  const controller = new AbortController(); const pending = deferred();
  let count = 0; let settlements = 0; const unhandled = [];
  const onUnhandled = reason => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const promise = callClientCommand(key('initializeProject'), () => { count++; return pending.promise; }, { signal: controller.signal }).then(result => { settlements++; return result; });
    assert.equal(count, 1); assert.equal(listeners(controller), 1);
    controller.abort();
    assert.deepEqual(await promise, { status: 'unknown', key: key('initializeProject'), cause: 'cancelled' });
    assert.equal(listeners(controller), 0);
    pending.reject(Error('late provider rejection')); await flush();
    assert.equal(settlements, 1); assert.equal(count, 1); assert.deepEqual(unhandled, []);
  } finally { process.removeListener('unhandledRejection', onUnhandled); }
});

test('synchronous abort during dispatch still observes its returned promise', async () => {
  const controller = new AbortController(); const pending = deferred();
  const result = await callClientCommand(key('initializeProject'), () => { controller.abort(); return pending.promise; }, { signal: controller.signal });
  assert.equal(result.status, 'unknown'); assert.equal(result.cause, 'cancelled');
  pending.reject(Error('later')); await flush(); assert.equal(listeners(controller), 0);
});

test('late success after abort cannot replace a terminal result or a different mutation', async () => {
  const controller = new AbortController(); const pending = deferred();
  const originalKey = key('initializeProject');
  const waiting = callClientCommand(originalKey, () => pending.promise, { signal: controller.signal });
  originalKey.clientMutationId = 'new-edit';
  controller.abort(); const cancelled = await waiting;
  assert.equal(cancelled.key.clientMutationId, key('initializeProject').clientMutationId);
  pending.resolve(committed('initializeProject', initialization)); await flush();
  assert.equal(cancelled.status, 'unknown'); assert.equal(cancelled.cause, 'cancelled');
  assert.equal(Object.isFrozen(cancelled.key), true);
});

test('a completed response wins over subsequent cancellation', async () => {
  const controller = new AbortController();
  const result = await callClientCommand(key('initializeProject'), async () => committed('initializeProject', initialization), { signal: controller.signal });
  controller.abort();
  assert.equal(result.status, 'committed'); assert.equal(listeners(controller), 0);
});

test('query failures never become not-found or an empty page', async () => {
  const provider = { kind: 'provider', code: 'unavailable', message: 'database unavailable', retryable: true };
  assert.deepEqual(await callClientQuery(async () => ({ ok: false, error: provider }), ok), { ok: false, error: provider });
  assert.equal((await callClientQuery(() => Promise.reject(Error('offline')), ok)).error.code, 'transport-unavailable');
  assert.equal((await callClientQuery(async () => ({ ok: true, value: 1 }), () => ({ ok: false, error: { code: 'validation', message: 'bad value', retryable: false } }))).error.code, 'invalid-response');
  assert.equal((await callClientQuery(async () => ({ ok: true, value: 1 }), () => { throw Error('decoder'); })).error.code, 'invalid-response');
});

test('query post-dispatch cancellation observes late result and releases listener', async () => {
  const pending = deferred(); const controller = new AbortController(); let decoded = 0;
  const promise = callClientQuery(() => pending.promise, input => { decoded++; return ok(input); }, { signal: controller.signal });
  controller.abort(); assert.equal((await promise).error.code, 'cancelled');
  pending.resolve({ ok: true, value: 5 }); await flush();
  assert.equal(decoded, 0); assert.equal(listeners(controller), 0);
});

test('unknown then existing receipt lookup preserves the original frozen plan without writes', async () => {
  const request = value(parseClientCommandRequest('initializeProject', { initialization, clientMutationId: key('initializeProject').clientMutationId }));
  const serialized = JSON.stringify(request); let writes = 0; let lookups = 0;
  const client = { lookupReceipt: async lookupKey => { lookups++; return { ok: true, value: { status: 'found', receipt: { ...receipt('initializeProject', initialization), key: lookupKey } } }; } };
  const unknown = await callClientCommand(key('initializeProject'), async () => { writes++; throw Error('response lost'); });
  const found = await callClientQuery(() => client.lookupReceipt(unknown.key), input => parseClientReceiptLookup(unknown.key, input));
  assert.equal(found.ok, true); assert.equal(found.value.status, 'found'); assert.deepEqual(found.value.receipt.value, initialization);
  assert.equal(JSON.stringify(request), serialized); assert.equal(writes, 1); assert.equal(lookups, 1);
  for (const lookup of [{ status: 'not-found', key: unknown.key }, { status: 'expired', key: unknown.key }, { status: 'unavailable', key: unknown.key, reason: 'offline' }]) {
    const observed = await callClientQuery(async () => ({ ok: true, value: lookup }), input => parseClientReceiptLookup(unknown.key, input));
    assert.equal(observed.value.status, lookup.status); assert.equal(writes, 1); assert.equal(JSON.stringify(request), serialized);
  }
});

test('separate caller invocations are not mistaken for a durable deduplication service', async () => {
  let count = 0;
  for (let i = 0; i < 2; i++) await callClientCommand(key('initializeProject'), async () => { count++; return committed('initializeProject', initialization); });
  assert.equal(count, 2, 'Only the authoritative provider may deduplicate separate invocations');
});

test('invalid command key is rejected before callback entry', async () => {
  let count = 0;
  const result = await callClientCommand({ ...key('initializeProject'), clientMutationId: '' }, async () => { count++; return committed('initializeProject', initialization); });
  assert.equal(result.status, 'rejected'); assert.equal(result.error.kind, 'domain'); assert.equal(result.error.error.code, 'validation'); assert.equal(count, 0);
});

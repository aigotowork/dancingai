import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { createHash } from 'node:crypto';
import { buildCaptureDraft, createPacket, submitReview, summarizeEvidence } from '@dancingai/feedback/history-model';
import { crossSourceReviewFixture as cross, fixtureContext } from '@dancingai/feedback/model/fixtures';
import { parseEvidencePayload, parsePacketPage, readPacketPages } from '../../dist/clients/packet-reader.js';
import { parseClientQueryResult } from '../../dist/clients/boundary.js';

const ok = value => ({ ok: true, value });
const value = result => { assert.equal(result.ok, true, JSON.stringify(result)); return result.value; };
const failed = (result, code) => { assert.equal(result.ok, false); assert.equal(result.error.code, code); return result.error; };
async function collect(iterable) { const results = []; for await (const result of iterable) results.push(result); return results; }
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }

function fixture() {
  const context = fixtureContext();
  const annotations = cross.input.captures.map(f => value(buildCaptureDraft(f.input.capture, context)).annotation);
  const submitted = value(submitReview({ review: cross.input.review, annotations, expectedVersion: 1, submittedBy: cross.input.actor, submittedAt: cross.input.createdAt, clientMutationId: cross.input.submitMutationId }));
  const bundle = value(createPacket({
    packetId: cross.input.packetId, ...submitted, threads: cross.input.threads,
    evidence: new Map(cross.input.captures.flatMap(f => f.input.capture.evidence.map(e => [e.evidenceId, summarizeEvidence(e)]))),
    createdAt: cross.input.createdAt, schemaVersion: '0.1', readPolicy: 'on-demand-evidence', clientMutationId: cross.input.packetMutationId,
  }));
  const { packet, items } = bundle;
  const item = index => ({ status: 'item', itemId: packet.itemIds[index], item: items[index], gaps: [] });
  const gap = { status: 'gap', itemId: packet.itemIds[1], gaps: [{ itemId: packet.itemIds[1], code: 'annotation-unavailable', description: 'The historical second member is unavailable', blocking: true }] };
  const first = { packetId: packet.packetId, snapshotId: packet.packetId, startIndex: 0, slots: [item(0), gap], nextCursor: 'after-two-slots' };
  const last = { packetId: packet.packetId, snapshotId: packet.packetId, startIndex: 2, slots: [item(2)], nextCursor: null };
  const calls = [];
  const client = {
    projectId: packet.projectId,
    async readPacket(id, options) { calls.push({ method: 'metadata', id, options }); return ok(packet); },
    async readPacketItems(input, options) {
      calls.push({ method: 'page', input, options });
      assert.equal(input.packetId, packet.packetId);
      assert.equal(input.pageSize, 2);
      assert.ok(input.cursor === undefined || input.cursor === 'after-two-slots');
      return ok(input.cursor === undefined ? first : last);
    },
    async readEvidence() { assert.fail('Page iteration must never fetch evidence'); },
  };
  return { packet, items, first, last, calls, client };
}
const read = f => readPacketPages(f.client, f.packet.packetId, { pageSize: 2 });

test('demand-driven two pages preserve the middle gap, offsets and terminal cursor', async () => {
  const f = fixture();
  const iterator = read(f);
  assert.equal(f.calls.length, 0);
  const first = value((await iterator.next()).value);
  assert.deepEqual(f.calls.map(call => call.method), ['metadata', 'page']);
  assert.deepEqual(first.slots.map(slot => slot.status), ['item', 'gap']);
  assert.equal(first.slots[1].itemId, f.packet.itemIds[1]);
  assert.equal(first.startIndex, 0);
  await Promise.resolve();
  assert.equal(f.calls.length, 2, 'No page prefetch while the consumer is paused');
  const last = value((await iterator.next()).value);
  assert.equal(last.startIndex, 2);
  assert.equal(last.nextCursor, null);
  assert.deepEqual([...first.slots, ...last.slots].map(slot => slot.itemId), f.packet.itemIds);
  assert.deepEqual(f.calls[2].input, { packetId: f.packet.packetId, pageSize: 2, cursor: 'after-two-slots' });
  assert.equal((await iterator.next()).done, true);
  assert.equal(f.calls.length, 3);
});

test('return and consumer break release the iterator without fetching another page', async () => {
  for (const mode of ['return', 'break']) {
    const f = fixture();
    if (mode === 'return') { const iterator = read(f); await iterator.next(); await iterator.return(); assert.equal((await iterator.next()).done, true); }
    else { for await (const page of read(f)) { value(page); break; } }
    assert.deepEqual(f.calls.map(call => call.method), ['metadata', 'page']);
  }
});

test('the empty Packet still requires a terminal page', async () => {
  const f = fixture();
  f.client.readPacket = async () => ok({ ...f.packet, itemIds: [], sourceSnapshot: [] });
  f.client.readPacketItems = async () => ok({ ...f.first, slots: [], nextCursor: null });
  const pages = await collect(read(f));
  assert.equal(pages.length, 1);
  assert.deepEqual(value(pages[0]).slots, []);
});

const badPages = [
  ['changed packet', f => ({ ...f.first, packetId: 'other', snapshotId: 'other' })],
  ['changed snapshot', f => ({ ...f.first, snapshotId: 'other' })],
  ['skipped offset', f => ({ ...f.first, startIndex: 1 })],
  ['fractional offset', f => ({ ...f.first, startIndex: 0.5 })],
  ['unsafe offset', f => ({ ...f.first, startIndex: Number.MAX_SAFE_INTEGER + 1 })],
  ['duplicate slots', f => ({ ...f.first, slots: [f.first.slots[0], f.first.slots[0]] })],
  ['out of order', f => ({ ...f.first, slots: [...f.first.slots].reverse() })],
  ['premature terminal', f => ({ ...f.first, nextCursor: null })],
  ['empty continuation', f => ({ ...f.first, slots: [] })],
  ['oversized page', f => ({ ...f.first, slots: [...f.first.slots, ...f.last.slots], nextCursor: null })],
  ['empty gap reasons', f => ({ ...f.first, slots: [f.first.slots[0], { ...f.first.slots[1], gaps: [] }] })],
  ['gap exposing item', f => ({ ...f.first, slots: [f.first.slots[0], { ...f.first.slots[1], item: f.items[1] }] })],
  ['gap for wrong item', f => ({ ...f.first, slots: [{ ...f.first.slots[1], gaps: [{ ...f.first.slots[1].gaps[0], itemId: 'other' }] }] })],
  ['unknown field', f => ({ ...f.first, latest: true })],
  ['slot/item mismatch', f => ({ ...f.first, slots: [{ ...f.first.slots[0], item: f.items[2] }] })],
  ['current version substituted', f => ({ ...f.first, slots: [{ ...f.first.slots[0], item: { ...f.items[0], annotation: { ...f.items[0].annotation, version: f.items[0].annotation.version + 1 } } }, f.first.slots[1]] })],
  ['wrong annotation substituted', f => ({ ...f.first, slots: [{ ...f.first.slots[0], item: { ...f.items[0], annotation: { ...f.items[0].annotation, annotationId: 'other' } } }, f.first.slots[1]] })],
  ['wrong project substituted', f => ({ ...f.first, slots: [{ ...f.first.slots[0], item: { ...f.items[0], annotation: { ...f.items[0].annotation, projectId: 'other' } } }, f.first.slots[1]] })],
  ['current revision substituted', f => {
    const target = { ...f.items[0].target, revisionId: 'current-revision' };
    return { ...f.first, slots: [{ ...f.first.slots[0], item: { ...f.items[0], target, annotation: { ...f.items[0].annotation, target } } }, f.first.slots[1]] };
  }],
];
for (const [name, mutate] of badPages) test(`invalid response stops once: ${name}`, async () => {
  const f = fixture(); let calls = 0;
  f.client.readPacketItems = async () => { calls++; return ok(mutate(f)); };
  const results = await collect(read(f));
  assert.equal(results.length, 1); failed(results[0], 'invalid-response'); assert.equal(calls, 1);
});

test('repeated/backward cursors and continuation past the manifest fail before yielding the bad page', async () => {
  for (const cursor of ['after-two-slots', 'unexpected-third-page']) {
    const f = fixture(); f.last.nextCursor = cursor;
    const results = await collect(read(f));
    assert.equal(results.length, 2); value(results[0]); failed(results[1], 'invalid-response');
    assert.equal(f.calls.length, 3);
  }
  const f = fixture();
  f.client.readPacketItems = async ({ cursor }) => {
    if (!cursor) return ok({ ...f.first, slots: [f.first.slots[0]], nextCursor: 'cursor-a' });
    return ok({ ...f.first, startIndex: 1, slots: [f.first.slots[1]], nextCursor: 'cursor-a' });
  };
  const results = await collect(read(f));
  assert.equal(results.length, 2); failed(results[1], 'invalid-response');
});

const queryErrors = [
  { kind: 'domain', error: { code: 'packet-expired', message: 'Whole Packet expired', retryable: false } },
  { kind: 'domain', error: { code: 'permission-denied', message: 'Whole Packet denied', retryable: false } },
  { kind: 'application', code: 'query-cursor-invalid', message: 'Wrong Packet cursor', retryable: false, details: { scope: 'packet' } },
  { kind: 'application', code: 'query-snapshot-expired', message: 'Query lease expired', retryable: false, details: { packetId: cross.input.packetId } },
  { kind: 'provider', code: 'unavailable', message: 'Metadata offline', retryable: true },
];
for (const error of queryErrors) test(`preserves query error and stops: ${error.code ?? error.error.code}`, async () => {
  for (const phase of ['metadata', 'first-page', 'later-page']) {
    const f = fixture(); const failure = { ok: false, error }; let pageCalls = 0;
    if (phase === 'metadata') f.client.readPacket = async () => failure;
    f.client.readPacketItems = async () => { pageCalls++; return phase === 'later-page' && pageCalls === 1 ? ok(f.first) : failure; };
    assert.deepEqual(await collect(read(f)), phase === 'later-page' ? [ok(f.first), failure] : [failure]);
    assert.equal(pageCalls, phase === 'metadata' ? 0 : phase === 'first-page' ? 1 : 2);
  }
});

test('metadata scope/malformed envelopes fail without reading items', async () => {
  for (const response of [{ ok: true }, ok({ ...fixture().packet, packetId: 'other' }), ok({ ...fixture().packet, projectId: 'other' }), { ok: false, error: { kind: 'invented' } }]) {
    const f = fixture(); f.client.readPacket = async () => response;
    const results = await collect(read(f));
    assert.equal(results.length, 1); failed(results[0], 'invalid-response'); assert.equal(f.calls.length, 0);
  }
});

test('invalid page size fails locally without I/O', async () => {
  for (const pageSize of [0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const f = fixture(); const results = await collect(readPacketPages(f.client, f.packet.packetId, { pageSize }));
    assert.equal(results.length, 1); assert.equal(results[0].error.kind, 'domain'); assert.equal(results[0].error.error.code, 'validation'); assert.equal(f.calls.length, 0);
  }
});

test('pre-abort and cancellation between pages prevent subsequent dispatch', async () => {
  for (const phase of ['before', 'between']) {
    const f = fixture(); const controller = new AbortController();
    const iterator = readPacketPages(f.client, f.packet.packetId, { pageSize: 2, signal: controller.signal });
    if (phase === 'between') { value((await iterator.next()).value); assert.equal(getEventListeners(controller.signal, 'abort').length, 0); }
    controller.abort(); failed((await iterator.next()).value, 'cancelled');
    assert.equal((await iterator.next()).done, true);
    assert.equal(f.calls.length, phase === 'before' ? 0 : 2);
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  }
});

test('in-flight abort settles promptly, detaches listeners and observes late rejections', async () => {
  for (const phase of ['metadata', 'page']) {
    const f = fixture(); const controller = new AbortController(); const pending = deferred(); const started = deferred();
    f.client[phase === 'metadata' ? 'readPacket' : 'readPacketItems'] = (_input, options) => {
      assert.equal(options.signal, controller.signal); started.resolve(); return pending.promise;
    };
    const iterator = readPacketPages(f.client, f.packet.packetId, { pageSize: 2, signal: controller.signal });
    const next = iterator.next(); await started.promise;
    assert.equal(getEventListeners(controller.signal, 'abort').length, 1);
    controller.abort(); failed((await next).value, 'cancelled');
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
    pending.reject(new Error('Late provider failure after cancellation'));
    assert.equal((await iterator.next()).done, true);
    await new Promise(resolve => setImmediate(resolve));
  }
});

test('sync throws and async query failures become transport errors', async () => {
  for (const dispatch of [() => { throw new Error('offline'); }, () => Promise.reject(new Error('offline'))]) {
    const f = fixture(); f.client.readPacket = dispatch;
    const results = await collect(read(f)); assert.equal(results.length, 1); failed(results[0], 'transport-unavailable');
  }
});

test('decoders preserve explicit gap metadata and reject malformed JSON', () => {
  const f = fixture();
  assert.deepEqual(value(parsePacketPage(f.first)), f.first);
  for (const bad of [null, { ...f.first, slots: [f.first.slots[0], ,] }, { ...f.first, slots: [{ ...f.first.slots[0], gaps: [{ code: 'unknown', description: 'gap', blocking: true }] }] }]) failed(parsePacketPage(bad), 'validation');
});

const ref = { evidenceId: 'selected-evidence', revisionId: 'frozen-revision' };
const bytes = new TextEncoder().encode('\uFEFFold\r\n😀');
const manifest = { digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`, byteLength: bytes.byteLength, mediaType: 'text/plain', representation: { kind: 'text', encoding: 'utf-8', newline: 'crlf', bom: true } };

test('evidence preserves actual bytes, Core manifest and independent byte ownership', () => {
  const input = { status: 'bytes', ref, bytes: new Uint8Array(bytes), manifest: structuredClone(manifest) };
  const parsed = value(parseClientQueryResult(ok(input), raw => parseEvidencePayload(ref, raw)));
  const payload = value(parsed);
  assert.deepEqual(payload, input);
  input.bytes.fill(0); input.manifest.representation.bom = false;
  assert.deepEqual(payload.bytes, bytes); assert.deepEqual(payload.manifest, manifest);
  assert.equal(createHash('sha256').update(payload.bytes).digest('hex'), manifest.digest.slice(7));
});

test('inline, structured and external evidence preserve their original representation', () => {
  for (const content of [{ kind: 'inline-text', text: 'historical\r\n😀' }, { kind: 'structured', value: { missing: null, selected: [true, 2] } }, { kind: 'external', uri: 'https://evidence.invalid/frozen', expiresAt: '2026-09-23T01:00:00.000Z' }]) {
    const payload = { status: 'available', ref, content };
    assert.deepEqual(value(parseEvidencePayload(ref, payload)), payload);
  }
});

test('evidence rejects mismatched refs in every branch, malformed bytes, manifests and storage paths', () => {
  const variants = [
    { status: 'bytes', ref, bytes, manifest },
    { status: 'available', ref, content: { kind: 'inline-text', text: 'old\r\n😀' } },
    { status: 'unavailable', ref, description: 'Historical bytes were removed later' },
    { status: 'forbidden', ref, description: 'Access was revoked later' },
  ];
  for (const payload of variants) {
    value(parseEvidencePayload(ref, payload));
    for (const wrongRef of [{ ...ref, evidenceId: 'other' }, { ...ref, revisionId: 'current-revision' }]) failed(parseEvidencePayload(ref, { ...payload, ref: wrongRef }), 'validation');
  }
  for (const payload of [
    { ...variants[0], bytes: Array.from(bytes) }, { ...variants[0], bytes: bytes.slice(1) },
    { ...variants[0], manifest: { ...manifest, digest: 'sha256:bad' } },
    { ...variants[0], manifest: { ...manifest, representation: { kind: 'text', encoding: 'guess' } } },
    { ...variants[0], latest: true }, { status: 'available', ref, content: { kind: 'blob', blobRef: '/private/storage', byteLength: bytes.length } },
  ]) failed(parseEvidencePayload(ref, payload), 'validation');
});

test('later unavailable/forbidden evidence does not rewrite captured completeness or digest', () => {
  const summary = Object.freeze({ ...ref, completeness: 'complete', digest: manifest.digest, role: 'primary', mediaType: manifest.mediaType });
  for (const status of ['unavailable', 'forbidden']) {
    const payload = { status, ref, description: `${status} after the original capture` };
    const requestedRef = { evidenceId: summary.evidenceId, revisionId: summary.revisionId };
    assert.deepEqual(value(value(parseClientQueryResult(ok(payload), raw => parseEvidencePayload(requestedRef, raw)))), payload);
    assert.equal(summary.completeness, 'complete'); assert.equal(summary.digest, manifest.digest);
  }
});

test('fake protocol retains frozen body/thread when unrelated current values change', async () => {
  const f = fixture(); const original = structuredClone(f.items[0]);
  const current = structuredClone(original);
  current.annotation.body.text = 'Edited after Packet creation'; current.annotation.version++;
  current.thread.push({ text: 'New current thread message' });
  const results = await collect(read(f)); const observed = value(results[0]).slots[0].item;
  assert.deepEqual(observed, original); assert.notDeepEqual(observed.annotation.body, current.annotation.body);
  assert.notDeepEqual(observed.thread, current.thread);
  // This double demonstrates reader behavior, not immutable Storage or authorization.
});

test('manual review selects one item, closes paging and reads only its exact evidence', async () => {
  const { inspectPacketEvidence } = await import('../../clients/examples/packet-review.mjs');
  const f = fixture(); const selected = f.items[0].evidence[0];
  const expectedRef = { evidenceId: selected.evidenceId, revisionId: selected.revisionId };
  const payload = { status: 'bytes', ref: expectedRef, bytes, manifest };
  f.client.readEvidence = async request => {
    f.calls.push({ method: 'evidence', request });
    assert.deepEqual(request, { packetId: f.packet.packetId, itemId: f.items[0].itemId, ref: expectedRef });
    return ok(payload);
  };
  const result = value(await inspectPacketEvidence(f.client, f.packet.packetId, { itemId: f.items[0].itemId, evidenceId: selected.evidenceId }));
  assert.deepEqual(f.calls.map(call => call.method), ['metadata', 'page', 'evidence']);
  assert.deepEqual(result.slot.item, f.items[0]); assert.deepEqual(result.payload, payload);
});

test('manual review preserves later unavailable metadata and rejects a wrong-ref response', async () => {
  const { inspectPacketEvidence } = await import('../../clients/examples/packet-review.mjs');
  for (const status of ['unavailable', 'forbidden', 'wrong-ref']) {
    const f = fixture(); const selected = f.items[0].evidence[0];
    const expectedRef = { evidenceId: selected.evidenceId, revisionId: selected.revisionId };
    const payload = { status: status === 'wrong-ref' ? 'unavailable' : status, ref: status === 'wrong-ref' ? ref : expectedRef, description: 'Evidence became inaccessible later' };
    f.client.readEvidence = async () => ok(payload);
    const result = await inspectPacketEvidence(f.client, f.packet.packetId, { itemId: f.items[0].itemId, evidenceId: selected.evidenceId });
    if (status === 'wrong-ref') failed(result, 'invalid-response');
    else { assert.deepEqual(value(result).slot.item.evidence, f.items[0].evidence); assert.deepEqual(value(result).payload, payload); }
  }
});

test('manual review gaps and nonmember selections never fetch evidence', async () => {
  const { inspectPacketEvidence } = await import('../../clients/examples/packet-review.mjs');
  for (const selection of [{ itemId: cross.input.packetId, evidenceId: 'not-member' }, { itemId: fixture().items[0].itemId, evidenceId: 'not-member' }, { itemId: fixture().packet.itemIds[1], evidenceId: 'not-readable' }]) {
    const f = fixture(); const result = await inspectPacketEvidence(f.client, f.packet.packetId, selection);
    if (selection.itemId === f.packet.itemIds[1]) { assert.equal(value(result).slot.status, 'gap'); assert.equal(f.calls.length, 2); }
    else { assert.equal(result.ok, false); assert.equal(result.error.error.code, 'not-found'); }
  }
});

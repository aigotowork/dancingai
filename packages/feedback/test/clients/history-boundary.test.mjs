import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { getEventListeners } from 'node:events';
import * as C from '@dancingai/feedback/history-model';
import { unsavedFileFixture, fixtureContext } from '@dancingai/feedback/model/fixtures';
import {
  callClientCommand, callClientQuery, parseAnnotationContext, parseClientCommandRequest,
  parseClientCommandResult, parseClientQueryResult, parseClientReceiptLookup,
} from '@dancingai/feedback/clients';
import { inspectAnnotationEvidence } from '../../clients/examples/annotation-history.mjs';

const ok = value => ({ ok: true, value });
const value = result => { assert.equal(result.ok, true, JSON.stringify(result)); return result.value; };
const invalid = result => { assert.equal(result.ok, false, JSON.stringify(result)); assert.equal(result.error.code, 'validation'); };
const copy = value => structuredClone(value);
const original = unsavedFileFixture.input;
const actor = original.capture.createdBy;
const review = {
  reviewId: 'review-second-round', projectId: original.project.projectId, title: 'Second round',
  status: 'draft', annotationIds: [], version: 1, createdAt: original.capture.createdAt, createdBy: actor,
};
const key = { projectId: review.projectId, actorId: actor.actorId, operation: 'createReview', clientMutationId: 'create-second-round' };
const request = { review, clientMutationId: key.clientMutationId };
const receipt = { key, requestSignature: C.canonicalJson({ review }), value: review, expiresAt: '2026-10-22T01:00:00.000Z', replayed: false };
const committed = { status: 'committed', receipt };

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function historyFixture() {
  const draft = value(C.buildCaptureDraft(original.capture, fixtureContext([unsavedFileFixture])));
  const { createdAt, updatedAt, ...resource } = original.resource;
  const revision = copy(original.revision);
  const auxiliaryResource = { ...resource, resourceId: 'auxiliary-resource', canonicalKey: 'auxiliary-context', label: 'Auxiliary context', aliases: [] };
  const auxiliaryRevision = { ...revision, resourceId: auxiliaryResource.resourceId, revisionId: 'auxiliary-revision', identity: { kind: 'other', provider: 'fixture-history', attributes: {} } };
  const primary = C.summarizeEvidence(original.capture.evidence[0]);
  const auxiliary = { ...primary, evidenceId: 'auxiliary-evidence', revisionId: auxiliaryRevision.revisionId, role: 'context', completeness: 'bounded' };
  const capturedMissing = {
    evidenceId: 'captured-missing', revisionId: revision.revisionId, role: 'visual', mediaType: 'image/png', completeness: 'missing',
    gap: { code: 'screenshot-failed', severity: 'warning', description: 'No screenshot was captured', canContinue: true },
  };
  const evidenceSlots = [
    { status: 'available', summary: primary, resource, revision },
    { status: 'available', summary: auxiliary, resource: auxiliaryResource, revision: auxiliaryRevision },
    { status: 'available', summary: capturedMissing, resource, revision },
    { status: 'gap', evidenceId: 'missing-metadata', error: { code: 'not-found', message: 'Metadata not retained', retryable: false, details: { retained: false } } },
    { status: 'gap', evidenceId: 'forbidden-metadata', error: { code: 'permission-denied', message: 'Metadata not accessible', retryable: false } },
  ];
  const annotation = { ...draft.annotation, evidenceIds: evidenceSlots.map(slot => slot.status === 'available' ? slot.summary.evidenceId : slot.evidenceId) };
  const basis = { annotationId: annotation.annotationId, version: annotation.version, targetRevisionId: annotation.target.revisionId };
  return copy({ basis, annotation, target: { resource, revision }, evidenceSlots });
}

function reader(context, evidenceResponse) {
  const calls = [];
  return {
    calls, client: {
      projectId: context.annotation.projectId,
      async readAnnotationContext(basis, options) { calls.push({ method: 'context', basis, options }); return ok(context); },
      async readAnnotationEvidence(input, options) { calls.push({ method: 'evidence', input, options }); return evidenceResponse; },
    },
  };
}
const selectedRef = context => {
  const summary = context.evidenceSlots[1].summary;
  return { evidenceId: summary.evidenceId, revisionId: summary.revisionId };
};

test('createReview public request, result and receipt retain a complete fixed empty round', async () => {
  assert.deepEqual(value(parseClientCommandRequest('createReview', request)), request);
  assert.deepEqual(value(parseClientCommandRequest('createReview', request, key)), request);
  assert.deepEqual(value(parseClientCommandResult(key, committed)), committed);
  assert.deepEqual(value(parseClientReceiptLookup(key, { status: 'found', receipt })), { status: 'found', receipt });
  assert.deepEqual(await callClientCommand(key, async () => committed), committed);
  const replay = { ...receipt, replayed: true };
  assert.deepEqual(value(parseClientReceiptLookup(key, { status: 'found', receipt: replay })).receipt, replay);
});

test('createReview rejects updates, submitted fields, malformed initial state and bound identity changes', () => {
  const badReviews = [
    { ...review, status: 'submitted' }, { ...review, status: 'archived' }, { ...review, version: 2 },
    { ...review, annotationIds: ['existing-annotation'] }, { ...review, submittedSnapshot: [] },
    { ...review, submittedAt: review.createdAt }, { ...review, submittedBy: actor },
    { ...review, submittedSnapshot: undefined }, { reviewId: review.reviewId, title: review.title },
    { ...review, projectId: 'foreign' }, { ...review, createdBy: { ...actor, actorId: 'another-actor' } },
  ];
  for (const bad of badReviews) {
    invalid(parseClientCommandRequest('createReview', { ...request, review: bad }, key));
    invalid(parseClientCommandResult(key, { ...committed, receipt: { ...receipt, value: bad } }));
    invalid(parseClientReceiptLookup(key, { status: 'found', receipt: { ...receipt, value: bad } }));
  }
  for (const field of ['operation', 'projectId', 'actorId', 'clientMutationId']) {
    const wrongKey = { ...key, [field]: field === 'operation' ? 'submitReview' : 'different' };
    invalid(parseClientCommandRequest('createReview', request, wrongKey));
    invalid(parseClientCommandResult(key, { ...committed, receipt: { ...receipt, key: wrongKey } }));
    invalid(parseClientReceiptLookup(key, { status: 'found', receipt: { ...receipt, key: wrongKey } }));
  }
  invalid(parseClientCommandResult(key, { ...committed, receipt: { ...receipt, value: { review } } }));
});

test('createReview preserves confirmed ID conflicts and original-key recovery after lost responses', async () => {
  const conflict = { status: 'rejected', error: { kind: 'domain', error: { code: 'idempotency-conflict', message: 'Review ID already exists', retryable: false } } };
  assert.deepEqual(await callClientCommand(key, async () => conflict), conflict);
  const unknown = await callClientCommand(key, async () => { throw new Error('response lost'); });
  assert.deepEqual(unknown, { status: 'unknown', key, cause: 'transport' });
  const recovered = await callClientQuery(async () => ok({ status: 'found', receipt }), raw => parseClientReceiptLookup(unknown.key, raw));
  assert.deepEqual(value(recovered).receipt.value, review);
  for (const lookup of [{ status: 'not-found', key }, { status: 'expired', key }, { status: 'unavailable', key, reason: 'offline' }]) {
    assert.deepEqual(value(parseClientReceiptLookup(key, lookup)), lookup);
  }
});

test('createReview cancellation keeps pre-dispatch rejection separate from an unknown committed outcome', async () => {
  const before = new AbortController();
  before.abort();
  let calls = 0;
  const rejected = await callClientCommand(key, async () => { calls++; return committed; }, { signal: before.signal });
  assert.equal(rejected.status, 'rejected'); assert.equal(rejected.error.code, 'cancelled'); assert.equal(calls, 0);
  const after = new AbortController();
  const pending = deferred();
  const result = callClientCommand(key, () => { calls++; return pending.promise; }, { signal: after.signal });
  after.abort();
  assert.deepEqual(await result, { status: 'unknown', key, cause: 'cancelled' });
  assert.equal(calls, 1); assert.equal(getEventListeners(after.signal, 'abort').length, 0);
  pending.resolve(committed);
  const recovered = await callClientQuery(async () => ok({ status: 'found', receipt }), raw => parseClientReceiptLookup(key, raw));
  assert.deepEqual(value(recovered).receipt.value, review);
});

test('exact saved draft context preserves independent resources/revisions and all ordered gaps without a Packet', () => {
  const context = historyFixture();
  assert.equal(context.annotation.workflow, 'draft');
  assert.deepEqual(value(parseAnnotationContext(context.basis, context)), context);
  const parsed = value(value(parseClientQueryResult(ok(context), raw => parseAnnotationContext(context.basis, raw))));
  assert.deepEqual(parsed.evidenceSlots.map(slot => slot.status), ['available', 'available', 'available', 'gap', 'gap']);
  assert.notEqual(parsed.evidenceSlots[1].revision.revisionId, parsed.target.revision.revisionId);
  assert.notEqual(parsed.evidenceSlots[1].resource.resourceId, parsed.target.resource.resourceId);
  assert.equal(parsed.evidenceSlots[2].summary.completeness, 'missing');
  assert.equal(parsed.evidenceSlots[2].summary.gap.code, 'screenshot-failed');
  assert.equal(Object.hasOwn(parsed.evidenceSlots[3], 'ref'), false);
  assert.equal(Object.hasOwn(parsed, 'thread'), false);
  const sameResource = historyFixture();
  sameResource.evidenceSlots[1].resource = copy(sameResource.target.resource);
  sameResource.evidenceSlots[1].revision.resourceId = sameResource.target.resource.resourceId;
  value(parseAnnotationContext(sameResource.basis, sameResource));
});

const corruptions = [
  ['wrong annotation basis', c => { c.basis.annotationId = 'wrong'; }],
  ['wrong version basis', c => { c.basis.version++; }],
  ['wrong target revision basis', c => { c.basis.targetRevisionId = 'current'; }],
  ['wrong annotation version', c => { c.annotation.version++; }],
  ['wrong annotation project', c => { c.annotation.projectId = 'foreign'; }],
  ['wrong target resource', c => { c.target.resource.resourceId = 'different'; }],
  ['wrong target revision', c => { c.target.revision.revisionId = 'different'; }],
  ['foreign target project', c => { c.target.resource.projectId = 'foreign'; }],
  ['wrong auxiliary summary revision', c => { c.evidenceSlots[1].summary.revisionId = 'current'; }],
  ['wrong auxiliary resource relationship', c => { c.evidenceSlots[1].revision.resourceId = 'different'; }],
  ['foreign auxiliary project', c => { c.evidenceSlots[1].resource.projectId = 'foreign'; }],
  ['conflicting immutable revision', c => { c.evidenceSlots[0].revision = { ...c.evidenceSlots[0].revision, capturedAt: '2026-09-23T02:00:00.000Z' }; }],
  ['conflicting resource metadata', c => { c.evidenceSlots[0].resource = { ...c.evidenceSlots[0].resource, label: 'different in same read' }; }],
  ['evidence ID bound to conflicting revisions', c => { c.evidenceSlots[1].revision.identity = { kind: 'snapshot', snapshotRef: { evidenceId: c.annotation.evidenceIds[0], revisionId: c.evidenceSlots[1].revision.revisionId }, mediaType: 'text/plain' }; }],
  ['omitted evidence slot', c => { c.evidenceSlots.pop(); }],
  ['duplicate evidence slot', c => { c.evidenceSlots[1] = c.evidenceSlots[0]; }],
  ['reordered evidence slots', c => { c.evidenceSlots.reverse(); }],
  ['duplicate annotation evidence ID', c => { c.annotation.evidenceIds[1] = c.annotation.evidenceIds[0]; }],
  ['unknown evidence slot', c => { c.evidenceSlots[3].evidenceId = 'not-a-member'; }],
  ['invented gap ref', c => { c.evidenceSlots[3].ref = selectedRef(c); }],
  ['provider error disguised as metadata gap', c => { c.evidenceSlots[3].error = { code: 'unavailable', message: 'outage', retryable: true }; }],
  ['integrity failure disguised as metadata gap', c => { c.evidenceSlots[3].error.code = 'integrity'; }],
  ['non-gap domain error', c => { c.evidenceSlots[3].error.code = 'validation'; }],
  ['captured missing without capture gap', c => { delete c.evidenceSlots[2].summary.gap; }],
  ['captured missing with fabricated digest', c => { c.evidenceSlots[2].summary.digest = `sha256:${'a'.repeat(64)}`; }],
  ['current thread field', c => { c.thread = { messages: [] }; }],
  ['current target content field', c => { c.target.currentText = 'latest file'; }],
  ['raw Evidence content field', c => { c.evidenceSlots[0].summary.content = { kind: 'inline-text', text: 'latest' }; }],
  ['storage blob path field', c => { c.evidenceSlots[0].blobRef = '/private/provider/blob'; }],
  ['sparse evidence slots', c => { delete c.evidenceSlots[0]; }],
];
for (const [name, corrupt] of corruptions) {
  test(`context rejects ${name}`, () => {
    const context = historyFixture();
    const basis = copy(context.basis);
    corrupt(context);
    invalid(parseAnnotationContext(basis, context));
  });
}

test('expected basis and closed JSON are checked without invoking accessors', () => {
  const context = historyFixture();
  for (const basis of [null, { annotationId: context.basis.annotationId }, { ...context.basis, version: 0 }, { ...context.basis, current: true }]) invalid(parseAnnotationContext(basis, context));
  let getters = 0;
  const bad = { ...context };
  Object.defineProperty(bad, 'annotation', { enumerable: true, get() { getters++; return context.annotation; } });
  invalid(parseAnnotationContext(context.basis, bad));
  const basis = { ...context.basis };
  Object.defineProperty(basis, 'version', { enumerable: true, get() { getters++; return 1; } });
  invalid(parseAnnotationContext(basis, context));
  assert.equal(getters, 0);
});

const bytes = new TextEncoder().encode('\uFEFFhistorical\r\n😀');
const manifest = {
  digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`, byteLength: bytes.byteLength, mediaType: 'text/plain',
  representation: { kind: 'text', encoding: 'utf-8', newline: 'crlf', bom: true },
};
test('public consumer reads exact auxiliary bytes and keeps representation/manifest through the existing decoder', async () => {
  const context = historyFixture();
  const ref = selectedRef(context);
  const input = { status: 'bytes', ref, bytes: new Uint8Array(bytes), manifest: copy(manifest) };
  const f = reader(context, ok(input));
  const result = value(await inspectAnnotationEvidence(f.client, context.basis, ref.evidenceId));
  assert.deepEqual(result.context, context); assert.deepEqual(result.payload, input);
  assert.deepEqual(f.calls.map(call => call.method), ['context', 'evidence']);
  assert.deepEqual(f.calls[1].input, { basis: context.basis, ref });
  input.bytes.fill(0); input.manifest.representation.bom = false;
  assert.deepEqual(result.payload.bytes, bytes); assert.deepEqual(result.payload.manifest, manifest);
});

test('public consumer preserves metadata gaps and captured-missing/read-time unavailable/forbidden distinctions', async () => {
  const context = historyFixture();
  for (const index of [3, 4]) {
    const slot = context.evidenceSlots[index];
    const f = reader(context);
    const result = value(await inspectAnnotationEvidence(f.client, context.basis, slot.evidenceId));
    assert.deepEqual(result.selected, slot); assert.equal(Object.hasOwn(result, 'payload'), false);
    assert.deepEqual(f.calls.map(call => call.method), ['context']);
  }
  for (const status of ['unavailable', 'forbidden']) {
    const summary = context.evidenceSlots[2].summary;
    const ref = { evidenceId: summary.evidenceId, revisionId: summary.revisionId };
    const payload = { status, ref, description: 'Historical bytes are not readable' };
    const f = reader(context, ok(payload));
    const result = value(await inspectAnnotationEvidence(f.client, context.basis, ref.evidenceId));
    assert.deepEqual(result.payload, payload);
    assert.deepEqual(result.selected.summary, summary);
  }
});

test('public consumer preserves inline, structured and external historical representations', async () => {
  const context = historyFixture();
  const ref = selectedRef(context);
  for (const content of [{ kind: 'inline-text', text: 'old\r\n😀' }, { kind: 'structured', value: { old: true } }, { kind: 'external', uri: 'https://evidence.invalid/original' }]) {
    const payload = { status: 'available', ref, content };
    const f = reader(context, ok(payload));
    assert.deepEqual(value(await inspectAnnotationEvidence(f.client, context.basis, ref.evidenceId)).payload, payload);
  }
});

test('public consumer rejects foreign projects, wrong bases, unselected refs, malformed bytes and blob paths', async () => {
  const context = historyFixture();
  const ref = selectedRef(context);
  const payload = { status: 'bytes', ref, bytes, manifest };
  const foreign = reader(context, ok(payload)); foreign.client.projectId = 'foreign-project';
  assert.equal((await inspectAnnotationEvidence(foreign.client, context.basis, ref.evidenceId)).error.code, 'invalid-response');
  assert.equal(foreign.calls.length, 1);
  const wrongBasis = reader(context, ok(payload));
  assert.equal((await inspectAnnotationEvidence(wrongBasis.client, { ...context.basis, version: 2 }, ref.evidenceId)).error.code, 'invalid-response');
  assert.equal(wrongBasis.calls.length, 1);
  const unselected = reader(context, ok(payload));
  assert.equal((await inspectAnnotationEvidence(unselected.client, context.basis, 'another-annotation-evidence')).error.error.code, 'not-found');
  assert.equal(unselected.calls.length, 1);
  const variants = [
    payload, { status: 'available', ref, content: { kind: 'inline-text', text: 'old' } },
    { status: 'unavailable', ref, description: 'removed' }, { status: 'forbidden', ref, description: 'revoked' },
  ];
  const badPayloads = variants.flatMap(value => [
    { ...value, ref: { ...ref, revisionId: 'current-revision' } }, { ...value, ref: { ...ref, evidenceId: 'other-evidence' } },
  ]);
  badPayloads.push(
    { ...payload, bytes: [1, 2] }, { ...payload, manifest: { ...manifest, byteLength: bytes.length + 1 } },
    { ...payload, manifest: { ...manifest, digest: 'untyped-digest' } },
    { status: 'available', ref, content: { kind: 'blob', blobRef: '/provider/path', byteLength: 2 } },
  );
  for (const bad of badPayloads) {
    const f = reader(context, ok(bad));
    assert.equal((await inspectAnnotationEvidence(f.client, context.basis, ref.evidenceId)).error.code, 'invalid-response');
  }
});

test('whole-query canonical errors never become empty contexts or metadata gaps', async () => {
  const context = historyFixture();
  const ref = selectedRef(context);
  const errors = [
    ...['unavailable', 'integrity'].map(code => ({ kind: 'provider', code, message: 'History query failed', retryable: false })),
    ...['not-found', 'permission-denied'].map(code => ({ kind: 'domain', error: { code, message: 'Primary context is inaccessible', retryable: false } })),
  ];
  for (const error of errors) {
    assert.deepEqual(value(parseClientQueryResult({ ok: false, error }, () => assert.fail('Do not parse an error as history'))), { ok: false, error });
    for (const phase of ['context', 'evidence']) {
      const f = reader(context, { ok: false, error });
      if (phase === 'context') f.client.readAnnotationContext = async () => ({ ok: false, error });
      assert.deepEqual(await inspectAnnotationEvidence(f.client, context.basis, ref.evidenceId), { ok: false, error });
      assert.equal(f.calls.filter(call => call.method === 'evidence').length, phase === 'context' ? 0 : 1);
    }
  }
});

test('history consumer cancellation stops dispatch or settles pending reads and releases abort listeners', async () => {
  const context = historyFixture();
  const ref = selectedRef(context);
  const before = new AbortController(); before.abort();
  const f = reader(context);
  assert.equal((await inspectAnnotationEvidence(f.client, context.basis, ref.evidenceId, { signal: before.signal })).error.code, 'cancelled');
  assert.equal(f.calls.length, 0);
  for (const phase of ['readAnnotationContext', 'readAnnotationEvidence']) {
    const f = reader(context);
    const controller = new AbortController(), pending = deferred(), started = deferred();
    f.client[phase] = (_input, options) => { assert.equal(options.signal, controller.signal); started.resolve(); return pending.promise; };
    const result = inspectAnnotationEvidence(f.client, context.basis, ref.evidenceId, { signal: controller.signal });
    await started.promise;
    controller.abort();
    assert.equal((await result).error.code, 'cancelled');
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
    pending.reject(new Error('Late historical read failure'));
    await new Promise(resolve => setImmediate(resolve));
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { projectHistoryFixture, hash, ok } from './fixtures/project-history.mjs';

const artifact = process.env.PROJECT_HISTORY_ARTIFACT_DIR;
assert.ok(artifact, 'Use the newly owned private compiler closure or the controller-published Browser artifact explicitly.');
const { createBrowserProjectHistory } = await import(pathToFileURL(resolve(artifact, 'src/project-history.js')));
const value = result => { assert.equal(result.ok, true, result.ok ? undefined : JSON.stringify(result)); return result.value; };

test('complete original basis/body/version and ordered context-owned evidence stay independent from current values', async () => {
  const fixture = projectHistoryFixture(), history = createBrowserProjectHistory(fixture.options);
  const before = structuredClone(fixture.context), basis = structuredClone(fixture.basis);
  const snapshot = value(await history.read(basis));
  basis.version = 2; fixture.context.annotation.body.text = 'current body v2'; fixture.context.annotation.version = 2;
  fixture.bytes[0] = 255;
  assert.deepEqual(snapshot.context, before);
  assert.deepEqual(fixture.calls.map(call => call.input), [before.basis, ...['quote', 'image'].map(evidenceId => ({ basis: before.basis, ref: { evidenceId, revisionId: before.basis.targetRevisionId } }))]);
  assert.equal(snapshot.slots.length, 4);
  assert.equal(snapshot.slots[2].read, undefined); assert.equal(snapshot.slots[3].read, undefined);
  const view = snapshot.history.read();
  assert.equal(view.scope, 'fragment'); assert.equal(view.outcome.targetLocated, false);
  assert.ok(view.text.includes(before.annotation.body.text)); assert.ok(view.text.includes('version: 1')); assert.ok(view.text.includes(fixture.quote));
  assert.ok(!view.text.includes('current body v2')); assert.ok(view.gaps.some(gap => gap.includes('Not captured originally')));
  view.attachments[0].bytes[1] = 255;
  snapshot.slots[1].read.value.bytes[2] = 255;
  assert.equal(snapshot.history.read().attachments[0].bytes[1], 1);
  assert.equal(snapshot.slots[1].read.value.bytes[2], 2);
  assert.deepEqual(fixture.writes, []);
  history.dispose(); assert.equal(snapshot.history.read().outcome.status, 'unavailable'); assert.equal(fixture.closeCalls, 0);
});

test('full 8 MiB acquired representation returns every original byte and manifest without truncation', async () => {
  const fixture = projectHistoryFixture(8 * 1024 * 1024), history = createBrowserProjectHistory(fixture.options);
  const snapshot = value(await history.read(fixture.basis)), attachment = snapshot.history.read().attachments[0];
  assert.equal(attachment.bytes.byteLength, 8 * 1024 * 1024);
  assert.deepEqual(attachment.manifest, fixture.manifest); assert.equal(hash(attachment.bytes), fixture.manifest.digest);
  assert.deepEqual(attachment.bytes, fixture.bytes); assert.deepEqual(fixture.writes, []);
  history.dispose();
});

test('missing and forbidden payloads remain read states with original captured completeness', async () => {
  for (const status of ['unavailable', 'forbidden']) {
    const fixture = projectHistoryFixture();
    fixture.payloads.image = { status, ref: fixture.payloads.image.ref, description: 'Controlled read restriction.' };
    const history = createBrowserProjectHistory(fixture.options), snapshot = value(await history.read(fixture.basis));
    assert.equal(snapshot.slots[1].metadata.summary.completeness, 'bounded');
    assert.equal(snapshot.slots[1].read.value.status, status);
    assert.equal(snapshot.history.read().attachments.length, 0);
    assert.ok(snapshot.history.read().gaps.some(gap => gap.includes(status)));
    assert.ok(snapshot.history.read().text.includes(fixture.context.annotation.body.text));
    history.dispose();
  }
});

test('over-budget and corrupt evidence stay explicit delivery errors without altering original metadata', async () => {
  const cases = [
    fixture => { fixture.options.maxEvidenceBytes = 1; },
    fixture => { fixture.payloads.image.bytes[0] = 255; },
    fixture => { fixture.payloads.image.manifest.mediaType = 'image/jpeg'; },
    fixture => { fixture.payloads.image.ref.revisionId = 'wrong-revision'; },
    fixture => { fixture.payloads.image.manifest.byteLength++; },
  ];
  for (const mutate of cases) {
    const fixture = projectHistoryFixture(); mutate(fixture);
    const before = structuredClone(fixture.context);
    const history = createBrowserProjectHistory(fixture.options), snapshot = value(await history.read(fixture.basis));
    assert.deepEqual(snapshot.context, before);
    assert.equal(snapshot.slots[1].read.ok, false);
    assert.equal(snapshot.history.read().attachments.length, 0);
    assert.ok(snapshot.history.read().gaps.some(gap => gap.includes('delivery/read gap')));
    assert.deepEqual(fixture.writes, []); history.dispose();
  }
});

test('wrong full basis/context/project/source/resource never dispatches an evidence read', async () => {
  const changes = [
    fixture => { fixture.context.basis.version = 2; },
    fixture => { fixture.context.annotation.version = 2; },
    fixture => { fixture.context.annotation.projectId = 'foreign'; },
    fixture => { fixture.options.association.resourceId = 'foreign'; },
    fixture => { fixture.options.association.sourceId = 'foreign'; },
    fixture => { fixture.session.target.projectId = 'foreign'; },
    fixture => { fixture.session.target.actor = { actorId: 'foreign', kind: 'user' }; },
    fixture => { delete fixture.options.association.projectId; },
  ];
  for (const change of changes) {
    const fixture = projectHistoryFixture(), requestedBasis = structuredClone(fixture.basis); change(fixture);
    const history = createBrowserProjectHistory(fixture.options), result = await history.read(requestedBasis);
    assert.equal(result.ok, false); assert.equal(fixture.calls.some(call => call.method === 'evidence'), false);
    assert.deepEqual(fixture.writes, []); history.dispose();
  }
});

test('whole context failures stay original query failures; no fabricated empty history or current fallback', async () => {
  const fixture = projectHistoryFixture();
  const failure = { ok: false, error: { kind: 'client', code: 'transport-unavailable', message: 'Controlled context outage.' } };
  fixture.client.readAnnotationContext = async () => failure;
  const history = createBrowserProjectHistory(fixture.options);
  assert.deepEqual(await history.read(fixture.basis), failure);
  assert.equal(fixture.calls.length, 0); assert.deepEqual(fixture.writes, []); history.dispose();
});

test('evidence query failures preserve their error envelope separately from available capture metadata', async () => {
  const fixture = projectHistoryFixture();
  const failure = { ok: false, error: { kind: 'client', code: 'transport-unavailable', message: 'Controlled evidence outage.' } };
  fixture.client.readAnnotationEvidence = async () => failure;
  const history = createBrowserProjectHistory(fixture.options), snapshot = value(await history.read(fixture.basis));
  assert.deepEqual(snapshot.slots[0].read, failure); assert.equal(snapshot.slots[0].metadata.summary.completeness, 'bounded');
  assert.ok(snapshot.history.read().gaps.some(gap => gap.includes('Controlled evidence outage')));
  history.dispose();
});

test('only complete exact target representation can claim full, never a complete auxiliary or Browser fragment', async () => {
  const fixture = projectHistoryFixture();
  const revision = fixture.context.target.revision;
  revision.identity = { kind: 'snapshot', snapshotRef: fixture.payloads.image.ref, mediaType: 'image/png' };
  revision.availability = 'available'; revision.gaps = [];
  fixture.context.evidenceSlots[1].summary.completeness = 'complete';
  const history = createBrowserProjectHistory(fixture.options), snapshot = value(await history.read(fixture.basis));
  assert.equal(snapshot.history.read().scope, 'full'); history.dispose();
  fixture.payloads.image = { status: 'unavailable', ref: fixture.payloads.image.ref, description: 'Captured full representation is currently unavailable.' };
  const unavailable = createBrowserProjectHistory(fixture.options);
  assert.equal(value(await unavailable.read(fixture.basis)).history.read().scope, 'fragment'); unavailable.dispose();
});

test('auxiliary context keeps its own original resource/revision and reference', async () => {
  const fixture = projectHistoryFixture(), metadata = fixture.context.evidenceSlots[1];
  metadata.resource = { ...metadata.resource, resourceId: 'aux-resource', canonicalKey: 'auxiliary' };
  metadata.revision = { ...metadata.revision, resourceId: 'aux-resource', revisionId: 'aux-revision' };
  metadata.summary.revisionId = 'aux-revision'; fixture.payloads.image.ref.revisionId = 'aux-revision';
  const history = createBrowserProjectHistory(fixture.options), snapshot = value(await history.read(fixture.basis));
  assert.equal(snapshot.slots[1].metadata.revision.revisionId, 'aux-revision');
  assert.equal(fixture.calls[2].input.ref.revisionId, 'aux-revision'); assert.equal(snapshot.history.read().scope, 'fragment');
  history.dispose();
});

test('metadata slots cannot be omitted or reordered and malformed FrozenAnnotation is rejected', async () => {
  const fixture = projectHistoryFixture();
  fixture.context.evidenceSlots.reverse();
  const history = createBrowserProjectHistory(fixture.options);
  assert.equal((await history.read(fixture.basis)).ok, false);
  fixture.client.readAnnotationContext = async () => ok(fixture.context);
  assert.equal((await history.read({ annotationId: fixture.basis.annotationId })).ok, false);
  assert.deepEqual(fixture.writes, []); history.dispose();
});

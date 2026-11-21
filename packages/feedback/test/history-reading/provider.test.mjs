import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp, readdir, rm, writeFile, unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {copyClosedFixture, fixtureInventory as hashes} from './closed-fixture.mjs';
import {openFeedbackHistory} from '@dancingai/feedback/history-reading/node';
const available = result => {assert.equal(result.status, 'available', JSON.stringify(result)); return result.value;};
const manifests = {filesystem: 'ee22f1a0d89e42bcf752b5c1961d4cd07a6921333757ad9d4035cc6696d486a3', sqlite: '5968d71d1edf1a9cddf81bcdf89263bd2097b86f799201e4003d3f80e736550d'};
async function fixture(t, backend) {
  const root = await mkdtemp(join(tmpdir(), 'closed-feedback-history-')); t.after(() => rm(root, {recursive: true, force: true}));
  const source = fileURLToPath(new URL(`./fixtures/${backend}/`, import.meta.url));
  const expected = await copyClosedFixture(source, root, manifests[backend]), copy = join(root, 'store');
  return {...expected, root, dataDirectory: join(source, 'store'), copy, input: {sourceId: `test-${backend}`, backend, dataDirectory: copy, projectId: expected.f.scope.projectId}};
}
for (const backend of ['filesystem', 'sqlite']) {
  test(`${backend}: actual closed provider copy preserves fixed review, Packet, bytes, discussion, decisions and all original files`, async t => {
    const h = await fixture(t, backend), before = await hashes(h.copy), original = await hashes(h.dataDirectory);
    const reader = available(await openFeedbackHistory(h.input)); t.after(() => reader.close());
    const review = available(reader.review({kind: 'review', id: h.submitted.review.reviewId, version: h.submitted.review.version}));
    assert.deepEqual(review.slots.map(slot => available(slot.result)), h.submitted.annotations);
    assert.deepEqual(available(reader.read({kind: 'packetBundle', id: h.packet.packetId, version: 1})).value, h.bundle);
    const frozen = available(reader.read({kind: 'packetBundle', id: h.packet.packetId, version: 1})).value;
    assert.equal(frozen.items[0].thread.length, 0);
    assert.equal(frozen.items[2].annotation.body.text, 'Historical body 2');
    assert.equal(available(reader.read({kind: 'annotation', id: h.f.annotations[2].annotationId, version: 3})).value.body.text, 'Changed after the fixed Packet');
    assert.equal(available(reader.list({kind: 'annotation', resourceId: 'foreign-resource'})).total, 0);
    assert.equal(available(reader.list({kind: 'annotation', versions: 'heads'})).total, 3);
    assert.equal(available(reader.head({kind: 'annotation', id: h.f.annotations[2].annotationId})).value.body.text, 'Changed after the fixed Packet');
    assert.equal(available(reader.read({kind: 'thread', id: h.f.threads[0].threadId, version: 2})).value.messages[0].text, 'Discussion after fixed Packet');
    assert.deepEqual(available(reader.list({kind: 'resolutionRecord'})).records[0].value, h.decision.record);
    assert.equal(frozen.packet.gaps[0].description, 'Original unavailable context');
    const bytes = available(await reader.evidence({owner: {kind: 'packetBundle', id: h.packet.packetId, version: 1}, ref: h.ref}));
    assert.deepEqual(bytes.representation.bytes, Uint8Array.from(h.vector.bytes));
    const missingAtCapture = await reader.evidence({owner: {kind: 'packetBundle', id: h.packet.packetId, version: 1}, ref: {evidenceId: 'history-capture-gap', revisionId: h.ref.revisionId}});
    assert.equal(missingAtCapture.reason, 'missing'); assert.equal(missingAtCapture.description, 'Original unavailable context');
    assert.equal(available(reader.receipt({actorId: h.f.scope.actor.actorId, operation: 'recordResolution', clientMutationId: 'verified'})).observation, 'recorded');
    assert.equal(available(reader.receipt({actorId: h.f.scope.actor.actorId, operation: 'recordResolution', clientMutationId: 'unknown-original-key'})).observation, 'unknown');
    assert.equal(reader.read({kind: 'annotation', id: h.f.annotations[0].annotationId, version: 999}).reason, 'missing');
    assert.equal((await reader.evidence({owner: {kind: 'annotation', id: h.f.annotations[0].annotationId, version: 2}, ref: {...h.ref, evidenceId: 'outside'}})).reason, 'missing');
    assert.deepEqual(await hashes(h.copy), before); assert.deepEqual(await hashes(h.dataDirectory), original);
    await reader.close(); assert.equal(reader.list({}).reason, 'closed');
    assert.equal((await openFeedbackHistory({...h.input, projectId: 'different-project'})).reason, 'missing');
    assert.equal((await openFeedbackHistory({...h.input, limits: {metadataBytes: 8}})).reason, 'limit');
    t.diagnostic(`${backend}: original/copy file inventory and SHA256 unchanged; ${before.length} files checked`);
  });
  test(`${backend}: missing and corrupt evidence stay distinct; metadata limits and format corruption never pick a fallback`, async t => {
    const h = await fixture(t, backend), reader = available(await openFeedbackHistory(h.input)); t.after(() => reader.close());
    const request = {owner: {kind: 'packetBundle', id: h.packet.packetId, version: 1}, ref: h.ref};
    const object = join(h.copy, 'evidence-objects', h.ready.content.blobRef);
    await unlink(object); await writeFile(object, Buffer.from('corrupt'));
    assert.equal((await reader.evidence(request)).reason, 'integrity');
    await unlink(object); assert.equal((await reader.evidence(request)).reason, 'missing');
    if (backend === 'sqlite') await writeFile(join(h.copy, 'metadata.sqlite-wal'), 'pending');
    else { const names = (await readdir(join(h.copy, 'commits'))).sort(); await writeFile(join(h.copy, 'commits', names.at(-1)), '{}'); }
    assert.equal((await openFeedbackHistory(h.input)).reason, backend === 'sqlite' ? 'unsupported' : 'integrity');
  });
}

test('SQLite preserves the stored head instead of silently picking the largest historical version', async t => {
  const h = await fixture(t, 'sqlite');
  const sql = new DatabaseSync(join(h.copy, 'metadata.sqlite'));
  try {sql.prepare("UPDATE heads SET version=2 WHERE kind='annotation' AND id=?").run(h.f.annotations[2].annotationId);} finally {sql.close();}
  const reader = available(await openFeedbackHistory(h.input)); t.after(() => reader.close());
  assert.equal(available(reader.head({kind: 'annotation', id: h.f.annotations[2].annotationId})).address.version, 2);
  assert.equal(available(reader.read({kind: 'annotation', id: h.f.annotations[2].annotationId, version: 3})).value.body.text, 'Changed after the fixed Packet');
});

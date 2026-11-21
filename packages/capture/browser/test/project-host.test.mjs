import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runtime, intent, memoryStore, session, descriptor, target, source } from './fixtures/project-c04-fenu.mjs';

async function hostFixture() {
  const original = intent(), store = memoryStore(), active = session(original);
  const profile = { id: original.profileId, label: 'Explicit C04 profile', target };
  const port = { async listProfiles() { return { ok: true, value: [profile] }; }, async acquire(input) { assert.deepEqual(input.expectedTarget, target); return { ok: true, value: active }; } };
  const host = runtime.createBrowserProjectHost({ port, descriptor, store, retention: { durability: 'strict', persisted: false } });
  assert.equal((await host.open(profile)).ok, true); assert.equal((await host.selectSource(source.sourceId)).ok, true);
  const view = await host.preview(original.facts); assert.equal(view.ok, true);
  const approval = { previewId: view.value.id, body: { text: 'Explicit body' }, resourceChoice: { kind: 'create-new' }, acceptedMissingEvidenceKeys: [], acceptedGaps: view.value.gaps };
  return { original, store, active, host, approval };
}
test('approval awaits complete retention; injected quota/torn transaction produces zero dispatch', async () => {
  const f = await hostFixture(); f.store.fault.add = true;
  const result = await f.host.approve(f.approval);
  assert.equal(result.ok, false); assert.equal((await f.store.list()).length, 0); assert.equal(f.active.calls.submit.length, 0);
});
test('concurrent duplicate approval uses a single original key, never two opinions', async () => {
  const f = await hostFixture();
  const results = await Promise.all([f.host.approve(f.approval), f.host.approve(f.approval)]);
  assert.equal(results.filter(item => item.ok).length, 1);
  const records = await f.store.list(); assert.equal(records.length, 1); assert.equal(records[0].intent.id, f.approval.previewId);
});
test('unaccepted original gaps or stale preview cannot be approved', async () => {
  const f = await hostFixture();
  assert.equal((await f.host.approve({ ...f.approval, acceptedGaps: [] })).ok, false);
  f.host.invalidatePreview(); assert.equal((await f.host.approve(f.approval)).ok, false);
  assert.equal((await f.store.list()).length, 0);
});
test('read-only inactive source selection never permits capture approval', async () => {
  const f = await hostFixture();
  f.active.client.getSource = async () => ({ ok: true, value: { ...source, status: 'revoked' } });
  assert.equal((await f.host.selectSource(source.sourceId)).ok, true);
  assert.equal((await f.host.preview(f.original.facts)).ok, false);
});
test('editing an uncertain original capture cannot mint another intent from its retained facts', async () => {
  const f = await hostFixture(), approved = await f.host.approve(f.approval);
  const record = await f.store.get(approved.value.id);
  await f.store.compare(record.intent.id, record.revision, { status: 'unknown', stages: [], reason: 'lost reply' });
  const replay = await f.host.preview(f.original.facts);
  assert.equal(replay.ok, false); assert.match(replay.error.message, /local working copy/);
  assert.equal((await f.store.list()).length, 1);
});

const previewDeferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

test('preview replacement: a rejected replacement immediately expires the previous host approval', async () => {
  const f = await hostFixture();
  try {
    const replacement = f.host.preview({ ...f.original.facts, source: { ...f.original.facts.source, sourceVersion: 'incompatible' } });
    assert.equal((await f.host.approve(f.approval)).ok, false);
    assert.equal((await replacement).ok, false);
    assert.equal((await f.store.list()).length, 0);
    assert.equal(f.active.calls.submit.length, 0);
  } finally { await f.host.close(); }
});

test('preview replacement: explicit invalidation rejects a late host preview completion', async () => {
  const f = await hostFixture(), entered = previewDeferred(), response = previewDeferred();
  try {
    f.active.client.previewCapture = () => { entered.resolve(); return response.promise; };
    const pending = f.host.preview(f.original.facts); await entered.promise;
    f.host.invalidatePreview();
    response.resolve({ ok: true, value: { resource: { status: 'unmatched' }, gaps: f.original.facts.gaps } });
    const stale = await pending;
    assert.equal(stale.ok, false); assert.match(stale.error.message, /superseded/);
    assert.equal((await f.host.approve(f.approval)).ok, false);
    assert.equal((await f.store.list()).length, 0);
  } finally { await f.host.close(); }
});

test('preview replacement: an older host result cannot overwrite the latest approvable preview', async () => {
  const f = await hostFixture(), oldEntered = previewDeferred(), newEntered = previewDeferred(), old = previewDeferred(), latest = previewDeferred();
  try {
    f.active.client.previewCapture = () => { oldEntered.resolve(); return old.promise; };
    const previous = f.host.preview(f.original.facts); await oldEntered.promise;
    const freshFacts = intent({ id: 'latest-preview', size: 32 }).facts;
    f.active.client.previewCapture = () => { newEntered.resolve(); return latest.promise; };
    const current = f.host.preview(freshFacts); await newEntered.promise;
    const matched = { ok: true, value: { resource: { status: 'unmatched' }, gaps: freshFacts.gaps } };
    latest.resolve(matched); const accepted = await current; assert.equal(accepted.ok, true);
    old.resolve(matched); assert.equal((await previous).ok, false);
    const approval = await f.host.approve({ ...f.approval, previewId: accepted.value.id });
    assert.equal(approval.ok, true);
    const records = await f.store.list(); assert.equal(records.length, 1);
    assert.deepEqual(records[0].intent.facts, freshFacts);
    assert.equal(f.active.calls.submit.length, 0);
  } finally { await f.host.close(); }
});

test('preview replacement: an approval awaiting validation cannot retain after its preview expires', async () => {
  const f = await hostFixture(), entered = previewDeferred(), response = previewDeferred();
  try {
    const original = intent({ id: 'preserved-unknown', size: 32 }), retained = await f.store.add(original);
    await f.store.compare(original.id, retained.revision, { status: 'unknown', stages: [], reason: 'Original unresolved receipt' });
    const before = await f.store.list();
    f.active.client.getResource = () => { entered.resolve(); return response.promise; };
    const pending = f.host.approve({ ...f.approval, resourceChoice: { kind: 'existing', resourceId: 'resource-c04' } });
    await entered.promise; f.host.invalidatePreview(); response.resolve({ ok: true, value: {} });
    const rejected = await pending; assert.equal(rejected.ok, false); assert.match(rejected.error.message, /preview expired/i);
    assert.deepEqual(await f.store.list(), before);
    assert.equal(f.active.calls.submit.length + f.active.calls.stage.length, 0);
  } finally { await f.host.close(); }
});

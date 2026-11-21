/** S5/C1 and C5: real public owners, current-state changes and finite cancellation; not executed by the author. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback, createFeedbackProvider} from '@dancingai/feedback/node';
import {feedbackObservationResultSchema} from '@dancingai/feedback/contract';
import {openSqliteFeedbackStore} from '@dancingai/feedback/storage/sqlite';

const good = value => {assert.equal(value.ok, true, JSON.stringify(value)); return value.value;};
const page = value => {assert.equal(value.state, 'page', JSON.stringify(value)); feedbackObservationResultSchema.parse(value); return value;};
const draft = (status = 'open', content = 'Read this complete input before dispatch.') => ({content,
  metadata: {schema: 'feedback-annotation', status, target: {kind: 'directory', ref: '.'}}});
const gate = () => {let release; const promise = new Promise(resolve => {release = resolve;}); return {promise, release};};
async function fixture(t, kind) {
  const root = await mkdtemp(join(tmpdir(), 'feedback-observation-'));
  const input = {cwd: root, workspaceRoot: root, configFile: false,
    ...(kind === 'files' ? {storage: {kind}, query: {index: 'memory'}} : {storage: {kind, database: join(root, 'feedback.sqlite')}})};
  const owner = await createFeedback(input);
  t.after(async () => {await owner.close(); await rm(root, {recursive: true, force: true});});
  return {root, input, owner};
}
async function round(owner, input = {}, options) {
  const pages = [], positions = new Set();
  let continuation = input.continuation;
  for (let calls = 0; calls < 32; calls++) {
    const value = page(await owner.observeCurrent({...input, ...(continuation ? {continuation} : {})}, options));
    pages.push(value);
    if (value.roundEnd) {assert.equal(value.continuation, undefined); return pages;}
    assert.ok(value.continuation); assert.ok(!positions.has(value.continuation), 'a round must make progress');
    positions.add(value.continuation); continuation = value.continuation;
  }
  assert.fail('finite fixture failed to finish a current round');
}

for (const kind of ['files', 'sqlite']) {
  test(`${kind}: existing work advances beyond item/scan limits without mutating source status`, async t => {
    const {owner} = await fixture(t, kind);
    const statuses = ['addressed', 'open', 'needs-review', 'open', 'addressed', 'open', 'open', 'addressed', 'open'];
    for (const [index, status] of statuses.entries()) good(await owner.service.create(`item-${index}.yaml`, draft(status)));
    const pages = await round(owner, {limits: {maxItems: 2, maxScanned: 3, maxBytes: 262144}});
    assert.ok(pages.length > 1);
    for (const value of pages) {assert.ok(value.items.length <= 2); assert.ok(value.scanned <= 3); assert.ok(Buffer.byteLength(JSON.stringify(value)) <= 262144);}
    const addresses = pages.flatMap(value => value.items.map(item => item.address));
    assert.deepEqual(addresses, statuses.flatMap((status, index) => status === 'open' ? [`item-${index}.yaml`] : []));
    for (const address of addresses) {
      const read = await owner.records.read(address);
      assert.equal('error' in read, false); assert.equal(read.items[0].state, 'valid');
      assert.equal(read.items[0].record.content, draft().content); assert.equal(read.items[0].record.metadata.status, 'open');
    }
    const nonstandard = 'needs-' + 'x'.repeat(300);
    good(await owner.service.create('long-status.yaml', draft(nonstandard)));
    const selected = (await round(owner, {selection: {statuses: [nonstandard]}})).flatMap(value => value.items);
    assert.deepEqual(selected.map(item => item.address), ['long-status.yaml']);
    assert.equal(selected[0].status, undefined); assert.ok(selected[0].omittedFields.includes('status'));
  });

  test(`${kind}: current changes affect later pages; restart/scope/selection require reset`, async t => {
    const {owner, input} = await fixture(t, kind);
    for (const name of ['b', 'd', 'f', 'h']) good(await owner.service.create(`${name}.yaml`, draft()));
    const first = page(await owner.observeCurrent({limits: {maxItems: 1}}, {scope: 'grant-v1'}));
    assert.deepEqual(first.items.map(item => item.address), ['b.yaml']); assert.equal(first.roundEnd, false);
    good(await owner.service.create('a.yaml', draft()));
    good(await owner.service.create('e.yaml', draft()));
    good(await owner.service.remove('d.yaml')); good(await owner.service.setStatus('f.yaml', 'addressed'));
    const rest = await round(owner, {continuation: first.continuation, limits: {maxItems: 1}}, {scope: 'grant-v1'});
    assert.deepEqual(rest.flatMap(value => value.items.map(item => item.address)), ['e.yaml', 'h.yaml']);
    assert.deepEqual((await round(owner)).flatMap(value => value.items.map(item => item.address)), ['a.yaml', 'b.yaml', 'e.yaml', 'h.yaml']);
    assert.equal((await owner.observeCurrent({continuation: first.continuation}, {scope: 'grant-v2'})).reason, 'binding_changed');
    assert.equal((await owner.observeCurrent({continuation: first.continuation, selection: {statuses: ['addressed']}}, {scope: 'grant-v1'})).reason, 'binding_changed');
    assert.equal((await owner.observeCurrent({continuation: 'not a continuation'})).reason, 'invalid_continuation');
    await owner.close();
    const reopened = await createFeedback(input);
    try {
      const reset = await reopened.observeCurrent({continuation: first.continuation}, {scope: 'grant-v1'});
      assert.equal(reset.state, 'reset'); assert.equal(reset.reason, 'binding_changed');
      assert.equal((await round(reopened)).flatMap(value => value.items).length, 4);
    } finally {await reopened.close();}
  });

  test(`${kind}: structured invalid status is never interpreted as a matching status string`, async t => {
    const {root, owner, input} = await fixture(t, kind);
    const exact = '{"unexpected":1}';
    good(await owner.service.create('text.yaml', draft(exact)));
    if (kind === 'files') {
      await writeFile(join(root, 'structured.yaml'), 'schema: feedback-annotation\nstatus: {unexpected: 1}\ntarget: {kind: directory, ref: .}\ncontent: External invalid status.\n');
    } else {
      const store = await openSqliteFeedbackStore(input.storage);
      try {good(await store.create({address: 'structured.yaml', ...draft(), metadata: {...draft().metadata, status: {unexpected: 1}}}));}
      finally {await store.close();}
    }
    const selected = (await round(owner, {selection: {statuses: [exact]}})).flatMap(value => value.items);
    assert.deepEqual(selected.map(item => item.address), ['text.yaml']);
  });

  test(`${kind}: cancellation and owner close drain candidate admission without returning work`, async t => {
    const {owner} = await fixture(t, kind);
    good(await owner.service.create('one.yaml', draft()));
    const entered = gate(), release = gate(), controller = new AbortController();
    let settled = false;
    const pending = owner.observeCurrent({}, {signal: controller.signal, admit: async () => {entered.release(); await release.promise; return true;}})
      .then(value => {settled = true; return value;});
    await entered.promise; controller.abort(); await Promise.resolve(); assert.equal(settled, false);
    release.release(); assert.equal((await pending).code, 'cancelled');
    const closingEntered = gate(), closingRelease = gate();
    const duringClose = owner.observeCurrent({}, {admit: async () => {closingEntered.release(); await closingRelease.promise; return true;}});
    await closingEntered.promise;
    let closed = false;
    const closing = owner.close().then(() => {closed = true;});
    await Promise.resolve(); assert.equal(closed, false);
    closingRelease.release(); assert.equal((await duringClose).code, 'closed'); await closing;
    await assert.rejects(owner.records.read('one.yaml'), /closed/);
  });

  test(`${kind}: finite response overflow is explicit and a larger budget can resume the read`, async t => {
    const {owner} = await fixture(t, kind);
    good(await owner.service.create('one.yaml', draft()));
    const tooLarge = await owner.observeCurrent({selection: {statuses: ['x'.repeat(8192)]}});
    assert.equal(tooLarge.state, 'error'); assert.equal(tooLarge.code, 'invalid_request');
    const small = await owner.observeCurrent({limits: {maxBytes: 1024}}, {scope: 's'.repeat(1024)});
    assert.equal(small.state, 'error'); assert.equal(small.code, 'budget_exceeded');
    const enough = page(await owner.observeCurrent({limits: {maxBytes: 4194304}}, {scope: 's'.repeat(1024)}));
    assert.equal(enough.items.length, 1); assert.equal(enough.roundEnd, true);
  });

  test(`${kind}: provider close cancels observation before its outer admitted-call drain`, async t => {
    const {owner, input} = await fixture(t, kind);
    good(await owner.service.create('one.yaml', draft())); await owner.close();
    const entered = gate(), release = gate();
    const provider = await createFeedbackProvider(input, {observationOptions: () => ({scope: 'provider', admit: async () => {
      entered.release(); await release.promise; return true;
    }})});
    t.after(() => provider.close());
    const pending = provider.client.observeCurrent({}); await entered.promise;
    const closing = provider.close(); release.release();
    const value = await pending; assert.equal(value.state, 'error'); assert.equal(value.code, 'cancelled'); await closing;
  });
}

test('files: invalid external input stays diagnostic while valid current work remains readable', async t => {
  const {root, owner} = await fixture(t, 'files');
  good(await owner.service.create('one.yaml', draft()));
  await writeFile(join(root, 'broken.yaml'), 'schema: feedback-annotation\nstatus: open\ntarget: [broken\n');
  const result = page(await owner.observeCurrent({limits: {maxBytes: 4194304}}));
  assert.ok(result.items.some(item => item.address === 'one.yaml'));
  assert.ok(result.diagnostics.some(value => value.subject?.path === 'broken.yaml'));
});

test('SQLite: source-byte omission retains the candidate and still reaches a later small record', async t => {
  const {owner, input} = await fixture(t, 'sqlite');
  good(await owner.service.create('a.yaml', draft('open', 'x'.repeat(4096))));
  good(await owner.service.create('b.yaml', draft()));
  const limited = await createFeedback({...input, budgets: {max_total_bytes: 1024}});
  try {
    const pages = await round(limited, {limits: {maxItems: 1}});
    assert.deepEqual(pages.flatMap(value => value.items.map(item => item.address)), ['a.yaml', 'b.yaml']);
    assert.equal(pages[0].coverage.complete, false);
    assert.ok(pages[0].coverage.omissions.some(value => value.reason === 'read_budget' && value.subject?.path === 'a.yaml'));
    assert.ok(pages[0].items[0].omittedFields.includes('preview'));
    assert.equal(pages.at(-1).items[0].preview.text, draft().content);
  } finally {await limited.close();}
});

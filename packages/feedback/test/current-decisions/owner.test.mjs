import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {openFileFeedbackStore, resolveFileFeedbackWorkspace} from '@dancingai/feedback/storage/files';

const good = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const draft = {metadata: {schema: 'feedback-annotation', target: {kind: 'directory', ref: '.'}, status: 'open'}, content: 'An explicit current requirement.'};
const command = (basis, address) => ({basis, address, author: 'Retained author', explanation: 'Retained explanation'});

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'ifx-decisions-owner-'));
  const config = {cwd: root, workspaceRoot: root, configFile: false};
  const owner = await createFeedback({...config, storage: {kind: 'files'}});
  const store = openFileFeedbackStore(await resolveFileFeedbackWorkspace(config));
  t.after(async () => {await owner.close(); await rm(root, {recursive: true, force: true});});
  return {root, config, owner, store};
}

test('original owner decisions completes without nested-lane deadlock and updates an already observed discussion index', {timeout: 15000}, async t => {
  const {owner, store} = await fixture(t);
  good(await owner.service.create('feedback.yaml', draft));
  const before = await owner.service.queries.responses('feedback.yaml');
  assert.equal('error' in before, false); assert.equal(before.items.length, 0);
  const basis = good(await owner.decisions.observe({feedback: 'feedback.yaml'}));
  good(await owner.decisions.report(command(basis, 'report.yaml')));
  assert.equal(good(await store.read('feedback.yaml')).metadata.status, 'addressed');
  const after = await owner.service.queries.responses('feedback.yaml');
  assert.equal('error' in after, false, JSON.stringify(after));
  assert.deepEqual(after.items.map(item => item.address), ['report.yaml']);
  good(await owner.decisions.decide({...command(good(await owner.decisions.observe({feedback: 'feedback.yaml', processing: 'report.yaml'})), 'confirm.yaml'), choice: 'confirm'}));
  assert.equal(good(await store.read('feedback.yaml')).metadata.status, 'resolved');
  assert.equal(good(await owner.decisions.read('confirm.yaml')).kind, 'handling');
});

test('public facade snapshots queued inputs synchronously and close drains admitted complete handling writes', {timeout: 15000}, async t => {
  const {owner, store} = await fixture(t);
  for (const address of ['one.yaml', 'two.yaml']) good(await owner.service.create(address, draft));
  const first = command(good(await owner.decisions.observe({feedback: 'one.yaml'})), 'one-report.yaml');
  const second = command(good(await owner.decisions.observe({feedback: 'two.yaml'})), 'two-report.yaml');
  const pending = [owner.decisions.report(first), owner.decisions.report(second)];
  for (const input of [first, second]) {input.author = 'Mutated author'; input.address = 'wrong.yaml'; input.explanation = 'Mutated explanation'; input.basis.feedback.content = 'Mutated basis';}
  const closed = owner.close();
  for (const result of await Promise.all(pending)) good(result);
  await closed;
  for (const address of ['one-report.yaml', 'two-report.yaml']) {
    const record = good(await store.read(address));
    assert.equal(record.metadata.author, 'Retained author'); assert.equal(record.content, 'Retained explanation');
    assert.equal(record.metadata.handling.basis.feedback.content, draft.content);
  }
  assert.equal((await store.read('wrong.yaml')).ok, false);
  await assert.rejects(owner.decisions.read('one-report.yaml'), /closed/);
  await assert.rejects(owner.decisions.report(first), /closed/);
});

test('same-feedback concurrent submissions serialize; second stale action cannot create another record', {timeout: 15000}, async t => {
  const {owner, store} = await fixture(t);
  good(await owner.service.create('feedback.yaml', draft));
  const basis = good(await owner.decisions.observe({feedback: 'feedback.yaml'}));
  const [first, second] = await Promise.all([owner.decisions.report(command(basis, 'first.yaml')), owner.decisions.report(command(basis, 'second.yaml'))]);
  good(first); assert.equal(second.effect, 'none');
  assert.equal((await store.read('second.yaml')).ok, false);
});

test('owner rebinding revokes old decisions facade and fresh scope reads keep excluded records unavailable', async t => {
  const {root, config, owner, store} = await fixture(t);
  good(await owner.service.create('allowed/feedback.yaml', draft));
  good(await owner.service.create('hidden/feedback.yaml', draft));
  const stale = owner.decisions;
  const current = await owner.bind({storage: {kind: 'files'}, ...config, scan: {include: ['allowed'], exclude: [], ignore: 'none'}});
  await assert.rejects(stale.observe({feedback: 'allowed/feedback.yaml'}), /configuration changed/);
  assert.equal((await current.decisions.observe({feedback: 'hidden/feedback.yaml'})).ok, false);
  const basis = good(await current.decisions.observe({feedback: 'allowed/feedback.yaml'}));
  const doc = good(await store.read('allowed/feedback.yaml'));
  await writeFile(join(root, 'allowed/feedback.yaml'), 'schema: feedback-annotation\nstatus: open\ntarget: {kind: directory, ref: .}\ncontent: External edit after observe\n');
  assert.equal((await current.decisions.report(command(basis, 'allowed/refused.yaml'))).effect, 'none');
  assert.equal((await store.read('allowed/refused.yaml')).ok, false);
  assert.notEqual(good(await current.decisions.observe({feedback: 'allowed/feedback.yaml'})).feedback.content, doc.content);
});

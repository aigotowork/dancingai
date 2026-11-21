import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, writeFile, rm, readdir, mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {openFileFeedbackStore, resolveFileFeedbackWorkspace} from '@dancingai/feedback/storage/files';
import {createFeedback} from '@dancingai/feedback/node';
import {composeCurrentFeedbackDecisions} from '@dancingai/feedback/decisions';

const good = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const annotation = () => ({metadata: {schema: 'feedback-annotation', target: {kind: 'file', ref: 'app.ts'}, status: 'open'}, content: 'Keep the original requirement.'});
const input = (basis, address = 'processing.yaml') => ({address, basis, author: 'Named implementer', explanation: 'Changed the implementation and checked it.'});
const ioFailure = (effect = 'none') => ({ok: false, effect, error: {code: 'io_error', message: 'Injected finite provider failure'}});

async function fixture(t, embedded = false) {
  const root = await mkdtemp(join(tmpdir(), 'ifx-decisions-kole-'));
  const config = {cwd: root, workspaceRoot: root, configFile: false};
  const owner = await createFeedback({...config, storage: {kind: 'files'}}), store = openFileFeedbackStore(await resolveFileFeedbackWorkspace(config));
  t.after(async () => {await owner.close(); await rm(root, {recursive: true, force: true});});
  const feedback = embedded ? good(await store.createAnnotation('feedback.yaml', annotation())).address : good(await owner.service.create('feedback.yaml', annotation())).address;
  const dependencies = {reader: store, writer: store, reference: owner.paths.reference, readResource: owner.readResource, setStatus: owner.service.setStatus};
  return {root, owner, store, feedback, dependencies, service: composeCurrentFeedbackDecisions(dependencies)};
}

test('real files: report, explicit human confirmation, reopen, and a fresh process retain separate original requirements', async t => {
  const {root, owner, store, feedback, service} = await fixture(t, true);
  const basis = good(await service.observe({feedback}));
  const report = await service.report(input(basis));
  assert.deepEqual(report.steps.map(step => step.effect), ['saved', 'saved']); good(report);
  assert.equal(good(await store.read(feedback)).metadata.status, 'addressed');
  const missingProcessing = await service.decide({...input(good(await service.observe({feedback})), 'refused.yaml'), choice: 'confirm'});
  assert.equal(missingProcessing.effect, 'none');
  const verify = good(await service.observe({feedback, processing: 'processing.yaml'}));
  const confirmed = await service.decide({...input(verify, 'confirmed.md'), author: 'Human reviewer', explanation: 'Checked the original requirement against the result.', choice: 'confirm'});
  good(confirmed); assert.equal(good(await store.read(feedback)).metadata.status, 'resolved');
  const comparison = good(await service.compare(verify));
  assert.equal(comparison.sources[0].change, 'status-only');
  assert.equal(good(await service.read('confirmed.md')).record.metadata.handling.basis.processing.metadata.handling.basis.feedback.metadata.status, 'open');
  good(await service.decide({...input(good(await service.observe({feedback, processing: 'processing.yaml'})), 'reopen.yaml'), choice: 'reopen', explanation: 'The issue returns in another case.'}));
  assert.equal(good(await store.read(feedback)).metadata.status, 'open');
  const discussion = await owner.service.queries.responses(feedback);
  assert.equal('error' in discussion, false, JSON.stringify(discussion));
  assert.deepEqual(discussion.items.map(item => item.address).sort(), ['confirmed.md', 'processing.yaml', 'reopen.yaml']);
  await owner.close();
  const {stdout} = await promisify(execFile)(process.execPath, [fileURLToPath(new URL('./restart.mjs', import.meta.url)), root, 'confirmed.md']);
  const restarted = JSON.parse(stdout);
  assert.equal(restarted.record.metadata.author, 'Human reviewer');
  assert.equal(restarted.record.metadata.handling.choice, 'confirm');
  assert.equal(restarted.record.metadata.handling.basis.feedback.content, 'Keep the original requirement.');
  assert.equal(restarted.comparison.value.sources[0].currentStatus, 'open');
  assert.equal(restarted.comparison.value.sources[0].change, 'status-only');
});

test('original reply and setStatus semantics remain independent and do not create handling', async t => {
  const {owner, store, feedback, service} = await fixture(t);
  const reply = good(await owner.createReply({to: feedback, content: 'An ordinary reply.', author: 'Agent'})).address;
  assert.equal(good(await service.read(reply)).kind, 'ordinary');
  assert.equal(good(await store.read(feedback)).metadata.status, 'open');
  good(await owner.service.setStatus(feedback, 'resolved'));
  assert.equal(good(await service.read(feedback)).kind, 'ordinary');
  assert.equal(good(await service.read(reply)).kind, 'ordinary');
  good(await owner.service.setStatus(feedback, 'needs-special-review'));
  const result = await service.report(input(good(await service.observe({feedback}))));
  assert.equal(result.effect, 'none');
  assert.equal(good(await store.read(feedback)).metadata.status, 'needs-special-review');
  assert.equal((await store.read('processing.yaml')).ok, false);
});

test('source edits before admission refuse all writes; saved basis survives later external edits/deletion', async t => {
  const {root, store, feedback, service} = await fixture(t);
  const old = good(await service.observe({feedback}));
  const path = join(root, feedback), source = await readFile(path, 'utf8');
  await writeFile(path, source.replace('Keep the original requirement.', 'An externally changed requirement.'));
  const refused = await service.report(input(old));
  assert.equal(refused.effect, 'none'); assert.ok(refused.steps.every(step => step.effect === 'not_attempted'));
  good(await service.report(input(good(await service.observe({feedback})))));
  const handling = good(await service.read('processing.yaml')).record;
  await rm(path);
  assert.equal(good(await service.compare(handling.metadata.handling.basis)).sources[0].state, 'unavailable');
  assert.equal(good(await service.read('processing.yaml')).record.metadata.handling.basis.feedback.content, 'An externally changed requirement.');
  assert.equal((await store.read(feedback)).error.code, 'not_found');
});

test('declared and selected materials preserve missing slots, URI gaps and byte observations; later byte change refuses stale basis', async t => {
  const {root, owner, store, feedback, service} = await fixture(t);
  await mkdir(join(root, 'materials'));
  await writeFile(join(root, 'materials', 'result.txt'), 'Observed output');
  good(await owner.service.create('materials/result.yaml', {metadata: {schema: 'feedback-resource', location: {file: './result.txt'}}, content: 'Result descriptor'}));
  good(await owner.service.create('remote.yaml', {metadata: {schema: 'feedback-resource', location: {uri: 'https://example.invalid/unfetched'}}, content: ''}));
  good(await owner.service.edit(feedback, {metadata: {set: {resources: ['./missing.yaml']}}}));
  const observed = good(await service.observe({feedback, materials: ['materials/result.yaml', 'remote.yaml']}));
  assert.deepEqual(observed.materials.map(item => item.content.state), ['unavailable', 'verified', 'external']);
  assert.equal(observed.materials[1].content.byteLength, 15);
  assert.equal(observed.coverage.attachmentBytes, 'not-retained');
  await writeFile(join(root, 'materials', 'result.txt'), 'Different output');
  assert.equal((await service.report(input(observed))).effect, 'none');
  const fresh = good(await service.observe({feedback, materials: ['materials/result.yaml', 'remote.yaml']}));
  good(await service.report(input(fresh)));
  const report = good(await service.read('processing.yaml')).record;
  assert.equal(report.metadata.handling.basis.materials[0].content.error.code, 'not_found');
  const verify = good(await service.observe({feedback, processing: 'processing.yaml'}));
  assert.equal(verify.materials.length, 3);
  await rm(join(root, 'materials', 'result.txt'));
  const changed = good(await service.compare(verify));
  assert.equal(changed.materials[1].current.content.state, 'unavailable');
  assert.equal(changed.materials[1].before.content.state, 'verified');
  assert.equal((await store.read('processing.yaml')).ok, true);
});

test('record failure/unknown stops before status, and read-back never replays a lost create reply', async t => {
  const {root, feedback, service, store, dependencies} = await fixture(t);
  const basis = good(await service.observe({feedback}));
  let statusCalls = 0, creates = 0;
  const failed = composeCurrentFeedbackDecisions({...dependencies, writer: {create: async () => ioFailure()}, setStatus: async () => {statusCalls++; return ioFailure();}});
  assert.deepEqual((await failed.report(input(basis))).steps.map(step => step.effect), ['none', 'not_attempted']);
  const unknown = composeCurrentFeedbackDecisions({...dependencies, writer: {create: async document => {creates++; good(await store.create(document)); return ioFailure('unknown');}},
    setStatus: async () => {statusCalls++; return ioFailure();}});
  const result = await unknown.report(input(basis));
  assert.equal(result.effect, 'unknown'); assert.deepEqual(result.steps.map(step => step.effect), ['unknown', 'not_attempted']);
  assert.equal(good(await unknown.read('processing.yaml')).kind, 'handling');
  good(await unknown.compare(basis)); good(await unknown.read('processing.yaml'));
  assert.equal(creates, 1); assert.equal(statusCalls, 0);
  assert.equal(good(await store.read(feedback)).metadata.status, 'open');
  assert.equal((await readdir(root)).filter(name => name === 'processing.yaml').length, 1);
});

test('saved statement survives status refusal, status unknown and a thrown lost status reply', async t => {
  for (const mode of ['none', 'unknown', 'throw']) {
    await t.test(mode, async t => {
      const {feedback, store, dependencies, service} = await fixture(t);
      let statusCalls = 0;
      const decisions = composeCurrentFeedbackDecisions({...dependencies, setStatus: async (address, status) => {
        statusCalls++;
        if (mode === 'none') return ioFailure();
        good(await dependencies.setStatus(address, status));
        if (mode === 'throw') throw new Error('reply lost');
        return ioFailure('unknown');
      }});
      const result = await decisions.report(input(good(await service.observe({feedback}))));
      assert.equal(result.effect, mode === 'none' ? 'partial' : 'unknown');
      assert.deepEqual(result.steps.map(step => step.effect), ['saved', mode === 'none' ? 'none' : 'unknown']);
      assert.equal(good(await decisions.read('processing.yaml')).kind, 'handling');
      await decisions.compare(good(await decisions.read('processing.yaml')).record.metadata.handling.basis);
      assert.equal(statusCalls, 1);
      assert.equal(good(await store.read(feedback)).metadata.status, mode === 'none' ? 'open' : 'addressed');
      assert.equal(result.steps[1].effect, mode === 'none' ? 'none' : 'unknown');
    });
  }
});

test('external change between record creation and status causes explicit partial completion', async t => {
  const {feedback, service, store, dependencies} = await fixture(t);
  let statuses = 0;
  const decisions = composeCurrentFeedbackDecisions({...dependencies, writer: {create: async document => {
    const saved = await store.create(document); good(await store.update(feedback, {content: 'New requirement after statement save.'})); return saved;
  }}, setStatus: async () => {statuses++; return ioFailure();}});
  const result = await decisions.report(input(good(await service.observe({feedback}))));
  assert.equal(result.effect, 'partial'); assert.deepEqual(result.steps.map(step => step.effect), ['saved', 'not_attempted']);
  assert.equal(statuses, 0);
  assert.equal(good(await service.read('processing.yaml')).record.metadata.handling.basis.feedback.content, 'Keep the original requirement.');
  assert.equal(good(await store.read(feedback)).content, 'New requirement after statement save.');
});

test('mutated processing, invalid stored handling and over-budget basis are visible without extra writes', async t => {
  const {feedback, service, store, owner} = await fixture(t);
  good(await service.report(input(good(await service.observe({feedback})))));
  const before = good(await service.observe({feedback, processing: 'processing.yaml'}));
  good(await store.update('processing.yaml', {content: 'Externally edited processing explanation.'}));
  assert.equal((await service.decide({...input(before, 'confirm.yaml'), choice: 'confirm'})).effect, 'none');
  good(await store.update('processing.yaml', {metadata: {set: {handling: {schema: 'future'}}}}));
  assert.equal(good(await service.read('processing.yaml')).kind, 'invalid');
  assert.equal((await service.observe({feedback, processing: 'processing.yaml'})).ok, false);
  good(await owner.service.edit(feedback, {content: 'x'.repeat(1024 * 1024)}));
  assert.equal((await service.observe({feedback})).ok, false);
  assert.equal((await store.read('confirm.yaml')).ok, false);
});

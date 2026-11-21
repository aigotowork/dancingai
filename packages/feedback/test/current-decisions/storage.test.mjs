import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createFeedback} from '@dancingai/feedback/node';
import {composeCurrentFeedbackDecisions} from '@dancingai/feedback/decisions';
import {openSqliteFeedbackStore} from '@dancingai/feedback/storage/sqlite';

const good = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const command = (basis, address) => ({address, basis, author: 'Explicit reviewer', explanation: 'Compared the original requirement and the supplied result.'});
const draft = () => ({metadata: {schema: 'feedback-annotation', target: {kind: 'file', ref: 'main.ts'}, status: 'open'}, content: 'Explain the changed behavior.'});
async function fixture(t, kind = 'sqlite') {
  const root = await mkdtemp(join(tmpdir(), 'feedback-decisions-storage-'));
  const config = {cwd: root, workspaceRoot: root, storage: kind === 'sqlite' ? {kind, database: join(root, 'feedback.sqlite')} : {kind}, configFile: false};
  const owner = await createFeedback(config);
  t.after(async () => {await owner.close(); await rm(root, {recursive: true, force: true});});
  const address = name => kind === 'sqlite' ? `records/${name}` : `${name}.yaml`;
  const feedback = address('feedback'); good(await owner.service.create(feedback, draft()));
  return {root, config, owner, address, feedback};
}

for (const kind of ['files', 'sqlite']) test(`${kind}: report, confirm and reopen retain genuine material locations and independent status effects`, async t => {
  const {owner, address, feedback, config} = await fixture(t, kind);
  const resource = good(await owner.importResource({directory: '.', name: 'result.txt', mediaType: 'text/plain', bytes: new Uint8Array([65, 66, 67])}));
  good(await owner.attachResource(feedback, resource.address));
  const ordinary = good(await owner.createReply({to: feedback, content: 'An ordinary implementation reply.'}));
  assert.equal(good(await owner.decisions.read(ordinary.address)).kind, 'ordinary');
  assert.equal(good(await owner.decisions.observe({feedback})).feedback.metadata.status, 'open');
  const observed = good(await owner.decisions.observe({feedback}));
  assert.equal(observed.materials[0].content.state, 'verified');
  assert.equal(Object.hasOwn(observed.materials[0].content, kind === 'sqlite' ? 'key' : 'file'), true);
  assert.equal(Object.hasOwn(observed.materials[0].content, kind === 'sqlite' ? 'file' : 'key'), false);
  const report = await owner.decisions.report(command(observed, address('report'))); good(report);
  assert.deepEqual(report.steps.map(step => step.effect), ['saved', 'saved']);
  assert.equal(good(await owner.decisions.observe({feedback})).feedback.metadata.status, 'addressed');
  const noProcessing = await owner.decisions.decide({...command(good(await owner.decisions.observe({feedback})), address('refused')), choice: 'confirm'});
  assert.equal(noProcessing.ok, false); assert.equal(noProcessing.effect, 'none');
  const reviewed = good(await owner.decisions.observe({feedback, processing: address('report')}));
  good(await owner.decisions.decide({...command(reviewed, address('confirm')), choice: 'confirm'}));
  assert.equal(good(await owner.decisions.observe({feedback})).feedback.metadata.status, 'resolved');
  assert.equal(good(await owner.decisions.compare(reviewed)).sources[0].change, 'status-only');
  const saved = good(await owner.decisions.read(address('confirm'))).record;
  assert.deepEqual(saved.metadata.handling.basis.materials[0].content, observed.materials[0].content);
  assert.equal(saved.metadata.handling.basis.processing.metadata.handling.basis.feedback.metadata.status, 'open');
  good(await owner.decisions.decide({...command(good(await owner.decisions.observe({feedback, processing: address('report')})), address('reopen')), choice: 'reopen'}));
  assert.equal(good(await owner.decisions.observe({feedback})).feedback.metadata.status, 'open');
  await owner.close();
  const reopened = await createFeedback(config); t.after(() => reopened.close());
  assert.deepEqual(good(await reopened.decisions.read(address('confirm'))).record, saved);
});

test('SQLite blob changes invalidate the reviewed basis; original stored basis remains readable', async t => {
  const {owner, feedback, address, config} = await fixture(t);
  const imported = good(await owner.importResource({directory: '.', name: 'result.txt', mediaType: 'text/plain', bytes: new Uint8Array([1, 2, 3])}));
  good(await owner.attachResource(feedback, imported.address));
  const observed = good(await owner.decisions.observe({feedback}));
  good(await owner.decisions.report(command(observed, address('report'))));
  const reviewed = good(await owner.decisions.observe({feedback, processing: address('report')}));
  const key = reviewed.materials[0].content.key;
  const db = new DatabaseSync(config.storage.database);
  try {db.prepare('UPDATE feedback_bytes SET bytes = ? WHERE address = ?').run(new Uint8Array([4, 5, 6]), key);} finally {db.close();}
  const changed = good(await owner.decisions.compare(reviewed));
  assert.equal(changed.unchanged, false); assert.equal(changed.materials[0].current.content.state, 'unavailable');
  assert.equal(changed.materials[0].current.content.error.code, 'invalid_document');
  const denied = await owner.decisions.decide({...command(reviewed, address('stale-confirm')), choice: 'confirm'});
  assert.equal(denied.effect, 'none'); assert.deepEqual(denied.steps.map(step => step.effect), ['not_attempted', 'not_attempted']);
  assert.equal(good(await owner.decisions.observe({feedback})).feedback.metadata.status, 'addressed');
  assert.deepEqual(good(await owner.decisions.read(address('report'))).record.metadata.handling.basis.materials[0].content, observed.materials[0].content);
});

test('SQLite comparison notices blob key changes even when original bytes and descriptor are unchanged', async t => {
  const {owner, feedback, config} = await fixture(t);
  const imported = good(await owner.importResource({directory: '.', name: 'result.txt', mediaType: 'text/plain', bytes: new Uint8Array([1])}));
  good(await owner.attachResource(feedback, imported.address));
  const store = await openSqliteFeedbackStore({database: config.storage.database}); t.after(() => store.close());
  const dependencies = {reader: store, writer: store, reference: owner.paths.reference, setStatus: owner.service.setStatus, readResource: owner.readResource, validateDestination: value => !value.includes('#')};
  const service = composeCurrentFeedbackDecisions(dependencies);
  const before = good(await service.observe({feedback}));
  const changed = composeCurrentFeedbackDecisions({...dependencies, readResource: async (...args) => {
    const result = await owner.readResource(...args);
    if (!result.ok || result.value.state !== 'bytes') return result;
    return {ok: true, value: {...result.value, key: 'different/actual-key', resource: {...result.value.resource, location: {kind: 'blob', key: 'different/actual-key'}}}};
  }});
  const comparison = good(await changed.compare(before));
  assert.equal(comparison.unchanged, false); assert.equal(comparison.materials[0].unchanged, false);
  assert.equal(comparison.materials[0].current.content.key, 'different/actual-key');
});

test('default file destination policy is retained and explicit logical policy admits only selected keys', async t => {
  const {owner, feedback, config} = await fixture(t);
  const store = await openSqliteFeedbackStore({database: config.storage.database}); t.after(() => store.close());
  const dependencies = {reader: store, writer: store, reference: owner.paths.reference, setStatus: owner.service.setStatus, readResource: owner.readResource};
  const defaults = composeCurrentFeedbackDecisions(dependencies), basis = good(await defaults.observe({feedback}));
  for (const destination of ['logical/report', 'report.yaml#replies/r1']) {
    const denied = await defaults.report(command(basis, destination)); assert.equal(denied.effect, 'none'); assert.deepEqual(denied.steps, []);
  }
  const selected = composeCurrentFeedbackDecisions({...dependencies, validateDestination: address => address.startsWith('decisions/') && !address.includes('#')});
  assert.equal((await selected.report(command(basis, 'elsewhere/report'))).effect, 'none');
  const report = await selected.report(command(basis, 'decisions/report')); good(report);
  assert.deepEqual(report.steps.map(step => step.effect), ['saved', 'saved']);
});

test('SQLite saved statement survives an unknown status reply and read/compare never replay it', async t => {
  const {owner, feedback, config} = await fixture(t);
  const store = await openSqliteFeedbackStore({database: config.storage.database}); t.after(() => store.close());
  let attempts = 0;
  const service = composeCurrentFeedbackDecisions({reader: store, writer: store, reference: owner.paths.reference,
    readResource: owner.readResource, validateDestination: () => true, setStatus: async (address, status) => {
      attempts++; good(await owner.service.setStatus(address, status));
      return {ok: false, effect: 'unknown', error: {code: 'io_error', message: 'Lost status reply'}};
    }});
  const basis = good(await service.observe({feedback})), result = await service.report(command(basis, 'decisions/report'));
  assert.equal(result.effect, 'unknown'); assert.deepEqual(result.steps.map(step => step.effect), ['saved', 'unknown']);
  assert.equal(good(await service.read('decisions/report')).kind, 'handling'); good(await service.compare(basis));
  assert.equal(attempts, 1); assert.equal(good(await store.read(feedback)).metadata.status, 'addressed');
});

/** Finite real-backend admission: two Annotation effects and one Resource effect per backend. */
import assert from 'node:assert/strict';
import {test, mock} from 'node:test';
import {mkdtemp, rm, writeFile, realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setImmediate as turn} from 'node:timers/promises';
import * as files from '@dancingai/feedback/storage/files';
import * as sqlite from '@dancingai/feedback/storage/sqlite';

const controls = new Map();
const good = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const deferred = () => {let resolve; const promise = new Promise(done => {resolve = done;}); return {promise, resolve};};
const draft = resources => ({content: 'Original opinion.', metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: 'target.md'}, ...(resources ? {resources} : {})}});
const refused = result => {assert.equal(result.ok, false); assert.equal(result.effect, 'none'); assert.equal(result.error.code, 'out_of_scope');};
function observed(store, control) {
  if (!control) return store;
  const wrap = (operation, schema) => async (...args) => {
    const result = await store[operation](...args);
    if (result.ok) {
      control.effects.push({operation, schema: schema(...args), address: result.value.address});
      if (control.lose) {control.lose = false; throw new Error('Actual saved write reply lost.');}
    }
    return result;
  };
  return {...store, create: wrap('create', record => record.metadata.schema),
    ...(store.createAnnotation ? {createAnnotation: wrap('createAnnotation', () => 'feedback-annotation')} : {})};
}
mock.module('@dancingai/feedback/storage/files', {namedExports: {...files, openFileFeedbackStore: workspace => observed(files.openFileFeedbackStore(workspace), controls.get(workspace.root))}});
mock.module('@dancingai/feedback/storage/sqlite', {namedExports: {...sqlite, openSqliteFeedbackStore: async options => observed(await sqlite.openSqliteFeedbackStore(options), controls.get(options.database))}});
const {createFeedback} = await import('@dancingai/feedback/node');

for (const kind of ['files', 'sqlite']) test(`${kind}: original queue, writer effects, lost reply, rebind and close`, {timeout: 15000}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), `j67-admission-${kind}-`)));
  const control = {effects: [], lose: false}, database = join(root, 'feedback.sqlite');
  controls.set(kind === 'files' ? root : database, control);
  const input = {cwd: root, workspaceRoot: root, configFile: false, storage: kind === 'files' ? {kind} : {kind, database},
    ...(kind === 'files' ? {query: {index: 'memory', refresh: {intervalMs: 0}}} : {})};
  await writeFile(join(root, 'target.md'), '# Original source');
  const owner = await createFeedback(input), other = await createFeedback(input);
  t.after(async () => {await owner.close(); await other.close(); controls.delete(kind === 'files' ? root : database); await rm(root, {recursive: true, force: true});});
  const entered = deferred(), release = deferred();
  const first = owner.creationWithAdmission(async () => {entered.resolve(); await release.promise;});
  const resourceAddress = kind === 'files' ? 'basis.yaml' : 'basis';
  const resource = {content: '', metadata: {schema: 'feedback-resource', location: {file: 'target.md'}}};
  const resourceAttempt = first.create(resourceAddress, resource);
  resource.metadata.location.file = 'mutated.md';
  await entered.promise;
  let allowed = true, laterCalls = 0;
  const queued = other.creationWithAdmission(async () => {laterCalls++; if (!allowed) throw new Error('Host grant withdrawn while queued.');});
  const rejected = queued.createAnnotation({directory: '.', draft: draft()});
  let closed = false;
  const closing = other.close().then(() => {closed = true;});
  await turn(); assert.equal(laterCalls, 0); assert.equal(closed, false);
  allowed = false; release.resolve();
  good(await resourceAttempt); refused(await rejected); await closing;
  assert.equal(laterCalls, 1); assert.equal(closed, true);
  await assert.rejects(queued.createAnnotation({directory: '.', draft: draft()}), /closed/);
  assert.equal(control.effects.length, 1);
  assert.equal(good(await owner.describeResource(resourceAddress)).location.file, 'target.md');

  const boundaries = [];
  const admitted = owner.creationWithAdmission(async operation => {boundaries.push(operation);});
  const annotation = good(await admitted.createAnnotation({directory: '.', draft: draft([resourceAddress])})).address;
  assert.equal(boundaries.at(-1).kind, kind === 'files' ? 'createAnnotation' : 'create');
  assert.equal((await owner.records.read(annotation)).items[0].record.content, 'Original opinion.');
  assert.equal(good(await owner.resources(annotation)).items[0].address, resourceAddress);
  // This lookup observes the current index. The next admitted write must retain owned-write invalidation.
  assert.equal((await owner.service.queries.summaries({kind: 'annotations', match: 'all'})).items.length, 1);
  control.lose = true;
  const unknown = await admitted.createAnnotation({directory: '.', name: 'unknown', ...(kind === 'files' ? {format: 'yaml'} : {}), draft: draft([resourceAddress])});
  assert.equal(unknown.ok, false); assert.equal(unknown.effect, 'unknown'); assert.match(unknown.error.message, /reply lost/);
  const savedUnknown = control.effects.at(-1).address;
  assert.equal((await owner.records.read(savedUnknown)).items[0].record.content, 'Original opinion.');
  assert.equal((await owner.service.queries.summaries({kind: 'annotations', match: 'all'})).items.length, 2);
  assert.deepEqual(control.effects.map(effect => effect.schema), ['feedback-resource', 'feedback-annotation', 'feedback-annotation']);

  if (kind === 'files') {
    // Revocation during the asynchronous callback is checked again before the original writer.
    const gate = deferred(), finish = deferred();
    const stale = owner.creationWithAdmission(async () => {gate.resolve(); await finish.promise;});
    const attempt = stale.createAnnotation({directory: '.', draft: draft()});
    await gate.promise;
    await owner.bind({...input, placement: {directory: '.changed', format: 'yaml'}});
    finish.resolve(); refused(await attempt);
    await assert.rejects(stale.createAnnotation({directory: '.', draft: draft()}), /changed/);
  } else {
    await owner.bind(structuredClone(input));
    const gate = deferred(), finish = deferred();
    const draining = owner.creationWithAdmission(async () => {gate.resolve(); await finish.promise; throw new Error('No remaining write authority.');});
    const attempt = draining.createAnnotation({directory: '.', draft: draft()});
    await gate.promise;
    let drained = false; const close = owner.close().then(() => {drained = true;});
    await turn(); assert.equal(drained, false); finish.resolve(); refused(await attempt); await close;
    await assert.rejects(draining.create(resourceAddress, resource), /closed/);
  }
  assert.equal(control.effects.length, 3);
  console.log(JSON.stringify({kind, root, effects: control.effects, unknown, closedOwnerRejected: true, noReplay: true}));
});

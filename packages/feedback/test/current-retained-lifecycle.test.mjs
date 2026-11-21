/** Controlled Context lifetime with real file preparation, direct readers and command composition. */
import assert from 'node:assert/strict';
import test, {mock} from 'node:test';
import {mkdtemp, writeFile, rm, lstat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const dist = process.env.HARNESS_FEEDBACK_DIST ? pathToFileURL(process.env.HARNESS_FEEDBACK_DIST + '/') : new URL('../dist/', import.meta.url);
const compositionPath = new URL('bindings/files/file-composition.js', dist).href;
// This fixture checks Feedback's public access call shape; native filesystem policy is integration-owned.
mock.module('@icomment/xschema/access', {namedExports: {openPathAccess: async (root, options) => {
  assert.equal(options.scope, undefined);
  assert.deepEqual(options.sourcePolicy, {ignore: options.sourcePolicy.ignore, denied: [], symlinks: 'observe-only'});
  return {async check(path) {
    const evidence = {path, ignore: {policy: options.sourcePolicy.ignore, sources: []}, diagnostics: [], omissions: []};
    const below = (path, root) => root === '.' || path === root || path.startsWith(root + '/');
    if (!options.selection.include.some(root => below(path, root)) || options.selection.exclude.some(root => below(path, root)))
      return {...evidence, kind: 'denied', reason: 'outside_scope', detail: 'Fixture boundary refusal.'};
    try {const stat = await lstat(join(root, path)); return {...evidence, kind: 'admitted', entry: stat.isDirectory() ? 'directory' : 'file'};}
    catch (cause) {if (cause.code !== 'ENOENT') throw cause; return {...evidence, kind: 'admitted', entry: 'missing'};}
  }, async close() {}};
}}});
const composition = await import(compositionPath);

const deferred = () => Promise.withResolvers();
let scene;
const frame = (sequence = 1) => ({contextId: 'context', epoch: 'epoch', attempt: 1, sequence, kind: 'maintenance', stage: 'acquisition', position: 'checkpoint', elapsedMs: sequence, omittedCounters: 0, suppressed: 0});
const refusal = {error: {code: 'controlled', message: 'Finite test response'}};
const publication = {index: {workspace: 'workspace', formatRevision: '1'}, incarnation: 'first', generation: 1};
const reference = {publication, bindingRevision: 'binding', planId: 'demand', id: 'evidence'};
const draft = {metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}}, content: 'A write.'};
async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'feedback-lifecycle-'));
  const s = scene = {calls: [], writes: 0, observers: [], closed: false, closeCount: 0, openCount: 0, input: {cwd: root, workspaceRoot: root, configFile: false}};
  t.after(async () => {await s.owner?.close(); await rm(root, {recursive: true, force: true});});
  await writeFile(join(root, 'comment.yaml'), 'schema: feedback-annotation\nstatus: open\ntarget: {kind: directory, ref: .}\ncontent: Direct body\n');
  s.context = {
    inspect: () => ({lifecycle: s.closed || s.failed ? 'closed' : 'open', ...(s.failed && {closed: 'failed'}), quality: s.degraded ? 'degraded' : s.stale ? 'stale' : 'observed', invalidationRevision: s.revision ?? 0, generation: 1, publication, receipt: {selection: {include: ['.'], exclude: []}, publication}}),
    invalidate: hint => {s.hints ??= []; s.hints.push(hint); s.stale = true; s.revision = (s.revision ?? 0) + 1; return {revision: s.revision};},
    queryView: async (view, input, options) => {
      s.inputs ??= []; s.inputs.push(input); s.calls.push(view); s.started?.resolve(); s.observers.push(options.onProgress); options.onProgress?.(frame());
      await s.readGate?.promise; options.onProgress?.(frame(2));
      if (s.failNext) {s.failNext = false; s.failed = true; throw new Error('controlled maintenance failure');}
      if (!s.accept) return refusal;
      s.stale = false;
      const receipt = {contextId: 'context', epoch: 'epoch', generation: 1, publication, selection: input.selection};
      return {kind: 'result', read: 'current-observation', publication, invalidationRevision: s.revision ?? 0, stale: false, receipt,
        evidence: {selection: input.selection, publication, generation: 1}, result: {items: [], diagnostics: [],
          coverage: {selection: input.selection, complete: !s.partial, truncated: false, omissions: []},
          provenance: {kind: 'query-input-reference', tables: ['feedback-annotation'], reference},
          inputQuality: {diagnostics: 0, omissions: 0, omittedDiagnostics: 0, omittedOmissions: 0}}};
    },
    reconcile: async options => {s.reconciles ??= []; s.reconciles.push(options); s.observers.push(options.onProgress); options.onProgress?.(frame()); return refusal;},
    readInputs: (reference, options) => {s.details ??= []; s.details.push({reference, options}); return s.detailResult ?? {kind: 'input-page', reference, inputs: [], total: 0, done: true};},
    exportInputs: reference => s.exportResult ?? ({kind: 'inline-inputs', reference, provenance: {kind: 'query-inputs', tables: [], sources: []}, inputs: []}),
    close: () => {if (!s.closed) {s.closed = true; s.closeCount++; s.onClose?.();} return Promise.resolve();},
  };
  s.owner = await createFeedback({...s.input, storage: {kind: 'files'}});
  return s;
}
mock.module('@icomment/xschema/contexts', {namedExports: {openQueryContext: async (_workspace, spec) => {
  assert.equal(Object.hasOwn(spec, 'refresh'), false, 'Feedback cadence never enters the native Context spec');
  const s = scene; s.openCount++; s.spec = spec; s.openStarted?.resolve(); await s.openGate?.promise;
  return s.onOpen?.() ?? s.context;
}}});
mock.module(compositionPath, {namedExports: {...composition, prepareFileFeedback: async input => {
  const s = scene; s.prepareStarted?.resolve(); await s.prepareGate?.promise;
  const prepared = await composition.prepareFileFeedback(input), original = prepared.files;
  prepared.files = {...original, create: async document => {
    s.writes++; s.writeStarted?.resolve(); await s.writeGate?.promise;
    if (s.writeUnknown) throw new Error('unknown write result');
    return original.create(document);
  }};
  return prepared;
}}});
const {createFeedback} = await import(new URL('node.js', dist));

test('create, bind, exact read and writes leave the index unopened; direct reads bypass a held query', async t => {
  const s = await setup(t), owner = s.owner, current = await owner.bind({...s.input, storage: {kind: 'files'}});
  assert.equal(s.openCount, 0); assert.equal((await current.records.read('comment.yaml')).items[0].record.content, 'Direct body');
  assert.equal((await current.service.create('saved.yaml', draft)).ok, true); assert.equal(s.openCount, 0);
  assert.deepEqual(await owner.reconcile({verification: 'filesystem'}), {kind: 'unobserved'}); assert.equal(s.openCount, 0);
  s.readGate = deferred(); s.started = deferred();
  const active = current.service.queries.summaries({kind: 'annotations', match: 'all'}); await s.started.promise;
  try {
    const direct = await current.records.read('saved.yaml');
    assert.equal(direct.items[0].record.content, 'A write.'); assert.equal(direct.direct.kind, 'direct'); assert.equal(direct.observations, undefined);
    assert.equal(s.openCount, 1); assert.deepEqual(s.calls, ['current-annotation-summaries']);
  } finally {s.readGate.resolve(); await active;}
});

test('terminateReads advances an earlier normal close and skips queued indexed reads', async t => {
  const s = await setup(t), owner = s.owner;
  s.readGate = deferred(); s.started = deferred(); s.onClose = () => s.readGate.resolve();
  const seen = [], active = owner.service.queries.summaries({kind: 'annotations', match: 'all'}, {onProgress: value => seen.push(value)});
  const rejected = assert.rejects(owner.service.queries.summaries({kind: 'records'}), /reads have ended/);
  await s.started.promise;
  const normal = owner.close(); assert.equal(s.closeCount, 0);
  assert.equal(owner.terminateReads(), normal); assert.equal(s.closeCount, 1);
  await Promise.all([active, rejected, normal]);
  assert.deepEqual(s.calls, ['current-annotation-summaries']); assert.equal(seen.length, 1);
  s.observers[0](frame(3)); assert.equal(seen.length, 1);
  await assert.rejects(owner.bind({...s.input, storage: {kind: 'files'}}), /closed/);
});

test('an admitted write keeps its execution, unknown effect and drain without replay', async t => {
  const s = await setup(t), owner = s.owner;
  s.readGate = deferred(); s.started = deferred(); s.writeGate = deferred(); s.writeStarted = deferred(); s.writeUnknown = true;
  const active = owner.service.queries.summaries({kind: 'annotations', match: 'all'});
  const skipped = assert.rejects(owner.service.queries.summaries({kind: 'records'}), /reads have ended/);
  const write = owner.service.create('saved.yaml', draft);
  await Promise.all([s.started.promise, s.writeStarted.promise]);
  const closing = owner.terminateReads(); assert.equal(s.closeCount, 0);
  s.readGate.resolve(); await active; assert.equal(s.closeCount, 0);
  s.writeGate.resolve();
  const outcome = await write;
  assert.equal(outcome.ok, false); assert.equal(outcome.effect, 'unknown');
  assert.equal(outcome.error.code, 'io_error'); assert.equal(outcome.error.address, 'saved.yaml');
  assert.match(outcome.error.message, /unknown write result/);
  await Promise.all([skipped, closing]);
  assert.equal(s.writes, 1); assert.equal(s.closeCount, 1); assert.deepEqual(s.calls, ['current-annotation-summaries']);
});

test('ordinary close still drains an admitted query', async t => {
  const s = await setup(t), owner = s.owner;
  s.readGate = deferred(); s.started = deferred();
  const active = owner.service.queries.summaries({kind: 'annotations', match: 'all'});
  await s.started.promise; const closing = owner.close(); assert.equal(s.closeCount, 0);
  s.readGate.resolve(); await active; await closing; assert.equal(s.closeCount, 1);
});

test('a new read verifies again after a terminal query failure in the same binding', async t => {
  const s = await setup(t), owner = s.owner, list = () => owner.service.queries.summaries({kind: 'annotations', match: 'all'});
  s.accept = true;
  assert.equal((await list()).coverage.complete, true);
  s.failNext = true;
  await assert.rejects(list(), /controlled maintenance failure/);
  assert.equal(s.openCount, 1);
  s.onOpen = () => {assert.equal(s.closeCount, 1); s.failed = false; s.closed = false; return {...s.context};};
  assert.equal((await list()).coverage.complete, true);
  assert.equal(s.openCount, 2);
  assert.equal(s.calls.length, 3);
  assert.deepEqual(s.inputs.at(-1).consistency, {kind: 'current', verification: 'changes'});
});

test('termination during lazy open closes the acquired Context without reviving the owner', async t => {
  const s = await setup(t), owner = s.owner;
  s.openGate = deferred(); s.openStarted = deferred();
  const query = assert.rejects(owner.service.queries.summaries({kind: 'annotations', match: 'all'}), /unavailable|reads have ended/);
  await s.openStarted.promise; const closing = owner.terminateReads(); s.openGate.resolve();
  await Promise.all([query, closing]); assert.equal(s.closeCount, 1);
  await assert.rejects(owner.bind({...s.input, storage: {kind: 'files'}}), /closed/);
});

test('termination during rebind preparation does not admit a new facade or open a Context', async t => {
  const s = await setup(t), owner = s.owner;
  s.prepareGate = deferred(); s.prepareStarted = deferred();
  const binding = assert.rejects(owner.bind({storage: {kind: 'files'}, ...s.input, budgets: {max_file_bytes: 4096}}), /reads have ended/);
  await s.prepareStarted.promise; const closing = owner.terminateReads(); s.prepareGate.resolve();
  await Promise.all([binding, closing]); assert.equal(s.closeCount, 0); assert.equal(s.openCount, 0);
});

test('progress forwards canonical identity, isolates observers and detaches after each query and reconcile', async t => {
  const s = await setup(t), owner = s.owner, seen = [];
  await owner.service.queries.summaries({kind: 'annotations', match: 'all'}, {onProgress: value => {seen.push(value); throw new Error('observer failure');}});
  assert.equal(seen[0].view, 'current-annotation-summaries'); assert.equal(seen[0].phase, 'view'); assert.deepEqual(seen[0].progress, frame());
  const firstCount = seen.length; s.observers[0](frame(3)); assert.equal(seen.length, firstCount);
  await owner.service.queries.summaries({kind: 'annotations', match: 'all'}, {onProgress: () => Promise.reject(new Error('async observer failure'))});
  await owner.reconcile({onProgress: value => {seen.push(value); return Promise.reject(new Error('async reconcile observer failure'));}});
  const count = seen.length; s.observers.at(-1)(frame(4)); assert.equal(seen.length, count);
  await owner.reconcile({onProgress: () => {throw new Error('sync reconcile observer failure');}});
});

test('input references stay unavailable before index use and retain bounded detail without refreshing or reopening', async t => {
  const s = await setup(t), owner = s.owner;
  assert.equal((await owner.readInputs(reference)).error.code, 'context_unavailable');
  assert.equal((await owner.exportInputs(reference)).error.code, 'context_unavailable'); assert.equal(s.openCount, 0);
  await owner.service.queries.summaries({kind: 'annotations', match: 'all'});
  assert.equal(s.spec.evidence, 'reference'); assert.equal(s.spec.accounting, 'partition-payload-v1'); assert.equal(s.spec.observation, 'required-facts');
  assert.equal(s.spec.population, 'query'); assert.deepEqual(s.spec.discovery, {max_entries: 250000, max_input_bytes: 256 * 1024 * 1024});
  const witness = {resource: {workspace: 'workspace', path: 'source.bin'}, role: 'target', version: {kind: 'entry', revision: 'presence-1'}, facts: [{kind: 'presence'}]};
  s.detailResult = {kind: 'input-page', reference, inputs: [witness], total: 3, done: false, next: 'continuation'};
  const page = await owner.readInputs(reference, {limit: 2, cursor: 'original', maxBytes: 1024});
  assert.deepEqual(page.reference, reference); assert.deepEqual(s.details, [{reference, options: {limit: 2, cursor: 'original', maxBytes: 1024}}]);
  assert.deepEqual(page.inputs, [witness]); assert.equal(page.inputs[0].source, undefined);
  s.detailResult = {kind: 'input-page', reference, inputs: [], total: 3, done: true};
  await owner.readInputs(reference, {limit: 2, cursor: page.next});
  assert.deepEqual(s.details.at(-1), {reference, options: {limit: 2, cursor: 'continuation'}});
  s.detailResult = {error: {code: 'snapshot_expired', message: 'expired'}};
  assert.deepEqual(await owner.readInputs(reference), s.detailResult); assert.deepEqual(s.calls, ['current-annotation-summaries']); assert.equal(s.reconciles, undefined);
  s.exportResult = {kind: 'inline-inputs', reference, inputs: [witness], provenance: {kind: 'query-inputs', tables: [], sources: []}};
  assert.deepEqual(await owner.exportInputs(reference), s.exportResult); assert.equal(s.openCount, 1);
  await owner.invalidate({kind: 'paths', paths: ['comment.yaml']}); await owner.service.queries.summaries({kind: 'annotations', match: 'all'});
  assert.equal(s.inputs.at(-1).consistency.kind, 'current'); assert.equal(s.reconciles, undefined);
  await owner.reconcile({verification: 'filesystem', expectedPublication: publication, query: {op: 'sql', sql: 'SELECT * FROM \"feedback-annotation\"'}});
  assert.equal(s.reconciles[0].verification, 'filesystem'); assert.deepEqual(s.reconciles[0].expectedPublication, publication);
  assert.equal(s.reconciles[0].query.sql, 'SELECT * FROM \"feedback-annotation\"');
  await owner.close(); await assert.rejects(owner.readInputs(reference), /closed/);
});

async function setupUnified(t) {
  const s = await setup(t);
  await s.owner.close();
  s.owner = await createFeedback({...s.input, storage: {kind: 'files'}});
  return s;
}

test('unified file owner terminates a held query after normal close and preserves the close promise', async t => {
  const s = await setupUnified(t), owner = s.owner;
  s.readGate = deferred(); s.started = deferred(); s.onClose = () => s.readGate.resolve();
  const seen = [], active = owner.service.queries.summaries({kind: 'annotations', match: 'all'}, {onProgress: value => seen.push(value)});
  await s.started.promise;
  const closing = owner.close();
  try {
    assert.equal(s.closeCount, 0);
    assert.equal(owner.terminateReads(), closing);
    assert.equal(owner.close(), closing);
    assert.equal(s.closeCount, 1);
    await Promise.all([active, closing]);
    assert.deepEqual(s.calls, ['current-annotation-summaries']);
    assert.equal(seen.length, 1);
    s.observers[0](frame(3)); assert.equal(seen.length, 1);
    await assert.rejects(owner.service.queries.summaries({kind: 'records'}), /closed/);
  } finally {s.readGate.resolve(); await Promise.allSettled([active, closing]);}
});

test('unified file owner admits a write before immediate termination and drains its unknown result once', async t => {
  const s = await setupUnified(t), owner = s.owner;
  s.writeGate = deferred(); s.writeStarted = deferred(); s.writeUnknown = true;
  const write = owner.service.create('saved.yaml', draft);
  const closing = owner.terminateReads();
  let closed = false;
  void closing.then(() => {closed = true;});
  try {
    assert.equal(owner.close(), closing);
    assert.equal(owner.terminateReads(), closing);
    const first = await Promise.race([s.writeStarted.promise.then(() => 'started'), write.then(() => 'settled', () => 'rejected')]);
    assert.equal(first, 'started');
    assert.equal(s.writes, 1); assert.equal(closed, false);
    s.writeGate.resolve();
    const outcome = await write;
    assert.equal(outcome.ok, false); assert.equal(outcome.effect, 'unknown');
    assert.equal(outcome.error.code, 'io_error'); assert.equal(outcome.error.address, 'saved.yaml');
    assert.match(outcome.error.message, /unknown write result/);
    await closing;
    assert.equal(closed, true); assert.equal(s.writes, 1); assert.equal(s.openCount, 0);
    await assert.rejects(owner.service.create('another.yaml', draft), /closed/);
    assert.equal(s.writes, 1);
  } finally {s.writeGate.resolve(); await Promise.allSettled([write, closing]);}
});


test('fixed boundary/policy, per-call view consistency and publication evidence preserve the complete owner population', async t => {
  const s = await setup(t); s.accept = true;
  const owner = s.owner;
  const selected = await owner.bind({...s.input, storage: {kind: 'files'}, scan: {include: ['.'], exclude: ['excluded'], ignore: 'none'}});
  const answer = await selected.service.queries.summaries({kind: 'annotations', match: 'file', file: 'elsewhere/target.ts'});
  assert.deepEqual(s.spec.boundary, {include: ['.'], exclude: ['excluded']});
  assert.deepEqual(s.spec.policy, {ignore: 'none', denied: [], symlinks: 'observe-only'});
  assert.equal(s.spec.scope, undefined); assert.equal(s.spec.index.callbacksRevision, undefined);
  assert.deepEqual(s.inputs[0].selection, s.spec.boundary);
  assert.equal(s.inputs[0].parameters.target, 'elsewhere/target.ts');
  assert.deepEqual(s.inputs[0].consistency, {kind: 'current', verification: 'changes'});
  await selected.service.queries.summaries({kind: 'records'});
  assert.deepEqual(s.inputs.at(-1).consistency, {kind: 'indexed', onMissing: 'prepare', maintenance: {maxAgeMs: 300000}});
  assert.deepEqual(answer.observations[0].publication, publication);
  assert.deepEqual(answer.observations[0].inputReference, reference);
  assert.equal(answer.observations[0].basis, undefined);
  await selected.service.queries.summaries({kind: 'records'}, {refresh: 'force'});
  assert.deepEqual(s.inputs.at(-1).consistency, {kind: 'current', verification: 'changes'});
  await owner.invalidate({kind: 'paths', paths: ['comment.yaml']});
  await selected.service.queries.summaries({kind: 'records'});
  assert.equal(s.inputs.at(-1).consistency.kind, 'current');
  await selected.service.queries.summaries({kind: 'records'});
  assert.equal(s.inputs.at(-1).consistency.kind, 'indexed');
  s.degraded = true;
  await owner.invalidate({kind: 'unknown'});
  await selected.service.queries.summaries({kind: 'records'});
  assert.equal(s.inputs.at(-1).consistency.kind, 'current'); assert.equal(s.reconciles, undefined);
});

test('manual maintenance, zero refresh age and rebind evidence refusal retain native policies', async t => {
  const s = await setup(t); s.accept = true;
  const automatic = await s.owner.bind({...s.input, storage: {kind: 'files'}, query: {}});
  await automatic.service.queries.summaries({kind: 'records'});
  const manual = await s.owner.bind({...s.input, storage: {kind: 'files'}, query: {refresh: undefined}});
  await manual.service.queries.summaries({kind: 'records'});
  assert.deepEqual(s.inputs.at(-1).consistency, {kind: 'indexed', onMissing: 'prepare', maintenance: 'none'});
  const every = await s.owner.bind({...s.input, storage: {kind: 'files'}, query: {refresh: {intervalMs: 0}}});
  await every.service.queries.summaries({kind: 'records'});
  assert.equal(s.inputs.at(-1).consistency.kind, 'current');
  await every.service.queries.summaries({kind: 'records'});
  assert.deepEqual(s.inputs.at(-1).consistency.maintenance, {maxAgeMs: 0});
  await s.owner.bind({...s.input, storage: {kind: 'files'}, budgets: {max_file_bytes: 4096}});
  assert.equal((await s.owner.readInputs(reference)).error.code, 'context_unavailable');
  await assert.rejects(every.service.queries.summaries({kind: 'records'}), /configuration changed/);
});


test('Feedback validates its local refresh cadence before native Context admission', async t => {
  const s = await setup(t);
  for (const refresh of [null, false, 0, 'force', [], {}, {intervalMs: -1}, {intervalMs: 0.5},
    {intervalMs: Number.MAX_SAFE_INTEGER + 1}, {intervalMs: NaN}, {intervalMs: '10'}, {intervalMs: 10, ignored: true}]) {
    await assert.rejects(s.owner.bind({...s.input, storage: {kind: 'files'}, query: {refresh}}), /nonnegative safe integer intervalMs/);
  }
  assert.equal(s.openCount, 0);
  s.accept = true;
  const selected = await s.owner.bind({...s.input, storage: {kind: 'files'}, query: {refresh: {intervalMs: 1234}}});
  await selected.service.queries.summaries({kind: 'records'});
  assert.equal(s.inputs.at(-1).consistency.kind, 'current');
  await selected.service.queries.summaries({kind: 'records'});
  assert.deepEqual(s.inputs.at(-1).consistency.maintenance, {maxAgeMs: 1234});
  assert.equal(Object.hasOwn(s.spec, 'refresh'), false);
});


test('automatic first-view cadence accepts partial success, reuses one binding and checks a replacement', async t => {
  const s = await setup(t); s.accept = true; s.partial = true;
  const first = await s.owner.service.queries.summaries({kind: 'records'});
  assert.equal(first.coverage.complete, false);
  assert.deepEqual(s.inputs.at(-1).consistency, {kind: 'current', verification: 'changes'});
  const repeated = await s.owner.service.queries.summaries({kind: 'records'});
  assert.equal(repeated.coverage.complete, false);
  assert.deepEqual(s.inputs.at(-1).consistency, {kind: 'indexed', onMissing: 'prepare', maintenance: {maxAgeMs: 300000}});
  const same = await s.owner.bind({...s.input, storage: {kind: 'files'}});
  await same.service.queries.summaries({kind: 'records'});
  assert.equal(s.inputs.at(-1).consistency.kind, 'indexed');
  const replaced = await s.owner.bind({...s.input, storage: {kind: 'files'}, budgets: {max_file_bytes: 4096}});
  await replaced.service.queries.summaries({kind: 'records'});
  assert.equal(s.inputs.at(-1).consistency.kind, 'current');
  assert.equal(s.reconciles, undefined);
});

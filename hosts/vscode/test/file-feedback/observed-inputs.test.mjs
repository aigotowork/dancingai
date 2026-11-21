/** Focused reference presentation and explicit native detail intent; no Context build, scan or child startup. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {pathToFileURL} from 'node:url';

const dist = process.env.HARNESS_EDITOR_DIST ? pathToFileURL(process.env.HARNESS_EDITOR_DIST + '/') : new URL('../../dist/', import.meta.url);
const {presentAnnotations} = await import(new URL('file-feedback/reading-presentation.js', dist));
const {reviewNodes} = await import(new URL('file-feedback/navigation/model.js', dist));
const {ReviewSession} = await import(new URL('file-feedback/experience/review-session.js', dist));
const reference = {kind: 'context-inputs', contextId: 'original', epoch: 'original-epoch', generation: 7, scopeKey: 'selected-scope', dependencyKey: 'selected-demand'};
const scope = {include: ['.'], exclude: [], ignore: 'standard'};
function response(count = 100_000) {
  const counts = {total: count, requested: 0, available: 0, notRequested: count ?? 0, notApplicable: 0, unavailable: 0};
  const observation = {stale: false, read: 'current-observation', basis: 'latest', invalidationRevision: 0, inputReference: reference,
    receipt: {contextId: reference.contextId, epoch: reference.epoch, generation: 7, verification: 'known-paths', completedAt: '2026-10-01', sourceComplete: false, sourceCount: 2, selection: {include: ['old.yaml'], exclude: []}},
    evidence: {generation: 7, selection: scope, demand: {discovery: true, completeSource: false, inputs: [], relations: false}, discovery: 'complete', requirements: 'complete', content: 'partial',
      pending: 0, sources: count, capabilities: Object.fromEntries(['presence', 'metadata', 'text', 'markdown', 'identity'].map(key => [key, {...counts}])), reasons: [], omittedReasons: 0}};
  const provenance = {kind: 'query-input-reference', tables: ['resource_metadata'], reference};
  Object.defineProperty(provenance, 'sources', {get() {throw new Error('ordinary presentation must not enumerate sources');}});
  return {items: [], coverage: {complete: true, truncated: false, observation: 'per-file', freshness: 'metadata-validated', change_detection: 'filesystem', omissions: [], scope, formats: [], ignore: {policy: 'standard', sources: []}},
    diagnostics: [], relations: {validity: 'valid'}, observations: [observation], provenance};
}

test('reference summary preserves exact identity and query count without reading provenance pages', () => {
  const shown = presentAnnotations(response());
  assert.ok(!('error' in shown));
  assert.deepEqual(shown.observations[0].inputReference, reference);
  assert.deepEqual(shown.evidence.sources, {total: 100_000, omitted: 100_000, shortened: 0, samples: []});
  assert.equal(shown.coverage.complete, true); assert.equal(shown.presentation.moreAvailable, false);
  assert.ok(Buffer.byteLength(JSON.stringify(shown)) < 8192);
  const nodes = reviewNodes({generation: 1, readiness: 'ready', root: '/fixture', source: {label: 'source.md'},
    current: {state: 'available', limit: 50, result: shown}, all: {state: 'idle', limit: 50}});
  const detail = nodes.flatMap(node => node.children ?? []).find(node => node.command === 'icomment.files.showSources');
  assert.match(detail.label, /100000/); assert.deepEqual(detail.inputReferences, [reference]);
  assert.ok(!nodes.flatMap(node => node.children ?? []).some(node => node.label === '有未读取内容'));
  assert.equal(presentAnnotations(response(null)).evidence.sources.total, null);
});

test('omitted core failures remain counted while ordinary inline exports keep their samples', () => {
  const partial = response(); partial.coverage.complete = false;
  partial.diagnostics = [{code: 'invalid_document', message: 'invalid record'}];
  partial.inputQuality = {diagnostics: 40, omissions: 12, omittedDiagnostics: 39, omittedOmissions: 12, ignoreSources: 20, omittedIgnoreSources: 18};
  const shown = presentAnnotations(partial);
  assert.equal(shown.coverage.complete, false); assert.equal(shown.evidence.diagnostics.total, 40);
  assert.equal(shown.evidence.diagnostics.omitted, 39); assert.equal(shown.evidence.omissions.total, 12);
  assert.deepEqual(shown.evidence.policy, {sources: 20, omitted: 18});
  const ordinary = response(); delete ordinary.observations;
  ordinary.provenance = {kind: 'query-inputs', tables: [], sources: [{subject: {path: 'original.yaml'}, fingerprint: 'exact-whole-file'}]};
  const inline = presentAnnotations(ordinary);
  assert.equal(inline.evidence.sources.total, 1); assert.match(inline.evidence.sources.samples[0], /exact-whole-file/);
});

class Emitter {listeners = new Set(); event = fn => {this.listeners.add(fn); return {dispose: () => this.listeners.delete(fn)};}; fire(value) {for (const fn of this.listeners) fn(value);} dispose() {this.listeners.clear();}}
const disposable = () => ({dispose() {}});
function native(read, pick = () => undefined) {
  const calls = [], picks = [], notices = [];
  const api = {EventEmitter: Emitter, CancellationTokenSource: class {token = {}; cancel() {} dispose() {}},
    window: {onDidChangeActiveTextEditor: disposable, onDidChangeWindowState: disposable,
      showQuickPick: async (items, options) => {picks.push({items, options}); return pick(items, options);}, showInformationMessage: async value => notices.push(value)},
    workspace: {onDidSaveTextDocument: disposable, onDidChangeTextDocument: disposable, onDidChangeConfiguration: disposable}};
  const session = new ReviewSession(api, {subscriptions: []}, {runtimeExecutable: () => {throw new Error('detail must not open a runtime');}});
  session.state = {generation: 1, readiness: 'ready', root: '/fixture', current: {state: 'idle'}, all: {state: 'idle'}};
  session.child = {available: true, call: async (name, input) => {calls.push({name, input}); return read(input, calls.length);}, close: async () => undefined};
  return {session, calls, picks, notices};
}

test('source detail only requests an explicit next page and reports expiry without refreshing', async () => {
  const f = native((_input, number) => number === 1
    ? {kind: 'input-page', reference, inputs: [{resource: {path: 'first.yaml'}, role: 'input', version: {kind: 'content', source: {fingerprint: 'original-version'}}, facts: []}], total: 3, done: false, next: 'original-cursor'}
    : {error: {code: 'reference_expired', message: 'Original observation expired'}}, items => items.find(item => item.next));
  try {
    assert.deepEqual(f.calls, []);
    await f.session.showSources([reference]);
    assert.deepEqual(f.calls, [{name: 'sourceInputs', input: {reference, cursor: undefined}}, {name: 'sourceInputs', input: {reference, cursor: 'original-cursor'}}]);
    assert.match(f.picks[0].options.title, /1–1 \/ 3/); assert.equal(f.picks[0].items[0].description, 'original-version');
    assert.equal(f.notices.length, 1); assert.match(f.notices[0], /不可用/);
  } finally {await f.session.close();}
});

test('closing the picker leaves continuation unread and a scope switch fences a late page', async () => {
  const f = native(() => ({kind: 'input-page', reference, inputs: [], total: 3, done: false, next: 'unread'}));
  try {await f.session.showSources([reference]); assert.equal(f.calls.length, 1);} finally {await f.session.close();}
  const pending = Promise.withResolvers(), changed = native(() => pending.promise);
  const work = changed.session.showSources([reference]); await new Promise(resolve => setImmediate(resolve));
  changed.session.state.generation++;
  pending.resolve({kind: 'input-page', reference, inputs: [], total: 0, done: true});
  await work; assert.equal(changed.picks.length, 0); await changed.session.close();
});

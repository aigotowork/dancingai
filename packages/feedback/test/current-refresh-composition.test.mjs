/** Actual public Feedback owners with real Context/SQLite/provider resources and a controlled request-age clock. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, mkdir, writeFile, rm, access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setImmediate as turn} from 'node:timers/promises';
import {createFeedback} from '@dancingai/feedback/node';
import {observeWork, summarizeWork} from '@icomment/xschema';
import {currentFileDefinitions} from '../dist/bindings/files/query/facade.js';

const evidence = [];
const good = value => {assert.ok(!value.error, JSON.stringify(value)); return value;};
const generation = value => good(value).observations.at(-1).receipt.generation;
const annotation = status => `schema: feedback-annotation\nstatus: ${status}\ntarget: {kind: file, ref: source.md}\ncontent: Comment\n`;
async function fixture(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'feedback-refresh-'));
  await writeFile(join(root, 'source.md'), '# Source\n'); await writeFile(join(root, 'comment.yaml'), annotation('open'));
  await writeFile(join(root, 'reply.yaml'), 'schema: feedback-response\nreply_to: comment.yaml\ncontent: Reply\n');
  const {budgets, ...query} = options;
  const bound = {cwd: root, workspaceRoot: root, configFile: false, budgets, query: {sourceCache: 'auto', refresh: {intervalMs: 300000}, limits: {max_queries: 64}, ...query}};
  const owner = await createFeedback({...bound, storage: {kind: 'files'}}), current = owner;
  t.after(async () => {await owner.close(); await rm(root, {recursive: true, force: true}); await assert.rejects(access(root));});
  return {root, owner, current, bound};
}
async function capture(name, action) {
  const profiles = [], value = await observeWork({traceId: name, onProfile: profile => profiles.push(profile)}, action);
  await turn(); const summary = summarizeWork(profiles);
  const item = {name, value, profiles: profiles.map(({kind, operationId, outcome, observation, causal}) => ({kind, operationId, outcome, observation, causal})), work: summary};
  evidence.push(item); if (process.env.FEEDBACK_REFRESH_EVIDENCE) await writeFile(process.env.FEEDBACK_REFRESH_EVIDENCE, JSON.stringify(evidence, null, 2));
  return item;
}
const attempts = step => step.work.totals['maintenance.attempts'] ?? step.profiles.filter(profile => profile.kind === 'context.maintenance').length;

test('directory feedback reuses a partial project observation and retains owned-write and external-refresh behavior', async t => {
  let now = 100; t.mock.method(performance, 'now', () => now);
  const root = await mkdtemp(join(tmpdir(), 'feedback-partial-reuse-'));
  const text = status => `schema: feedback-annotation\nstatus: ${status}\ntarget: {kind: directory, ref: .}\ncontent: Directory feedback\n`;
  await writeFile(join(root, 'comment.yaml'), text('open'));
  await mkdir(join(root, 'unsupported:path'));
  await writeFile(join(root, 'unsupported:path', 'comment.yaml'), text('open'));
  const owner = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false});
  t.after(async () => {await owner.close(); await rm(root, {recursive: true, force: true});});
  const query = (options, match = 'directory') => owner.service.queries.summaries({kind: 'annotations', match, directory: '.'}, options);
  const first = await capture('partial-first', () => query());
  assert.equal(attempts(first), 1); assert.equal(first.value.items.length, 1);
  assert.equal(first.value.coverage.complete, false);
  assert.ok(first.value.coverage.omissions.some(item => item.reason === 'unsupported_path'));
  now += 1;
  const repeated = await capture('partial-window', () => query());
  assert.equal(attempts(repeated), 0); assert.deepEqual(repeated.value, first.value);
  const subtree = await capture('partial-subtree', () => query(undefined, 'subtree'));
  assert.equal(attempts(subtree), 0); assert.equal(generation(subtree.value), generation(first.value));
  assert.deepEqual(subtree.value.items, first.value.items);

  assert.equal((await owner.service.setStatus('comment.yaml', 'resolved')).ok, true);
  const saved = await capture('partial-owned-write', () => query());
  assert.equal(attempts(saved), 1); assert.equal(saved.value.items[0].status, 'resolved');
  assert.equal(saved.value.coverage.complete, false);
  const afterWrite = await capture('partial-after-write', () => query());
  assert.equal(attempts(afterWrite), 0); assert.deepEqual(afterWrite.value, saved.value);

  await writeFile(join(root, 'comment.yaml'), text('external'));
  const retained = await capture('partial-before-expiry', () => query());
  assert.equal(attempts(retained), 0); assert.equal(retained.value.items[0].status, 'resolved');
  const forced = await capture('partial-force', () => query({refresh: 'force'}));
  assert.equal(attempts(forced), 1); assert.equal(forced.value.items[0].status, 'external');
  assert.equal(forced.value.coverage.complete, false);
  await writeFile(join(root, 'comment.yaml'), text('later'));
  now += 300000;
  const expired = await capture('partial-expiry', () => query());
  assert.equal(attempts(expired), 1); assert.equal(expired.value.items[0].status, 'later');
  assert.equal(expired.value.coverage.complete, false);
  const settled = await capture('partial-after-expiry', () => query());
  assert.equal(attempts(settled), 0); assert.deepEqual(settled.value, expired.value);
});

test('first, in-window, idle expiry and explicit force preserve the actual accepted source generation', async t => {
  let now = 100; t.mock.method(performance, 'now', () => now);
  const {root, current} = await fixture(t), query = options => current.service.queries.summaries({kind: 'annotations', match: 'all'}, options);
  const first = await capture('first', () => query()); assert.equal(generation(first.value), 1); assert.equal(attempts(first), 1);
  now += 1000; const repeated = await capture('in-window', () => query()); assert.equal(generation(repeated.value), 1); assert.equal(attempts(repeated), 0); assert.deepEqual(repeated.value, first.value);
  await writeFile(join(root, 'comment.yaml'), annotation('resolved'));
  const idle = await capture('expired-without-request', async () => {now += 300001; await turn(); return 'no-request';});
  assert.equal(attempts(idle), 0); assert.equal(idle.work.totals['source.candidate_attempts'] ?? 0, 0); assert.equal(idle.work.totals['fs.open.attempts'] ?? 0, 0);
  const expired = await capture('expired-first-request', () => query()); assert.equal(generation(expired.value), 2); assert.equal(attempts(expired), 1);
  assert.equal(expired.value.items[0].status, 'resolved');
  const selected = {refresh: 'force'}; const force = capture('force-no-progress', () => query(selected)); selected.refresh = undefined;
  const forced = await force; assert.equal(generation(forced.value), 3); assert.equal(attempts(forced), 1);
});

test('compound force and pending change use one reconciliation; following query stays in the window', async t => {
  let now = 0; t.mock.method(performance, 'now', () => now);
  const {root, owner, current} = await fixture(t); const queries = current.service.queries;
  good(await queries.summaries({kind: 'annotations', match: 'all'})); await writeFile(join(root, 'comment.yaml'), annotation('resolved'));
  await owner.invalidate({kind: 'paths', paths: ['comment.yaml']});
  const forced = await capture('compound-forced', () => queries.discussion('comment.yaml', {refresh: 'force'}));
  assert.equal(attempts(forced), 1); assert.equal(forced.value.record.direct.kind, 'direct');
  assert.equal(forced.value.record.observations, undefined); assert.equal(generation(forced.value.responses), 2);
  assert.equal(forced.value.record.items[0].record.metadata.status, 'resolved'); assert.equal(forced.value.responses.items.length, 1);
  const repeated = await capture('after-compound', () => queries.summaries({kind: 'annotations', match: 'all'})); assert.equal(attempts(repeated), 0); assert.equal(generation(repeated.value), 2);
  const selectedQuery = currentFileDefinitions().views.find(view => view.name === 'current-responses').query;
  const reconcile = await capture('explicit-full', () => owner.reconcile({verification: 'filesystem',
    query: {...selectedQuery, limit: 50, parameters: {target: 'comment.yaml', members: 0}}})); assert.equal(reconcile.value.kind, 'accepted'); assert.equal(attempts(reconcile), 1);
  const next = await capture('after-explicit-full', () => queries.discussion('comment.yaml')); assert.equal(attempts(next), 0); assert.equal(generation(next.value.responses), 3);
});

test('known external saves and owned writes reconcile promptly inside the window', async t => {
  t.mock.method(performance, 'now', () => 1);
  const {root, owner, current} = await fixture(t), queries = current.service.queries;
  good(await queries.summaries({kind: 'annotations', match: 'all'}));
  await writeFile(join(root, 'comment.yaml'), annotation('resolved')); await owner.invalidate({kind: 'paths', paths: ['comment.yaml']});
  const saved = await capture('known-save', () => queries.summaries({kind: 'annotations', match: 'all'})); assert.equal(attempts(saved), 1); assert.equal(generation(saved.value), 2); assert.equal(saved.value.items[0].status, 'resolved');
  assert.equal((await current.service.setStatus('comment.yaml', 'open')).ok, true);
  const written = await capture('owned-write', () => queries.summaries({kind: 'annotations', match: 'all'})); assert.equal(attempts(written), 1); assert.equal(generation(written.value), 3); assert.equal(written.value.items[0].status, 'open');
});

test('failed reverse-query refresh preserves the direct body; recovery requires a new query', async t => {
  const {root, current} = await fixture(t, {budgets: {max_file_bytes: 1024}}), queries = current.service.queries;
  const first = await queries.discussion('comment.yaml'); const before = generation(first.responses);
  await writeFile(join(root, 'unrelated.yaml'), 'schema: feedback-response\nreply_to: comment.yaml\ncontent: ' + 'x'.repeat(2048));
  const failed = await capture('compound-force-refusal', () => queries.discussion('comment.yaml', {refresh: 'force'}));
  assert.equal(attempts(failed), 1); assert.equal(failed.value.responses.error.code, 'input_limit');
  assert.equal(good(failed.value.record).items[0].record.content, 'Comment');
  assert.equal(failed.value.record.direct.kind, 'direct'); assert.equal(failed.value.record.observations, undefined);
  await rm(join(root, 'unrelated.yaml'));
  const recovered = await capture('new-call-recovery', () => queries.discussion('comment.yaml', {refresh: 'force'}));
  assert.equal(attempts(recovered), 1); assert.equal(generation(recovered.value.responses), before + 1);
});

test('index options reject malformed freshness before views or discovery', async t => {
  const {current} = await fixture(t), queries = current.service.queries;
  for (const [name, run] of [['annotations', () => queries.summaries({kind: 'annotations', match: 'all'}, {refresh: 'bad'})], ['records', () => queries.summaries({kind: 'records'}, {refresh: false})], ['discussion', () => queries.discussion('comment.yaml', {refresh: null})]]) {
    const step = await capture('invalid-'+name, run), error = name === 'discussion' ? step.value.responses : step.value;
    assert.equal(error.error.code, 'invalid_request'); assert.equal(error.error.message, 'Invalid context call options.'); assert.equal(attempts(step), 0);
    assert.equal(step.work.totals['source.candidate_attempts'] ?? 0, 0);
    if (name === 'discussion') assert.equal(good(step.value.record).direct.kind, 'direct');
  }
  good(await queries.summaries({kind: 'annotations', match: 'all'}));
});

test('manual refresh retains summaries and generation while complete-body queries refuse stale sources', async t => {
  const {root, current} = await fixture(t, {refresh: undefined, sourceCache: undefined});
  const query = current.service.queries;
  good(await query.forFile('source.md'));
  const first = good(await query.summaries({kind: 'annotations', match: 'all'}));
  await writeFile(join(root, 'comment.yaml'), annotation('resolved'));
  const retained = good(await query.summaries({kind: 'annotations', match: 'all'}));
  assert.equal(generation(retained), generation(first)); assert.deepEqual(retained.items, first.items);
  assert.equal(retained.items[0].kind, 'summary'); assert.equal(retained.items[0].status, 'open');
  const stale = good(await query.forFile('source.md'));
  assert.equal(stale.items[0].read.state, 'unavailable'); assert.equal(stale.items[0].read.reason, 'stale_observation');
  assert.equal(stale.coverage.complete, false);
  const direct = good(await current.records.read('comment.yaml'));
  assert.equal(direct.items[0].record.metadata.status, 'resolved'); assert.equal(direct.observations, undefined);
  assert.notEqual(direct.items[0].fingerprint, retained.items[0].fingerprint);
  const forced = good(await query.summaries({kind: 'annotations', match: 'all'}, {refresh: 'force'}));
  assert.equal(generation(forced), generation(first) + 1); assert.equal(forced.items[0].status, 'resolved');
  assert.equal(forced.items[0].fingerprint, direct.items[0].fingerprint);
  assert.equal(good(await query.forFile('source.md')).items[0].read.record.metadata.status, 'resolved');
});

test('interval zero retains canonical per-view maintenance cost', async t => {
  const {current} = await fixture(t, {refresh: {intervalMs: 0}});
  const run = await capture('zero-interval-discussion', () => current.service.queries.discussion('comment.yaml', {refresh: 'force'}));
  good(run.value.record); good(run.value.responses); assert.equal(attempts(run), 1);
  assert.equal(run.value.record.direct.kind, 'direct'); assert.equal(run.value.record.observations, undefined);
});

test('termination during actual forced acquisition drains the query and suppresses later progress', async t => {
  const {owner, current} = await fixture(t); good(await current.service.queries.summaries({kind: 'annotations', match: 'all'}));
  let closing; const frames = [];
  const run = await capture('forced-termination', () => current.service.queries.summaries({kind: 'annotations', match: 'all'}, {refresh: 'force', onProgress(value) {
    frames.push(value);
    if (!closing && ['discovery', 'acquisition', 'relations', 'partitions', 'accounting'].includes(value.progress.stage)) closing = owner.terminateReads();
  }}));
  assert.ok(closing); await closing; assert.equal(attempts(run), 1); assert.equal(run.value.error.code, 'closed');
  assert.ok(!frames.some(value => value.progress.stage === 'projection')); await assert.rejects(current.service.queries.summaries({kind: 'annotations', match: 'all'}), /closed/);
});

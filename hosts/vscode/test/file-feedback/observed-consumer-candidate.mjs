/** Halo's finite actual-candidate runner. Uses existing builds only; no native host, installation, shared build or repository scan. */
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const editor = process.env.HARNESS_EDITOR_DIST ? pathToFileURL(process.env.HARNESS_EDITOR_DIST + '/') : new URL('../../dist/', import.meta.url);
const feedbackEntry = import.meta.resolve('@dancingai/feedback/node');
const feedback = new URL('./', feedbackEntry);
const {createFeedback} = await import('@dancingai/feedback/node');
const {FileFeedbackSession} = await import(new URL('file-feedback/session.js', editor));
const root = await mkdtemp(join(tmpdir(), 'observed-consumer-'));
const report = {node: process.version, at: new Date().toISOString(), root, editor: fileURLToPath(editor), feedback: fileURLToPath(feedback), checks: [], code: {}, sources: {}};
const good = value => {assert.ok(!('error' in value), JSON.stringify(value)); return value;};
const ref = value => {assert.equal(value.provenance.kind, 'query-input-reference'); assert.ok(!('sources' in value.provenance)); return value.provenance.reference;};
const sha = text => createHash('sha256').update(text).digest('hex');
const document = body => `---\nschema: feedback-annotation\ntarget: {kind: file, ref: source.md}\nstatus: open\nnext_reply: 1\n---\n${body}\n`;
let owner, child, failure;
try {
  await mkdir(join(root, '.icomments'));
  for (const [path, text] of Object.entries({'source.md': 'Original material.\n', 'other.txt': 'Unrequested body.\n', 'opinion.md': document('Original opinion.')})) await writeFile(join(root, path), text);
  owner = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root});
  const current = owner;
  const first = good(await current.service.queries.summaries({kind:'annotations',match:'all'}));
  assert.equal(first.items.length, 1); assert.equal(first.coverage.complete, true);
  assert.ok(first.observations.every(item => item.evidence.requirements === 'complete'));
  const firstReference = ref(first), page = good(await owner.readInputs(firstReference, {limit: 1, maxBytes: 65536}));
  assert.equal(page.inputs.length, 1); assert.ok(page.total > 1); assert.equal(page.done, false); assert.ok(page.next);
  const next = good(await owner.readInputs(firstReference, {limit: 1, cursor: page.next, maxBytes: 65536}));
  assert.notDeepEqual(page.inputs, next.inputs);
  const portable = good(await owner.exportInputs(firstReference)); assert.equal(portable.provenance.kind, 'query-inputs');
  assert.equal(portable.provenance.sources.length, page.total);
  const repeated = good(await current.service.queries.summaries({kind:'annotations',match:'all'})); assert.deepEqual(ref(repeated), firstReference);
  const ordinary = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root});
  assert.equal(good(await ordinary.service.queries.summaries({kind:'annotations',match:'all'})).provenance.kind, 'query-input-reference');
  await ordinary.close();
  report.checks.push({scene: 'facade list, explicit pages and ordinary export', reference: firstReference, sources: page.total});

  const warm = await current.service.queries.discussion('opinion.md');
  assert.equal(good(warm.record).items[0].state, 'valid');
  const beforeChange = ref(good(await current.service.queries.summaries({kind:'annotations',match:'all'})));
  await writeFile(join(root, 'opinion.md'), document('Changed opinion.'));
  const stale = await current.service.queries.discussion('opinion.md');
  assert.equal(good(stale.record).items[0].state, 'valid');
  assert.match(stale.record.items[0].record.content, /Changed opinion/);
  assert.equal(stale.record.observations, undefined);
  await owner.invalidate({kind: 'paths', paths: ['opinion.md']});
  const updated = good(await current.service.queries.summaries({kind:'annotations',match:'all'}));
  assert.equal(updated.items[0].preview, undefined); assert.equal('read' in updated.items[0], false);
  assert.match(good(await current.records.read('opinion.md')).items[0].record.content, /Changed opinion/); assert.ok(ref(updated).generation > beforeChange.generation);
  assert.equal((await owner.readInputs(beforeChange)).error.code, 'reference_expired');
  const write = await current.service.setStatus('opinion.md', 'addressed'); assert.equal(write.ok, true);
  const afterWrite = good(await current.service.queries.summaries({kind:'annotations',match:'all'})); assert.equal(afterWrite.items[0].status, 'addressed');
  const writeReference = ref(afterWrite);
  const narrowed = await owner.bind({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, scan: {include: ['source.md'], exclude: [], ignore: 'standard'}});
  await assert.rejects(current.service.queries.summaries({kind:'annotations',match:'all'}), /configuration.*changed/);
  assert.ok('error' in await owner.readInputs(writeReference));
  const empty = good(await narrowed.service.queries.summaries({kind:'annotations',match:'all'})); assert.deepEqual(empty.items, []); assert.equal(empty.coverage.complete, true);
  await owner.close(); await assert.rejects(owner.readInputs(writeReference), /closed/); owner = undefined;
  report.checks.push({scene: 'version-bound body, concrete update, write invalidation and replaced scope'});

  const logs = [];
  child = await FileFeedbackSession.open(process.execPath, root, () => ({}), (event, detail) => logs.push({event, ...detail}));
  const all = good(await child.call('all', {limit: 50}));
  const childReference = all.observations.find(item => item.inputReference)?.inputReference; assert.ok(childReference);
  assert.equal(all.evidence.sources.samples.length, 0); assert.ok(all.evidence.sources.total > 1);
  const beforeDetail = logs.filter(value => value.event === 'query.result').length;
  const childPage = good(await child.call('sourceInputs', {reference: childReference}));
  assert.ok(childPage.inputs.length <= 50); assert.equal(childPage.total, all.evidence.sources.total);
  assert.equal(logs.filter(value => value.event === 'query.result').length, beforeDetail);
  const discussion = await child.call('read', {address: 'opinion.md', file: join(root, 'source.md')});
  assert.equal(good(discussion.record).items[0].state, 'valid');
  assert.match(discussion.record.items[0].record.body.text, /Changed opinion/);
  await writeFile(join(root, '.icomments/bad.yaml'), 'schema: feedback-annotation\ntarget: [broken\n');
  await child.call('invalidate', {paths: [join(root, '.icomments/bad.yaml')]});
  const partial = good(await child.call('all', {limit: 50}));
  assert.equal(partial.coverage.complete, false); assert.ok(partial.evidence.diagnostics.total || partial.evidence.omissions.total);
  assert.ok('error' in await child.call('sourceInputs', {reference: childReference}));
  await child.close(); await assert.rejects(child.call('sourceInputs', {reference: childReference}), /closed/);
  assert.ok(logs.some(value => value.event === 'child.exit' && value.code === 0 && !value.signal)); child = undefined;
  report.checks.push({scene: 'actual child IPC reference, bounded detail, discussion, partial failure and exit', reference: childReference, sources: childPage.total});
  for (const [base, files] of [[feedback, ['bindings/files/retained.js', 'bindings/files/query/facade.js', 'bindings/files/query/read.js']], [editor, ['file-feedback/child.js', 'file-feedback/session.js', 'file-feedback/reading-presentation.js']]]) {
    for (const file of files) {const path = new URL(file, base); report.code[fileURLToPath(path)] = sha(await readFile(path));}
  }
  for (const path of ['source.md', 'other.txt', 'opinion.md', '.icomments/bad.yaml']) report.sources[path] = sha(await readFile(join(root, path)));
} catch (error) {failure = error; report.failure = error.stack ?? String(error);}
finally {
  const cleanup = await Promise.allSettled([owner?.close(), child?.close()]);
  for (const result of cleanup) if (result.status === 'rejected') {failure ??= result.reason; report.cleanupFailure = String(result.reason);}
  await rm(root, {recursive: true, force: true}); report.cleaned = true;
  if (process.env.HARNESS_OBSERVED_REPORT) await writeFile(process.env.HARNESS_OBSERVED_REPORT, JSON.stringify(report, null, 2) + '\n');
}
if (failure) throw failure;
console.log(JSON.stringify(report, null, 2));

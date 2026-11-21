/** Public Feedback owners in separate processes share the maintained SQL index. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec = promisify(execFile);
const annotation = status => `schema: feedback-annotation\nstatus: ${status}\ntarget: {kind: file, ref: source.md}\ncontent: Comment\n`;
const moduleUrl = import.meta.resolve('@dancingai/feedback/node');
const queryModuleUrl = import.meta.resolve('@icomment/xschema');
async function read(root) {
  const script = `import {createFeedback} from ${JSON.stringify(moduleUrl)};
    import {observeWork, summarizeWork} from ${JSON.stringify(queryModuleUrl)};
    import {setImmediate as turn} from 'node:timers/promises';
    const owner = await createFeedback({storage: {kind: 'files'}, cwd:process.argv[1],workspaceRoot:process.argv[1],configFile:false});
    try {
      const profiles = [];
      const answer = await observeWork({traceId: 'feedback-restart', onProfile: profile => profiles.push(profile)},
        () => owner.service.queries.summaries({kind:'annotations',match:'all'}));
      await turn();
      console.log(JSON.stringify({answer, work: summarizeWork(profiles)}));
    } finally {await owner.close();}`;
  const {stdout} = await exec(process.execPath, ['--input-type=module', '-e', script, root], {maxBuffer: 4 * 1024 * 1024});
  const value = JSON.parse(stdout);
  assert.ok(!value.answer.error, JSON.stringify(value.answer));
  assert.ok(value.work.operations > 0, 'The child captured this query through the public observer.');
  assert.equal(value.work.dropped.metrics, 0);
  return value;
}
test('Feedback defaults to persistent restart reuse and only reparses a changed annotation', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-durable-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  await writeFile(join(root, '.gitignore'), '.xschema-cache/\n');
  await writeFile(join(root, 'source.md'), '# Source\n'); await writeFile(join(root, 'comment.yaml'), annotation('open'));
  const git = (...args) => exec('git', ['-c', 'core.hooksPath=/dev/null', '-C', root, ...args]);
  await git('init', '-q'); await git('add', '.');
  await git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'initial');
  const first = await read(root), next = await read(root);
  assert.deepEqual(next.answer.items, first.answer.items); assert.equal(next.answer.items.length, 1);
  // Calibrate the supported event counters on the cold query before testing their absence on restart.
  assert.ok(first.work.totals['discovery.candidates'] > 0);
  assert.ok(first.work.totals['source.interpretations'] > 0);
  assert.ok(first.work.totals['projection.row_upserts'] > 0);
  // First current/changes may check Git/discovery; reuse must avoid body parsing and projection rewrites.
  assert.equal(next.work.totals['source.interpretations'] ?? 0, 0);
  assert.equal(next.work.totals['projection.row_upserts'] ?? 0, 0);
  await writeFile(join(root, 'comment.yaml'), annotation('resolved'));
  const changed = await read(root);
  t.diagnostic(JSON.stringify({first: first.work.totals, restarted: next.work.totals, changed: changed.work.totals,
    gaps: [...new Set([...first.work.gaps, ...next.work.gaps, ...changed.work.gaps])]}));
  assert.equal(changed.answer.items[0].status, 'resolved');
  assert.equal(changed.work.totals['source.interpretations'], 1);
  assert.ok(changed.work.totals['projection.row_upserts'] > 0);
});

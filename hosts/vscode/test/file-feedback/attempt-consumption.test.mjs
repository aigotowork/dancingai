/** Prepared real-core consumer checks. Run only against the separately admitted coherent candidate. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {access, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {FileFeedbackSession} from '../../dist/file-feedback/session.js';
import {validProgress} from '../../dist/file-feedback/progress.js';

const samples = [];
async function capture(sample) {
  samples.push(sample);
  if (process.env.ICOMMENT_ATTEMPT_EVIDENCE) await writeFile(process.env.ICOMMENT_ATTEMPT_EVIDENCE, JSON.stringify({node: process.version, samples}, null, 2) + '\n');
}

test('actual public Context progress reaches Feedback and the production child', {skip: process.env.ICOMMENT_ATTEMPT_REAL !== '1'}, async () => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-attempt-real-')), owner = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false});
  let session, failure;
  const report = {scene: 'actual-progress-and-final', startedAt: new Date().toISOString(), root, timings: {}, progress: {}, results: {}};
  const measure = async (name, action) => {const start = performance.now(); try {return await action();} finally {report.timings[name] = performance.now() - start;}};
  try {
    await writeFile(join(root, 'source.md'), '# Source');
    await writeFile(join(root, 'comment.yaml'), 'schema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: source.md}\ncontent: Short comment.\n');
    const current = owner, seen = [];
    report.progress.cold = seen;
    const first = report.results.cold = await measure('cold', () => current.service.queries.summaries({kind:'annotations',match:'all'}, {onProgress: value => seen.push(value)}));
    assert.ok(!('error' in first), JSON.stringify(first)); assert.equal(first.items.length, 1);
    assert.ok(seen.some(value => value.progress.kind === 'maintenance'));
    const receipt = first.observations.at(-1).receipt;
    for (const value of seen) {assert.equal(value.progress.contextId, receipt.contextId); assert.equal(value.progress.epoch, receipt.epoch); assert.equal('generation' in value.progress, false);}
    const warm = report.progress.warm = [], second = report.results.warm = await measure('warm', () => current.service.queries.summaries({kind:'annotations',match:'all'}, {onProgress: value => warm.push(value)}));
    assert.ok(!('error' in second)); assert.equal(second.observations.at(-1).receipt.generation, receipt.generation);
    assert.ok(warm.length > 0 && warm.every(value => value.progress.kind === 'query'));
    const maintenance = report.progress.reconcile = [];
    report.results.reconcile = await measure('reconcile', () => owner.reconcile({onProgress: value => maintenance.push(value)})); assert.ok(maintenance.length > 0);
    await owner.close();
    const logs = report.childEvents = [];
    session = await FileFeedbackSession.open(process.execPath, root, () => ({}), (event, detail) => logs.push({event, ...detail}));
    const actual = report.results.child = await measure('childCold', () => session.call('all', {limit: 50})); assert.ok(!('error' in actual)); assert.equal(actual.items.length, 1);
    const frames = logs.filter(item => item.event === 'query.progress'); assert.ok(frames.length > 0);
    assert.ok(frames.every(item => validProgress(item.frame)));
    assert.ok(frames.some(item => item.frame.progress.progress.kind === 'maintenance'));
    const accepted = actual.observations.at(-1).receipt;
    assert.ok(frames.every(item => item.frame.progress.progress.contextId === accepted.contextId));
    await session.close(); assert.equal(session.hasExited, true);
  } catch (error) {failure = error; report.failure = {message: error.message, stack: error.stack}; throw error;}
  finally {
    await owner.close(); await session?.close().catch(error => {report.closeError = error.message;});
    await rm(root, {recursive: true, force: true}); await assert.rejects(access(root));
    report.status = failure ? 'failed' : 'passed'; report.cleanup = {ownerClosed: true, childExited: session?.hasExited ?? null, fixtureRemoved: true}; await capture(report);
  }
});

test('actual source checkpoint cooperates with Feedback terminateReads before publication', {skip: process.env.ICOMMENT_ATTEMPT_REAL !== '1'}, async () => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-attempt-close-')), owner = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false});
  const report = {scene: 'actual-source-terminal', root, startedAt: new Date().toISOString(), progress: [], acceptedObservations: []};
  let closing, failure;
  const source = '# Actual source', annotation = 'schema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: source.md}\ncontent: Terminal fixture.\n';
  try {
    await writeFile(join(root, 'source.md'), source); await writeFile(join(root, 'comment.yaml'), annotation);
    const current = owner;
    const start = performance.now();
    report.result = await current.service.queries.summaries({kind:'annotations',match:'all'}, {onProgress: value => {
      report.progress.push(value);
      // This callback runs synchronously inside the real SourcePrepareControl checkpoint.
      if (!closing && ['discovery', 'acquisition', 'relations', 'partitions', 'accounting'].includes(value.progress.stage)) {
        report.trigger = value; closing = owner.terminateReads();
      }
    }});
    assert.ok(closing, 'Must reach an actual source checkpoint, not merely the runtime maintenance entry.');
    await closing; report.settledMs = performance.now() - start;
    assert.equal(report.result.error?.code, 'closed'); assert.equal(report.acceptedObservations.length, 0);
    assert.ok(!report.progress.some(value => value.progress.stage === 'projection' || value.progress.kind === 'query'));
    await assert.rejects(current.service.queries.summaries({kind:'annotations',match:'all'}), /closed/); await assert.rejects(owner.bind({storage: {kind: 'files'}, cwd: root}), /closed/);
    assert.equal(await readFile(join(root, 'source.md'), 'utf8'), source); assert.equal(await readFile(join(root, 'comment.yaml'), 'utf8'), annotation);
    report.sourceUnchanged = true;
  } catch (error) {failure = error; report.failure = {message: error.message, stack: error.stack}; throw error;}
  finally {
    await owner.close(); await rm(root, {recursive: true, force: true}); await assert.rejects(access(root));
    report.status = failure ? 'failed' : 'passed'; report.cleanup = {ownerClosed: true, fixtureRemoved: true};
    report.limit = 'Actual public Feedback owner and real source checkpoint; no private generation inspection, timed child disconnect, forced kill or original-workspace claim.';
    await capture(report);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID, createHash} from 'node:crypto';
import {mkdtemp, mkdir, rm, readdir, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {installDebugTools} from '@dancingai/inspection/client';
import {createLocalInspectionBinding} from '@dancingai/api/inspection/node';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {createRetainedFeedbackBinding} from '@dancingai/api/page-review/current/node';
import {openRetainedFeedbackClient} from '@dancingai/api/page-review/current';

async function inventory(directory) {
  const result = {};
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    const path = join(directory, entry.name);
    result[entry.name] = entry.isDirectory() ? await inventory(path) : createHash('sha256').update(await readFile(path)).digest('hex');
  }
  return result;
}
async function fixture(t, optional = true) {
  const root = await mkdtemp(join(tmpdir(), 'retained-catalogue-')), workspace = join(root, 'workspace'), storageDir = join(root, 'inspection');
  await mkdir(workspace);
  const scope = {projectId: 'independent-inspection', authorityId: 'original-catalogue'};
  const inspection = createLocalInspectionBinding({projectId: scope.projectId, storageMode: 'persistent', storageDir});
  const original = inspection.inspection.createRetainedReader(scope), catalog = inspection.inspection.createRetainedCatalog(scope);
  const reads = {screenshot: 0, referenceImage: 0};
  const reader = {read: original.read, ...(optional ? {
    readScreenshot(selection) {reads.screenshot++; return original.readScreenshot(selection);},
    readReferenceImage(selection) {reads.referenceImage++; return original.readReferenceImage(selection);},
  } : {})};
  const host = await createLocalFeedbackApplication({roots: [{directory: workspace}], inspection,
    pageReview: connection => createRetainedFeedbackBinding({...connection, ...scope, reader, ...(optional ? {catalog} : {})})});
  let runtime;
  t.after(async () => {runtime?.dispose(); await host.close(); await host.whenClosed(); await rm(root, {recursive: true, force: true});});
  const origin = await host.start();
  runtime = installDebugTools({serverUrl: origin.replace('http:', 'ws:') + '/runtime', projectId: scope.projectId, appName: scope.projectId, route: '/original', url: 'http://example.test/original'});
  const session = await runtime.ready;
  const base64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const image = {id: 'original-user-image', role: 'user-reference', name: 'original.png', mediaType: 'image/png', width: 1, height: 1, byteLength: Buffer.from(base64, 'base64').length, base64};
  const created = await inspection.inspection.createReviewIssue(session.id, {clientMutationId: randomUUID(), selection: {selectionId: randomUUID(), selectedAt: Date.now(), target: {type: 'region', rect: {x: 1, y: 2, width: 80, height: 90}}}, annotation: {content: 'Original retained image', severity: 'bug'}, includeScreenshot: false, referenceImages: [image]});
  assert.equal(created.status, 'created', JSON.stringify(created)); runtime.dispose();
  const selection = {retainedSessionId: session.id, issueId: created.issue.id, expectedRevision: created.issue.revision};
  return {origin, scope, selection, image, reads, workspace, storageDir, before: await inventory(storageDir), client: await openRetainedFeedbackClient({origin})};
}

test('optional catalogue/image readers report not-configured while known original Issue remains readable and preparable', async t => {
  const f = await fixture(t, false);
  assert.equal(f.client.session.catalog, undefined); assert.equal(f.client.session.referenceImages, undefined);
  for (const result of [await f.client.sessions(), await f.client.issues({retainedSessionId: f.selection.retainedSessionId}), await f.client.screenshot({...f.selection, referenceId: 'missing'}), await f.client.referenceImage({...f.selection, referenceId: f.image.id})]) {
    assert.deepEqual(result, {status: 'not-configured', ...f.scope});
  }
  const trace = await f.client.trace(f.selection), prepared = await f.client.prepare(f.selection);
  assert.equal(trace.status, 'found'); assert.equal(prepared.content, trace.snapshot.content); assert.equal(prepared.digest, trace.snapshot.digest);
  await assert.rejects(f.client.sessions({limit: 101})); await assert.rejects(f.client.trace({...f.selection, expectedRevision: 0}));
  assert.deepEqual(await inventory(f.storageDir), f.before); assert.deepEqual(await readdir(f.workspace), []);
});

test('offline catalogue returns metadata; original user image bytes require explicit exact revision read', async t => {
  const f = await fixture(t), sessions = await f.client.sessions({limit: 1}), issues = await f.client.issues({retainedSessionId: f.selection.retainedSessionId, limit: 1}), trace = await f.client.trace(f.selection);
  assert.equal(sessions.status, 'ok'); assert.equal(issues.status, 'ok'); assert.equal(trace.status, 'found');
  assert.equal(JSON.stringify({sessions, issues, trace}).includes(f.image.base64), false); assert.deepEqual(f.reads, {screenshot: 0, referenceImage: 0});
  const selectedImage = {...f.selection, referenceId: f.image.id}, image = await f.client.referenceImage(selectedImage);
  assert.equal(image.status, 'found'); assert.deepEqual(image.image, f.image); assert.equal(image.projectId, f.scope.projectId);
  assert.equal((await f.client.referenceImage({...selectedImage, expectedRevision: 999})).status, 'conflict');
  assert.equal((await f.client.referenceImage({...selectedImage, retainedSessionId: 'missing-session'})).status, 'not-found');
  assert.equal((await f.client.referenceImage({...selectedImage, referenceId: 'missing-image'})).status, 'unavailable');
  assert.equal((await f.client.screenshot({...f.selection, referenceId: 'absent-screenshot'})).status, 'unavailable');
  assert.equal((await f.client.screenshot({...f.selection, referenceId: 'absent-screenshot', expectedRevision: 999})).status, 'conflict');
  assert.deepEqual(await inventory(f.storageDir), f.before); assert.deepEqual(await readdir(f.workspace), []);
});

test('client rejects wrong scope, page budget, stale revision and corrupted original archive or image observations', async t => {
  const f = await fixture(t);
  async function altered(action, mutate) {
    return openRetainedFeedbackClient({origin: f.origin, fetch: async request => {
      const response = await fetch(request);
      if (!request.url.endsWith('/' + action)) return response;
      const value = await response.json(); mutate(value);
      return new Response(JSON.stringify(value), {headers: {'content-type': 'application/json'}});
    }});
  }
  const wrongScope = await altered('sessions', value => {value.projectId = 'another-project';}); await assert.rejects(wrongScope.sessions(), /original scope/);
  const wrongPage = await altered('sessions', value => {value.sessions.push({...value.sessions[0], sessionId: 'extra'});}); await assert.rejects(wrongPage.sessions({limit: 1}), /original scope/);
  const wrongIssue = await altered('issues', value => {value.issues[0].scope.projectId = 'another-project';}); await assert.rejects(wrongIssue.issues({retainedSessionId: f.selection.retainedSessionId}), /original scope/);
  const wrongRevision = await altered('trace', value => {value.snapshot.identity.revision++;}); await assert.rejects(wrongRevision.trace(f.selection), /original scope/);
  const wrongDigest = await altered('trace', value => {value.snapshot.content += ' ';}); await assert.rejects(wrongDigest.trace(f.selection), /original scope/);
  const wrongArchive = await altered('trace', value => {
    const archive = JSON.parse(value.snapshot.content); archive.identity.projectId = 'another-project';
    value.snapshot.content = JSON.stringify(archive); value.snapshot.digest = 'sha256:' + createHash('sha256').update(value.snapshot.content).digest('hex');
  }); await assert.rejects(wrongArchive.trace(f.selection), /original scope/);
  const wrongImage = await altered('reference-image', value => {value.referenceId = 'another-image';}); await assert.rejects(wrongImage.referenceImage({...f.selection, referenceId: f.image.id}), /original scope/);
  const malformed = await altered('reference-image', value => {value.image.base64 = '!';}); await assert.rejects(malformed.referenceImage({...f.selection, referenceId: f.image.id}), /original scope/);
  assert.deepEqual(await inventory(f.storageDir), f.before);
});

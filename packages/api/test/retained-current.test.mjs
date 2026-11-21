import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp, mkdir, rm, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {installDebugTools} from '@dancingai/inspection/client';
import {createLocalInspectionBinding} from '@dancingai/api/inspection/node';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {openLocalFeedbackClient} from '@dancingai/api/local-feedback';
import {createRetainedFeedbackBinding} from '@dancingai/api/page-review/current/node';
import {openRetainedFeedbackClient, createRetainedContinuation} from '@dancingai/api/page-review/current';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'retained-current-')), workspace = join(root, 'current'); await mkdir(workspace);
  const projectId = 'inspection-only', authorityId = 'original-inspection';
  const inspection = createLocalInspectionBinding({projectId, storageMode: 'persistent', storageDir: join(root, 'inspection')});
  const reader = inspection.inspection.createRetainedReader({authorityId, projectId});
  const host = await createLocalFeedbackApplication({roots: [{directory: workspace}], inspection,
    pageReview: scope => createRetainedFeedbackBinding({...scope, reader, projectId, authorityId})});
  const origin = await host.start();
  const runtime = installDebugTools({serverUrl: origin.replace('http:', 'ws:') + '/runtime', projectId, appName: projectId, route: '/original', url: 'http://example.test/original'});
  t.after(async () => {runtime.dispose(); await host.close(); await rm(root, {recursive: true, force: true});});
  const session = await runtime.ready;
  const created = await inspection.inspection.createReviewIssue(session.id, {clientMutationId: randomUUID(), selection: {selectionId: randomUUID(), selectedAt: Date.now(), target: {type: 'region', rect: {x: 1, y: 2, width: 80, height: 90}}}, annotation: {content: 'Retained original issue', severity: 'bug', author: 'Original observer'}, includeScreenshot: true});
  assert.equal(created.status, 'created'); runtime.dispose();
  const selection = {retainedSessionId: session.id, issueId: created.issue.id, expectedRevision: created.issue.revision};
  const original = await reader.read(selection); assert.equal(original.status, 'found');
  const api = await openRetainedFeedbackClient({origin}), material = await api.prepare(selection);
  const connection = await openLocalFeedbackClient({origin, clientOrigin: origin});
  const client = await connection.bind({rootId: connection.session.roots[0].rootId, directory: '.'});
  return {workspace, origin, client, material, original, api, selection};
}

test('actual detached Inspection snapshot becomes current files through public HTTP without Feedback Project initialization', async t => {
  const f = await fixture(t); assert.equal(f.material.content, f.original.snapshot.content); assert.equal(f.material.digest, f.original.snapshot.digest); assert(f.material.gaps.length);
  assert.deepEqual(await readdir(f.workspace), []);
  const checkpoints = [];
  const intent = await createRetainedContinuation({client: f.client, material: f.material, content: 'Please fix the retained problem.', retain: async value => {checkpoints.push(value);}});
  await assert.rejects(intent.execute(false), /gaps/);
  const saved = await intent.execute(true); assert.equal(saved.annotation.state, 'saved', JSON.stringify(saved));
  const address = saved.annotation.address, current = await f.client.read({address});
  assert.equal(current.items[0].record.content, 'Please fix the retained problem.');
  const resource = saved.imported.result.value.address, bytes = await f.client.readResource({address, resource}); assert(bytes.ok);
  assert.equal(Buffer.from(bytes.value.base64, 'base64').toString(), f.material.content);
  assert.equal(bytes.value.resource.record.metadata.source.archiveDigest, f.material.digest);
  assert.deepEqual(checkpoints.map(value => value.phase), ['importing', 'importing', 'creating', 'finished']);
  assert(checkpoints.every(value => value.material.content === f.original.snapshot.content && value.material.digest === f.original.snapshot.digest));
  await assert.rejects(intent.execute(true), /already attempted/);
  await assert.rejects(f.api.prepare({...f.selection, expectedRevision: 999}), /conflict/);
  const extension = await fetch(f.origin + '/api/v1/retained-feedback/session', {headers: {origin: 'chrome-extension://' + 'a'.repeat(32)}}); assert.equal(extension.status, 403);
});

test('lost create reply preserves original IDs and saved resource; no replay even on same object', async t => {
  const f = await fixture(t); let calls = 0, address;
  const client = {...f.client, async createAnnotation(input) {calls++; const value = await f.client.createAnnotation(input); assert.equal(value.state, 'saved'); address = value.address; throw Error('lost response after actual write');}};
  const states = [], intent = await createRetainedContinuation({client, material: f.material, content: 'Unknown reply original body', retain: async state => {states.push(state);}});
  const result = await intent.execute(true); assert.equal(result.unknown, 'annotation'); assert.equal(result.imported.result.ok, true);
  assert.equal((await f.client.read({address})).items[0].record.content, 'Unknown reply original body');
  await assert.rejects(intent.execute(true), /already attempted/); assert.equal(calls, 1);
  assert.equal(states.at(-1).annotationRequestId, states[0].annotationRequestId);
  assert.equal(JSON.parse(JSON.stringify(states.at(-1))).material.content, f.original.snapshot.content);
});

test('durable checkpoint failure prevents the next effect and keeps partial import', async t => {
  const f = await fixture(t); let annotations = 0;
  const client = {...f.client, createAnnotation(input) {annotations++; return f.client.createAnnotation(input);}};
  const intent = await createRetainedContinuation({client, material: f.material, content: 'Do not write after lost checkpoint', retain: async state => {if (state.imported) throw Error('storage quota');}});
  const result = await intent.execute(true); assert.equal(result.imported.result.ok, true); assert.equal(result.retentionError, 'storage quota'); assert.equal(annotations, 0);
  const source = result.imported.result.value.address; assert.equal((await f.client.read({address: source})).items.length, 1);
});

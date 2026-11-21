import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {openLocalFeedbackClient, prepareLocalFeedbackResource, localFeedbackHandlingAddress} from '@dancingai/api/local-feedback';
import {createFeedback} from '@dancingai/feedback/node';
import {createFileFeedbackShareStore} from '@dancingai/feedback/storage/files/sharing';
import {openFileFeedbackStore, resolveFileFeedbackWorkspace} from '@dancingai/feedback/storage/files';
import {composeCurrentFeedbackDecisions} from '@dancingai/feedback/decisions';

const good = value => {assert.equal(value.ok, true, JSON.stringify(value)); return value.value;};
const returned = value => {assert.equal(value.state, 'returned', JSON.stringify(value)); return good(value.result);};
async function fixture(t, configure = () => ({})) {
  const root = await mkdtemp(join(tmpdir(), 'ifx-api-domain-'));
  await mkdir(join(root, 'work'));
  const options = {directory: root, feedback: {configFile: false}, ...configure(root)};
  const host = await createLocalFeedbackApplication({roots: [options]});
  const origin = await host.start();
  const connect = fetcher => openLocalFeedbackClient({origin, clientOrigin: origin, ...(fetcher ? {fetch: fetcher} : {})});
  const connection = await connect();
  const select = (connection, document) => connection.bind({rootId: connection.session.roots[0].rootId, directory: 'work', ...(document ? {document} : {})});
  const client = await select(connection);
  t.after(async () => {await host.close(); assert.equal((await host.whenClosed()).providersClosed, true); await rm(root, {recursive: true, force: true});});
  return {root, host, origin, connect, connection, select, client};
}
async function annotation(client, requestId = 'annotation') {
  const result = await client.createAnnotation({requestId, content: 'Original requirement'});
  assert.equal(result.state, 'saved', JSON.stringify(result)); return result.address;
}

test('real HTTP/SDK: ordered editable Review, bounded fixed reader and independent bytes survive source changes and host close', async t => {
  const f = await fixture(t), c = f.client, address = await annotation(c);
  const upload = returned(await c.importResource(await prepareLocalFeedbackResource({name: 'evidence.txt', mediaType: 'text/plain', bytes: new TextEncoder().encode('original attachment')})));
  assert.equal((await c.attachResource({requestId: 'attach', address, resource: upload.address})).state, 'saved');
  const review = 'work/review.yaml';
  returned(await c.createReview({requestId: 'review', address: review, title: 'This round', content: 'Review notes', members: [address, 'work/missing.yaml']}));
  const slots = await c.reviewMembers({address: review});
  assert.deepEqual(slots.items.map(item => item.position), [0, 1]);
  assert.match(await readFile(join(f.root, review), 'utf8'), /\.\//);
  const repeated = good(await c.previewShare({kind: 'addresses', addresses: [address, address]}));
  assert.equal(repeated.content.members.length, 2);
  const selection = {kind: 'review', address: review}, preview = good(await c.previewShare(selection));
  assert.equal(preview.content.coverage.complete, false);
  const submitted = await c.submitShare({requestId: 'share', selection, destination: 'work/fixed.json', title: 'Original round', expectedVersion: preview.version});
  const fixed = returned(submitted);
  assert.deepEqual(submitted.result.steps.map(step => step.kind), ['asset', 'manifest']);
  assert.equal(fixed.share.content.members.length, 2);
  const asset = fixed.share.content.resources.find(item => item.content.state === 'copied').content.asset;
  assert.equal(Buffer.from(good(await c.readShareAsset({address: fixed.address, digest: fixed.digest, asset})).base64, 'base64').toString(), 'original attachment');
  assert.equal((await c.readShareAsset({address: fixed.address, digest: fixed.digest, asset: 'sha256:' + '0'.repeat(64)})).ok, false);
  assert.equal((await c.readShare({address: fixed.address, expectedDigest: 'sha256:' + '0'.repeat(64)})).ok, false);
  returned(await c.setReviewMembers({requestId: 'members', address: review, members: [address]}));
  assert.equal(good(await c.readShare({address: fixed.address})).share.content.members.length, 2);
  const conflict = await c.submitShare({requestId: 'stale', selection, destination: 'work/stale.json', title: 'Stale preview', expectedVersion: preview.version});
  assert.equal(conflict.result.error.code, 'conflict'); assert.equal(conflict.result.effect, 'none');
  assert.equal(existsSync(join(f.root, 'work/stale.json')), false);
  const duplicate = await c.submitShare({requestId: 'duplicate', selection, destination: fixed.address, title: 'No overwrite'});
  assert.equal(duplicate.result.effect, 'none'); assert.equal(duplicate.result.error.code, 'already_exists');
  await f.host.close();
  await rm(join(f.root, 'work/.icomments'), {recursive: true});
  const bytes = openFileFeedbackStore(await resolveFileFeedbackWorkspace({cwd: f.root, workspaceRoot: f.root, configFile: false}));
  const reads = [];
  const reader = createFileFeedbackShareStore({bytes: {createBytes: bytes.createBytes, async readBytes(path, limit) {reads.push(path); return bytes.readBytes(path, limit);}}});
  assert.equal(good(await reader.read(fixed.address, fixed.digest)).share.content.members.length, 2);
  assert.deepEqual(reads, [fixed.address]);
  assert.equal(Buffer.from(good(await reader.readAsset(fixed, asset))).toString(), 'original attachment');
  assert.equal(reads.length, 3); // One manifest and one selected asset, no live sources.
});

test('real HTTP/SDK: original basis, processing, human confirmation, reopening and independent current read', async t => {
  const f = await fixture(t), c = f.client, feedback = await annotation(c);
  const observed = good(await c.observeDecision({feedback}));
  const reportInput = {requestId: 'report', address: localFeedbackHandlingAddress(c.binding), basis: observed, author: 'Implementer', explanation: 'Changed and checked'};
  const report = await c.reportHandling(reportInput); returned(report);
  assert.deepEqual(report.scope, c.binding); assert.deepEqual(report.originalRequest, reportInput);
  assert.deepEqual(report.result.steps.map(step => step.effect), ['saved', 'saved']);
  assert.deepEqual(await c.reportHandling(reportInput), report);
  assert.equal((await c.reportHandling({...reportInput, explanation: 'Changed intent'})).state, 'refused');
  const basis = good(await c.observeDecision({feedback, processing: reportInput.address}));
  const confirmed = await c.decideHandling({requestId: 'confirm', address: 'work/confirmed.yaml', basis, choice: 'confirm', author: 'Human reviewer', explanation: 'Checked original requirement'});
  returned(confirmed);
  assert.equal(good(await c.readHandling({address: 'work/confirmed.yaml'})).record.metadata.handling.choice, 'confirm');
  const comparison = good(await c.compareDecision({basis}));
  assert.equal(comparison.sources[0].change, 'status-only');
  const reopened = await c.decideHandling({requestId: 'reopen', address: 'work/reopened.yaml', basis: good(await c.observeDecision({feedback, processing: reportInput.address})), choice: 'reopen', author: 'Human reviewer', explanation: 'Issue remains in another case'});
  returned(reopened);
  assert.equal((await c.read({address: feedback})).items[0].record.metadata.status, 'open');
  await f.host.close();
  const owner = await createFeedback({storage: {kind: 'files'}, cwd: f.root, workspaceRoot: f.root, configFile: false});
  t.after(() => owner.close());
  const store = openFileFeedbackStore(owner.workspace);
  const independent = composeCurrentFeedbackDecisions({reader: store, writer: store, reference: owner.paths.reference, readResource: owner.readResource, setStatus: owner.service.setStatus});
  assert.equal(good(await independent.read('work/confirmed.yaml')).record.metadata.handling.basis.feedback.content, 'Original requirement');
  assert.equal(good(await independent.compare(basis)).sources[0].currentStatus, 'open');
});

test('Document withdrawal between saved statement and status returns canonical partial steps over HTTP', async t => {
  const f = await fixture(t, root => ({admitDocument: () => !existsSync(join(root, 'work/partial.yaml'))}));
  const c = await f.select(f.connection, {documentId: 'original', url: f.origin + '/scene'}), feedback = await annotation(c);
  const result = await c.reportHandling({requestId: 'partial', address: 'work/partial.yaml', basis: good(await c.observeDecision({feedback})), author: 'Implementer', explanation: 'Saved statement'});
  assert.equal(result.state, 'returned', JSON.stringify(result));
  assert.equal(result.result.effect, 'partial');
  assert.deepEqual(result.result.steps.map(step => step.effect), ['saved', 'not_attempted']);
  assert.equal(good(await f.client.readHandling({address: 'work/partial.yaml'})).kind, 'handling');
  assert.equal((await f.client.read({address: feedback})).items[0].record.metadata.status, 'open');
});

test('fixed share reports the saved asset and refused manifest independently when Document authority is withdrawn', async t => {
  let before;
  const f = await fixture(t, root => ({admitDocument: async () => !before || JSON.stringify(await readdir(join(root, 'work'), {recursive: true})) === before}));
  const c = await f.select(f.connection, {documentId: 'share-document', url: f.origin + '/scene'}), address = await annotation(c);
  const resource = returned(await c.importResource(await prepareLocalFeedbackResource({name: 'result', mediaType: 'text/plain', bytes: new TextEncoder().encode('fixed bytes')})));
  assert.equal((await c.attachResource({requestId: 'link', address, resource: resource.address})).state, 'saved');
  const selection = {kind: 'addresses', addresses: [address]};
  good(await c.previewShare(selection));
  // Withdraw the Document after any new filesystem entry; the public steps own exact paths.
  before = JSON.stringify(await readdir(join(f.root, 'work'), {recursive: true}));
  const partial = await c.submitShare({requestId: 'partial-share', selection, destination: 'work/partial.json', title: 'Partial'});
  assert.equal(partial.state, 'returned', JSON.stringify(partial));
  assert.equal(partial.result.effect, 'partial');
  assert.deepEqual(partial.result.steps.map(step => [step.kind, step.effect]), [['asset', 'saved'], ['manifest', 'none']]);
  assert.equal(existsSync(join(f.root, partial.result.steps[0].address)), true);
  assert.equal((await f.client.readShare({address: 'work/partial.json'})).ok, false);
});

test('exact grant, scan, destination and structural input admission preserve original files', async t => {
  const f = await fixture(t, () => ({feedback: {configFile: false, scan: {include: ['work'], exclude: ['work/private']}}}));
  const c = f.client, feedback = await annotation(c), basis = good(await c.observeDecision({feedback}));
  assert.equal((await c.reportHandling({requestId: 'outside', address: 'outside.yaml', basis, author: 'A', explanation: ''})).state, 'refused');
  await assert.rejects(c.readShare({address: 'work/private/share.json'}), error => error.outcome === 'not-admitted');
  const malformed = await fetch(f.origin + '/api/v1/local-feedback/rpc', {method: 'POST', headers: {origin: f.origin, 'content-type': 'application/json'}, body: JSON.stringify({protocol: 'local-feedback/v2', callId: 'bad', instanceId: f.connection.session.instanceId, bindingId: c.binding.bindingId, method: 'decideHandling', input: {requestId: 'bad', basis, choice: 'automatic'}})});
  assert.equal(malformed.status, 403);
  const forged = await fetch(f.origin + '/api/v1/local-feedback/rpc', {method: 'POST', headers: {origin: f.origin, 'content-type': 'application/json'}, body: JSON.stringify({protocol: 'local-feedback/v2', callId: 'foreign', instanceId: 'different-host', bindingId: c.binding.bindingId, method: 'readHandling', input: {address: feedback}})});
  assert.equal(forged.status, 403);
  await c.revoke({});
  assert.equal((await c.reportHandling({requestId: 'revoked', address: 'work/no.yaml', basis, author: 'A', explanation: ''})).state, 'refused');
  assert.equal(existsSync(join(f.root, 'outside.yaml')), false);
  assert.equal(existsSync(join(f.root, 'work/no.yaml')), false);
});

test('lost or foreign write replies remain unknown with original binding and intent, without replay', async t => {
  const f = await fixture(t);
  let reports = 0, shares = 0;
  const connection = await f.connect(async (url, init) => {
    const response = await fetch(url, init), request = JSON.parse(init.body);
    if (request.method === 'reportHandling') {reports++; await response.arrayBuffer(); throw new Error('Dropped actual saved response');}
    if (request.method === 'submitShare') {shares++; const value = await response.json(); value.result.scope.rootId = 'other-root'; return new Response(JSON.stringify(value), {status: 200});}
    return response;
  });
  const c = await f.select(connection), feedback = await annotation(c), basis = good(await c.observeDecision({feedback}));
  const input = {requestId: 'lost', address: 'work/lost.yaml', basis, author: 'A', explanation: 'Original statement'};
  const report = await c.reportHandling(input);
  assert.equal(report.state, 'unknown'); assert.deepEqual(report.originalRequest, input); assert.deepEqual(report.scope, c.binding); assert.equal(reports, 1);
  assert.equal(good(await f.client.readHandling({address: input.address})).kind, 'handling');
  const shareInput = {requestId: 'foreign', selection: {kind: 'addresses', addresses: [feedback]}, destination: 'work/lost.json', title: 'Original share'};
  const share = await c.submitShare(shareInput);
  assert.equal(share.state, 'unknown'); assert.deepEqual(share.scope, c.binding); assert.equal(shares, 1);
  assert.equal(good(await f.client.readShare({address: shareInput.destination})).share.title, 'Original share');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer, request} from 'node:http';
import {mkdtemp, mkdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServerServiceFoundation, createSqliteRepositories, migrateSqliteRepositories} from '@dancingai/api/inspection/node';
import {createHostedApi} from '../../dist/hosted/host.mjs';

const origin = 'chrome-extension://' + 'a'.repeat(32);
const publicOrigin = 'https://central.example.test';
const secret = 'disposable-portable-test-operator-secret-at-least-32-characters';

test('portable bindings borrow the hosted authority/store, enforce CORS and ticket limits, drain and retain both APIs', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'hosted-portable-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const workspaceRoot = join(directory, 'workspace'); await mkdir(workspaceRoot);
  const filename = join(directory, 'inspection.sqlite'); await migrateSqliteRepositories({filename});
  const foundation = () => ({repositories: createSqliteRepositories({filename}), operatorSecret: secret});
  const seed = createServerServiceFoundation(foundation()); await seed.open();
  const operator = seed.authenticateOperator(secret);
  const project = await seed.projects.create(operator, {name: 'One', mutationId: 'one', allowedOrigins: [origin]});
  const owner = await seed.forProject(operator, project.id);
  const credential = await seed.auth.createCredential(owner, {principalId: 'alice', preset: 'editor', issuanceId: 'alice'});
  const viewer = await seed.auth.createCredential(owner, {principalId: 'reader', preset: 'viewer', issuanceId: 'reader'});
  const foreign = await seed.projects.create(operator, {name: 'Foreign', mutationId: 'foreign', allowedOrigins: [origin]});
  const foreignCredential = await seed.auth.createCredential(await seed.forProject(operator, foreign.id), {principalId: 'bob', preset: 'editor', issuanceId: 'bob'});
  await seed.dispose();
  const reserve = createServer(); await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = reserve.address().port; await new Promise(resolve => reserve.close(resolve));
  const options = () => ({host: '127.0.0.1', port, publicOrigin,
    inspection: {mode: 'hosted', profile: 'durable-v1', foundation: foundation(), limits: {maxPayloadBytes: 1024, requestTimeoutMs: 3000}},
    projects: [{projectId: project.id, database: join(directory, 'feedback.sqlite'), workspaceRoot}],
    portable: {server: {id: 'central', name: 'Central'}, projectId: project.id,
      space: {id: 'one', name: 'One', directory: 'annotations', existingRecords: {access: 'read-write'}}, allowedOrigins: [origin]}});
  let host = await createHostedApi(options()); t.after(() => host.close());
  const send = (path, body, token = credential.token, selectedOrigin = origin, method = 'POST', headers = {}) => new Promise((resolve, reject) => {
    const call = request({hostname: '127.0.0.1', port, path, method,
      headers: {host: new URL(publicOrigin).host, 'content-type': 'application/json', 'x-feedback-server-id': 'central',
        ...(token ? {authorization: `Bearer ${token}`} : {}), ...(selectedOrigin ? {origin: selectedOrigin} : {}), ...headers}}, answer => {
      const chunks = []; answer.on('data', chunk => chunks.push(chunk)); answer.on('end', () => resolve(new Response(answer.statusCode === 204 ? null : Buffer.concat(chunks), {status: answer.statusCode, headers: answer.headers})));
    }); call.on('error', reject); call.end(body === undefined || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  });
  const portable = async (operation, body) => {
    const answer = await send('/api/v1/feedback-service/' + operation, body); assert.equal(answer.status, 200); return answer.json();
  };
  const legacy = async (operation, input) => {
    const answer = await send(`/api/feedback/v1/projects/${project.id}/rpc`, {operation, requestId: operation, input}, credential.token, null);
    assert.equal(answer.status, 200); return answer.json();
  };
  for (const token of [undefined, 'invalid', secret, foreignCredential.token]) {
    // Undefined explicitly means no credential, not the helper's default.
    assert.equal((await send('/api/v1/feedback-service/discovery', {}, token ?? '', origin)).status, 401);
    assert.equal((await send('/api/v1/context/read?resourceAddress=contexts/missing', undefined, token ?? '', origin, 'GET')).status, 401);
  }
  assert.equal((await send('/api/v1/feedback-service/discovery', {}, credential.token, 'https://wrong.example')).status, 403);
  const discovery = await portable('discovery', {});
  assert.equal(discovery.protocol, 'feedback-service/v5');
  assert.deepEqual(discovery.inspection.spaceBindings, [{spaceId: 'one', projectId: project.id}]);
  assert.equal((await send('/api/v1/feedback-service/discovery', {}, credential.token)).headers.get('access-control-allow-origin'), origin);
  for (const [path, allowed] of [['/api/v1/feedback-service/create', 'authorization,content-type,x-feedback-server-id'], ['/api/v1/context/import', 'authorization,content-type'], ['/api/v1/connection-tickets', 'authorization,content-type']]) {
    assert.equal((await send(path, undefined, '', origin, 'OPTIONS', {'access-control-request-method': 'POST', 'access-control-request-headers': allowed})).status, 204);
    assert.equal((await send(path, undefined, '', origin, 'OPTIONS', {'access-control-request-method': 'POST', 'access-control-request-headers': 'x-unapproved'})).status, 403);
  }
  const ticket = {id: 'ticket', type: 'request', method: 'server.issue_connection_ticket', params: {projectId: project.id, profile: 'durable-v1', role: 'client', origin}};
  assert.equal((await (await send('/api/v1/connection-tickets', ticket)).json()).ok, true);
  assert.equal((await send('/api/v1/connection-tickets', {...ticket, padding: 'x'.repeat(2048)})).status, 413);
  assert.equal((await send('/api/v1/connection-tickets', ticket, '', origin)).status, 401);
  assert.equal((await send('/api/v1/connection-tickets', ticket, credential.token, 'https://wrong.example')).status, 403);
  const target = await legacy('create', {address: 'targets/original', draft: {content: 'Page', metadata: {schema: 'feedback-resource', location: {uri: 'https://subject.example'}}}});
  assert.equal(target.result.ok, true);
  assert.equal((await legacy('create', {address: 'annotations/old', draft: {content: 'Original saved record', metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'resource', ref: 'targets/original'}}}})).result.ok, true);
  assert((await portable('list', {spaceId: 'one'})).items.some(item => item.address === 'annotations/old'));
  const retainedResponse = await send('/api/v1/context/import', {capture: {snapshot: {kind: 'component', basis: 'runtime', page: {url: 'https://subject.example', title: 'Subject'}, capturedAt: '2026-10-30T12:00:00.000Z', component: {id: 'save', displayName: 'Save'}, scope: {sessionId: 'runtime'}, state: {count: 2}, gaps: []}}});
  assert.equal(retainedResponse.status, 200); const retained = await retainedResponse.json(); assert.equal(retained.result.state, 'saved');
  assert.equal(new URL(retained.readUrl).origin, publicOrigin);
  assert.equal((await send('/api/v1/context/import', {capture: {}}, viewer.token)).status, 401);
  const proof = Buffer.from('original bytes');
  const uploaded = await send('/api/v1/feedback-service/attachment-upload', proof, credential.token, origin, 'POST', {
    'content-type': 'application/octet-stream', 'x-feedback-upload': encodeURIComponent(JSON.stringify({
      spaceId: 'one', requestId: 'upload-proof', name: 'proof.txt', mediaType: 'text/plain', byteLength: proof.byteLength,
    })),
  });
  assert.equal(uploaded.status, 200);
  const upload = await uploaded.json();
  assert.equal(upload.state, 'saved');
  const input = {spaceId: 'one', requestId: 'original-request', body: 'Portable [#7]', contextRefs: [{markerId: 7, reference: retained.result.reference}], attachmentRefs: [{resourceId: upload.attachment.resourceId}]};
  assert.equal((await send('/api/v1/feedback-service/create', {...input, spaceId: 'foreign'})).status, 403);
  const saved = await portable('create', input); assert.equal(saved.state, 'saved');
  const read = await portable('read', {spaceId: 'one', feedbackId: saved.feedbackId});
  assert.deepEqual(read.record.record.metadata.feedbackService.contextRefs, input.contextRefs);
  assert.equal((await portable('attachment', {spaceId: 'one', feedbackId: saved.feedbackId, resourceId: read.attachments.items[0].resourceId})).bytesBase64, proof.toString('base64'));
  assert.equal((await portable('reply', {spaceId: 'one', feedbackId: saved.feedbackId, requestId: 'reply', body: 'Reply'})).state, 'saved');
  assert.equal((await portable('status', {spaceId: 'one', feedbackId: saved.feedbackId, requestId: 'status', status: 'resolved'})).state, 'saved');
  assert.equal((await send('/records/feedback/' + project.id + '/annotations%2Fold', undefined, '', null, 'GET')).status, 200);
  // Hold an admitted read while shutdown starts: borrowed providers must remain open until it settles.
  let entered, release; const admitted = new Promise(resolve => {entered = resolve;}); const gate = new Promise(resolve => {release = resolve;});
  const check = host.service.auth.check;
  host.service.auth.check = async (...args) => {entered(); await gate; return check(...args);};
  const reading = portable('read', {spaceId: 'one', feedbackId: saved.feedbackId}); await admitted;
  let closed = false; const closing = host.close().then(() => {closed = true;}); await new Promise(resolve => setImmediate(resolve));
  assert.equal(closed, false); release(); await reading; await closing;
  host = await createHostedApi(options());
  assert.deepEqual((await portable('request', {spaceId: 'one', requestId: input.requestId})).result, saved);
  const restored = await portable('read', {spaceId: 'one', feedbackId: saved.feedbackId});
  assert.equal(restored.record.record.metadata.status, 'resolved'); assert.equal(restored.discussion.responses.items.length, 1);
  assert.equal((await portable('contexts', {spaceId: 'one'})).items.length, 1);
  assert.equal((await legacy('read', {address: 'annotations/old'})).result.items[0].record.content, 'Original saved record');
  const scope = await host.service.forProject(host.service.authenticateOperator(secret), project.id);
  await host.service.auth.revokeCredential(scope, credential.credential.id, credential.credential.revision, 'revoke');
  assert.equal((await send('/api/v1/feedback-service/discovery', {})).status, 401);
  await host.close();
});

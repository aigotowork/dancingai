import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {createServer, request} from 'node:http';
import {mkdtemp, mkdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {WebSocket} from 'ws';
import {PROTOCOL_VERSION} from '@dancingai/inspection-contracts/protocol';
import {createServerServiceFoundation, createSqliteRepositories, migrateSqliteRepositories} from '@dancingai/api/inspection/node';
import {createHostedApi} from '../../dist/hosted/host.mjs';
import {createServiceAccess} from '../../dist/hosted/access.mjs';

const origin = 'chrome-extension://' + 'a'.repeat(32), publicOrigin = 'https://access.example.test';
const actor = {id: 'service:central-public', displayName: 'Central service'};

test('explicit service access retains native authority, data and request identity across public/token/restart', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'hosted-access-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const workspaceRoot = join(directory, 'workspace'); await mkdir(workspaceRoot);
  const filename = join(directory, 'inspection.sqlite'); await migrateSqliteRepositories({filename});
  const operatorSecret = randomBytes(32).toString('hex'), token = randomBytes(32).toString('hex');
  const foundation = () => ({repositories: createSqliteRepositories({filename}), operatorSecret});
  const seed = createServerServiceFoundation(foundation()); await seed.open();
  const operator = seed.authenticateOperator(operatorSecret);
  const project = await seed.projects.create(operator, {name: 'Access', mutationId: 'access', allowedOrigins: [origin]});
  const credential = await seed.auth.createCredential(await seed.forProject(operator, project.id), {principalId: 'original-editor', preset: 'editor', issuanceId: 'editor'});
  await seed.dispose();
  const reserve = createServer(); await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = reserve.address().port; await new Promise(resolve => reserve.close(resolve));
  const events = [];
  let access = {mode: 'public', actor};
  const options = () => ({host: '127.0.0.1', port, publicOrigin, logger: event => events.push(event),
    inspection: {mode: 'hosted', profile: 'durable-v1', foundation: foundation()},
    projects: [{projectId: project.id, database: join(directory, 'feedback.sqlite'), workspaceRoot}],
    portable: {server: {id: 'central', name: 'Central'}, projectId: project.id,
      space: {id: 'one', name: 'One', directory: 'annotations', existingRecords: {access: 'read-write'}}, allowedOrigins: [origin], access}});
  let host = await createHostedApi(options()); t.after(() => host.close());
  const send = (path, body, bearer, selectedOrigin = origin, method = 'POST', extra = {}) => new Promise((resolve, reject) => {
    const call = request({hostname: '127.0.0.1', port, path, method,
      headers: {host: new URL(publicOrigin).host, 'content-type': 'application/json', 'x-feedback-server-id': 'central',
        ...(bearer ? {authorization: `Bearer ${bearer}`} : {}), ...(selectedOrigin ? {origin: selectedOrigin} : {}), ...extra}}, response => {
      const chunks = []; response.on('data', chunk => chunks.push(chunk)); response.once('end', () => resolve(new Response(response.statusCode === 204 ? null : Buffer.concat(chunks), {status: response.statusCode, headers: response.headers})));
    }); call.once('error', reject); call.end(body === undefined || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  });
  const feedback = async (operation, input, bearer) => {
    const response = await send('/api/v1/feedback-service/' + operation, input, bearer);
    assert.equal(response.status, 200); return response.json();
  };
  const legacy = async (operation, input) => {
    const response = await send(`/api/feedback/v1/projects/${project.id}/rpc`, {operation, input, requestId: operation}, credential.token, null);
    assert.equal(response.status, 200); return response.json();
  };
  await legacy('create', {address: 'targets/original', draft: {content: 'Page', metadata: {schema: 'feedback-resource', location: {uri: 'https://subject.example'}}}});
  await legacy('create', {address: 'annotations/original', draft: {content: 'Preserved original record', metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'resource', ref: 'targets/original'}}}});
  const original = await legacy('read', {address: 'annotations/original'});
  const discovery = await feedback('discovery', {});
  assert.deepEqual(discovery.access, {mode: 'public'}); assert.deepEqual(discovery.actor, actor);
  assert.equal(discovery.inspection.mode, 'authenticated');
  assert.deepEqual(discovery.inspection.spaceBindings, [{spaceId: 'one', projectId: project.id}]);
  assert.equal((await send('/api/v1/feedback-service/discovery', {}, credential.token)).status, 401);
  assert.equal((await send('/api/v1/feedback-service/discovery', {}, undefined, 'https://foreign.example')).status, 403);
  assert.equal((await send('/api/v1/feedback-service/create', {}, undefined, origin, 'POST', {host: 'foreign.example'})).status, 403);
  assert.equal((await send('/api/v1/feedback-service/create', undefined, undefined, origin, 'OPTIONS', {'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type,x-feedback-server-id'})).status, 204);
  assert.equal((await send('/api/v1/feedback-service/create', undefined, undefined, origin, 'OPTIONS', {'access-control-request-method': 'POST', 'access-control-request-headers': 'x-actor'})).status, 403);
  assert.equal((await send('/api/v1/feedback-service/list', {spaceId: 'foreign'})).status, 403);
  assert((await feedback('list', {spaceId: 'one'})).items.some(item => item.address === 'annotations/original'));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const upload = await send('/api/v1/feedback-service/attachment-upload', png, undefined, origin, 'POST', {
    'content-type': 'application/octet-stream', 'x-feedback-actor-id': actor.id,
    'x-feedback-upload': encodeURIComponent(JSON.stringify({spaceId: 'one', requestId: 'access-context-image',
      name: 'context.png', mediaType: 'image/png', byteLength: png.byteLength, purpose: 'context-image'})),
  }).then(response => response.json());
  assert.equal(upload.state, 'saved', JSON.stringify(upload));
  const capture = {snapshot: {kind: 'component', basis: 'runtime', page: {url: 'https://subject.example', title: 'Subject'}, capturedAt: '2026-10-30T12:00:00.000Z', component: {id: 'save', displayName: 'Save'}, scope: {sessionId: 'original-runtime'}, state: {count: 2}, gaps: []},
    visual: [{role: 'page', basis: 'runtime', capturedAt: '2026-10-30T12:00:00.000Z', mediaType: 'image/png', resourceId: upload.attachment.resourceId}]};
  const retainedResponse = await send('/api/v1/context/import', {capture}); assert.equal(retainedResponse.status, 200);
  const retained = await retainedResponse.json(); assert.equal(retained.result.state, 'saved');
  const readPath = new URL(retained.readUrl).pathname + new URL(retained.readUrl).search;
  assert.equal((await (await send(readPath + '&lane=snapshot', undefined, undefined, origin, 'GET')).json()).state, 'available');
  const imagePath = '/api/v1/context/image?resourceAddress=' + encodeURIComponent(retained.result.reference.resourceAddress) + '&index=0';
  assert.deepEqual(Buffer.from(await (await send(imagePath, undefined, undefined, origin, 'GET')).arrayBuffer()), png);
  const proof = Buffer.from('original bytes');
  const uploadedProof = await send('/api/v1/feedback-service/attachment-upload', proof, undefined, origin, 'POST', {
    'content-type': 'application/octet-stream', 'x-feedback-actor-id': actor.id,
    'x-feedback-upload': encodeURIComponent(JSON.stringify({spaceId: 'one', requestId: 'access-proof',
      name: 'proof.txt', mediaType: 'text/plain', byteLength: proof.byteLength})),
  }).then(response => response.json());
  assert.equal(uploadedProof.state, 'saved', JSON.stringify(uploadedProof));
  const input = {spaceId: 'one', requestId: 'public-original', body: 'Public [#7]', contextRefs: [{markerId: 7, reference: retained.result.reference}], attachmentRefs: [{resourceId: uploadedProof.attachment.resourceId}]};
  const saved = await feedback('create', input); assert.equal(saved.state, 'saved');
  const record = await feedback('feedback', {spaceId: 'one', feedbackId: saved.feedbackId});
  assert.deepEqual(record.record.record.metadata.feedbackService.contextRefs, input.contextRefs);
  assert.equal((await feedback('attachments', {spaceId: 'one', feedbackId: saved.feedbackId, resourceId: record.attachments.items[0].resourceId})).bytesBase64, proof.toString('base64'));
  assert.equal((await feedback('reply', {spaceId: 'one', feedbackId: saved.feedbackId, requestId: 'reply', body: 'Reply'})).state, 'saved');
  assert.equal((await feedback('status', {spaceId: 'one', feedbackId: saved.feedbackId, requestId: 'status', status: 'resolved'})).state, 'saved');
  assert.equal((await feedback('contexts', {spaceId: 'one'})).items.length, 1);
  assert.equal((await send(`/api/feedback/v1/projects/${project.id}/rpc`, {operation: 'read', requestId: 'no-token', input: {address: 'annotations/original'}}, undefined, null)).status, 401);
  const ticketRequest = {id: 'ticket', type: 'request', method: 'server.issue_connection_ticket', params: {projectId: project.id, profile: 'durable-v1', role: 'client', origin}};
  assert.equal((await send('/api/v1/connection-tickets', ticketRequest)).status, 401);
  const ticket = await (await send('/api/v1/connection-tickets', ticketRequest, credential.token)).json(); assert.equal(ticket.ok, true);
  async function redeem(expected) {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/client`, {origin, headers: {host: new URL(publicOrigin).host}});
    t.after(() => socket.terminate()); await once(socket, 'open', {signal: AbortSignal.timeout(5000)});
    const answered = once(socket, 'message', {signal: AbortSignal.timeout(5000)});
    socket.send(JSON.stringify({id: 'auth', type: 'request', method: 'server.authenticate', params: {protocolVersion: PROTOCOL_VERSION, profile: 'durable-v1', role: 'client', ticket: ticket.result.ticket}}));
    assert.equal(JSON.parse((await answered)[0]).ok, expected);
    socket.terminate();
  }
  await redeem(true); await redeem(false);
  const scope = await host.service.forProject(host.service.authenticateOperator(operatorSecret), project.id);
  await host.service.projects.setOrigins(host.service.authenticateOperator(operatorSecret), project.id, {expectedRevision: project.revision, mutationId: 'withdraw-origin', allowedOrigins: []});
  assert.equal((await send('/api/v1/feedback-service/discovery', {})).status, 401);
  assert.equal((await send(readPath, undefined, undefined, origin, 'GET')).status, 401);
  const withoutOrigin = await host.service.projects.get(scope);
  await host.service.projects.setOrigins(host.service.authenticateOperator(operatorSecret), project.id, {expectedRevision: withoutOrigin.revision, mutationId: 'restore-origin', allowedOrigins: [origin]});
  const restored = await host.service.projects.get(scope);
  await host.service.projects.setStatus(host.service.authenticateOperator(operatorSecret), project.id, {expectedRevision: restored.revision, mutationId: 'disable', status: 'disabled'});
  assert.equal((await send('/api/v1/feedback-service/discovery', {})).status, 401);
  assert.equal((await send('/api/v1/context/import', {capture})).status, 401);
  await host.service.projects.setStatus(host.service.authenticateOperator(operatorSecret), project.id, {expectedRevision: restored.revision + 1, mutationId: 'enable', status: 'active'});
  await host.close(); access = {mode: 'token', actor, token}; host = await createHostedApi(options());
  for (const bearer of [undefined, 'incorrect', credential.token, operatorSecret]) {
    assert.equal((await send('/api/v1/feedback-service/discovery', {}, bearer)).status, 401);
    assert.equal((await send(readPath, undefined, bearer, origin, 'GET')).status, 401);
    assert.equal((await send('/api/v1/context/import', {capture}, bearer)).status, 401);
  }
  assert.deepEqual((await feedback('discovery', {}, token)).access, {mode: 'token'});
  assert.deepEqual((await feedback('request', {spaceId: 'one', requestId: input.requestId}, token)).result, saved);
  assert.equal((await feedback('feedback', {spaceId: 'one', feedbackId: saved.feedbackId}, token)).record.record.metadata.status, 'resolved');
  assert.equal((await feedback('create', {...input, requestId: 'token-original'}, token)).state, 'saved');
  assert.equal((await send('/api/v1/context/import', {capture}, token)).status, 200);
  assert.equal((await send('/api/v1/connection-tickets', ticketRequest, token)).status, 401);
  assert.equal((await (await send('/api/v1/connection-tickets', ticketRequest, credential.token)).json()).ok, true);
  assert.deepEqual(await legacy('read', {address: 'annotations/original'}), original);
  await host.close(); access = undefined; host = await createHostedApi(options());
  assert.equal((await send('/api/v1/feedback-service/discovery', {})).status, 401);
  assert.equal((await send('/api/v1/feedback-service/discovery', {}, token)).status, 401);
  const native = await feedback('discovery', {}, credential.token);
  assert.equal(native.actor.id, 'original-editor'); assert.deepEqual(native.access, {mode: 'native'});
  assert.deepEqual(await legacy('read', {address: 'annotations/original'}), original);
  const logs = JSON.stringify(events);
  for (const value of [operatorSecret, token, credential.token, ticket.result.ticket]) assert.equal(logs.includes(value), false, 'Private credential must not enter logs');
});

test('service mode refuses malformed configuration instead of silently weakening access', () => {
  for (const access of [null, {}, {mode: 'public', actor: {id: 'original-editor'}}, {mode: 'public', actor, token: 'ignored'},
    {mode: 'token', actor}, {mode: 'token', actor, token: ''}, {mode: 'token', actor, token: 'has whitespace'}, {mode: 'unknown', actor}]) {
    assert.throws(() => createServiceAccess(access, {}), {code: 'invalid-service-access'});
  }
});

for (const mode of ['public', 'token']) test(`${mode} HTTP access reacquires native operator authority after each context lifetime`, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'hosted-access-lifetime-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const workspaceRoot = join(directory, 'workspace'); await mkdir(workspaceRoot);
  const filename = join(directory, 'inspection.sqlite'); await migrateSqliteRepositories({filename});
  const operatorSecret = randomBytes(32).toString('hex'), token = randomBytes(32).toString('hex');
  const contextLifetimeMs = 1000;
  let now = 1_000_000;
  const foundation = () => ({repositories: createSqliteRepositories({filename, limits: {contextLifetimeMs}}), operatorSecret, clock: {now: () => now}});
  const seed = createServerServiceFoundation(foundation()); await seed.open();
  const project = await seed.projects.create(seed.authenticateOperator(operatorSecret), {name: 'Lifetime', mutationId: 'lifetime', allowedOrigins: [origin]});
  await seed.dispose();
  const reserve = createServer(); await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = reserve.address().port; await new Promise(resolve => reserve.close(resolve));
  const host = await createHostedApi({host: '127.0.0.1', port, publicOrigin, logger() {},
    inspection: {mode: 'hosted', profile: 'durable-v1', foundation: foundation()},
    projects: [{projectId: project.id, database: join(directory, 'feedback.sqlite'), workspaceRoot}],
    portable: {server: {id: 'central', name: 'Central'}, projectId: project.id,
      space: {id: 'one', name: 'One', directory: 'annotations'}, allowedOrigins: [origin],
      access: mode === 'public' ? {mode, actor} : {mode, actor, token}}});
  t.after(() => host.close());
  const send = (path, body, method = 'POST') => new Promise((resolve, reject) => {
    const call = request({hostname: '127.0.0.1', port, path, method,
      headers: {host: new URL(publicOrigin).host, origin, 'content-type': 'application/json', 'x-feedback-server-id': 'central',
        ...(mode === 'token' ? {authorization: `Bearer ${token}`} : {})}}, response => {
      const chunks = []; response.on('data', chunk => chunks.push(chunk));
      response.once('end', () => resolve(new Response(Buffer.concat(chunks), {status: response.statusCode, headers: response.headers})));
    }); call.once('error', reject); call.end(body === undefined ? undefined : JSON.stringify(body));
  });
  const discovery = () => send('/api/v1/feedback-service/discovery', {});
  const oldOperator = host.service.authenticateOperator(operatorSecret);
  const oldScope = await host.service.forProject(oldOperator, project.id);
  assert.equal((await discovery()).status, 200);
  now += contextLifetimeMs + 1;
  await assert.rejects(host.service.forProject(oldOperator, project.id), {code: 'expired'});
  await assert.rejects(async () => host.service.projects.get(oldScope), {code: 'expired'});
  assert.equal((await discovery()).status, 200, 'Public/service-token HTTP must survive expiration of startup operator context');
  const capture = {snapshot: {kind: 'component', basis: 'runtime', page: {url: 'https://subject.example', title: 'Subject'}, capturedAt: '2026-10-30T12:00:00.000Z',
    component: {id: 'original', displayName: 'Original'}, scope: {sessionId: 'original-runtime'}, gaps: []}};
  const retainedResponse = await send('/api/v1/context/import', {capture}); assert.equal(retainedResponse.status, 200);
  const retained = await retainedResponse.json(); assert.equal(retained.result.state, 'saved');
  const input = {spaceId: 'one', requestId: 'after-lifetime', body: 'After context lifetime', contextRefs: [{markerId: 1, reference: retained.result.reference}]};
  const createdResponse = await send('/api/v1/feedback-service/create', input); assert.equal(createdResponse.status, 200);
  const saved = await createdResponse.json(); assert.equal(saved.state, 'saved');
  now += contextLifetimeMs + 1;
  assert.equal((await discovery()).status, 200);
  const read = await send('/api/v1/feedback-service/read', {spaceId: 'one', feedbackId: saved.feedbackId});
  assert.equal(read.status, 200); assert.equal((await read.json()).record.record.content, input.body);
  const readUrl = new URL(retained.readUrl), contextPath = readUrl.pathname + readUrl.search + '&lane=snapshot';
  const context = await send(contextPath, undefined, 'GET'); assert.equal(context.status, 200);
  assert.deepEqual((await context.json()).value, capture.snapshot);
  const fresh = () => host.service.authenticateOperator(operatorSecret);
  const withdrawn = await host.service.projects.setOrigins(fresh(), project.id, {expectedRevision: project.revision, mutationId: 'withdraw', allowedOrigins: []});
  assert.equal((await discovery()).status, 401); assert.equal((await send(contextPath, undefined, 'GET')).status, 401);
  const restored = await host.service.projects.setOrigins(fresh(), project.id, {expectedRevision: withdrawn.revision, mutationId: 'restore', allowedOrigins: [origin]});
  assert.equal((await discovery()).status, 200);
  now += contextLifetimeMs + 1;
  await host.service.projects.setStatus(fresh(), project.id, {expectedRevision: restored.revision, mutationId: 'disable', status: 'disabled'});
  assert.equal((await discovery()).status, 401); assert.equal((await send('/api/v1/context/import', {capture})).status, 401);
  await assert.rejects(host.service.forProject(oldOperator, project.id), {code: 'expired'});
});

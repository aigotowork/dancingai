/** S3/C2,C4,C5: real native authority stays independent from a host session on the same prefixed listener. Authored; integration executes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {createAuthenticatedInspectionBinding, createServerServiceFoundation, createSqliteRepositories, migrateSqliteRepositories} from '@dancingai/api/inspection/node';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {openRemoteApiClient} from '@dancingai/api/sdk';
import {createInspectionServiceBinding} from '@dancingai/api/binding';
import {createFeedbackClient, savedRecordUrl} from '@dancingai/api/hosted/client';

test('prefixed borrowed native binding: saved records use original credentials and raw observation cannot widen a session grant', async t => {
  const root = await mkdtemp(join(tmpdir(), 'binding-native-public-'));
  const filename = join(root, 'inspection.sqlite'), operatorSecret = 'disposable-binding-native-operator-at-least-32-characters';
  const foundation = () => ({repositories: createSqliteRepositories({filename}), operatorSecret});
  await migrateSqliteRepositories({filename});
  const seed = createServerServiceFoundation(foundation()); await seed.open();
  const project = await seed.projects.create(seed.authenticateOperator(operatorSecret), {name: 'Mapped native project', mutationId: 'project', allowedOrigins: []});
  const credential = await seed.auth.createCredential(await seed.forProject(seed.authenticateOperator(operatorSecret), project.id), {principalId: 'native-reader', preset: 'admin', issuanceId: 'native-reader'});
  await seed.dispose();
  const owner = await createFeedback({cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'sqlite', database: join(root, 'feedback.sqlite')}});
  const basePath = '/team/tools/inspect/';
  const native = createAuthenticatedInspectionBinding({mode: 'hosted', profile: 'durable-v1', basePath, foundation: foundation()}); await native.open();
  let binding;
  const server = createServer((request, response) => {
    void (async () => {if (binding && await binding.handleRequest(request, response)) return; response.end('host alive');})().catch(() => {if (!response.headersSent) response.writeHead(503); response.end();});
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {await binding?.close(); await new Promise(resolve => server.close(resolve)); await native.close(); await owner.close(); await rm(root, {recursive: true, force: true});});
  const origin = `http://127.0.0.1:${server.address().port}`;
  binding = await createInspectionServiceBinding({mount: {publicOrigin: origin, basePath}, server: {id: 'binding', name: 'Binding'}, workbench: false,
    feedback: {kind: 'borrowed', owner, space: {id: 'space', name: 'Space', directory: 'annotations'}},
    inspection: {kind: 'borrowed', binding: native, projectId: project.id},
    access: {mode: 'session', async authenticate(request) {return request.headers.cookie === 'session=accepted' ? {id: 'host-user'} : undefined;}, async authorize() {return {read: true, create: true, reply: true, setStatus: true};}},
  });
  const portable = await openFeedbackClient({endpoint: binding.endpoint, serverId: 'binding', headers: {cookie: 'session=accepted'}});
  const upload = await portable.uploadAttachment({spaceId: 'space', requestId: 'upload-proof', name: 'proof.txt', mediaType: 'text/plain', bytes: Buffer.from('original bytes')});
  assert.equal(upload.state, 'saved');
  const saved = await portable.createFeedback({spaceId: 'space', requestId: 'saved', body: 'Original session annotation', contextRefs: [], attachmentRefs: [{resourceId: upload.attachment.resourceId}]});
  assert.equal(saved.state, 'saved');
  await assert.rejects(portable.observeCurrent({spaceId: 'space'}), error => error.status === 403);
  const link = savedRecordUrl(binding.endpoint, {domain: 'feedback', projectId: project.id, address: saved.feedbackId});
  assert.ok(link.startsWith(binding.endpoint + 'records/feedback/'));
  const shell = await (await fetch(link)).text(); assert.ok(shell.includes(binding.endpoint)); assert.ok(shell.includes(basePath + 'hosted-assets/reader.mjs'));
  const legacy = createFeedbackClient({endpoint: binding.endpoint, projectId: project.id, bearer: () => credential.token});
  const discussion = await legacy.call('discussion', {address: saved.feedbackId}, 'discussion');
  assert.equal(discussion.state, 'returned'); assert.equal(discussion.result.record.items[0].record.content, 'Original session annotation');
  const record = await portable.readFeedback({spaceId: 'space', feedbackId: saved.feedbackId});
  assert.equal(await (await legacy.resource(saved.feedbackId, record.attachments.items[0].resourceId)).text(), 'original bytes');
  const refused = await fetch(binding.endpoint + `api/feedback/v1/projects/${project.id}/rpc`, {method: 'POST', headers: {cookie: 'session=accepted', 'content-type': 'application/json'}, body: JSON.stringify({operation: 'read', requestId: 'without-native', input: {address: saved.feedbackId}})});
  assert.equal(refused.status, 401);
  const rpc = await openRemoteApiClient({endpoint: binding.endpoint, projectId: project.id, token: credential.token});
  try {await assert.rejects(rpc.client.feedback.observeCurrent({}), error => error.status === 403);}
  finally {await rpc.close();}
  await binding.close();
  assert.equal((await native.service.authenticate(credential.token)).projectId, project.id, 'Borrowed native provider stays open');
  assert.equal((await owner.service.queries.read(saved.feedbackId)).items[0].state, 'valid', 'Borrowed Feedback stays open');
  assert.equal(await (await fetch(origin + '/host/health')).text(), 'host alive');
});

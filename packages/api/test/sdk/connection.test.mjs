/** Actual local/native remote parity and authority; authored for the final validation agent. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {createFeedback} from '@dancingai/feedback/node';
import {openApiClient, createProjectContractBinding} from '@dancingai/api/sdk/node';
import {openRemoteApiClient} from '@dancingai/api/sdk';

test('local and remote Client share real record results and a remote write is dispatched once', async t => {
  const root = await mkdtemp(join(tmpdir(), 'api-contract-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const feedback = {cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'files'}};
  const local = await openApiClient({mode: 'in-process', feedback}); t.after(() => local.close());
  const created = await local.client.feedback.records.create({address: 'issue.yaml', draft: {metadata: {schema: 'feedback-annotation', target: {kind: 'directory', ref: '.'}, status: 'open'}, content: 'original'}});
  assert.equal(created.ok, true);
  const expected = await local.client.feedback.records.read({address: 'issue.yaml'});
  await local.close();
  const owner = await createFeedback(feedback); t.after(() => owner.close());
  let writes = 0;
  const binding = createProjectContractBinding({projects: [{projectId: 'project', feedback: owner}], async authorize(request, projectId, effect) {
    assert.equal(projectId, 'project');
    if (request.headers.authorization !== 'Bearer admitted') throw new Error('forbidden');
    if (effect === 'write') writes++;
  }});
  const server = createServer((req, res) => void binding.handle(req, res).catch(() => {if (!res.headersSent) res.writeHead(403); res.end();}));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {binding.stopAdmission(); await binding.whenDrained(); await binding.dispose(); await new Promise(resolve => server.close(resolve));});
  const origin = 'http://127.0.0.1:' + server.address().port;
  const remote = await openRemoteApiClient({origin, projectId: 'project', token: 'admitted'}); t.after(() => remote.close());
  const result = await remote.client.feedback.records.read({address: 'issue.yaml'});
  assert.deepEqual(result.items, expected.items);
  const status = await remote.client.feedback.records.setStatus({address: 'issue.yaml', status: 'addressed'});
  assert.equal(status.ok, true); assert.equal(writes, 1);
  const denied = await openRemoteApiClient({origin, projectId: 'project', token: 'wrong'});
  try {await assert.rejects(denied.client.feedback.records.setStatus({address: 'issue.yaml', status: 'resolved'}), error => error.code === 'FORBIDDEN'); assert.equal(writes, 1);}
  finally {await denied.close();}
  await remote.close(); await assert.rejects(remote.client.feedback.records.read({address: 'issue.yaml'}), /closed/);
});

test('portable local uses explicit server/space/actor, preserves request lookup and supports input preparation', async t => {
  const root = await mkdtemp(join(tmpdir(), 'api-portable-')); t.after(() => rm(root, {recursive: true, force: true}));
  const connection = await openApiClient({mode: 'in-process', feedback: {cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'files'}}, inspection: {request: async () => {throw new Error('No raw Runtime operation available');}, listSessions: async () => []}, portable: {server: {id: 'service', name: 'Service'}, space: {id: 'space', name: 'Space', directory: '.'}, actor: {id: 'actor'}}});
  t.after(() => connection.close());
  assert.deepEqual(await connection.client.portable.runtime.listSessions({}), []);
  const input = await connection.prepareInput(['portable', 'feedback', 'createFeedback'], {requestId: 'original', body: 'Body', contextRefs: []});
  assert.equal(input.spaceId, 'space');
  const result = await connection.client.portable.feedback.createFeedback(input); assert.equal(result.state, 'saved');
  const lookup = await connection.client.portable.feedback.lookupRequest({spaceId: 'space', requestId: 'original'}); assert.equal(lookup.state, 'found'); assert.deepEqual(lookup.result, result);
  const second = await connection.client.portable.feedback.createFeedback({...input, body: 'Changed'}); assert.equal(second.state, 'refused');
  await assert.rejects(connection.client.inspection.get_runtime_info({sessionId: 'original'}), /Provider|supported|available/);
});

test('HTTP service credential never substitutes for a native Inspection credential', async () => {
  let requests = 0;
  const connection = await openRemoteApiClient({origin: 'http://127.0.0.1:1', projectId: 'project', token: 'service-only', clientOrigin: 'https://approved.example', fetch: async () => {requests++; throw new Error('must not request a ticket');}});
  try {await assert.rejects(connection.client.inspection.get_runtime_info({sessionId: 'session', params: {}}), /Native Inspection credential/); assert.equal(requests, 0);}
  finally {await connection.close();}
});

test('native write interruption preserves immutable intent and does not replay', async () => {
  let requests = 0;
  const connection = await openRemoteApiClient({origin: 'http://127.0.0.1:1', projectId: 'project', token: 'project-http', fetch: async () => {requests++; throw new Error('connection interrupted after dispatch');}});
  const original = {address: 'issue.yaml', status: 'resolved'};
  try {
    await assert.rejects(connection.client.feedback.records.setStatus(original), error => error.code === 'OUTCOME_UNKNOWN' && error.data.originalRequest.address === original.address && error.data.originalRequest.status === original.status);
    assert.equal(requests, 1);
  } finally {await connection.close();}
});

test('portable selected space conflicts fail before a mutation and ambiguous discovery is explicit', async () => {
  let requests = 0;
  const fetch = async request => {
    requests++; assert.equal(new URL(request.url).pathname, '/api/v1/feedback-service/discovery');
    return Response.json({protocol: 'feedback-service/v5', endpoint: 'http://127.0.0.1:1/', profile: 'feedback-only', server: {id: 'service', name: 'Service'}, actor: {id: 'actor'}, spaces: ['one','two'].map(id => ({id, name: id, capabilities: {create: true, reply: true, setStatus: true, handling: true, observeCurrent: false, attachmentUpload: true}}))});
  };
  const selected = await openRemoteApiClient({origin: 'http://127.0.0.1:1', spaceId: 'one', fetch});
  await assert.rejects(selected.prepareInput(['portable','feedback','readFeedback'], {spaceId: 'two', feedbackId: 'feedback'}), /conflicts/);
  assert.equal(requests, 0); await selected.close();
  const ambiguous = await openRemoteApiClient({origin: 'http://127.0.0.1:1', fetch});
  await assert.rejects(ambiguous.prepareInput(['portable','feedback','readFeedback'], {feedbackId: 'feedback'}), /exactly one/); await ambiguous.close();
});

test('SDK and contract-derived CLI submit and read independent conversations through the native provider', async t => {
  const {runContractCli} = await import('@dancingai/cli');
  const {describeContract, projectCLI} = await import('@dancingai/service-contract');
  const {apiContract} = await import('@dancingai/api/contract');
  const root = await mkdtemp(join(tmpdir(), 'api-conversations-')); t.after(() => rm(root, {recursive: true, force: true}));
  const connection = await openApiClient({mode: 'in-process', feedback: {cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'sqlite', database: join(root, 'feedback.db')}}, inspection: {request: async () => {throw Error('No runtime');}, listSessions: async () => []}});
  t.after(() => connection.close());
  const annotation = content => ({draft: {content, metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: 'target.md'}}}});
  const input = {requestId: 'cli-conversations', directory: '.', conversations: [{id: 'topic-a', annotations: [{id: 'one', ...annotation('first')}, {id: 'two', ...annotation('second')}]}, {id: 'topic-b', annotations: [{id: 'three', ...annotation('third')}]}]};
  let output = '';
  const commands = projectCLI(describeContract(apiContract));
  assert.equal(await runContractCli(['feedback', 'conversations', 'submit', '--input', JSON.stringify(input)], {commands, stdout: {write(value) {output += value;}}, openConnection: async () => ({client: connection.client, close: async () => {}})}), 0);
  const result = JSON.parse(output); assert.equal(result.ok, true, output); assert.equal(result.value.state, 'complete', output);
  const reviews = result.value.steps.filter(step => step.kind === 'conversation'); assert.equal(reviews.length, 2);
  const read = await connection.client.feedback.conversations.read({address: reviews[0].address});
  assert.equal(read.ok, true); assert.equal(read.value.members.items.length, 2);
  assert.deepEqual(await connection.client.feedback.conversations.submit(input), result);
});

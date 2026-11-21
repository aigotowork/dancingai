/** Verify the generated HTTP projection against the real mounted binding, not an oRPC transport. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, mkdtemp, rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import {feedbackServiceContract} from '@dancingai/api/feedback';
import {createFeedback} from '@dancingai/feedback/node';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';

test('Feedback OpenAPI covers native operations and mounted HTTP success, errors and request recovery', async t => {
  const document = JSON.parse(await readFile(new URL('../../../docs/api/feedback.openapi.json', import.meta.url), 'utf8'));
  const canonical = await readFile(new URL('../protocol/feedback-service.json', import.meta.url), 'utf8');
  const schemaBundle = JSON.parse(await readFile(new URL('../protocol/feedback-service-schema.json', import.meta.url), 'utf8'));
  assert.deepEqual(document, JSON.parse(canonical));
  assert.equal(document.openapi, '3.1.0');
  assert.equal(Object.keys(document.paths).length, Object.keys(feedbackServiceContract).length + 1);
  const operationIds = Object.values(document.paths).flatMap(path => Object.values(path).map(operation => operation.operationId));
  assert.equal(new Set(operationIds).size, operationIds.length);
  for (const [name, procedure] of Object.entries(feedbackServiceContract)) {
    const {route, meta} = procedure['~orpc'];
    const projection = document.paths[route.path][route.method.toLowerCase()];
    assert.equal(projection.operationId, name);
    assert.equal(projection.summary, meta.description);
    assert.equal(projection['x-dancingai-effect'], meta.effect);
  }
  function checkReferences(document, node = document) {
    if (!node || typeof node !== 'object') return;
    if (typeof node.$ref === 'string') {
      assert.ok(node.$ref.startsWith('#/'), 'The published contract must resolve without external schema files');
      let target = document;
      for (const key of node.$ref.slice(2).split('/')) target = target?.[key.replaceAll('~1', '/').replaceAll('~0', '~')];
      assert.notEqual(target, undefined, `Unresolved schema reference: ${node.$ref}`);
    }
    for (const value of Object.values(node)) checkReferences(document, value);
  }
  checkReferences(document);
  checkReferences(schemaBundle);

  const root = await mkdtemp(join(tmpdir(), 'feedback-openapi-'));
  const owner = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false});
  let binding;
  const server = createServer((request, response) => void binding.handle(request, response).then(handled => {if (!handled) response.writeHead(404).end();}));
  t.after(async () => {
    await binding?.dispose();
    await new Promise(resolve => server.close(resolve));
    await owner.close();
    await rm(root, {recursive: true, force: true});
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}/projects/docs/`;
  binding = createFeedbackServiceBinding({endpoint, projectId: 'docs', server: {id: 'docs-server', name: 'Docs'},
    actor: async request => request.headers.authorization === 'Bearer docs-test' ? {id: 'agent', spaceIds: ['docs']} : undefined,
    spaces: [{id: 'docs', name: 'Docs', feedback: owner, directory: '.'}],
  });
  const ajv = new Ajv2020({strict: false, allErrors: true, validateFormats: false});
  const schemaId = 'https://dancingai.test/feedback.openapi.json';
  ajv.addSchema(document, schemaId);
  async function request(operation, input, {method = 'post', headers = {}} = {}) {
    const path = '/api/v1/feedback-service/' + operation, definition = document.paths[path][method];
    assert.ok(definition, `Missing ${method} ${path}`);
    const url = new URL('api/v1/feedback-service/' + operation, endpoint);
    if (method === 'get' && !Buffer.isBuffer(input)) for (const [name, value] of Object.entries(input)) url.searchParams.set(name, value);
    const response = await fetch(url, {method: method.toUpperCase(), headers: {
      authorization: 'Bearer docs-test', ...(method === 'post' ? {'content-type': 'application/json'} : {}), 'x-feedback-server-id': 'docs-server', ...headers,
    }, ...(method === 'post' ? {body: Buffer.isBuffer(input) ? input : JSON.stringify(input)} : {})});
    const value = await response.json();
    assert.match(response.headers.get('content-type'), /^application\/json/);
    const schema = definition.responses[response.status]?.content['application/json'].schema;
    assert.ok(schema, `Undocumented HTTP ${response.status}`);
    const validate = ajv.compile(schema.$ref ? {$ref: schemaId + schema.$ref} : schema);
    assert.equal(validate(value), true, JSON.stringify(validate.errors));
    return {response, value};
  }
  const discovery = await request('discovery', {}, {method: 'get'});
  assert.equal(discovery.value.endpoint, endpoint);
  assert.equal(discovery.value.actor.id, 'agent');
  assert.equal((await request('discovery', {})).value.protocol, 'feedback-service/v5');
  assert.equal((await request('discovery', {}, {headers: {authorization: ''}})).response.status, 401);
  assert.equal((await request('create', {})).response.status, 400);
  assert.equal((await request('list', {}, {headers: {'x-feedback-server-id': 'other'}})).response.status, 409);
  assert.equal((await request('list', {}, {headers: {'x-feedback-actor-id': 'other'}})).response.status, 409);
  assert.equal((await request('list', {spaceId: 'foreign'})).response.status, 409);
  assert.deepEqual((await request('source-builds', {})).value, {state: 'unconfigured', serverId: 'docs-server', projectId: 'docs'});
  assert.equal((await request('source-builds', {}, {headers: {authorization: ''}})).response.status, 401);
  assert.equal((await request('source-builds', {spaceId: 'foreign'})).response.status, 409);

  const uploadRequest = {requestId: 'upload-original', name: 'proof.txt', mediaType: 'text/plain', byteLength: 5};
  const uploaded = await request('attachment-upload', Buffer.from('proof'), {headers: {
    'content-type': 'application/octet-stream', 'x-feedback-upload': encodeURIComponent(JSON.stringify(uploadRequest)),
  }});
  assert.equal(uploaded.value.state, 'saved');
  assert.equal(uploaded.value.projectId, 'docs');
  assert.deepEqual((await request('attachment-upload', {requestId: uploadRequest.requestId}, {method: 'get'})).value,
    {state: 'found', result: uploaded.value});
  const original = {requestId: 'original-docs-request', body: 'Read actual feedback', contextRefs: [],
    attachmentRefs: [{resourceId: uploaded.value.attachment.resourceId}],
  };
  const saved = await request('create', original);
  assert.equal(saved.value.state, 'saved');
  assert.equal(saved.response.headers.get('x-feedback-request-id'), original.requestId);
  const input = {feedbackId: saved.value.feedbackId};
  const read = await request('feedback', input, {method: 'get'});
  assert.equal(read.value.record.record.content.trim(), original.body);
  const resources = await request('resources', input, {method: 'get'});
  const attachment = await request('attachments', {...input, resourceId: resources.value.items[0].resourceId}, {method: 'get'});
  assert.equal(Buffer.from(attachment.value.bytesBase64, 'base64').toString(), 'proof');
  const receipt = await request('request', {requestId: original.requestId});
  assert.deepEqual(receipt.value, {state: 'found', serverId: 'docs-server', projectId: 'docs', result: saved.value});
  assert.equal((await request('create', {...original, body: 'Changed intent'})).value.state, 'refused');
  binding.stopAdmission();
  assert.equal((await request('discovery', {})).response.status, 503);
});

/** Native grant contracts; final validation builds dependencies before executing this suite. */
import assert from 'node:assert/strict';
import test from 'node:test';
import Ajv from 'ajv';
import {localFeedbackContract, localFeedbackConnectionContract, localFeedbackRequestSchema, localFeedbackResponseSchema, localFeedbackSchemaDocument} from '../dist/local-feedback/contract.js';
import {currentFeedbackContract, currentFeedbackRequestSchema, currentFeedbackResponseSchema, currentFeedbackSchemaDocument} from '../dist/current-feedback/contract.js';
import {checkedWireValue} from '../dist/local-feedback/schema/wire.js';
import {openLocalFeedbackClient} from '../dist/local-feedback/client.js';

const localRequest = (method, input, granted = true) => ({protocol: 'local-feedback/v2', callId: 'call', instanceId: 'generation', method, input, ...(granted ? {bindingId: 'grant', documentId: 'document'} : {})});
const currentRequest = (method, input) => ({protocol: 'current-feedback/v2', callId: 'call', method, input});
const coverage = {scope: {include: ['.'], exclude: [], ignore: 'none'}, selection: {include: ['.'], exclude: []}, complete: false, truncated: false, observation: 'per-file', formats: ['markdown'], omissions: [], ignore: {policy: 'none', sources: []}, freshness: 'content-verified', change_detection: 'filesystem'};
const summary = {kind: 'summary', address: 'note.md', schema: 'feedback-annotation', model: 'unmodeled', omittedFields: ['preview']};
const query = {items: [summary], coverage, diagnostics: [{code: 'observed', message: 'Finite original observation'}], relations: {validity: 'unchecked'}, direct: {kind: 'direct', paths: ['note.md']}};

test('all existing finite operations have native declarations without full-Service exposure', () => {
  assert.deepEqual(Object.keys(localFeedbackConnectionContract).sort(), ['bind', 'directories', 'runtimeSessions']);
  assert.deepEqual(Object.keys(localFeedbackContract).sort(), ['attachResource', 'compareDecision', 'createAnnotation', 'createReview', 'decideHandling', 'detachResource', 'discussion', 'importResource', 'list', 'materials', 'observeDecision', 'previewShare', 'read', 'readHandling', 'readResource', 'readShare', 'readShareAsset', 'reportHandling', 'reply', 'resources', 'responses', 'revoke', 'reviewMembers', 'save', 'setReviewMembers', 'setStatus', 'submitFeedback', 'submitShare', 'target'].sort());
  assert.deepEqual(Object.keys(currentFeedbackContract).sort(), ['discussion', 'list', 'locate', 'planReply', 'read', 'reply', 'responses']);
  for (const procedure of [...Object.values(localFeedbackContract), ...Object.values(localFeedbackConnectionContract), ...Object.values(currentFeedbackContract)]) {
    assert.ok(procedure['~orpc'].inputSchema);
    assert.ok(procedure['~orpc'].outputSchema);
    assert.equal(procedure['~orpc'].meta.cli, false);
  }
});

test('directory binding remains explicit and original generation/grant identities cannot be omitted or injected', () => {
  assert.equal(localFeedbackRequestSchema.safeParse(localRequest('bind', {rootId: 'root', directory: '.', access: 'read'}, false)).success, true);
  const read = localRequest('read', {address: 'note.md'});
  assert.equal(localFeedbackRequestSchema.safeParse(read).success, true);
  const {bindingId, ...withoutGrant} = read;
  assert.equal(localFeedbackRequestSchema.safeParse(withoutGrant).success, false);
  assert.equal(localFeedbackRequestSchema.safeParse({...read, instanceId: ''}).success, false);
  assert.equal(localFeedbackRequestSchema.safeParse({...read, input: {address: 'note.md', root: '/arbitrary'}}).success, false);
  assert.equal(localFeedbackRequestSchema.safeParse(localRequest('bind', {rootId: 'root', directory: '.', writable: true}, false)).success, false);
});

test('current project operations never accept caller roots or an old protocol', () => {
  assert.equal(currentFeedbackRequestSchema.safeParse(currentRequest('reply', {requestId: 'original', address: 'reply.md', replyTo: 'note.md', content: 'Original text'})).success, true);
  assert.equal(currentFeedbackRequestSchema.safeParse(currentRequest('list', {root: '/arbitrary'})).success, false);
  assert.equal(currentFeedbackRequestSchema.safeParse({...currentRequest('list', {}), protocol: 'current-feedback/v1'}).success, false);
  assert.equal(currentFeedbackRequestSchema.safeParse(currentRequest('setStatus', {address: 'note.md', status: 'resolved'})).success, false);
});

test('summary responses preserve direct evidence and reject full-record substitutions', () => {
  for (const [protocol, schema] of [['local-feedback/v2', localFeedbackResponseSchema], ['current-feedback/v2', currentFeedbackResponseSchema]]) {
    const response = {protocol, callId: 'call', method: 'list', result: query};
    assert.equal(schema.safeParse(response).success, true);
    assert.equal(schema.safeParse({...response, result: {...query, items: [{...summary, record: {content: 'full'}}]}}).success, false);
  }
  const original = {...query, providerEvidence: {retained: true}};
  assert.equal(checkedWireValue(localFeedbackContract.list['~orpc'].outputSchema, original), original);
});

test('returned resource imports preserve partial/unknown domain steps independently of transport', () => {
  const originalRequest = {requestId: 'original', name: 'image', mediaType: 'image/png', byteLength: 1, digest: 'sha256:original'};
  for (const effect of ['partial', 'unknown']) {
    const result = {state: 'returned', originalRequest, result: {ok: false, error: {code: 'io_error', message: 'Original descriptor write failed'}, effect, steps: [{kind: 'bytes', address: 'bytes.png', effect: 'saved'}, {kind: 'resource', address: 'resource.yaml', effect: 'unknown'}]}};
    const response = {protocol: 'local-feedback/v2', callId: 'call', method: 'importResource', result};
    assert.equal(localFeedbackResponseSchema.safeParse(response).success, true);
    assert.equal(checkedWireValue(localFeedbackContract.importResource['~orpc'].outputSchema, result), result);
  }
});

test('current unknown reply retains its original intent and does not imply a saved response', () => {
  const originalRequest = {requestId: 'original', address: 'reply.md', replyTo: 'note.md', content: 'Original text'};
  assert.equal(currentFeedbackResponseSchema.safeParse({protocol: 'current-feedback/v2', callId: 'call', method: 'reply', result: {state: 'unknown', originalRequest, nativeResult: null}}).success, true);
  assert.equal(currentFeedbackResponseSchema.safeParse({protocol: 'current-feedback/v2', callId: 'call', method: 'reply', result: {state: 'saved', reference: 'reply.md', nativeResult: {ok: false, effect: 'unknown', error: {code: 'io_error', message: 'Unknown'}}}}).success, false);
});

test('schema resources retain recursive JSON reference roots when embedded in protocol definitions', () => {
  for (const [document, name, request] of [
    [localFeedbackSchemaDocument(), 'LocalFeedbackRequest', localRequest('save', {requestId: 'original', content: 'Text', observation: {capturedAt: 'now', selection: {nested: [{values: [1, true, null, {text: 'original'}]}]}}})],
    [currentFeedbackSchemaDocument(), 'CurrentFeedbackRequest', currentRequest('list', {})],
  ]) {
    const ajv = new Ajv({strict: false}); ajv.addSchema(document);
    const validate = ajv.getSchema(document.$id + '#/$defs/' + name);
    assert.equal(validate(request), true, JSON.stringify(validate.errors));
    assert.equal(validate({...request, input: {root: '/arbitrary'}}), false);
  }
});

test('a lost local mutation response dispatches once and retains an unknown original intent', async () => {
  let writes = 0;
  const origin = 'http://127.0.0.1:4567';
  const connection = await openLocalFeedbackClient({origin, clientOrigin: origin, fetch: async (url, init) => {
    if (new URL(url).pathname.endsWith('/session')) return Response.json({protocol: 'local-feedback/v2', instanceId: 'generation', roots: [{rootId: 'root', label: 'Original', workspace: '/isolated', writable: true}]});
    const request = JSON.parse(init.body);
    if (request.method === 'bind') return Response.json({protocol: request.protocol, callId: request.callId, method: 'bind', result: {...request.input, bindingId: 'grant', instanceId: 'generation', writable: true}});
    writes++; throw new Error('Response lost after dispatch');
  }});
  const client = await connection.bind({rootId: 'root', directory: '.'});
  const input = {requestId: 'original', address: 'note.md', status: 'addressed'};
  const result = await client.setStatus(input);
  assert.equal(writes, 1);
  assert.equal(result.state, 'unknown');
  assert.deepEqual(result.originalRequest, input);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openFeedbackReceiver, openInbox, createFeedbackSource, configuredReceiverOptions, openConfiguredFeedbackReceiver} from '../index.mjs';
import {limits} from '../values.mjs';

// Deterministic protocol cases. These do not establish real Agent acceptance.
async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'feedback-receiver-'));
  const workspace = join(directory, 'workspace'); await mkdir(workspace);
  const config = {endpoint: 'http://127.0.0.1:40001/inspect/', serverId: 'feedback-test', actorId: 'reviewer', spaceId: 'review', statuses: ['open'], ruleId: 'explicit-test', author: 'Receiver test', target: {kind: 'team-id', teamId: 'selected-team', roleKey: 'implement'}, workspace, stateDirectory: join(directory, 'progress')};
  t.after(() => rm(directory, {recursive: true, force: true}));
  return config;
}
const item = (content = 'Please fix the label') => ({address: 'notes/label.md', selected: true, input: {content, status: 'open'}});
function protocol(config) {
  let current = item(), result = {state: 'pending'}, loseReceipt = false;
  const submissions = [], reports = [];
  const source = {
    async validate() {}, async read() {return current;}, async decisionBasis() {return {feedback: current.input};},
    async prepareReport(work) {return {requestId: work.id, body: work.result.body};},
    async sendReport(input) {reports.push(input); return {state: 'reported'};},
    async lookupReport() {return {state: 'unknown'};},
  };
  const agent = {
    identity: {kind: 'deterministic-case', dataIdentity: 'fixture', target: config.target, workspace: config.workspace},
    async validate() {}, prepare: work => ({operationId: work.id}),
    async dispatch(intent) {submissions.push(intent); if (loseReceipt) throw new Error('Receipt lost after acceptance'); return {state: 'accepted', requestId: 'original-request'};},
    async query() {return {state: 'accepted', requestId: 'original-request'};}, async result() {return result;},
  };
  return {source, agent, submissions, reports, current: next => {current = next;}, result: next => {result = next;}, loseReceipt: () => {loseReceipt = true;}};
}

test('page capacity rolls back inputs and continuation together; exclusive writer releases on close', async t => {
  const config = await fixture(t), options = {stateDirectory: config.stateDirectory, binding: config, limits: limits({maxItems: 1})};
  let inbox = openInbox(options);
  try {
    assert.throws(() => openInbox(options));
    assert.throws(() => inbox.acceptPage({items: [item(), {...item(), address: 'notes/other.md'}], position: 'next'}), {code: 'RECEIVER_FULL'});
    assert.equal(inbox.position(), null); assert.deepEqual(inbox.list(), []);
    inbox.acceptPage({items: [item()], position: 'original-continuation'});
  } finally {inbox.close();}
  inbox = openInbox(options);
  try {assert.equal(inbox.position(), 'original-continuation'); assert.equal(inbox.list().length, 1);}
  finally {inbox.close();}
});

test('absence from a non-snapshot round does not create a new input version', async t => {
  const config = await fixture(t), inbox = openInbox({stateDirectory: config.stateDirectory, binding: config, limits: limits()});
  try {
    inbox.acceptPage({items: [item()], position: null, roundComplete: true, coverageComplete: true});
    inbox.acceptPage({items: [], position: null, roundComplete: true, coverageComplete: true});
    assert.deepEqual(inbox.acceptPage({items: [item()], position: null}), []);
    assert.equal(inbox.list().length, 1);
    inbox.acceptPage({items: [{address: item().address, selected: false, input: null}], position: null});
    inbox.acceptPage({items: [item()], position: null});
    assert.equal(inbox.list().at(-1).version, 2);
  } finally {inbox.close();}
});

test('invalid body is retained as blocked while the page position is committed', async t => {
  const config = await fixture(t), p = protocol(config);
  const source = createFeedbackSource({config, client: {
    async discover() {return {endpoint: config.endpoint, server: {id: config.serverId}, actor: {id: config.actorId}, spaces: [{id: config.spaceId}]};},
    async observeCurrent() {},
    async readFeedback() {return {serverId: config.serverId, spaceId: config.spaceId, feedbackId: item().address, record: {state: 'invalid', document: {address: item().address, metadata: {}, content: 'bad'}}};},
    async observeDecision() {}, async compareDecision() {}, async reply() {}, async reportHandling() {}, async lookupRequest() {},
  }});
  const receiver = await openFeedbackReceiver({config, source, agent: p.agent});
  try {
    await receiver.receivePage(await source.page({state: 'page', serverId: config.serverId, spaceId: config.spaceId, items: [{address: item().address}], continuation: 'after-bad', roundEnd: false, coverage: {complete: false}}));
    const saved = receiver.inspect();
    assert.equal(saved.position, 'after-bad'); assert.equal(saved.work[0].phase, 'blocked'); assert.equal(saved.work[0].reason, 'invalid-record');
    assert.equal(p.submissions.length, 0);
  } finally {await receiver.close();}
});

test('lost acceptance receipt is recovered by original query across restart without another dispatch', async t => {
  const config = await fixture(t), p = protocol(config); p.loseReceipt();
  let receiver = await openFeedbackReceiver({config, source: p.source, agent: p.agent});
  await receiver.receivePage({items: [item()], position: null});
  await receiver.processOnce();
  assert.equal(receiver.inspect().work[0].phase, 'unknown'); await receiver.close();
  receiver = await openFeedbackReceiver({config, source: p.source, agent: p.agent});
  try {
    await receiver.receivePage({items: [item()], position: null}); await receiver.processOnce();
    assert.equal(receiver.inspect().work[0].phase, 'accepted'); assert.equal(p.submissions.length, 1);
  } finally {await receiver.close();}
});

test('new input waits behind original work and the old success cannot write over it', async t => {
  const config = await fixture(t), p = protocol(config), receiver = await openFeedbackReceiver({config, source: p.source, agent: p.agent});
  try {
    await receiver.receivePage({items: [item()], position: null}); await receiver.processOnce();
    p.current(item('Additional requirement'));
    await receiver.receivePage({items: [item('Additional requirement')], position: null});
    p.result({state: 'result', requestId: 'original-request', outcome: 'success', body: 'Original requirement done'});
    await receiver.processOnce();
    assert.equal(p.submissions.length, 1);
    await receiver.processOnce();
    assert.equal(receiver.inspect().work[0].phase, 'conflict'); assert.equal(p.reports.length, 0);
    assert.equal(p.submissions.length, 2);
  } finally {await receiver.close();}
});

test('configuration rejects ambient credentials and unsupported Session workspace assumptions', async t => {
  const config = await fixture(t), agent = {kind: 'agents-requests', endpoint: 'http://127.0.0.1:43186', dataIdentity: 'original-root', access: {mode: 'operator-token', tokenEnv: 'TEST_SELECTED_AGENTS_TOKEN'}};
  assert.throws(() => configuredReceiverOptions({...config, agent}, {}), /environment variable/);
  assert.throws(() => configuredReceiverOptions({...config, target: {kind: 'session-id', sessionId: 'arbitrary-running-session'}, agent}, {TEST_SELECTED_AGENTS_TOKEN: 'test-only'}), {code: 'AGENTS_SESSION_WORKSPACE_UNAVAILABLE'});
  const selected = configuredReceiverOptions({...config, agent}, {TEST_SELECTED_AGENTS_TOKEN: 'test-only'});
  assert.equal(JSON.stringify(selected.config).includes('test-only'), false);
  assert.equal(JSON.stringify(selected.connection).includes('test-only'), false);
});

test('configured executable path creates the real public Agents Client and rejects a mismatched workspace before dispatch', async t => {
  const config = await fixture(t), calls = [];
  const client = {portable: {feedback: {
    async discover() {return {endpoint: config.endpoint, server: {id: config.serverId}, actor: {id: config.actorId}, spaces: [{id: config.spaceId}]};},
    async observeCurrent() {}, async readFeedback() {}, async observeDecision() {}, async compareDecision() {}, async reply() {}, async reportHandling() {}, async lookupRequest() {},
  }}};
  // No createPlatformClient or openReceiver injection: default composer must
  // load @dancingai/agents-platform/client from its deliberate package export.
  const receiver = await openConfiguredFeedbackReceiver({client, config: {...config, agent: {kind: 'agents-requests', endpoint: 'http://127.0.0.1:43186', dataIdentity: 'test-root', access: {mode: 'operator-local'}}}, env: {}, fetch: async request => {
    calls.push(request.method + ' ' + new URL(request.url).pathname);
    if (new URL(request.url).pathname === '/health') return Response.json({status: 'ok', dataIdentity: 'test-root'});
    if (new URL(request.url).pathname === '/actor') return Response.json({context: {dataIdentity: 'test-root', actor: {kind: 'operator', id: 'bigboss'}, authentication: {kind: 'operator', access: 'local'}}});
    return Response.json({teamId: config.target.teamId, roleKey: config.target.roleKey, ready: true, cwd: join(config.workspace, 'different')});
  }});
  try {
    await receiver.receivePage({items: [item()], position: null});
    await assert.rejects(receiver.processOnce(), /workspace changed/);
    assert.equal(calls.at(-1), 'GET /teams/selected-team/roles/implement/work-execution-configuration');
    assert.equal(calls.some(call => call.startsWith('POST ')), false);
  } finally {await receiver.close();}
});

test('configured public Client dispatch retains the original operation through receipt loss without leaking the selected token', async t => {
  const config = await fixture(t), calls = [], requests = new Map();
  const address = item().address;
  const record = {address, metadata: {schema: 'feedback-annotation', target: {kind: 'file', ref: 'src/label.js'}, status: 'open'}, content: item().input.content};
  const basis = {schema: 'feedback-decision-basis/1', observedAt: '2026-11-12T00:00:00.000Z', feedback: record, selectedMaterials: [], materials: [], coverage: {records: 'selected-and-declared-materials', attachmentBytes: 'not-retained', atomic: false}};
  const client = {portable: {feedback: {
    async discover() {return {endpoint: config.endpoint, server: {id: config.serverId}, actor: {id: config.actorId}, spaces: [{id: config.spaceId}]};},
    async observeCurrent() {return {state: 'page', serverId: config.serverId, spaceId: config.spaceId, items: [{address}], roundEnd: true, coverage: {complete: true}};},
    async readFeedback() {return {serverId: config.serverId, spaceId: config.spaceId, feedbackId: address, record: {state: 'valid', record}, attachments: {complete: true, items: []}};},
    async observeDecision() {return {ok: true, value: basis};}, async compareDecision() {}, async reply() {}, async reportHandling() {}, async lookupRequest() {},
  }}};
  const configured = {...config, agent: {kind: 'agents-requests', endpoint: 'http://127.0.0.1:43186', dataIdentity: 'test-root', access: {mode: 'operator-token', tokenEnv: 'RECEIVER_CASE_TOKEN'}}};
  const fetcher = async request => {
    const path = new URL(request.url).pathname;
    calls.push({method: request.method, path});
    assert.equal(request.headers.get('x-platform-data-identity'), 'test-root');
    assert.equal(request.headers.get('authorization'), 'Bearer selected-case-token');
    if (path === '/health') return Response.json({status: 'ok', dataIdentity: 'test-root'});
    if (path === '/actor') return Response.json({context: {dataIdentity: 'test-root', actor: {kind: 'operator', id: 'bigboss'}, authentication: {kind: 'operator', access: 'token'}}});
    if (path.endsWith('/work-execution-configuration')) return Response.json({teamId: config.target.teamId, roleKey: config.target.roleKey, ready: true, cwd: config.workspace});
    if (request.method === 'POST' && path === '/work-requests') {
      const body = await request.json();
      const accepted = {id: 'original-public-request', operationId: body.operationId, submitted: {...body, sender: 'bigboss'}};
      requests.set(body.operationId, accepted);
      throw new Error('Deterministic response loss after native acceptance boundary');
    }
    if (path.startsWith('/work-requests/by-operation/')) return Response.json(requests.get(decodeURIComponent(path.split('/').at(-1))) ?? null);
    throw new Error('Unexpected public operation');
  };
  const options = {client, config: configured, env: {RECEIVER_CASE_TOKEN: 'selected-case-token'}, fetch: fetcher};
  let receiver = await openConfiguredFeedbackReceiver(options);
  await receiver.scanOnce(); await receiver.processOnce();
  assert.equal(receiver.inspect().work[0].phase, 'unknown'); await receiver.close();
  receiver = await openConfiguredFeedbackReceiver(options);
  try {
    await receiver.processOnce();
    const saved = receiver.inspect();
    assert.equal(saved.work[0].phase, 'accepted');
    assert.equal(saved.work[0].requestId, 'original-public-request');
    assert.equal(calls.filter(call => call.method === 'POST').length, 1);
    assert.equal(JSON.stringify(saved).includes('selected-case-token'), false);
    const original = [...requests.values()][0];
    assert.equal(original.submitted.body.includes('selected-case-token'), false);
  } finally {await receiver.close();}
});

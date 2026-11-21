/** Native admission and frozen material boundaries, without a listener or provider writes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {createFeedback} from '@dancingai/feedback/node';
import {PROTOCOL_VERSION, RPC_METHODS as rpc} from '@dancingai/inspection-contracts/protocol';
const directory = await mkdtemp(join(tmpdir(), 'native-boundaries-'));
const root = fileURLToPath(new URL('../../../', import.meta.url));
const entry = join(directory, 'native.cjs');
await build({stdin: {contents: `
  export * from './workbench/src/product/application/native-session';
  export {createServiceInspectionPeer} from './workbench/src/service-feedback/native-transport';
  export * from './workbench/src/product/application/native-feedback';
  export {createFeedbackServiceProvider} from './packages/api/src/feedback-service/provider';
  export {feedbackSchemas} from './packages/api/src/feedback-service/schema';
  export {submissionInput} from './workbench/src/service-feedback/conversations/drafts';
  export {feedbackSubmissions} from './workbench/src/service-feedback/conversations/drafts';
`, resolveDir: root}, bundle: true, platform: 'node', format: 'cjs', outfile: entry});
const {createServiceInspectionPeer, openNativeComponentReader, nativeFeedbackPolicy, prepareNativeFeedbackDraft, feedbackSubmissions, createFeedbackServiceProvider, feedbackSchemas, submissionInput} = createRequire(import.meta.url)(entry);
test.after(async () => {await rm(directory, {recursive: true, force: true});});

function fixture(capabilities = ['component-index', 'hook-state']) {
  const session = {id: 'doc', projectId: 'explicit-project', connectedAt: 1, appName: 'Native test'};
  const component = {id: 'sample', displayName: 'Sample', useSiteId: 'dus_' + 'a'.repeat(32), childCount: 0,
    flags: {hasState: true, hasOperations: false}, lastSeenAt: 1, source: {file: 'not-automatically-exported.ts', line: 1}};
  let sessions = [session], active = true, generation = 1, handle;
  const calls = [], revocations = [];
  const connection = () => ({status: active ? 'connected' : 'disconnected', failure: null, authentication: {generation}});
  const policy = {projectId: session.projectId, spaceId: 'space', fields: ['identity', 'source', 'state']};
  const discovery = {server: {id: 'server'}, spaces: [{id: 'space', capabilities: {create: true}}],
    inspection: {mode: 'local', clientPath: '/client', feedbackExport: policy}};
  const admission = {client: {discovery}, namespace: crypto.randomUUID(), generation: 1, isCurrent: () => active};
  const peer = {instanceId: 'server', listSessions: async () => sessions, transport: {
    getConnectionSnapshot: connection,
    async request(request) {
      calls.push(request.method);
      if (handle) {
        const result = await handle(request);
        if (result !== undefined) return result;
      }
      switch (request.method) {
        case rpc.getRuntimeInfo: return {protocolVersion: PROTOCOL_VERSION, appName: session.appName, componentCount: 1, capabilities};
        case rpc.getPageSnapshot: return {components: [component], capturedAt: 1, truncated: false};
        case rpc.getComponentSource: return {componentId: component.id, source: {file: 'runtime.tsx', line: 8}};
        case rpc.getComponentState: return {status: 'found', componentId: component.id,
          snapshot: {componentId: component.id, capturedAt: 2, hooks: [{index: 0, value: 'original', source: {file:'hook.tsx',line:2}}]}, cacheStatus: 'miss', adapterErrors: []};
        default: throw Error('Unexpected read: ' + request.method);
      }
    },
  }};
  return {session, component, admission, peer, calls, revocations, policy,
    open: () => openNativeComponentReader(peer, session, () => active, reason => revocations.push(reason)),
    sessions(value) {sessions = value;}, active(value) {active = value;}, generation(value) {generation = value;},
    handle(value) {handle = value;}};
}

test('one Runtime generation supplies only declared read capabilities', async () => {
  const f = fixture(['component-index']), {reader} = await f.open();
  try {
    await reader.commands.refreshComponents();
    await reader.commands.selectComponent('sample');
    await assert.rejects(() => reader.commands.refreshComponentState(), /capability unavailable/);
    assert(!f.calls.includes(rpc.getComponentState));
    f.sessions([{...f.session, connectedAt: 2}]);
    await reader.commands.selectComponent('sample');
    assert.equal(f.revocations.length, 1);
  } finally {reader.dispose();}
});

test('late old-component source cannot populate a new selection', async () => {
  const f = fixture(), {reader} = await f.open();
  let finish;
  try {
    await reader.commands.refreshComponents();
    f.handle(request => request.method === rpc.getComponentSource
      ? new Promise(resolve => {finish = resolve;}) : undefined);
    const pending = reader.commands.selectComponent('sample');
    while (!finish) await new Promise(resolve => setImmediate(resolve));
    await reader.commands.selectComponent(null);
    finish({componentId: 'sample', source: {file: 'old.tsx', line: 5}});
    await pending;
    assert.equal(reader.getState().selectedComponentId, null);
    assert.equal(reader.getState().componentSource.status, 'idle');
  } finally {reader.dispose();}
});

test('no policy, wrong project, authenticated mode and revoked create are read-only', () => {
  const f = fixture();
  assert(nativeFeedbackPolicy(f.admission, 'space', f.session));
  f.policy.projectId = 'other';
  assert.equal(nativeFeedbackPolicy(f.admission, 'space', f.session), undefined);
  f.policy.projectId = f.session.projectId;
  f.admission.client.discovery.spaces[0].capabilities.create = false;
  assert.equal(nativeFeedbackPolicy(f.admission, 'space', f.session), undefined);
  f.admission.client.discovery.spaces[0].capabilities.create = true;
  f.admission.client.discovery.inspection.mode = 'authenticated';
  assert.equal(nativeFeedbackPolicy(f.admission, 'space', f.session), undefined);
  f.admission.client.discovery.inspection.mode = 'local';
  delete f.admission.client.discovery.inspection.feedbackExport;
  assert.equal(nativeFeedbackPolicy(f.admission, 'space', f.session), undefined);
});

test('explicit fields freeze JSON attachment in the normal original-space draft without leaking source', async () => {
  const f = fixture(), {reader} = await f.open();
  try {
    await reader.commands.refreshComponents(); await reader.commands.selectComponent('sample');
    await reader.commands.refreshComponentState();
    const id = await prepareNativeFeedbackDraft({...f, spaceId: 'space', reader, fields: ['identity', 'state'], isSelected: () => true});
    const draft = feedbackSubmissions.get(JSON.stringify([f.admission.namespace, 'space', '']));
    const conversation = draft.conversations.find(value => value.id === id);
    const attachment = conversation.comments[0].attachments[0];
    const material = JSON.parse(Buffer.from(attachment.bytesBase64, 'base64').toString('utf8'));
    assert.equal(material.origin.projectId, f.session.projectId);
    assert.equal(material.origin.connectedAt, f.session.connectedAt);
    assert.equal(material.state.hooks[0].value, 'original');
    assert.equal(material.identity.source, undefined);
    assert.equal(material.state.hooks[0].source, undefined);
    assert.equal(material.source, undefined);
    assert.deepEqual(conversation.comments[0].contextRefs, []);
    await reader.commands.selectComponent(null);
    assert.equal(JSON.parse(Buffer.from(attachment.bytesBase64, 'base64')).origin.componentId, 'sample');
  } finally {reader.dispose();}
});

test('selection or create withdrawal while preparing cannot create a draft', async () => {
  const f = fixture(), {reader} = await f.open();
  try {
    await reader.commands.refreshComponents(); await reader.commands.selectComponent('sample');
    let finish;
    f.peer.listSessions = () => new Promise(resolve => {finish = resolve;});
    const pending = prepareNativeFeedbackDraft({...f, spaceId: 'space', reader, fields: ['identity'], isSelected: () => true});
    await reader.commands.selectComponent(null);
    f.admission.client.discovery.spaces[0].capabilities.create = false;
    finish([f.session]);
    await assert.rejects(pending, /已变化/);
    assert.equal(feedbackSubmissions.get(JSON.stringify([f.admission.namespace, 'space', ''])), undefined);
  } finally {reader.dispose();}
});


test('native discovery accepts old absence and only publishes the explicit admitted create target', async () => {
  const f = fixture();
  const schema = feedbackSchemas.inspection;
  assert(schema.safeParse({mode: 'local', clientPath: '/client'}).success);
  assert(!schema.safeParse({...f.admission.client.discovery.inspection, feedbackExport: {...f.policy, fields: ['state', 'state']}}).success);
  let create = false, admitted = true;
  const provider = createFeedbackServiceProvider({server: {id: 'test', name: 'Test'}, inspection: f.admission.client.discovery.inspection,
    spaces: [{id: 'space', name: 'Feedback', feedback: {}, directory: 'annotations'}]});
  try {
    const client = provider.client(async () => ({id: 'reader', spaceIds: admitted ? ['space'] : [], capabilities: {create, reply: false, setStatus: false}}));
    assert.equal((await client.discover({})).inspection.feedbackExport, undefined);
    create = true;
    assert.deepEqual((await client.discover({})).inspection.feedbackExport, f.policy);
    admitted = false;
    assert.equal((await client.discover({})).inspection.feedbackExport, undefined);
  } finally {await provider.dispose();}
});

test('ordinary Native attachment survives Feedback submit and original resource readback without a listener', async () => {
  const data = await mkdtemp(join(tmpdir(), 'native-material-feedback-'));
  const feedback = await createFeedback({cwd: data, workspaceRoot: data, configFile: false, storage: {kind: 'files'}});
  const f = fixture(), {reader} = await f.open();
  const provider = createFeedbackServiceProvider({server: {id: 'server', name: 'Native temporary test'},
    spaces: [{id: 'space', name: 'Test', feedback, directory: 'annotations'}]});
  try {
    await reader.commands.refreshComponents(); await reader.commands.selectComponent('sample');
    await reader.commands.refreshComponentState();
    await prepareNativeFeedbackDraft({...f, spaceId: 'space', reader, fields: ['identity', 'state', 'source'], isSelected: () => true});
    const client = provider.client(async () => ({id: 'tester', capabilities: {create: true, reply: true, setStatus: true}}));
    const draft = feedbackSubmissions.get(JSON.stringify([f.admission.namespace, 'space', '']));
    const submitted = await client.submitFeedback(submissionInput(draft, 'space', 'native-material-test'));
    assert.equal(submitted.state, 'returned');
    assert(submitted.result.ok);
    assert.equal(submitted.result.value.state, 'complete');
    await reader.commands.selectComponent(null);
    const annotation = submitted.result.value.steps.find(step => step.kind === 'annotation' && step.effect === 'saved');
    const resource = submitted.result.value.steps.find(step => step.kind === 'resource' && step.effect === 'saved');
    const original = await client.readAttachment({spaceId: 'space', feedbackId: annotation.address, resourceId: resource.address});
    const material = JSON.parse(Buffer.from(original.bytesBase64, 'base64').toString('utf8'));
    assert.equal(material.origin.componentId, 'sample');
    assert.equal(material.source.file, 'runtime.tsx');
    assert.equal(material.state.hooks[0].value, 'original');
    assert.deepEqual(draft.conversations[0].comments[0].contextRefs, []);
  } finally {
    reader.dispose(); await provider.dispose(); await feedback.close(); await rm(data, {recursive: true, force: true});
  }
});


test('authenticated Native needs an admitted scope, one explicit project mapping and its own credential', () => {
  const f = fixture();
  const inspection = {mode: 'authenticated', profile: 'durable-v1', clientPath: '/client', spaceBindings: []};
  f.admission.client.discovery.inspection = inspection;
  f.admission.endpoint = 'http://127.0.0.1/';
  assert.throws(() => createServiceInspectionPeer(f.admission, 'space', ''), /唯一/);
  inspection.spaceBindings = [{spaceId: 'space', projectId: 'project'}, {spaceId: 'space', projectId: 'other'}];
  assert.throws(() => createServiceInspectionPeer(f.admission, 'space', 'separate'), /唯一/);
  inspection.spaceBindings = [{spaceId: 'space', projectId: 'project'}];
  assert.throws(() => createServiceInspectionPeer(f.admission, 'space', ''), /独立/);
  assert.throws(() => createServiceInspectionPeer(f.admission, 'another-space', 'separate'), /未准入/);
});

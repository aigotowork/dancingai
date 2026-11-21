import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile, execFileSync, spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {createServer, request as httpsRequest} from 'node:https';
import {WebSocket} from 'ws';
import {createFeedback} from '@dancingai/feedback/node';
import {createContextService} from '@dancingai/inspection-contracts/context';
import {createAuthenticatedInspectionBinding, createLocalInspectionBinding, createLocalRepositories} from '@dancingai/api/inspection/node';
import {createFeedbackServiceBinding, createAuthenticatedFeedbackBindings} from '@dancingai/api/feedback/node';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {openApiClient} from '@dancingai/api/sdk/node';
import {apiContract} from '@dancingai/api/contract';
import {describeContract} from '@dancingai/service-contract';
import {RPC_METHODS, PROTOCOL_VERSION, DEFAULT_OPERATION_QUERY_LIMIT} from '@dancingai/inspection-contracts/protocol';

const componentId = 'component:counter', operationId = 'operation:set-count';
const capture = {
  snapshot: {kind: 'component', basis: 'runtime', page: {url: 'https://example.test', title: 'Counter'},
    capturedAt: '2026-10-30T12:00:00.000Z', component: {id: componentId, displayName: 'Counter', source: {file: 'Counter.tsx', line: 1}},
    scope: {sessionId: 'original'}, state: {count: 3}, gaps: []},
  structure: {basis: 'runtime', capturedAt: '2026-10-30T12:00:00.000Z', nodes: [{id: componentId, label: 'Counter'}], gaps: []},
  visual: [{basis: 'runtime', capturedAt: '2026-10-30T12:00:00.000Z', mediaType: 'image/png', base64: Buffer.from([0, 255, 1]).toString('base64')}],
};
const createInput = {spaceId: 'one', requestId: 'create', body: 'Review [#1]', contextRefs: []};
const proof = Buffer.from('original evidence');
async function attachmentRefs(origin) {
  const client = await openFeedbackClient({origin});
  const upload = await client.uploadAttachment({spaceId: 'one', requestId: 'proof-upload', name: 'proof.txt', mediaType: 'text/plain', bytes: proof});
  assert.equal(upload.state, 'saved', JSON.stringify(upload));
  return [{resourceId: upload.attachment.resourceId}];
}
const cliPath = process.env.HARNESS_REMOTE_CLI ?? new URL('../../../hosts/cli/src/remote/cli.mjs', import.meta.url).pathname;

async function rpc(socket, method, params) {
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {socket.off('message', receive); reject(new Error('RPC fixture timeout'));}, 3000);
    function receive(data) {const value = JSON.parse(String(data)); if (value.id !== id) return; clearTimeout(timer); socket.off('message', receive); value.ok ? resolve(value.result) : reject(new Error(JSON.stringify(value.error)));}
    socket.on('message', receive); socket.send(JSON.stringify({id, type: 'request', method, params}));
  });
}

// An explicitly synthetic runtime exercises the real public Server relay and Protocol transport.
function attachSyntheticRuntime(socket) {
  let count = 3, invocations = 0, loseNext = false, mismatchNext = false;
  const traces = [];
  const component = {id: componentId, useSiteId: 'dus_' + 'a'.repeat(32), displayName: 'Counter', childCount: 0, flags: {hasState: true, hasOperations: true}, lastSeenAt: 1};
  socket.on('message', data => {
    const request = JSON.parse(String(data)); if (request.type !== 'request') return;
    let result;
    const params = request.params ?? {};
    if (request.method === RPC_METHODS.getRuntimeInfo) result = {protocolVersion: PROTOCOL_VERSION, appName: 'Synthetic counter', componentCount: 1, capabilities: [RPC_METHODS.getComponentState, RPC_METHODS.getComponentOperations, RPC_METHODS.invokeComponentOperation]};
    else if (request.method === RPC_METHODS.getPageSnapshot) result = {components: [component], capturedAt: 1, truncated: false};
    else if (request.method === RPC_METHODS.searchComponents) result = {components: [component], truncated: false};
    else if (request.method === RPC_METHODS.getComponentState) {
      const id = mismatchNext ? 'component:other' : params.componentId; mismatchNext = false;
      result = {status: 'found', componentId: id, snapshot: {componentId: id, hooks: [{index: 0, kind: 'useState', value: count}], capturedAt: 1}, cacheStatus: 'miss', adapterErrors: []};
    } else if (request.method === RPC_METHODS.getComponentOperations) result = {status: 'found', componentId, revision: 'revision:1', operations: [{id: operationId, componentId, name: 'setCount', source: 'adapter', safety: 'local-state'}], cacheStatus: 'miss', providerErrors: [], truncated: false};
    else if (request.method === RPC_METHODS.getRecentOperationTraces) result = {status: traces.length ? 'found' : 'empty', ...(params.componentId ? {componentId: params.componentId} : {}), limit: params.limit ?? DEFAULT_OPERATION_QUERY_LIMIT, traces, truncated: false};
    else if (request.method === RPC_METHODS.invokeComponentOperation) {
      count = params.args[0]; invocations++;
      if (loseNext) {socket.close(); return;}
      const policy = {outcome: 'allowed', safety: 'local-state', reason: 'allowed-by-default', confirmed: params.confirmed};
      const evidence = {state: {status: 'missing', reason: 'collector-not-registered'}, visual: {status: 'missing', references: []}, errors: [], capturedAt: 1};
      const trace = {traceId: 'trace:' + invocations, componentId, operationId, operationName: 'setCount', providerId: 'synthetic', discoveryRevision: params.discoveryRevision,
        initiator: params.initiator ?? 'ai', args: params.args, policy, terminal: {status: 'succeeded', value: count}, before: evidence, after: evidence, startedAt: 1, completedAt: 1, durationMs: 0};
      traces.push(trace); result = {status: 'succeeded', invocationId: trace.traceId, traceId: trace.traceId, policy, trace, value: count};
    } else return;
    socket.send(JSON.stringify({id: request.id, type: 'response', ok: true, result}));
  });
  return {loseNext() {loseNext = true;}, mismatchNext() {mismatchNext = true;}, get invocations() {return invocations;}};
}

async function localFixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'remote-local-')); await mkdir(join(root, 'contexts'));
  const feedback = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false});
  const inspection = createLocalInspectionBinding({projectId: 'test-project', storageMode: 'persistent', storageDir: join(root, 'inspection'), requestTimeoutMs: 200});
  const feedbackService = createFeedbackServiceBinding({server: {id: 'remote-test', name: 'Remote test'}, actor: async () => ({id: 'test-actor'}),
    inspection: {mode: 'local', clientPath: '/client', contextPath: '/api/v1/context'}, spaces: [{id: 'one', name: 'One', feedback, directory: '.'}]});
  const host = await createLocalFeedbackApplication({roots: [{directory: root}], feedbackService, inspection, context: {rootDirectory: root, directory: 'contexts'}});
  let runtime;
  t.after(async () => {runtime?.terminate(); await host.close(); await host.whenClosed(); await feedback.close(); await rm(root, {recursive: true, force: true});});
  const origin = await host.start();
  const context = createContextService({resources: feedback, directory: 'contexts'});
  const retained = await context.importCapture({capture}); context.stopAdmission(); await context.whenDrained();
  assert.equal(retained.state, 'saved');
  runtime = new WebSocket(origin.replace('http:', 'ws:') + '/runtime'); await once(runtime, 'open');
  const session = await rpc(runtime, RPC_METHODS.runtimeRegister, {role: 'runtime', protocolVersion: PROTOCOL_VERSION, appName: 'Synthetic counter'});
  return {origin, root, session, retained: retained.reference, runtime: attachSyntheticRuntime(runtime)};
}

test('remote SDK uses real file Feedback, resources, all retained Context lanes and live RPC relay', async t => {
  const f = await localFixture(t), connection = await openApiClient({mode: 'remote', origin: f.origin});
  const {client} = connection; t.after(() => connection.close());
  assert.equal((await client.portable.feedback.discover({})).server.id, 'remote-test');
  const original = {...createInput, contextRefs: [{markerId: 1, reference: f.retained}], attachmentRefs: await attachmentRefs(f.origin)};
  const saved = await client.portable.feedback.createFeedback(original); assert.equal(saved.state, 'saved');
  assert.equal((await client.portable.feedback.listFeedback({spaceId: 'one'})).items.length, 1);
  const record = await client.portable.feedback.readFeedback({spaceId: 'one', feedbackId: saved.feedbackId});
  assert.equal(record.record.record.content.trim(), original.body);
  const resource = await client.portable.feedback.readAttachment({spaceId: 'one', feedbackId: saved.feedbackId, resourceId: record.attachments.items[0].resourceId});
  assert.equal(Buffer.from(resource.bytesBase64, 'base64').toString(), 'original evidence');
  assert.equal((await client.portable.feedback.reply({spaceId: 'one', feedbackId: saved.feedbackId, requestId: 'reply', body: 'A reply'})).state, 'saved');
  assert.equal((await client.portable.feedback.readFeedback({spaceId: 'one', feedbackId: saved.feedbackId})).discussion.responses.items.length, 1);
  assert.equal((await client.portable.feedback.setStatus({spaceId: 'one', feedbackId: saved.feedbackId, requestId: 'status', status: 'resolved'})).state, 'saved');
  assert.equal((await client.portable.feedback.lookupRequest({spaceId: 'one', requestId: 'create'})).result.feedbackId, saved.feedbackId);
  assert.equal((await client.portable.feedback.listContexts({spaceId: 'one'})).items.length, 1);
  for (const lane of ['summary', 'snapshot', 'structure', 'source', 'state', 'visual']) {
    assert.equal((await client.portable.feedback.readContext({spaceId: 'one', resourceAddress: f.retained.resourceAddress, lane})).state, 'available');
    assert.equal((await client.portable.context.read({resourceAddress: f.retained.resourceAddress, lane})).state, 'available');
  }
  assert.equal((await client.portable.context.readImage({resourceAddress: f.retained.resourceAddress, index: 0})).bytesBase64, capture.visual[0].base64);
  assert.equal((await client.portable.runtime.listSessions({}))[0].id, f.session.id);
  assert.equal((await client.inspection[RPC_METHODS.getRuntimeInfo]({sessionId: f.session.id})).componentCount, 1);
  assert.equal((await client.inspection[RPC_METHODS.getPageSnapshot]({sessionId: f.session.id, params: {}})).components[0].id, componentId);
  assert.equal((await client.inspection[RPC_METHODS.searchComponents]({sessionId: f.session.id, params: {hasState: true}})).components[0].id, componentId);
  const found = await client.inspection[RPC_METHODS.getComponentOperations]({sessionId: f.session.id, params: {componentId}});
  assert.equal(found.operations[0].id, operationId);
  const invocation = {componentId, operationId, discoveryRevision: found.revision, args: [9], confirmed: false};
  assert.equal((await client.inspection[RPC_METHODS.invokeComponentOperation]({sessionId: f.session.id, params: invocation})).status, 'succeeded');
  assert.equal((await client.inspection[RPC_METHODS.getComponentState]({sessionId: f.session.id, params: {componentId}})).snapshot.hooks[0].value, 9);
  assert.equal((await client.inspection[RPC_METHODS.getRecentOperationTraces]({sessionId: f.session.id, params: {}})).traces.length, 1);
  assert.equal(f.runtime.invocations, 1);
});

test('SDK rejects invalid input before transport, retains unknown outcomes, and never replays mutations', async t => {
  const f = await localFixture(t); let calls = 0, creates = 0;
  const connection = await openApiClient({mode: 'remote', origin: f.origin, fetch: async request => {
    calls++; const response = await fetch(request);
    if (new URL(request.url).pathname.endsWith('/create')) {creates++; throw new Error('Synthetic response loss after saved write');}
    return response;
  }}); const {client} = connection; t.after(() => connection.close());
  await client.portable.feedback.discover({});
  const before = calls;
  await assert.rejects(client.portable.feedback.createFeedback({...createInput, body: ''}));
  await assert.rejects(client.portable.feedback.listFeedback({spaceId: 'one', filter: {limit: -1}}));
  await assert.rejects(client.portable.feedback.readFeedback({spaceId: 'unadmitted', feedbackId: 'x'}));
  await assert.rejects(client.portable.context.importCapture({capture, extra: true}));
  await assert.rejects(client.inspection[RPC_METHODS.invokeComponentOperation]({sessionId: f.session.id, params: {componentId, operationId, args: []}}));
  assert.equal(calls, before);
  const unknown = await client.portable.feedback.createFeedback(createInput);
  assert.deepEqual(unknown, {state: 'unknown', originalRequest: createInput}); assert.equal(creates, 1);
  assert.equal((await client.portable.feedback.lookupRequest({spaceId: 'one', requestId: 'create'})).result.state, 'saved');
  f.runtime.mismatchNext(); await assert.rejects(client.inspection[RPC_METHODS.getComponentState]({sessionId: f.session.id, params: {componentId}}), {code: 'INVALID_MESSAGE'});
  f.runtime.loseNext();
  const invocation = {componentId, operationId, discoveryRevision: 'revision:1', args: [8], confirmed: false};
  await assert.rejects(client.inspection[RPC_METHODS.invokeComponentOperation]({sessionId: f.session.id, params: invocation}), error => {
    assert.equal(error.code, 'OUTCOME_UNKNOWN');
    assert.deepEqual(error.data.originalRequest, {method: RPC_METHODS.invokeComponentOperation, sessionId: f.session.id, params: invocation});
    return true;
  });
  assert.equal(f.runtime.invocations, 1);
  await connection.close(); await assert.rejects(client.portable.runtime.listSessions({}), /closed/);
});

test('CLI supports JSON stdin/file, Feedback resources and Runtime; local Context refusal retains original intent', async t => {
  const f = await localFixture(t);
  const run = async (args, input = {}) => {
    const child = spawn(process.execPath, [cliPath, '--origin', f.origin, '--input', '-', ...args], {env: {...process.env, DANCINGAI_TOKEN: '', DANCINGAI_NATIVE_TOKEN: ''}});
    let stdout = '', stderr = ''; child.stdout.on('data', chunk => {stdout += chunk;}); child.stderr.on('data', chunk => {stderr += chunk;}); child.stdin.end(JSON.stringify(input));
    const [code] = await once(child, 'close'); return {code, stdout, stderr};
  };
  assert.equal(JSON.parse((await run(['discover'])).stdout).server.id, 'remote-test');
  const saved = JSON.parse((await run(['feedback', 'create'], {...createInput, attachmentRefs: await attachmentRefs(f.origin)})).stdout); assert.equal(saved.state, 'saved');
  const read = JSON.parse((await run(['feedback', 'read', saved.feedbackId])).stdout); assert.equal(read.attachments.items.length, 1);
  const resource = JSON.parse((await run(['feedback', 'attachment', saved.feedbackId], {resourceId: read.attachments.items[0].resourceId})).stdout); assert.equal(resource.bytesBase64, proof.toString('base64'));
  assert.equal(JSON.parse((await run(['runtime', 'state', f.session.id, componentId])).stdout).status, 'found');
  assert.equal(JSON.parse((await run(['runtime', 'operations', f.session.id, componentId])).stdout).status, 'found');
  assert.equal(JSON.parse((await run(['context', 'read', f.retained.resourceAddress], {lane: 'state'})).stdout).state, 'available');
  const refused = await run(['context', 'import'], {capture}); assert.equal(refused.code, 1);
  assert.deepEqual(JSON.parse(refused.stderr).originalRequest, {capture}); assert.equal(JSON.parse(refused.stderr).state, 'unknown');
  assert.equal((await run(['feedback', 'status', saved.feedbackId], {requestId: 'status', status: 'resolved'})).code, 0);
  const inputFile = join(f.root, 'cli-input.json'); await writeFile(inputFile, JSON.stringify({filter: {status: 'resolved'}}));
  const fromFile = await promisify(execFile)(process.execPath, [cliPath, '--origin', f.origin, '--input', '@' + inputFile, 'feedback', 'list']);
  assert.equal(JSON.parse(fromFile.stdout).items.length, 1);
});

test('authenticated SDK and native CLI use distinct HTTP/native credentials and approved Origin over fresh TLS/WSS', async t => {
  const root = await mkdtemp(join(tmpdir(), 'remote-auth-')); await mkdir(join(root, 'contexts'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(root, 'key.pem'), '-out', join(root, 'cert.pem'), '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], {stdio: 'ignore'});
  const key = await readFile(join(root, 'key.pem')), cert = await readFile(join(root, 'cert.pem'));
  const operatorSecret = 'fresh-test-only-operator-secret-for-isolated-native-authority';
  const inspection = createAuthenticatedInspectionBinding({mode: 'authenticated-local', profile: 'durable-v1', foundation: {repositories: createLocalRepositories({directory: join(root, 'authority')}), operatorSecret}, limits: {requestTimeoutMs: 1000}});
  await inspection.open();
  const clientOrigin = 'https://approved-client.example';
  const operator = inspection.service.authenticateOperator(operatorSecret);
  const project = await inspection.service.projects.create(operator, {mutationId: 'project', name: 'Remote test', allowedOrigins: [clientOrigin]});
  const scope = await inspection.service.forProject(operator, project.projectId);
  const credential = await inspection.service.auth.createCredential(scope, {issuanceId: 'client', principalId: 'cli', preset: 'editor'});
  const feedback = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false});
  let bindings;
  const server = createServer({key, cert}, async (request, response) => {
    try {
      if (await bindings.feedbackService.handle(request, response) || await bindings.context.handle(request, response)) return;
      if (inspection.handleRequest(request, response)) return;
      response.writeHead(404).end();
    } catch {response.writeHead(500).end();}
  });
  server.on('upgrade', (request, socket, head) => {if (!inspection.handleUpgrade(request, socket, head)) socket.destroy();});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const origin = 'https://127.0.0.1:' + server.address().port;
  bindings = createAuthenticatedFeedbackBindings({inspection, publicOrigin: origin, projectId: project.projectId, server: {id: 'central-test', name: 'Central'},
    space: {id: 'one', name: 'One', feedback, directory: '.'}, allowedOrigins: [clientOrigin], serviceAccess: {mode: 'token', actor: {id: 'service'}, authorize: async request => request.headers.authorization === 'Bearer service-only'}});
  t.after(async () => {bindings.feedbackService.stopAdmission(); bindings.context.stopAdmission(); await Promise.all([bindings.feedbackService.dispose(), bindings.context.dispose()]); await inspection.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await feedback.close(); await rm(root, {recursive: true, force: true});});
  const tlsFetch = async request => new Promise(async (resolve, reject) => {
    const outgoing = httpsRequest(request.url, {method: request.method, headers: Object.fromEntries(request.headers), ca: cert, signal: request.signal}, answer => {
      const chunks = []; answer.on('data', chunk => chunks.push(chunk)); answer.on('end', () => resolve(new Response(Buffer.concat(chunks), {status: answer.statusCode, headers: answer.headers})));
    }); outgoing.on('error', reject); outgoing.end(request.body ? Buffer.from(await request.arrayBuffer()) : undefined);
  });
  const httpOnly = await openApiClient({mode: 'remote', origin, token: 'service-only', fetch: tlsFetch}); t.after(() => httpOnly.close());
  await assert.rejects(httpOnly.client.portable.runtime.listSessions({}), /credential is required separately/);
  const connection = await openApiClient({mode: 'remote', origin, token: 'service-only', nativeCredential: credential.token, clientOrigin, fetch: tlsFetch,
    webSocketFactory: address => new WebSocket(address, {origin: clientOrigin, ca: cert})}); const {client} = connection; t.after(() => connection.close());
  assert.deepEqual(await client.portable.runtime.listSessions({}), []);
  const admitted = await client.inspection[RPC_METHODS.listAuthenticatedSessions]({params: {}});
  assert.deepEqual(admitted, {sessions: []});
  const review = await inspection.service.reviews.create(scope, {mutationId: 'review', label: 'Synthetic runtime'});
  const ticketResponse = await tlsFetch(new Request(origin + '/api/v1/connection-tickets', {
    method: 'POST', headers: {'content-type': 'application/json', authorization: 'Bearer ' + credential.token, origin: clientOrigin},
    body: JSON.stringify({id: 'runtime-ticket', type: 'request', method: RPC_METHODS.issueConnectionTicket,
      params: {role: 'runtime', profile: 'durable-v1', projectId: project.projectId, origin: clientOrigin, reviewSessionId: review.id}}),
  }));
  const runtimeTicket = (await ticketResponse.json()).result;
  const runtime = new WebSocket(origin.replace('https:', 'wss:') + '/runtime', {origin: clientOrigin, ca: cert});
  t.after(() => runtime.terminate()); await once(runtime, 'open');
  await rpc(runtime, RPC_METHODS.authenticate, {protocolVersion: PROTOCOL_VERSION, profile: 'durable-v1', role: 'runtime', ticket: runtimeTicket.ticket});
  const runtimeSession = await rpc(runtime, RPC_METHODS.registerAuthenticatedRuntime, {protocolVersion: PROTOCOL_VERSION, role: 'runtime', appName: 'Synthetic authenticated counter'});
  const synthetic = attachSyntheticRuntime(runtime);
  const sessions = await client.portable.runtime.listSessions({}); assert.equal(sessions.length, 1);
  assert.equal(sessions[0].id, runtimeSession.session.id);
  const originalSessions = await client.inspection[RPC_METHODS.listAuthenticatedSessions]({params: {}});
  assert.equal(originalSessions.sessions[0].binding.projectId, project.projectId);
  assert.equal((await client.inspection[RPC_METHODS.getComponentState]({sessionId: sessions[0].id, params: {componentId}})).snapshot.hooks[0].value, 3);
  await assert.rejects(client.inspection[RPC_METHODS.invokeComponentOperation]({sessionId: sessions[0].id, params: {componentId, operationId, discoveryRevision: 'revision:1', args: [12], confirmed: false}}), {code: 'AUTHORIZATION_DENIED'});
  assert.equal(synthetic.invocations, 0);
  const operationCredential = await inspection.service.auth.createCredential(scope, {issuanceId: 'operator-client', principalId: 'cli-operator', preset: 'admin'});
  const portable = await openFeedbackClient({origin, headers: {authorization: 'Bearer service-only'}, fetch: tlsFetch});
  const imageBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const upload = await portable.uploadAttachment({spaceId: portable.discovery.spaces[0].id, requestId: 'remote-context-image', name: 'capture.png',
    mediaType: 'image/png', purpose: 'context-image', bytes: imageBytes});
  assert.equal(upload.state, 'saved', JSON.stringify(upload));
  const {visual: [{base64: _inline, ...visual}], ...withoutImages} = capture;
  const referenced = {snapshot: withoutImages.snapshot, structure: withoutImages.structure, visual: [{...visual, resourceId: upload.attachment.resourceId}]};
  const imported = await client.portable.context.importCapture({capture: referenced}); assert.equal(imported.result.state, 'saved');
  assert.equal((await client.portable.context.read({resourceAddress: imported.result.reference.resourceAddress, lane: 'state'})).value.count, 3);
  const env = {...process.env, NODE_EXTRA_CA_CERTS: join(root, 'cert.pem'), DANCINGAI_TOKEN: 'service-only', DANCINGAI_NATIVE_TOKEN: operationCredential.token, DANCINGAI_CLIENT_ORIGIN: clientOrigin};
  const command = async (args, input) => JSON.parse((await promisify(execFile)(process.execPath, [cliPath, '--origin', origin, ...(input ? ['--input', JSON.stringify(input)] : []), ...args], {env})).stdout);
  assert.equal((await command(['runtime', 'sessions']))[0].id, sessions[0].id);
  assert.equal((await command(['runtime', 'invoke', sessions[0].id, componentId], {operationId, discoveryRevision: 'revision:1', args: [12], confirmed: false})).status, 'succeeded');
  assert.equal((await client.inspection[RPC_METHODS.getComponentState]({sessionId: sessions[0].id, params: {componentId}})).snapshot.hooks[0].value, 12);
  assert.equal((await command(['context', 'import'], {capture: referenced})).result.state, 'saved');
  assert.equal((await command(['context', 'image', imported.result.reference.resourceAddress, '0'])).bytesBase64, imageBytes.toString('base64'));
});

test('remote catalog derives native and portable operations from the executable aggregate contract', () => {
  const operations = describeContract(apiContract).operations;
  for (const name of ['observeDecision', 'readHandling', 'compareDecision', 'reportHandling', 'decideHandling']) {
    assert.ok(operations.some(operation => operation.id === 'portable.feedback.' + name));
  }
  assert.ok(operations.some(operation => operation.id === 'feedback.records.create'));
  assert.ok(operations.some(operation => operation.path[0] === 'inspection' && operation.path[1] === RPC_METHODS.getComponentState));
});

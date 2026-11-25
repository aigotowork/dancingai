/** Run against a prepared candidate and disposable Compose resources on the local Docker Engine. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {access, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {request as requestHttp} from 'node:http';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {RPC_METHODS} from '@dancingai/inspection-contracts/protocol';

import {assertStagedFeedback} from '../../workbench/test/service-feedback/staged-host.mjs';

const [candidatePath, nodeImage] = process.argv.slice(2);
if (!candidatePath || process.argv.length > 4) throw Error('Usage: node deploy/docker/verify.mjs CANDIDATE [NODE_IMAGE]');
const candidate = resolve(candidatePath);
await access(join(candidate, 'production-lock-provenance.json'));
const temporary = await mkdtemp(join(tmpdir(), 'central-docker-private-'));
const project = 'central-check-' + randomBytes(6).toString('hex');
const token = randomBytes(32).toString('hex');
const image = project + ':local';
const privateDir = join(temporary, 'private');
const override = join(temporary, 'compose.json');
const env = {...process.env, BIND_ADDRESS: '127.0.0.1', SERVER_IMAGE: image};
const mount = (privateMount, dataMount, password) => writeFile(override, JSON.stringify({services: {server: {
  volumes: [privateMount + ':/private', ...(dataMount ? [dataMount + ':/data'] : [])],
  ...(password ? {environment: {DANCINGAI_ADMIN_PASSWORD: password}} : {}),
}}}));
const docker = (args, capture = false) => execFileSync('docker', args, {cwd: candidate, env, encoding: 'utf8',
  stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit', timeout: 900000});
const compose = (args, capture) => docker(['compose', '-p', project, '-f', 'compose.yaml', '-f', override, ...args], capture);
const admin = (...args) => compose(['run', '--rm', '--no-deps', 'server', ...args]);
const preflight = () => JSON.parse(compose(['run', '--rm', '--no-deps', 'server', 'inspect-account-migration', '--closed-copy'], true));
const readJson = async name => JSON.parse(await readFile(join(privateDir, name), 'utf8'));
const writeJson = (name, value) => writeFile(join(privateDir, name), JSON.stringify(value), {mode: 0o600});
const start = () => compose(['up', '--no-build', '--force-recreate', '-d', '--wait', '--wait-timeout', '90', 'server']);
function stop() {
  const container = compose(['ps', '-q', 'server'], true).trim();
  assert.ok(container);
  compose(['stop', 'server']);
  assert.equal(docker(['inspect', '--format', '{{.State.ExitCode}}', container], true).trim(), '0');
  const logs = docker(['logs', container], true);
  assert.match(logs, /"event":"central.signal","reason":"SIGTERM"/);
  assert.match(logs, /"event":"host.closed"/);
}
function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const {port} = server.address();
      server.close(error => error ? reject(error) : resolve(port));
    });
  });
}
async function containsBytes(directory, expected) {
  for (const name of await readdir(directory)) {
    if (/^[a-f0-9]{64}$/.test(name) && (await readFile(join(directory, name))).equals(expected)) return true;
  }
  return false;
}

let built = false;
try {
  await mkdir(privateDir, {mode: 0o700});
  // Let the stock image use its declared Node user. This override only changes the test's bind mount.
  await mount(privateDir);
  env.PORT = '8822';
  compose(['build', ...(nodeImage ? ['--build-arg', 'NODE_IMAGE=' + nodeImage] : []), 'server']);
  built = true;
  docker(['run', '--rm', '--read-only', '--tmpfs', '/tmp:mode=1777', image, 'smoke']);

  env.PORT = String(await freePort());
  // Exercise the expected upstream HTTPS Host/Origin over Docker's local HTTP port without external TLS or DNS.
  const host = project + '.example.test';
  const origin = 'https://' + host;
  await writeJson('fixture.json', {id: 'fixture', name: 'Fixture', reviewLabel: 'Review', serverOrigin: origin,
    developers: [{id: 'editor', principalId: 'docker-verifier', origin}]});
  admin('init'); admin('migrate'); admin('bootstrap', '/private/fixture.json');
  const {projectId, clientCredential} = await readJson('fixture-editor.json');
  const base = '/central/';
  const mounted = base + 'projects/' + projectId + '/';
  const submitToken = randomBytes(32).toString('hex'), publishToken = randomBytes(32).toString('hex');
  const fixtureSecrets = {SUBMIT_SECRET: submitToken, MANAGE_SECRET: token, PUBLISH_SECRET: publishToken,
    OTHER_SUBMIT: randomBytes(32).toString('hex'), OTHER_MANAGE: randomBytes(32).toString('hex')};
  await writeJson('project-secrets.json', fixtureSecrets);
  const managed = {publicOrigin: origin, basePath: base, server: {id: project, name: 'Docker verification'},
    projects: [{id: projectId, name: 'Docker verification', inspection: true,
      credentials: {submit: 'SUBMIT_SECRET', manage: 'MANAGE_SECRET', publish: 'PUBLISH_SECRET'}, allowedOrigins: [origin]},
    {id: 'other', name: 'Other isolated project', status: 'disabled', credentials: {submit: 'OTHER_SUBMIT', manage: 'OTHER_MANAGE'}}]};
  await writeJson('managed.json', managed);
  admin('configure-projects', '/private/managed.json');
  const originalConfig = await readFile(join(privateDir, 'projects.json'));
  function forward(path, headers, method = 'GET', payload, includeOrigin = true) {
    return new Promise((resolve, reject) => {
      const call = requestHttp({hostname: '127.0.0.1', port: env.PORT, path,
        method, signal: AbortSignal.timeout(10000), headers: {...headers, host, ...(includeOrigin ? {origin} : {})}}, result => {
        const chunks = [];
        result.on('data', chunk => chunks.push(chunk));
        result.on('error', reject);
        result.on('end', () => resolve(new Response(Buffer.concat(chunks), {status: result.statusCode, headers: result.headers})));
      });
      call.once('error', reject);
      call.end(payload);
    });
  }
  async function request(path, body, credential = token, status = 200) {
    const response = await forward(path, {'x-feedback-server-id': project, 'content-type': 'application/json',
      ...(credential ? {authorization: 'Bearer ' + credential} : {})}, body === undefined ? 'GET' : 'POST',
      body === undefined ? undefined : JSON.stringify(body));
    assert.equal(response.status, status, path);
    return response;
  }
  const feedbackPath = mounted + 'api/v1/feedback-service/';
  const contextPath = mounted + 'api/v1/context/';
  const feedback = async (op, input) => (await request(feedbackPath + op, input)).json();
  const original = Buffer.from([0, 255, 19, 128, 10, 0, 81]);
  const read = feedbackId => feedback('feedback', {feedbackId});
  const download = (feedbackId, resourceId) => feedback('attachments', {feedbackId, resourceId});
  const nativeTicket = (credential, status) => request(mounted + 'api/v1/connection-tickets', {
    type: 'request', id: 'docker-ticket', method: RPC_METHODS.issueConnectionTicket,
    params: {role: 'client', profile: 'durable-v1', projectId, origin},
  }, credential, status);

  start();
  assert.equal((await (await request(base + 'health')).json()).ok, true);
  assert.match(await (await request(base + 'ui/')).text(), /inspection-service-bootstrap/);
  await request(feedbackPath + 'discovery', {}, null, 401);
  await request(feedbackPath + 'discovery', {}, clientCredential, 401);
  const discovery = await feedback('discovery', {});
  assert.equal(discovery.actor.id, 'service:' + projectId + ':manage');
  assert.equal(discovery.project.id, projectId);
  assert.deepEqual(discovery.access, {mode: 'token'});
  assert.equal(discovery.inspection.mode, 'authenticated');

  const client = await openFeedbackClient({endpoint: origin + mounted, serverId: project, headers: {authorization: 'Bearer ' + token},
    async fetch(input) {
      const url = new URL(input.url);
      assert.equal(url.origin, origin);
      return forward(url.pathname + url.search, Object.fromEntries(input.headers), input.method,
        input.body ? Buffer.from(await input.arrayBuffer()) : undefined);
    },
  });
  const upload = (requestId, name, mediaType, bytes, purpose) => client.uploadAttachment({spaceId: projectId, requestId, name, mediaType, bytes, purpose});
  const attachment = await upload('file-upload', 'original.bin', 'application/octet-stream', original);
  assert.equal(attachment.state, 'saved');
  const input = {requestId: 'file-original', body: 'Feedback with a retained image', contextRefs: [],
    attachmentRefs: [{resourceId: attachment.attachment.resourceId}]};
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const uploadedImage = await upload('image-upload', 'context.png', 'image/png', png, 'context-image');
  assert.equal(uploadedImage.state, 'saved');
  const sourceBuild = {projectId, buildId: 'docker-original-build'};
  const script = {url: origin + '/assets/private-basis.js', sha256: '1'.repeat(64),
    map: {version: 3, sources: ['src/app.tsx'], names: [], mappings: 'AAIE'}};
  const publication = {...sourceBuild, scripts: [script]};
  const publish = (credential, body = publication) => forward(mounted + 'api/v1/source-builds',
    {'content-type': 'application/json', authorization: 'Bearer ' + credential}, 'POST', JSON.stringify(body), false);
  assert.equal((await publish(submitToken)).status, 401);
  const published = await publish(publishToken);
  assert.equal(published.status, 200);
  assert.equal((await published.json()).state, 'published');
  const catalogue = await client.readSourceBuilds({buildId: sourceBuild.buildId});
  assert.equal(catalogue.items.length, 1);
  const capturedAt = '2026-10-30T12:00:00.000Z';
  const snapshot = {kind: 'component', basis: 'runtime', page: {url: 'https://subject.example', title: 'Subject'}, capturedAt,
    component: {id: 'save', displayName: 'Save'}, scope: {sessionId: 'test-runtime'}, gaps: []};
  const context = await (await request(contextPath + 'import', {capture: {snapshot, visual: [{role: 'page', basis: 'runtime',
    capturedAt, mediaType: 'image/png', resourceId: uploadedImage.attachment.resourceId}]}})).json();
  assert.equal(context.result.state, 'saved');
  input.contextRefs = [{markerId: 1, reference: {...context.result.reference, projectId}}];
  const contextImage = contextPath + 'image?index=0&resourceAddress=' + encodeURIComponent(context.result.reference.resourceAddress);
  const saved = await feedback('create', input);
  assert.equal(saved.state, 'saved');
  const sourceRequestId = 'docker-original-source-note';
  const mapped = await client.submitFeedback({spaceId: projectId, requestId: sourceRequestId, conversations: [{comments: [{
    body: 'A source coordinate [#1]', contextRefs: input.contextRefs, sourceBuild,
    sourceCapture: {positions: [{markerId: 1, evidence: {kind: 'generated', script: script.url, line: 1, column: 0, build: sourceBuild}}]},
  }]}]});
  assert.equal(mapped.state, 'returned');
  assert.equal(mapped.result.value.state, 'complete');
  const mappedId = mapped.result.value.steps.find(step => step.kind === 'annotation').address;
  const reply = await feedback('reply', {feedbackId: saved.feedbackId, requestId: 'original-reply', body: 'Saved reply'});
  assert.equal(reply.state, 'saved');
  assert.equal((await feedback('status', {feedbackId: saved.feedbackId, requestId: 'original-status', status: 'resolved'})).state, 'saved');
  assert.equal((await download(saved.feedbackId, attachment.attachment.resourceId)).bytesBase64, original.toString('base64'));
  const stagedBody = 'A selected Workbench member';
  const staged = await client.submitFeedback({spaceId: projectId, requestId: 'staged-read-seed', conversations: [
    {title: 'Workbench staged read', comments: [{body: stagedBody, contextRefs: [], attachmentRefs: input.attachmentRefs}]},
  ]});
  assert.equal(staged.state, 'returned');
  assert.equal(staged.result.ok, true);
  assert.equal(staged.result.value.state, 'complete');
  const stagedId = staged.result.value.steps.find(step => step.kind === 'annotation').address;
  const conversationId = staged.result.value.steps.find(step => step.kind === 'conversation').address;
  const stagedReply = await client.reply({spaceId: projectId, feedbackId: stagedId, requestId: 'staged-read-reply', body: 'Independent discussion'});
  assert.equal(stagedReply.state, 'saved');
  await assertStagedFeedback(client, {spaceId: projectId, conversationId, feedbackId: stagedId, replyId: stagedReply.responseId,
    body: stagedBody, resourceIds: [attachment.attachment.resourceId]});
  console.log('Docker: staged Workbench reads passed');
  stop();

  async function verifyRetained() {
    const record = await read(saved.feedbackId);
    assert.equal(record.record.record.metadata.status, 'resolved');
    assert.ok(record.discussion.responses.items.some(item => item.read.record?.content === 'Saved reply'));
    assert.equal((await download(saved.feedbackId, attachment.attachment.resourceId)).bytesBase64, original.toString('base64'));
    assert.deepEqual(Buffer.from(await (await request(contextImage)).arrayBuffer()), png);
    const receipt = await feedback('request', {requestId: input.requestId});
    assert.equal(receipt.state, 'found');
    assert.equal(receipt.projectId, projectId);
    assert.deepEqual(receipt.result, saved);
    assert.deepEqual(await client.lookupAttachmentUpload({spaceId: projectId, requestId: 'file-upload'}), {state: 'found', result: attachment});
    assert.deepEqual(await client.readSourceBuilds({buildId: sourceBuild.buildId}), catalogue);
    const {positions} = await client.readFeedbackSourcePositions({feedbackId: mappedId});
    assert.deepEqual(positions[0]?.outcome.location, {file: 'src/app.tsx', line: 5, column: 2});
  }
  start();
  await verifyRetained();
  assert.deepEqual(await readFile(join(privateDir, 'projects.json')), originalConfig);
  stop();
  admin('backup', 'verified');
  const backup = join(privateDir, 'backups', 'verified');
  await access(join(backup, 'complete'));
  await access(join(backup, 'service.sqlite'));
  const feedbackCopy = join(backup, 'projects', projectId);
  await access(join(feedbackCopy, 'feedback.sqlite'));
  assert.equal(await containsBytes(join(feedbackCopy, 'bytes'), original), true);
  assert.equal(await containsBytes(join(feedbackCopy, 'bytes'), png), true);

  const password = randomBytes(24).toString('hex');
  await mount(privateDir, undefined, password);
  const planned = preflight();
  assert.equal(planned.mode, 'manifest');
  assert.equal(planned.readyToImport, true);
  assert.ok(planned.projects.some(p => p.id === projectId && p.storageId === projectId && p.inspection && p.publish));
  assert.ok(planned.projects.some(p => p.id === 'other' && p.status === 'disabled'));
  assert.ok(!Object.values(fixtureSecrets).some(secret => JSON.stringify(planned).includes(secret)));
  const account = (path, {cookie, body, method = body === undefined ? 'GET' : 'POST'} = {}) =>
    forward(base + 'account/' + path, {...(cookie ? {cookie} : {}), 'content-type': 'application/json'}, method, body === undefined ? undefined : JSON.stringify(body));
  async function login() {
    const response = await account('login', {body: {username: 'admin', password}});
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }
  start();
  let cookie = await login();
  assert.deepEqual((await (await account('projects', {cookie})).json()).projects,
    planned.projects.map(({storageId, ...project}) => project));
  await verifyRetained();
  await nativeTicket(clientCredential, 200);
  await nativeTicket(token, 401);
  await request(feedbackPath + 'discovery', {}, fixtureSecrets.OTHER_MANAGE, 401);
  await request(feedbackPath + 'discovery', {}, submitToken);
  await request(feedbackPath + 'discovery', {}, publishToken, 401);
  assert.equal((await (await publish(publishToken)).json()).state, 'unchanged');
  stop();

  await mount(privateDir);
  await writeJson('projects.json', {...managed, projects: []});
  await rm(join(privateDir, 'project-secrets.json'));
  const actual = preflight();
  assert.equal(actual.mode, 'account');
  assert.deepEqual(actual.projects, planned.projects);
  assert.deepEqual(actual.issues, []);
  admin('backup', 'account');
  await access(join(privateDir, 'backups', 'account', 'accounts.sqlite'));
  start();
  cookie = await login();
  assert.match(await (await request(base + 'ui/')).text(), /"accounts":true/);
  await verifyRetained();
  await nativeTicket(clientCredential, 200);
  const path = 'projects/' + projectId;
  assert.equal((await account(path, {cookie, method: 'PATCH', body: {status: 'disabled'}})).status, 200);
  await nativeTicket(clientCredential, 404);
  await request(feedbackPath + 'discovery', {}, token, 404);
  assert.equal((await account(path, {cookie, method: 'PATCH', body: {status: 'active'}})).status, 200);
  await nativeTicket(clientCredential, 200);
  const rotated = await account(path + '/tokens/submit', {cookie, body: {}});
  assert.equal(rotated.status, 200);
  await request(feedbackPath + 'discovery', {}, submitToken, 401);
  await request(feedbackPath + 'discovery', {}, (await rotated.json()).token);
  await verifyRetained();
  stop();

  // Rehearse rollback on another copy with the exact pre-import config and bytes.
  const restoredPrivate = join(temporary, 'restored-private'), restoredData = join(temporary, 'restored-data');
  await Promise.all([mkdir(restoredPrivate, {mode: 0o700}), mkdir(restoredData, {mode: 0o700})]);
  await Promise.all([
    ...['projects', 'service.sqlite'].map(name => cp(join(backup, name), join(restoredData, name), {recursive: true})),
    cp(join(backup, 'private-assets'), join(restoredData, 'private-assets'), {recursive: true})
      .catch(error => {if (error.code !== 'ENOENT') throw error;}),
    ...['projects.json', 'operations.json'].map(name => cp(join(backup, name), join(restoredPrivate, name))),
    cp(join(privateDir, 'operator.secret'), join(restoredPrivate, 'operator.secret')),
    writeFile(join(restoredPrivate, 'project-secrets.json'), JSON.stringify(fixtureSecrets), {mode: 0o600}),
  ]);
  await mount(restoredPrivate, restoredData);
  start();
  assert.equal((await account('me')).status, 404);
  await nativeTicket(clientCredential, 200);
  await request(feedbackPath + 'discovery', {}, submitToken);
  await verifyRetained();
  stop();
  console.log('PASS: Docker preflight, account import and restart without manifest credentials, Feedback/Context/Map and request readback, project and Native isolation, rotation, and pre-import rollback on a separate copy.');
} catch (error) {
  if (built) compose(['logs', '--no-color', 'server']);
  throw error;
} finally {
  try {
    // Rollback uses a bind mount. Restore the volume-based model so Compose also removes
    // the fixture's original named volume instead of leaving it outside the active model.
    await mount(privateDir);
    compose(['down', '--volumes', '--remove-orphans']);
  }
  finally {
    try {if (built) docker(['image', 'rm', image]);}
    finally {await rm(temporary, {recursive: true, force: true});}
  }
}

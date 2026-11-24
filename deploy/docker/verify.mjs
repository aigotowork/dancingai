/** Run against a prepared candidate and disposable Compose resources on the local Docker Engine. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {access, mkdir, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {request as requestHttp} from 'node:http';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {openFeedbackClient} from '@dancingai/api/feedback';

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
const docker = (args, capture = false) => execFileSync('docker', args, {cwd: candidate, env, encoding: 'utf8',
  stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit', timeout: 900000});
const compose = (args, capture) => docker(['compose', '-p', project, '-f', 'compose.yaml', '-f', override, ...args], capture);
const admin = (...args) => compose(['run', '--rm', '--no-deps', 'server', ...args]);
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
  await writeFile(override, JSON.stringify({services: {server: {volumes: [privateDir + ':/private']}}}));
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
  await writeJson('project-secrets.json', {SUBMIT_SECRET: randomBytes(32).toString('hex'), MANAGE_SECRET: token});
  await writeJson('managed.json', {publicOrigin: origin, basePath: base, server: {id: project, name: 'Docker verification'},
    projects: [{id: projectId, name: 'Docker verification', inspection: true, credentials: {submit: 'SUBMIT_SECRET', manage: 'MANAGE_SECRET'}, allowedOrigins: [origin]}]});
  admin('configure-projects', '/private/managed.json');
  const originalConfig = await readFile(join(privateDir, 'projects.json'));
  function forward(path, headers, method = 'GET', payload) {
    return new Promise((resolve, reject) => {
      const call = requestHttp({hostname: '127.0.0.1', port: env.PORT, path,
        method, signal: AbortSignal.timeout(10000), headers: {...headers, host, origin}}, result => {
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

  start();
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
  console.log('PASS: Docker project health, Workbench, native access, project authorization, binary attachment and Context upload, reference-only writes, reply/status, upload and feedback receipts, clean restart and stopped backup.');
} catch (error) {
  if (built) compose(['logs', '--no-color', 'server']);
  throw error;
} finally {
  try {compose(['down', '--volumes', '--remove-orphans']);}
  finally {
    try {if (built) docker(['image', 'rm', image]);}
    finally {await rm(temporary, {recursive: true, force: true});}
  }
}

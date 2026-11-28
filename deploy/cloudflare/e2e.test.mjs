/** Run the public clients and bundled Workbench against Wrangler's local bindings. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawn, execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {cp, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {createContextClient, contextImageUrl} from '@dancingai/api/context';
import {locateInspectionService} from '@dancingai/api/service';
import {inspectAccountMigration, REACT_VITE_SUFFIX} from '@dancingai/api/service/fetch';
import {chromium, selectors} from 'playwright';
import {projectControls} from '../../workbench/src/product/application/project-controls.ts';
import {createHash} from 'node:crypto';
import {crc32, deflateSync} from 'node:zlib';
import {externalPage, verifyProjectOnboarding} from '../project-onboarding.mjs';
import {verifyDeployment} from './verify-deployment.mjs';
import {assertStagedFeedback} from '../../workbench/test/service-feedback/staged-host.mjs';
import {workbenchSourceIdentity, prepareWorkbenchSourceAcceptance, retainWorkbenchFeedback, verifyOriginalWorkbenchSource,
  verifyWorkbenchReactFeedback, markGeneratedWorkbenchSource, verifyGeneratedWorkbenchSource} from './workbench-source-acceptance.mjs';

const require = createRequire(import.meta.url);
const wrangler = join(dirname(require.resolve('wrangler/package.json')), 'bin/wrangler.js');
const source = new URL('./wrangler.toml', import.meta.url).pathname;
const token = 'disposable-local-feedback-test-token-123456';
const submitToken = 'disposable-local-feedback-submitter-token-123456';
const otherManageToken = 'disposable-local-other-project-manager-token-654321';
const otherSubmitToken = 'disposable-local-other-project-submitter-token-654321';
const unsupportedPublish = 'disposable-local-unsupported-publisher-token-123456';
const spaceId = 'feedback', projectPath = '/projects/' + spaceId + '/';
const cliPath = 'tools/dancingai-v5.mjs';
const allowedOrigin = 'https://page.example.test';
const headers = {authorization: 'Bearer ' + token};
const projects = {server: {id: 'dancingai-local', name: 'DancingAI Feedback'}, projects: [
  {id: spaceId, name: 'Feedback', allowedOrigins: [allowedOrigin], credentials: {submit: 'FEEDBACK_SUBMIT', manage: 'FEEDBACK_MANAGE', publish: 'FEEDBACK_PUBLISH'}},
  {id: 'other', name: 'Other', credentials: {submit: 'OTHER_SUBMIT', manage: 'OTHER_MANAGE'}},
]};
const cliEnv = {...process.env, WRANGLER_SEND_METRICS: 'false', CI: 'true'};
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC3sAAAAASUVORK5CYII=';

function screenshot(width = 512, height = 342) {
  const rows = Buffer.alloc((1 + width * 3) * height);
  let seed = 12345;
  for (let y = 0; y < height; y++) for (let x = 1; x <= width * 3; x++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    rows[y * (1 + width * 3) + x] = seed >>> 24;
  }
  const chunk = (kind, bytes) => {
    const result = Buffer.alloc(12 + bytes.length);
    result.writeUInt32BE(bytes.length);
    result.write(kind, 4, 4, 'ascii');
    bytes.copy(result, 8);
    result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4);
    return result;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width); header.writeUInt32BE(height, 4);
  header.set([8, 2], 8); // 8 bit RGB
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

test('Worker: legacy D1/R2 workflow, account upgrade, session Workbench and restart', {timeout: 600_000}, async t => {
  const sourceIdentity = workbenchSourceIdentity();
  const hostedProof = new Set();
  const directory = await mkdtemp(join(tmpdir(), 'dancingai-worker-e2e-'));
  const state = join(directory, 'state'), secrets = join(directory, '.env.test');
  const config = join(directory, 'wrangler.toml'), bundle = join(directory, 'bundle');
  let processHandle;
  t.after(async () => {await stop(); await rm(directory, {recursive: true, force: true});});
  const legacySecrets = `FEEDBACK_MANAGE=${token}\nFEEDBACK_SUBMIT=${submitToken}\nFEEDBACK_PUBLISH=${unsupportedPublish}\nOTHER_MANAGE=${otherManageToken}\nOTHER_SUBMIT=${otherSubmitToken}\n`;
  // Freeze the bundle and assets so a parallel workspace build cannot change the running test.
  if (process.env.DANCINGAI_FROZEN_WORKER) {
    await cp(process.env.DANCINGAI_FROZEN_WORKER, join(bundle, 'worker.js'), {force: false, errorOnExist: true});
  } else execFileSync(process.execPath, [wrangler, 'deploy', '--dry-run', '--autoconfig=false', '--outdir', bundle, '--config', source],
    {env: cliEnv, stdio: 'pipe', timeout: 120_000});
  await Promise.all([
    cp(join(dirname(source), 'migrations'), join(directory, 'migrations'), {recursive: true}),
    cp(process.env.DANCINGAI_WORKER_ASSETS ?? join(dirname(source), 'dist/assets'), join(directory, 'assets'), {recursive: true}),
  ]);
  await writeFile(config, (await readFile(source, 'utf8')).replace('main = "worker.ts"', 'main = "./bundle/worker.js"').replace('directory = "./dist/assets"', 'directory = "./assets"'));
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const {port} = server.address();
  await new Promise(resolve => server.close(resolve));
  const origin = `http://127.0.0.1:${port}`, endpoint = origin + projectPath;
  const candidate = sourceIdentity && {endpoint: origin + '/', projectId: spaceId, ...sourceIdentity};
  const candidateAssets = candidate && await prepareWorkbenchSourceAcceptance(candidate, join(directory, 'assets'));
  const options = {endpoint, headers};
  function migrate(stateDirectory) {
    execFileSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'FEEDBACK_DB', '--local', '--persist-to', stateDirectory, '--config', config],
      {env: cliEnv, stdio: 'pipe', timeout: 150_000});
  }
  function queryD1(sql) {
    return JSON.parse(execFileSync(process.execPath, [wrangler, 'd1', 'execute', 'FEEDBACK_DB', '--local', '--json',
      '--persist-to', state, '--config', config, '--command', sql], {env: cliEnv, encoding: 'utf8', timeout: 150_000}))[0].results;
  }
  const accountState = {
    async first(sql) {return queryD1(sql)[0];},
    async all(sql) {return queryD1(sql);},
  };
  migrate(state);
  let logs = '';
  async function start({stateDirectory = state, manifest = projects, base = '/', vars = legacySecrets, selfFeedbackProject} = {}) {
    vars += 'DANCINGAI_PROJECT_TOKEN_KEY=' + 'cb'.repeat(32) + '\n';
    logs = '';
    await writeFile(secrets, vars, {mode: 0o600});
    processHandle = spawn(process.execPath, [wrangler, 'dev', '--local', '--no-bundle', '--config', config, '--port', String(port), '--inspector-port', '0',
      '--persist-to', stateDirectory, '--env-file', secrets, '--var', `PUBLIC_ORIGIN:${origin}`, '--var', `BASE_PATH:${base}`, '--var', `PROJECTS_CONFIG:${JSON.stringify(manifest)}`,
      ...(selfFeedbackProject ? ['--var', `WORKBENCH_FEEDBACK_PROJECT_ID:${selfFeedbackProject}`] : [])],
      {env: cliEnv, stdio: ['ignore', 'pipe', 'pipe']});
    for (const stream of [processHandle.stdout, processHandle.stderr]) stream.on('data', buffer => {logs = (logs + buffer).slice(-16000); if (process.env.DANCINGAI_WORKER_DEBUG) process.stderr.write(buffer);});
    for (let i = 0; i < 300 && processHandle.exitCode === null; i++) {
      try {if ((await fetch(origin + base + 'service.json', {signal: AbortSignal.timeout(2500)})).ok) return;}
      catch {}
      await delay(250);
    }
    assert.fail('Wrangler local startup failed:\n' + logs);
  }
  async function stop() {
    const child = processHandle;
    processHandle = undefined;
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exit = once(child, 'exit');
    child.kill('SIGTERM');
    const escalation = setTimeout(() => child.kill('SIGKILL'), 5000);
    try {await exit;} finally {clearTimeout(escalation);}
  }
  const url = name => endpoint + 'api/v1/feedback-service/' + name;
  const wrong = {authorization: 'Bearer ' + token.replace(/123456$/, '123457')};
  const request = (url, init) => fetch(url, {...init, signal: AbortSignal.timeout(25_000)});
  const get = (path, init) => request(origin + path, init);
  const post = (name, input, extra = {}) => request(url(name), {method: 'POST', body: JSON.stringify(input), headers: {
    ...headers, 'content-type': 'application/json', 'x-feedback-server-id': 'dancingai-local', ...extra,
  }});
  try {

    await start();
    assert.equal((await get('/account/me')).status, 404);
    assert.deepEqual((await (await get('/.well-known/inspection')).json()).endpoints, []);
    assert.equal((await get(projectPath + 'service.json')).status, 401);
    assert.equal((await get('/projects/other/service.json', {headers})).status, 401);
    assert.equal((await get('/projects/unknown/service.json', {headers})).status, 404);
    for (const prefix of ['/', projectPath]) {
      const guide = await get(prefix + 'docs/guides/source-maps.md');
      assert.equal(guide.status, 200);
      assert.match(guide.headers.get('content-type'), /^text\/markdown; charset=utf-8$/i);
      assert.match(await guide.text(), /让线上反馈定位/);
    }
    await t.test('React/Vite kit is a same-origin project download', async () => {
      const path = projectPath + REACT_VITE_SUFFIX;
      const response = await get(path);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'application/zip');
      assert.deepEqual(Buffer.from(await response.arrayBuffer()),
        await readFile(join(directory, 'assets', REACT_VITE_SUFFIX)));
      assert.equal((await get(path, {headers:{origin:allowedOrigin}})).status, 403);
      assert.equal((await get('/' + REACT_VITE_SUFFIX)).status, 404);
      assert.equal((await get('/projects/unknown/' + REACT_VITE_SUFFIX)).status, 404);
    });
    await t.test('project CLI is a public same-origin download with cache revalidation', async () => {
      const cli = await readFile(new URL('../../packages/api/assets/project-cli/dancingai-v5.mjs', import.meta.url));
      const path = projectPath + cliPath;
      const download = await get(path);
      const head = await get(path, {method: 'HEAD', headers: {origin, 'sec-fetch-site': 'same-origin'}});
      assert.equal(download.status, 200);
      assert.equal(head.status, 200);
      const etag = download.headers.get('etag');
      assert.match(etag, /^"[^"]+"$/);
      for (const [name, value] of Object.entries({
        'content-type': 'application/javascript; charset=utf-8', 'content-disposition': 'attachment; filename="dancingai-v5.mjs"',
        'cache-control': 'public, no-cache', 'cross-origin-resource-policy': 'same-origin', 'x-content-type-options': 'nosniff',
        'access-control-allow-origin': null, 'set-cookie': null, etag,
      })) {
        assert.equal(download.headers.get(name), value, name);
        assert.equal(head.headers.get(name), value, name);
      }
      assert.deepEqual(Buffer.from(await download.arrayBuffer()), cli);
      assert.equal(await head.text(), '');
      const unchanged = await get(path, {headers: {'if-none-match': 'W/' + etag}});
      assert.equal(unchanged.status, 304);
      assert.equal(unchanged.headers.get('cache-control'), 'public, no-cache');
      assert.equal(unchanged.headers.get('etag'), etag);
      assert.equal(await unchanged.text(), '');
      const fresh = await get(path, {headers: {'if-none-match': '"previous-build"'}});
      assert.equal(fresh.status, 200);
      assert.deepEqual(Buffer.from(await fresh.arrayBuffer()), cli);
      const write = await get(path, {method: 'POST', body: 'unused'});
      assert.equal(write.status, 405);
      assert.equal(write.headers.get('allow'), 'GET, HEAD');
      assert.equal((await get(path, {headers: {origin: allowedOrigin}})).status, 403);
      assert.equal((await get(path, {headers: {'sec-fetch-site': 'same-site'}})).status, 403);
      for (const invalid of ['/' + cliPath, '/projects/unknown/' + cliPath, path + '/', path.replace('/tools/', '/tools//'),
        path.replace('/tools/', '/%74ools/'), path.replace('-v5', '')]) {
        assert.equal((await get(invalid, {redirect: 'manual'})).status, 404, invalid);
      }
    });
    const location = await locateInspectionService(options);
    assert.equal(location.state, 'found');
    assert.deepEqual(location.descriptor.capabilities, {feedback: true, context: true, inspection: false, observeCurrent: false});
    assert.equal((await request(url('discovery'))).status, 401);
    assert.equal((await request(url('discovery'), {headers: wrong})).status, 401);
    assert.equal((await request(url('discovery'), {headers: {...headers, origin: 'https://foreign.example.test'}})).status, 403);
    assert.equal((await request(url('discovery'), {headers: {authorization: 'Bearer ' + token + ', Bearer ' + token}})).status, 401);
    for (const path of ['/client', '/runtime', '/api/workbench/source-files', '/api/v1/source-builds', '/ui/closure.json', '/worker.ts']) {
      assert.equal((await get(path)).status, 404, path);
    }
    const preflight = await request(url('attachment-upload'), {method: 'OPTIONS', headers: {origin: allowedOrigin,
      'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization, content-type, x-feedback-server-id, x-feedback-actor-id, x-feedback-upload'}});
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), allowedOrigin);
    assert.match(preflight.headers.get('access-control-allow-headers'), /x-feedback-upload/);
    const buildId = 'worker-source-build';
    const sourceBuild = {projectId: spaceId, buildId};
    const script = {url: origin + '/assets/app.js?version=7', sha256: '1'.repeat(64),
      map: {version: 3, sources: ['src/app.tsx'], names: [], mappings: 'AAIE'}};
    const publication = {...sourceBuild, scripts: [script]};
    const publish = (body, authorization, extra = {}) => request(endpoint + 'api/v1/source-builds', {
      method: 'POST', headers: {'content-type': 'application/json', authorization, ...extra}, body: JSON.stringify(body),
    });
    for (const invalid of [submitToken, otherManageToken, unsupportedPublish]) {
      assert.equal((await publish(publication, 'Bearer ' + invalid)).status, 401);
    }
    assert.equal((await publish(publication, headers.authorization, {origin})).status, 401);
    assert.equal((await publish({...publication, projectId: 'other'}, headers.authorization)).status, 403);
    assert.equal((await publish({...publication, scripts: [{...script, map: {...script.map, sourcesContent: ['private']}}]}, headers.authorization)).status, 400);
    const repeated = await Promise.all([publish(publication, headers.authorization), publish(publication, headers.authorization)]);
    assert.deepEqual((await Promise.all(repeated.map(async response => {
      assert.equal(response.status, 200);
      return (await response.json()).state;
    }))).sort(), ['published', 'unchanged']);
    assert.equal((await publish({...publication, scripts: [{...script, sha256: '2'.repeat(64)}]}, headers.authorization)).status, 409);
    const client = await openFeedbackClient(options);
    const catalogue = await client.readSourceBuilds({buildId});
    assert.equal(catalogue.state, 'available');
    assert.equal(catalogue.items.length, 1);
    const summary = catalogue.items[0];
    assert.deepEqual(summary, {...sourceBuild, scripts: 1, publishedAt: summary.publishedAt});
    assert.ok(summary.publishedAt);
    assert.deepEqual((await (await openFeedbackClient({endpoint: origin + '/projects/other/',
      headers: {authorization: 'Bearer ' + otherManageToken}})).readSourceBuilds({buildId})).items, []);
    assert.equal((await publish({...publication, buildId: 'worker-second-build'}, headers.authorization)).status, 200);
    const firstBuild = await client.readSourceBuilds({limit: 1});
    assert.equal(firstBuild.items.length, 1);
    assert.ok(firstBuild.nextCursor);
    const nextBuild = await client.readSourceBuilds({limit: 1, cursor: firstBuild.nextCursor});
    assert.deepEqual(new Set([firstBuild.items[0].buildId, nextBuild.items[0].buildId]), new Set([buildId, 'worker-second-build']));
    const [{id: discoveredSpace, capabilities}] = client.discovery.spaces;
    assert.equal(discoveredSpace, spaceId);
    assert.equal(client.discovery.project.id, spaceId);
    const submitter = await openFeedbackClient({endpoint, headers: {authorization: 'Bearer ' + submitToken}});
    assert.equal(submitter.discovery.project.capabilities.read, false);
    await assert.rejects(() => submitter.listConversations({spaceId}), error => error.status === 403);
    assert.equal(client.discovery.profile, 'feedback-only');
    assert.equal(client.discovery.inspection, undefined);
    assert.equal(capabilities.observeCurrent, false);
    await assert.rejects(() => submitter.readSourceBuilds({buildId}), {status: 403});
    assert.equal((await post('list', {}, {'x-feedback-server-id': 'foreign'})).status, 409);
    assert.equal((await post('list', {}, {'x-feedback-actor-id': 'foreign'})).status, 409);
    assert.equal((await post('list', {spaceId: 'foreign'})).status, 409);
    assert.equal(capabilities.attachmentUpload, true);
    const context = createContextClient(options);
    const contextImage = await client.uploadAttachment({spaceId, requestId: 'context-image-original', name: 'context.png',
      mediaType: 'image/png', bytes: Buffer.from(PNG, 'base64'), purpose: 'context-image'});
    assert.equal(contextImage.state, 'saved', JSON.stringify(contextImage));
    const capture = {snapshot: {kind: 'component', basis: 'runtime', page: {url: allowedOrigin, title: 'Fixture'},
      capturedAt: '2026-11-04T00:00:00.000Z', component: {id: 'fixture', displayName: 'Fixture'}, scope: {sessionId: 'fixture'}, gaps: []},
      visual: [{basis: 'runtime', capturedAt: '2026-11-04T00:00:00.000Z', mediaType: 'image/png', resourceId: contextImage.attachment.resourceId}]};

    const retained = await context.importCapture({capture});
    assert.equal(retained.result.state, 'saved', JSON.stringify(retained));
    const reference = retained.result.reference, {resourceAddress} = reference;
    assert.deepEqual((await context.read({resourceAddress, lane: 'snapshot'})).value, capture.snapshot);
    const imageUrl = contextImageUrl(retained.readUrl, 0);
    assert.equal((await request(imageUrl)).status, 401);
    assert.deepEqual(Buffer.from(await (await request(imageUrl, {headers})).arrayBuffer()), Buffer.from(PNG, 'base64'));
    const proof = screenshot();
    const large = screenshot(1660, 1680);
    assert.ok(proof.byteLength >= 512 * 1024 && proof.byteLength < 520 * 1024);
    assert.ok(large.byteLength >= 7.9 * 1024 * 1024 && large.byteLength < 8 * 1024 * 1024);
    const attachment = {spaceId, requestId: 'upload-proof', name: '[#1] proof.png', mediaType: 'image/png', bytes: proof};
    const [proofUpload, repeatedUpload] = await Promise.all([client.uploadAttachment(attachment), client.uploadAttachment(attachment)]);
    assert.equal(proofUpload.state, 'saved', JSON.stringify(proofUpload));
    assert.deepEqual(proofUpload, repeatedUpload);
    assert.equal(proofUpload.attachment.sha256, createHash('sha256').update(proof).digest('hex'));
    assert.equal((await client.uploadAttachment({...attachment, bytes: large})).state, 'refused');
    const nearLimit = await client.uploadAttachment({...attachment, requestId: 'upload-large', name: 'near-limit.png', bytes: large});
    assert.equal(nearLimit.state, 'saved', JSON.stringify(nearLimit));
    assert.equal((await request(nearLimit.attachment.readUrl)).status, 401);
    assert.equal((await request(proofUpload.attachment.readUrl, {headers: {authorization: 'Bearer ' + submitToken}})).status, 404);
    assert.deepEqual(Buffer.from(await (await request(nearLimit.attachment.readUrl, {headers})).arrayBuffer()), large);
    assert.equal((await submitter.lookupAttachmentUpload({spaceId, requestId: attachment.requestId})).state, 'unknown');
    const rawUpload = (metadata, body) => request(url('attachment-upload'), {method: 'POST', body, headers: {...headers,
      'content-type': 'application/octet-stream', 'x-feedback-server-id': 'dancingai-local',
      'x-feedback-upload': encodeURIComponent(JSON.stringify(metadata)),
    }});
    const invalidId = 'invalid-upload';
    assert.equal((await rawUpload({requestId: invalidId, name: 'proof.png', mediaType: 'image/png',
      byteLength: proof.byteLength, sha256: '0'.repeat(64)}, proof)).status, 400);
    assert.deepEqual(await client.lookupAttachmentUpload({spaceId, requestId: invalidId}), {state: 'not-found'});
    const {resourceId} = proofUpload.attachment;
    const generated = {kind: 'generated', script: script.url, line: 1, column: 0};
    const knownGenerated = {...generated, build: sourceBuild};
    const sourceCapture = {positions: [
      knownGenerated, {...knownGenerated, script: script.url.replace('?version=7', '?version=8')},
      {...knownGenerated, line: 2}, generated, {kind: 'unavailable'},
    ].map((evidence, index) => ({markerId: index + 1, evidence}))};
    const submit = {spaceId, requestId: 'original-batch', conversations: [{clientId: 'conversation', title: 'Worker test conversation', comments: [
      {clientId: 'note', title: 'Worker original feedback', body: 'Original Worker feedback [#1]', contextRefs: [{markerId: 1, reference}], sourceBuild, sourceCapture,
        attachmentRefs: [{resourceId}, {resourceId: nearLimit.attachment.resourceId}]},
    ]}]};
    assert.ok(Buffer.byteLength(JSON.stringify(submit)) < 4000);
    const old = {requestId: 'old-inline', conversations: [{comments: [{body: 'old', contextRefs: [], attachments: [{name: 'x', mediaType: 'text/plain', bytesBase64: 'eA=='}]}]}]};
    assert.equal((await post('submit', old)).status, 400);
    assert.deepEqual(await client.lookupRequest({spaceId, requestId: old.requestId}), {state: 'not-found'});
    assert.equal((await post('submit', {requestId: 'bad-shape'})).status, 400);
    assert.equal((await submitter.submitFeedback({spaceId, requestId: 'foreign-actor', conversations: [{comments: [
      {body: 'No own upload', contextRefs: [], attachmentRefs: [{resourceId}]},
    ]}]})).state, 'refused');

    const [saved, concurrent] = await Promise.all([client.submitFeedback(submit), client.submitFeedback(submit)]);
    assert.equal(saved.state, 'returned', JSON.stringify(saved));
    assert.equal(saved.result.ok, true, JSON.stringify(saved.result));
    assert.equal(saved.result.value.state, 'complete', JSON.stringify(saved.result));
    assert.deepEqual(concurrent, saved);
    assert.deepEqual(saved.originalRequest, submit);
    assert.deepEqual(saved.result.value.steps.map(step => step.kind), ['annotation', 'conversation']);
    const conflicting = structuredClone(submit);
    conflicting.conversations[0].comments[0].body = 'Another intent with the same request ID';
    assert.equal((await client.submitFeedback(conflicting)).state, 'refused');
    const feedbackId = saved.result.value.steps.find(step => step.kind === 'annotation').address;
    assert.equal((await client.listFeedback({spaceId})).items.length, 1);
    const other = await openFeedbackClient({endpoint: origin + '/projects/other/', headers: {authorization: 'Bearer ' + otherManageToken}});
    assert.equal((await other.listFeedback({spaceId: 'other'})).items.length, 0);
    assert.equal((await other.submitFeedback({spaceId: 'other', requestId: 'foreign-project', conversations: [{comments: [
      {body: 'No other project upload', contextRefs: [], attachmentRefs: [{resourceId}]},
    ]}]})).state, 'refused');
    await assert.rejects(() => other.readFeedback({spaceId: 'other', feedbackId}), error => error.status === 404);
    const conversations = await client.listConversations({spaceId});
    assert.equal(conversations.items.length, 1);
    const found = await client.lookupRequest({spaceId, requestId: submit.requestId});
    assert.equal(found.state, 'found');
    assert.deepEqual(found.result, saved);
    const original = await client.readFeedback({spaceId, feedbackId});
    assert.equal(original.record.record.content, submit.conversations[0].comments[0].body);
    assert.deepEqual(original.attachments.items.map(item => item.resourceId), [resourceId, nearLimit.attachment.resourceId]);
    assert.deepEqual(Buffer.from((await client.readAttachment({spaceId, feedbackId, resourceId})).bytesBase64, 'base64'), proof);
    const reply = await client.reply({spaceId, feedbackId, requestId: 'worker-reply', body: 'Original Worker reply', attachmentRefs: [{resourceId}]});
    assert.equal(reply.state, 'saved', JSON.stringify(reply));
    await t.test('staged Workbench reads use the admitted D1/R2 project', async () => {
      const conversationId = saved.result.value.steps.find(step => step.kind === 'conversation').address;
      await assertStagedFeedback(client, {spaceId, conversationId, feedbackId, replyId: reply.responseId,
        body: submit.conversations[0].comments[0].body, resourceIds: [resourceId, nearLimit.attachment.resourceId]});
      await assert.rejects(() => other.readFeedbackSubject({spaceId: 'other', feedbackId}), {status: 404});
      await assert.rejects(() => other.readFeedbackDiscussion({spaceId: 'other', feedbackId}), {status: 404});
    });
    const status = await client.setStatus({spaceId, feedbackId, requestId: 'worker-status', status: 'closed'});
    assert.equal(status.state, 'saved', JSON.stringify(status));

    assert.equal((await client.setStatus({spaceId, feedbackId, requestId:submit.requestId, status:'open'})).code, 'request-conflict');
    assert.equal((await submitter.submitFeedback(submit)).code, 'request-conflict');
    assert.equal((await submitter.lookupRequest({spaceId, requestId:submit.requestId})).state, 'unknown');
    assert.equal((await other.createFeedback({spaceId:'other',requestId:submit.requestId,body:'Independent project',contextRefs:[]})).state, 'saved');
    const largeRequest = {spaceId, requestId:'large-original-json', conversations:[{comments:[
      {body:'a'.repeat(110_000),contextRefs:[]}, {body:'b'.repeat(110_000),contextRefs:[]},
    ]}]};
    const lost = await openFeedbackClient({...options, fetch: async request => {
      const response = await fetch(request);
      if (request.url.endsWith('/submit')) {await response.arrayBuffer(); throw Error('Lost client response');}
      return response;
    }});
    assert.equal((await lost.submitFeedback(largeRequest)).state, 'unknown');
    const largeReceipt = await client.lookupRequest({spaceId, requestId:largeRequest.requestId});
    assert.equal(largeReceipt.result.result.value.state,'complete',JSON.stringify(largeReceipt).slice(0,256));
    assert.deepEqual(largeReceipt.result.originalRequest,largeRequest);
    const replyRead = await client.readFeedback({spaceId, feedbackId: reply.responseId});
    assert.equal(replyRead.attachments.items[0].resourceId, resourceId);
    await stop();

    // Inspect the persisted D1 projection independently of the client, with the Worker stopped.
    const sql = "SELECT count(*) AS total, sum(instr(metadata_json || content_json, 'bytesBase64') > 0) AS inline_bytes, max(CASE WHEN address LIKE '%project-request-%' THEN document_bytes END) AS largest, sum(CASE WHEN address LIKE '%project-request-%' THEN json_type(json_extract(content_json, '$'), '$.reference') = 'text' ELSE 0 END) AS retained FROM feedback_documents";
    const [row] = queryD1(sql);
    assert.ok(row.total > 6);
    assert.equal(row.inline_bytes, 0);
    assert.ok(row.largest < 8192);
    assert.equal(row.retained, 1);
    await start();
    const restarted = await openFeedbackClient(options);
    assert.deepEqual(await restarted.readSourceBuilds({buildId}), catalogue);
    const positionsAfterRestart = await restarted.readFeedbackSourcePositions({feedbackId});
    assert.deepEqual(positionsAfterRestart.positions.map(item => item.outcome.state),
      ['located', 'unknown-script', 'unmapped', 'no-build', 'no-position']);
    assert.deepEqual(positionsAfterRestart.positions[0].outcome.location, {file: 'src/app.tsx', line: 5, column: 2});
    assert.deepEqual(await restarted.lookupRequest({spaceId, requestId: submit.requestId}), found);
    assert.deepEqual(await restarted.lookupRequest({spaceId, requestId:largeRequest.requestId}), largeReceipt);
    assert.deepEqual(await restarted.lookupAttachmentUpload({spaceId, requestId: attachment.requestId}), {state: 'found', result: proofUpload});
    assert.deepEqual(await restarted.lookupAttachmentUpload({spaceId, requestId: 'upload-large'}), {state: 'found', result: nearLimit});
    assert.deepEqual(Buffer.from(await (await request(nearLimit.attachment.readUrl, {headers})).arrayBuffer()), large);
    assert.deepEqual(await restarted.lookupRequest({spaceId, requestId: 'worker-status'}), {state: 'found', result: status});
    const read = await restarted.readFeedback({spaceId, feedbackId});
    assert.equal(read.record.record.metadata.status, 'closed');
    assert.ok(read.discussion.responses.items.some(item => item.read.record.content === 'Original Worker reply'));
    assert.deepEqual(Buffer.from((await restarted.readAttachment({spaceId, feedbackId, resourceId})).bytesBase64, 'base64'), proof);
    assert.equal((await createContextClient(options).readImage({resourceAddress, index: 0})).bytesBase64, PNG);

    const browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome', args: ['--no-sandbox']});
    try {
      const page = await browser.newPage();
      const modulesFailed = [], pageErrors = [], workbenchReads = [];
      const readNames = new Set(['feedback', 'feedback-subject', 'feedback-discussion', 'conversation', 'conversation-members', 'attachments']);
      page.on('request', request => {
        const path = new URL(request.url()).pathname;
        const name = path.split('/').at(-1);
        if (request.url().startsWith(url('')) && readNames.has(name)) workbenchReads.push(name);
      });
      page.on('pageerror', error => pageErrors.push(error.message));
      page.on('response', response => {
        if (new URL(response.url()).pathname.startsWith('/ui/assets/') && response.status() >= 400) modulesFailed.push(response.url());
      });
      const html = await (await request(endpoint + 'ui/')).text();
      const bootstrap = JSON.parse(html.match(/<script type="application\/json" id="inspection-service-bootstrap">([^<]+)<\/script>/)?.[1] ?? 'null');
      assert.ok(bootstrap);
      await page.goto(endpoint + 'ui/', {waitUntil: 'domcontentloaded', timeout: 60_000});
      assert.equal(bootstrap.endpoint, endpoint);
      assert.deepEqual(bootstrap.access, {mode: 'token'});
      assert.equal(bootstrap.selfFeedbackEndpoint, undefined);
      assert.ok(!JSON.stringify(bootstrap).includes(token));
      try {
        const manager = page.locator('#' + projectControls.manageToken);
        await manager.waitFor();
        assert.equal(await page.locator('#' + projectControls.projectId).inputValue(), spaceId);
        await manager.fill(token);
        await page.locator('#' + projectControls.connect).click();
        await page.getByText('Worker test conversation', {exact: true}).first().click({timeout: 30000});
        await page.getByText('Worker original feedback', {exact: true}).first().waitFor({timeout: 20000});
        await page.getByText('Original Worker reply', {exact: true}).waitFor({timeout: 20000});
        assert.deepEqual(workbenchReads, ['conversation-members', 'feedback-subject', 'feedback-discussion']);
        const originalHash = new URL(page.url()).hash;
        const obsolete = '#/service-inspection?space=' + spaceId + '&feedback=' + encodeURIComponent(feedbackId);
        await page.setViewportSize({width:390,height:844});
        await page.evaluate(hash=>{location.hash=hash;},obsolete);
        await page.getByRole('heading',{name:'工作台入口已不可用'}).waitFor();
        assert.equal(new URL(page.url()).hash,obsolete);
        assert.equal(workbenchReads.length,3);
        await page.evaluate(hash=>{location.hash=hash;},originalHash);
        await page.getByRole('heading',{name:'Worker original feedback',exact:true}).waitFor();
        await page.getByText('Original Worker reply',{exact:true}).waitFor();
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
      } catch (error) {
        t.diagnostic(JSON.stringify({pageErrors, modulesFailed, visibleText: (await page.locator('body').innerText()).replaceAll(token, '[redacted]').slice(0, 3000)}));
        throw error;
      }
      assert.deepEqual(modulesFailed, []);
      assert.deepEqual(pageErrors, []);
    } finally {await browser.close();}

    // Enable accounts around an existing D1/R2 installation; leave the original namespaces intact.
    await stop();
    const rollbackState = join(directory, 'before-account-import');
    await cp(state, rollbackState, {recursive: true, force: false, errorOnExist: true});
    const bootstrapPassword = 'disposable-worker-admin-password';
    const changedPassword = 'disposable-worker-new-admin-password';
    const userPassword = 'disposable-worker-user-password';
    const importManifest = {...projects, projects: [projects.projects[0]]};
    const secretValues = Object.fromEntries(legacySecrets.trim().split('\n').map(line => line.split('=')));
    const planned = await inspectAccountMigration({configuration: importManifest, db: accountState, publication: false,
      adminPassword: bootstrapPassword, resolveSecret: ref => secretValues[ref]});
    assert.equal(planned.mode, 'manifest');
    assert.equal(planned.readyToImport, true);
    assert.deepEqual(planned.projects.map(({id, storageId, publish}) => ({id, storageId, publish})), [{id: spaceId, storageId: spaceId, publish: false}]);
    const verifyOriginal = async () => {
      const admitted = await openFeedbackClient(options);
      assert.deepEqual(await admitted.lookupRequest({spaceId, requestId: submit.requestId}), found);
      assert.deepEqual(await admitted.lookupRequest({spaceId, requestId: largeRequest.requestId}), largeReceipt);
      assert.deepEqual(Buffer.from((await admitted.readAttachment({spaceId, feedbackId, resourceId})).bytesBase64, 'base64'), proof);
      assert.equal((await createContextClient(options).readImage({resourceAddress, index: 0})).bytesBase64, PNG);
      assert.deepEqual(await admitted.readSourceBuilds({buildId}), catalogue);
      assert.deepEqual(await admitted.readFeedbackSourcePositions({feedbackId}), positionsAfterRestart);
    };
    await start({manifest: importManifest, vars: `${legacySecrets}DANCINGAI_ADMIN_PASSWORD=${bootstrapPassword}\n`});
    const account = (path, {method = 'GET', body, cookie, originHeader = origin, authorization, base = '/'} = {}) =>
      get(base + 'account/' + path, {method, body: body === undefined ? undefined : JSON.stringify(body), headers: {
        ...(body === undefined ? {} : {'content-type': 'application/json'}),
        ...(method === 'GET' ? {} : {origin: originHeader}), ...(cookie ? {cookie} : {}), ...(authorization ? {authorization} : {}),
      }});
    async function readAccount(response, expected = 200) {
      const result = await response.json();
      assert.equal(response.status, expected, JSON.stringify(result));
      return result;
    }
    async function login(username, password, base = '/') {
      const response = await account('login', {method: 'POST', body: {username, password}, base});
      assert.deepEqual(await readAccount(response), {user: {username, role: username === 'admin' ? 'admin' : 'user'}});
      const setCookie = response.headers.get('set-cookie');
      assert.ok(setCookie.includes('; Path=' + base + ';') && setCookie.includes('; HttpOnly;') && setCookie.includes('; SameSite=Strict;'));
      return setCookie.split(';')[0];
    }
    const bearer = value => ({headers: {authorization: 'Bearer ' + value}});
    const writeAccount = (path, cookie, body, method = 'POST') => account(path, {method, body, cookie});
    assert.equal((await account('me')).status, 401);
    assert.equal((await account('projects', {authorization: headers.authorization})).status, 403);
    assert.equal((await account('register', {method: 'POST', body: {username: 'new', password: userPassword}})).status, 401);
    assert.equal((await account('login', {method: 'POST', body: {username: 'admin', password: bootstrapPassword}, originHeader: allowedOrigin})).status, 403);
    const admin = await login('admin', bootstrapPassword);
    const imported = (await readAccount(await account('projects', {cookie: admin}))).projects;
    assert.deepEqual(imported.map(({id, ownerUserId, publish}) => ({id, ownerUserId, publish})), [
      {id: spaceId, ownerUserId: 'admin', publish: false},
    ]);
    assert.deepEqual(imported[0].allowedOrigins, [allowedOrigin]);
    assert.equal((await writeAccount(`projects/${spaceId}/tokens/publish`, admin, {})).status, 404);
    assert.equal((await get(projectPath + 'service.json', bearer(unsupportedPublish))).status, 401);
    await verifyOriginal();
    assert.deepEqual(Buffer.from(await (await request(proofUpload.attachment.readUrl, {headers: {cookie: admin}})).arrayBuffer()), proof);
    for (const username of ['alice', 'bob']) await readAccount(await writeAccount('users', admin, {username, password: userPassword}), 201);
    const alice = await login('alice', userPassword), bob = await login('bob', userPassword);
    assert.equal((await writeAccount('users', alice, {username: 'new', password: userPassword})).status, 403);
    assert.deepEqual(await readAccount(await account('projects', {cookie: alice})), {projects: []});
    const aliceId = 'alice-project', alicePath = '/projects/' + aliceId + '/', aliceEndpoint = origin + alicePath;
    const pageFixture = await externalPage();
    t.after(() => pageFixture.close());
    const {tokens: aliceTokens} = await readAccount(await writeAccount('projects', alice, {id: aliceId, name: 'Alice project',
      allowedOrigins: [allowedOrigin]}), 201);
    const revealPath = `projects/${aliceId}/tokens/submit/reveal`;
    const recoveredToken = await writeAccount(revealPath, alice, {});
    assert.equal(recoveredToken.headers.get('cache-control'),'no-store');
    assert.ok((await readAccount(recoveredToken)).token === aliceTokens.submit);
    assert.equal((await writeAccount(revealPath, bob, {})).status,404);
    assert.equal((await writeAccount(`projects/${spaceId}/tokens/submit/reveal`,admin,{})).status,409);
    const originsPath = `projects/${aliceId}/origins`;
    assert.equal((await writeAccount(originsPath, bob, {origin: pageFixture.origin})).status, 404);
    assert.equal((await writeAccount(originsPath, alice, {origin: pageFixture.origin + '/path'})).status, 400);
    const addedOrigins = [pageFixture.origin, 'https://other-page.example.test'];
    await Promise.all(addedOrigins.map(async pageOrigin => readAccount(await writeAccount(originsPath, alice, {origin: pageOrigin}))));
    const {project: withOrigins} = await readAccount(await writeAccount(originsPath, alice, {origin: pageFixture.origin}));
    assert.deepEqual([...withOrigins.allowedOrigins].sort(), [allowedOrigin, ...addedOrigins].sort());
    const sessionRequest = (path,token) => get(alicePath + path,{method:'POST',headers:{origin:pageFixture.origin,authorization:'Bearer '+token}});
    assert.equal((await get(alicePath + 'dancingai.js', {headers:{cookie:bob,'sec-fetch-site':'same-site'}})).status,200);
    const tab = await sessionRequest('submit-session',aliceTokens.submit);
    assert.equal(tab.status,200);
    const {token:tabToken} = await tab.json();
    const pageAccess = {headers:{origin:pageFixture.origin,authorization:'Bearer '+tabToken}};
    assert.equal((await get(alicePath+'service.json',pageAccess)).status,200);
    assert.equal((await sessionRequest('submit-session/revoke',tabToken)).status,204);
    assert.equal((await get(alicePath+'service.json',pageAccess)).status,401);
    const cliHead = await get(alicePath + cliPath, {method: 'HEAD'});
    assert.equal(cliHead.status, 200);
    assert.equal((await get(alicePath + cliPath, {method: 'HEAD', headers: {cookie: bob}})).status, 200);
    // The other legacy project was not imported. Reusing its public ID must not expose its old storage.
    const {tokens: bobTokens} = await readAccount(await writeAccount('projects', bob, {id: 'other', name: 'Bob project'}), 201);
    assert.deepEqual((await readAccount(await account('projects', {cookie: alice}))).projects.map(project => project.id), [aliceId]);
    assert.deepEqual((await readAccount(await account('projects', {cookie: bob}))).projects.map(project => project.id), ['other']);
    assert.deepEqual((await readAccount(await account('projects', {cookie: admin}))).projects.map(project => project.id), [aliceId, spaceId, 'other']);
    const bobClient = await openFeedbackClient({endpoint: origin + '/projects/other/', ...bearer(bobTokens.manage)});
    assert.equal((await bobClient.listFeedback({spaceId: 'other'})).items.length, 0);
    assert.equal((await get('/projects/other/service.json', bearer(otherManageToken))).status, 401);
    const updated = await readAccount(await writeAccount(`projects/${aliceId}`, admin, {name: 'Owner project updated'}, 'PATCH'));
    assert.equal(updated.project.ownerUserId, 'alice');
    const asSession = (base, cookie) => ({endpoint: base, fetch: request => fetch(new Request(request, {headers: {
      ...Object.fromEntries(request.headers), cookie, ...(request.method === 'GET' ? {} : {origin}),
    }}))});
    const owner = await openFeedbackClient(asSession(aliceEndpoint, alice));
    const ownerOptions = {headers: {cookie: alice}};
    assert.equal(owner.discovery.project.capabilities.read, true);
    assert.equal((await openFeedbackClient(asSession(aliceEndpoint, admin))).discovery.project.capabilities.read, true);
    const located = await locateInspectionService({endpoint: aliceEndpoint, ...ownerOptions});
    assert.equal(located.state, 'found');
    assert.equal(located.descriptor.endpoint, aliceEndpoint);
    const head = await get(alicePath + 'service.json', {method: 'HEAD', ...ownerOptions});
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    assert.equal((await get(alicePath + 'service.json', {headers: {cookie: alice, origin: allowedOrigin}})).status, 404);
    assert.equal((await get(alicePath + 'service.json', {headers: {...bearer(aliceTokens.manage).headers, origin: allowedOrigin}})).status, 200);
    assert.equal((await get(alicePath + 'service.json')).status, 401);
    assert.equal((await get(alicePath + 'ui/')).status, 404);
    assert.equal((await get(alicePath + 'ui/', bearer(aliceTokens.manage))).status, 404);
    for (const path of [alicePath + 'service.json', alicePath + 'ui/', projectPath + 'service.json']) {
      assert.equal((await get(path, {headers: {cookie: bob}})).status, 404, path);
    }
    assert.equal((await account(`projects/${aliceId}`, {cookie: bob})).status, 404);
    assert.equal((await writeAccount(`projects/${aliceId}/tokens/manage`, bob, {})).status, 404);
    assert.equal((await request(proofUpload.attachment.readUrl, {headers: {cookie: bob}})).status, 404);
    assert.equal((await request(imageUrl, {headers: {cookie: bob}})).status, 404);
    await assert.rejects(() => openFeedbackClient(asSession(aliceEndpoint, bob)), error => error.status === 404);
    const ownerFeedback = await owner.submitFeedback({spaceId: aliceId, requestId: 'worker-account-write', conversations: [
      {title: 'Account session conversation', comments: [{title: 'Account session feedback', body: 'Written by the owner session', contextRefs: []}]},
    ]});
    assert.equal(ownerFeedback.result?.value?.state, 'complete', JSON.stringify(ownerFeedback));
    await t.test('external page, installed CLI and Workbench share original feedback', async (journey) => {
      const evidence = await verifyProjectOnboarding({fixture: pageFixture, endpoint: aliceEndpoint, projectId: aliceId, serverId: 'dancingai-local',
        submitToken: aliceTokens.submit, manageToken: aliceTokens.manage, alternateEndpoint: origin + '/projects/other/',
        alternateSubmitToken: otherSubmitToken, ownerCookie: alice, download: request});
      journey.diagnostic(JSON.stringify(evidence));
      hostedProof.add('I1');
    });
    const {token: rotatedManage} = await readAccount(await writeAccount(`projects/${aliceId}/tokens/manage`, alice, {}));
    assert.equal((await get(alicePath + 'service.json', bearer(aliceTokens.manage))).status, 401);
    assert.equal((await get(alicePath + 'service.json', bearer(aliceTokens.submit))).status, 200);
    assert.equal((await get(alicePath + 'service.json', bearer(rotatedManage))).status, 200);
    const deployment = {origin, serverId: 'dancingai-local'};
    assert.equal(await verifyDeployment({...deployment, expectedProjectId: aliceId}), aliceId);
    await readAccount(await writeAccount(`projects/${aliceId}`, alice, {status: 'disabled'}, 'PATCH'));
    const disabledCli = await get(alicePath + cliPath, {headers: {'if-none-match': cliHead.headers.get('etag')}});
    assert.equal(disabledCli.status, 404);
    assert.equal(disabledCli.headers.get('cache-control'), 'no-store');
    assert.equal((await get(alicePath + REACT_VITE_SUFFIX)).status, 404);
    assert.equal((await get(alicePath + 'service.json', bearer(rotatedManage))).status, 404);
    assert.equal((await get(alicePath + 'ui/', ownerOptions)).status, 404);
    assert.equal(await verifyDeployment(deployment), undefined);
    await assert.rejects(() => verifyDeployment({...deployment, expectedProjectId: aliceId}), /\/projects\/alice-project\/service\.json/);
    await readAccount(await writeAccount(`projects/${aliceId}`, alice, {status: 'active'}, 'PATCH'));
    assert.equal((await get(alicePath + cliPath, {method: 'HEAD'})).status, 200);
    assert.equal((await owner.listConversations({spaceId: aliceId})).items.length, 2);

    await readAccount(await writeAccount('users/bob/password', admin, {password: 'disposable-bob-reset-password'}));
    assert.equal((await account('me', {cookie: bob})).status, 401);
    assert.equal((await get('/projects/other/service.json', {headers: {cookie: bob}})).status, 401);
    const bobNewSession = await login('bob', 'disposable-bob-reset-password');
    await readAccount(await writeAccount('logout', bobNewSession));
    assert.equal((await account('me', {cookie: bobNewSession})).status, 401);
    await readAccount(await writeAccount('password', admin, {currentPassword: bootstrapPassword, password: changedPassword}));
    assert.equal((await account('me', {cookie: admin})).status, 401);

    await stop();
    const emptyManifest = {server: projects.server, projects: []};
    const actual = await inspectAccountMigration({configuration: emptyManifest, db: accountState, publication: false, resolveSecret() {
      assert.fail('Reading committed accounts must not use manifest secrets');
    }});
    assert.equal(actual.mode, 'account');
    assert.deepEqual(actual.projects.find(item => item.id === spaceId), planned.projects[0]);
    await start({manifest: emptyManifest, vars: '', selfFeedbackProject: spaceId});
    await verifyDeployment({...deployment,selfFeedbackProject:spaceId,stagedAssets:join(directory,'assets')});
    await assert.rejects(()=>verifyDeployment({...deployment,selfFeedbackProject:aliceId}),/destination differs/);
    assert.equal((await account('login', {method: 'POST', body: {username: 'admin', password: bootstrapPassword}})).status, 401);
    const adminRestarted = await login('admin', changedPassword);
    assert.ok((await readAccount(await writeAccount(revealPath,adminRestarted,{}))).token === aliceTokens.submit);
    assert.equal((await readAccount(await account(`projects/${aliceId}`, {cookie: adminRestarted}))).project.name, 'Owner project updated');
    assert.equal((await get(alicePath + 'service.json', bearer(rotatedManage))).status, 200);
    assert.equal((await get(alicePath + 'service.json', bearer(aliceTokens.manage))).status, 401);
    assert.equal((await get(projectPath + 'service.json', {headers})).status, 200);
    assert.equal((await owner.lookupRequest({spaceId: aliceId, requestId: 'worker-account-write'})).state, 'found');
    await verifyOriginal();

    await t.test('account Workbench browser sign-in and owner feedback', async browserTest => {
      await selectors.register('workbench-overlay', () => ({
        query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
        queryAll(root, selector) {return window.workbenchRoots.filter(root => root.host.isConnected).flatMap(root => [...root.querySelectorAll(selector)]);},
      }));
      const accountBrowser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome', args: ['--no-sandbox']});
      const page = await accountBrowser.newPage();
      await page.addInitScript(() => {
        window.workbenchRoots = [];
        const attach = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function(options) {const root = attach.call(this, options); window.workbenchRoots.push(root); return root;};
        const lookup = Document.prototype.getElementById;
        Document.prototype.getElementById = function(id) {
          if (id === 'root' && !window.workbenchEntryStack) {
            const stack = new Error().stack;
            if (stack?.includes('/ui/assets/')) window.workbenchEntryStack = stack.split('\n').slice(2).join('\n');
          }
          return lookup.call(this, id);
        };
      });
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      try {
        await page.goto(endpoint + 'docs/guides/source-maps.md');
        assert.match(await page.locator('body').innerText(), /让线上反馈定位/);
        assert.equal(await page.evaluate(() => document.characterSet), 'UTF-8');
        assert.equal((await page.goto(origin + '/ui/', {waitUntil: 'domcontentloaded', timeout: 60_000})).status(), 200);
        const ui = selector => page.locator('workbench-overlay=' + selector);
        await ui('button[aria-label="展开 Inspection"]').waitFor();
        const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', {name:'下载浏览器插件'}).click()]);
        assert.equal(download.suggestedFilename(), 'dancingai-browser-extension.zip');
        assert.deepEqual(await readFile(await download.path()), await readFile(join(directory, 'assets/tools/dancingai-browser-extension.zip')));
        hostedProof.add('E1');
        await page.getByRole('textbox', {name: '用户名'}).fill('alice');
        await page.getByLabel('密码', {exact: true}).fill(userPassword);
        await page.getByRole('button', {name: '登录', exact: true}).click();
        await page.getByText('Owner project updated', {exact: true}).waitFor();
        await page.getByRole('button', {name:'Owner project updated 设置'}).click();
        const settings = page.getByRole('dialog', {name:'项目设置 · Owner project updated'});
        await settings.getByText('网页反馈接入 · submit', {exact:true}).click();
        const [kit] = await Promise.all([page.waitForEvent('download'),
          settings.getByRole('link', {name:'下载 React / Vite 接入包'}).click()]);
        assert.equal(kit.suggestedFilename(), 'dancingai-react-vite.zip');
        assert.deepEqual(await readFile(await kit.path()), await readFile(join(directory, 'assets', REACT_VITE_SUFFIX)));
        await page.keyboard.press('Escape');
        const [discovered, feedbackDescriptor] = await Promise.all([
          page.waitForResponse(response => response.url() === aliceEndpoint + 'api/v1/feedback-service/discovery' && response.ok()),
          page.waitForResponse(response => response.url() === endpoint + 'service.json'),
          page.getByRole('link', {name: '进入工作台'}).click(),
        ]);
        const bootstrap = JSON.parse(await page.locator('#inspection-service-bootstrap').textContent());
        assert.deepEqual(bootstrap.access, {mode: 'session'});
        assert.equal(bootstrap.accounts, true);
        assert.equal(bootstrap.endpoint, aliceEndpoint);
        assert.equal(bootstrap.selfFeedbackEndpoint, endpoint);
        assert.equal((await discovered.request().allHeaders()).authorization, undefined);
        assert.equal(feedbackDescriptor.status(), 404, 'A signed-in non-owner cannot see the default self-feedback project');
        const feedbackHeaders = await feedbackDescriptor.request().allHeaders();
        assert.ok(feedbackHeaders.cookie && !feedbackHeaders.authorization, 'The Workbench default must use only the account session');
        await page.getByText('Account session conversation', {exact: true}).first().click({timeout: 20_000});
        await page.getByText('Account session feedback', {exact: true}).first().waitFor({timeout: 20_000});
        await page.getByRole('link', {name: '返回项目'}).click();
        await page.getByText('Owner project updated', {exact: true}).waitFor();
        await page.getByRole('link', {name: '进入工作台'}).click();

        await ui('button[aria-label="展开 Inspection"]').click();
        await ui('button[aria-label="反馈"]').click();
        async function connectFeedback(destination, credential, {useDefault = false} = {}) {
          await ui('button[aria-label="反馈连接"]').click();
          const address = ui('#page-feedback-endpoint');
          if (useDefault) assert.equal(await address.inputValue(), destination);
          else await address.fill(destination);
          await ui('#page-feedback-project-token').fill(credential);
          await Promise.all([
            page.waitForResponse(response => response.url() === destination + 'api/v1/feedback-service/discovery' && response.ok()),
            ui('#page-feedback-connect').click(),
          ]);
          await ui('#page-feedback-connection button').filter({hasText: '断开连接'}).waitFor();
          await page.keyboard.press('Escape');
        }
        await connectFeedback(endpoint, submitToken, {useDefault: true});
        const target = page.getByRole('button', {name: '独立评论', exact: true});
        async function capture(element, options) {
          if (!await ui('[data-surface="html"]').isVisible()) await ui('button[aria-label="HTML Inspection"]').click();
          await ui('[data-surface="html"] button[aria-label="选择 HTML 元素"]').click();
          await element.click(options);
          await ui('[data-surface="html"] button[aria-label="加入当前面板上下文"]').filter({visible: true}).first().click();
        }
        const editor = ui('textarea.feedback-body').filter({visible:true}).first();
        async function sendFeedback(destination, text) {
          if (!await editor.isVisible()) await ui('button[aria-label="反馈"]').click();
          if (text) await editor.fill((await editor.inputValue()) + ' ' + text);
          const [response] = await Promise.all([
            page.waitForResponse(response => response.url() === destination + 'api/v1/feedback-service/submit' && response.request().method() === 'POST'),
            ui('button[aria-label="发送反馈"]').click(),
          ]);
          return response;
        }
        async function openDetail(feedbackId, destination = endpoint, projectId = spaceId) {
          const detail = await accountBrowser.newPage();
          try {
            const [name, value] = adminRestarted.split('=');
            await detail.context().addCookies([{name, value, url: origin}]);
            const query = new URLSearchParams({space: projectId, collection: 'annotations', feedback: feedbackId});
            assert.equal((await detail.goto(destination + 'ui/#/feedback?' + query)).status(), 200);
            return detail;
          } catch (error) {await detail.close(); throw error;}
        }

        const submitClient = await openFeedbackClient({endpoint, headers: {authorization: 'Bearer ' + submitToken}});
        assert.equal(submitClient.discovery.project.capabilities.read, false);
        const manager = await openFeedbackClient({endpoint, headers});
        await capture(target);
        const original = await retainWorkbenchFeedback(await sendFeedback(endpoint, 'Feedback about this Workbench'), submitClient, spaceId);
        assert.deepEqual(original.comment.sourceBuild, candidate && {projectId: spaceId, buildId: candidate.buildId});
        const jsx = await verifyOriginalWorkbenchSource({target, original, manager, openDetail});
        const react = await verifyWorkbenchReactFeedback({page, ui, capture, openDetail, manager, spaceId, submitter: submitClient,
          submit: () => sendFeedback(endpoint),
          expectedBuild: candidate && {projectId: spaceId, buildId: candidate.buildId}});
        assert.ok(await editor.isVisible(), 'Confirmed built-in React feedback keeps its editor visible');
        browserTest.diagnostic('Workbench built-in React acceptance: ' + JSON.stringify(react));
        hostedProof.add('F3');
        if (candidate) {
          await page.addScriptTag({url: endpoint + 'dancingai.js'});
          const position = await markGeneratedWorkbenchSource(target);
          await capture(target);
          const generated = await retainWorkbenchFeedback(await sendFeedback(endpoint, 'Generated Workbench source'), submitClient, spaceId);
          const otherManager = await openFeedbackClient({endpoint: aliceEndpoint, ...bearer(rotatedManage)});
          const closure = await verifyGeneratedWorkbenchSource({candidate, assets: candidateAssets, generated, position, manager, submitter: submitClient,
            otherManager, endpoint, token, submitToken, otherEndpoint: aliceEndpoint, otherManageToken: rotatedManage, openDetail});

          // The Workbench document still belongs to the default build when the toolbar is pointed at Alice's project.
          assert.equal(JSON.parse(await page.locator('#inspection-service-bootstrap').textContent()).selfFeedbackEndpoint, endpoint);
          await connectFeedback(aliceEndpoint, aliceTokens.submit);
          await markGeneratedWorkbenchSource(target);
          await capture(target);
          await capture(page.getByRole('button', {name: '会话', exact: true}));
          const otherSubmit = await openFeedbackClient({endpoint: aliceEndpoint, ...bearer(aliceTokens.submit)});
          const override = await retainWorkbenchFeedback(await sendFeedback(aliceEndpoint, 'Workbench source in alternate project'), otherSubmit, aliceId);
          const [generatedMarker, jsxMarker] = override.comment.sourceCapture.positions;
          assert.equal(override.comment.sourceBuild, undefined);
          assert.deepEqual(generatedMarker.evidence, position);
          assert.equal(jsxMarker.evidence.kind, 'original');
          assert.equal(jsxMarker.evidence.basis, 'application');
          assert.deepEqual(jsxMarker.evidence.location, jsx.location);
          const overrideReadback = await otherManager.readFeedbackSourcePositions({feedbackId: override.feedbackId});
          assert.deepEqual(overrideReadback.positions, [
            {markerId: generatedMarker.markerId, outcome: {state: 'no-build'}},
            {markerId: jsxMarker.markerId, outcome: {state: 'located', basis: 'application', location: jsxMarker.evidence.location}},
          ]);
          await assert.rejects(() => manager.readFeedbackSourcePositions({feedbackId: override.feedbackId}), {status: 404});
          browserTest.diagnostic('Workbench Source Map acceptance: ' + JSON.stringify({jsx, closure,
            alternate: {projectId: aliceId, requestId: override.requestId, feedbackId: override.feedbackId, outcome: 'no-build'}}));
          hostedProof.add('I3');
        } else browserTest.diagnostic('Generated Workbench source was not requested; set DANCINGAI_WORKER_REQUIRE_SOURCE_MAPS=1 to require it.');
        assert.deepEqual(pageErrors, []);
      } catch (error) {
        browserTest.diagnostic(JSON.stringify({pageErrors, visibleText: (await page.locator('body').innerText()).slice(0, 3000)}));
        throw error;
      } finally {await accountBrowser.close();}
    });

    await stop();
    await start({stateDirectory: rollbackState});
    assert.equal((await account('me')).status, 404);
    await verifyOriginal();
    assert.equal((await get('/projects/other/service.json', {headers: {authorization: 'Bearer ' + otherManageToken}})).status, 200);

    // A blank installation uses the same migration and account path under a configured base.
    await stop();
    const cleanState = join(directory, 'clean-state'), prefixedBase = '/feedback-service/';
    migrate(cleanState);
    await start({stateDirectory: cleanState, manifest: emptyManifest, base: prefixedBase,
      vars: `DANCINGAI_ADMIN_PASSWORD=${bootstrapPassword}\n`});
    const adminClean = await login('admin', bootstrapPassword, prefixedBase);
    assert.deepEqual(await readAccount(await account('projects', {base: prefixedBase, cookie: adminClean})), {projects: []});
    assert.equal((await account('me', {cookie: adminClean})).status, 404);
    await readAccount(await account('projects', {base: prefixedBase, cookie: adminClean, method: 'POST', body: {id: 'prefixed', name: 'Prefixed project'}}), 201);
    const prefixedProject = prefixedBase + 'projects/prefixed/';
    const scriptPath = async path => {
      const html = await (await get(path, {headers: {cookie: adminClean}})).text();
      const script = html.match(/<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"/)?.[1];
      assert.ok(script?.startsWith(prefixedBase + 'ui/assets/'), script);
      return script;
    };
    const sharedScript = await scriptPath(prefixedBase + 'ui/');
    assert.equal(await scriptPath(prefixedProject + 'ui/'), sharedScript);
    assert.equal((await get(sharedScript)).status, 200);
    assert.equal((await get(sharedScript + '.map')).status, 404);
    assert.equal((await get(prefixedProject + 'api/v1/source-builds', {method: 'POST', headers: {cookie: adminClean, origin}})).status, 401);
    assert.equal((await get(prefixedBase + 'projects/prefixed/' + cliPath, {method: 'HEAD'})).status, 200);
    assert.equal((await get('/projects/prefixed/' + cliPath)).status, 404);
    const proofFile = process.env.DANCINGAI_HOSTED_BASELINE_PROOF;
    if (proofFile) await writeFile(proofFile, JSON.stringify([...hostedProof]), {flag: 'wx', mode: 0o600});
  } catch (error) {
    t.diagnostic(logs);
    throw error;
  }
});

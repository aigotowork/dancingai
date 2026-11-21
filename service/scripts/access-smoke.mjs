import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {request} from 'node:http';
import {mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundledWorkbenchDirectory} from '@dancingai/api/workbench/assets';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {admin} from '../admin.mjs';
import {WebSocket} from 'ws';
import {PROTOCOL_VERSION} from '@dancingai/inspection-contracts/protocol';

/** Focused final-image check. Every process/config/store belongs to this temporary directory. */
export async function smokeAccess() {
  const temporary = await mkdtemp(join(tmpdir(), 'inspection-central-access-'));
  const directories = {data: join(temporary, 'data'), private: join(temporary, 'private')};
  const publicOrigin = 'http://127.0.0.1:8822';
  const origin = publicOrigin;
  const base = '/smoke/';
  const submitToken = randomBytes(32).toString('hex'), manageToken = randomBytes(32).toString('hex'), history = [];
  let projectPath;
  let running;
  const send = (path, body, token, method = 'POST') => new Promise((resolve, reject) => {
    const call = request({hostname: '127.0.0.1', port: 8822, path, method,
      headers: {host: new URL(publicOrigin).host, origin, 'content-type': 'application/json', 'x-feedback-server-id': 'access-smoke',
        ...(token ? {authorization: 'Bearer ' + token} : {})}}, response => {
      const chunks = []; response.on('data', chunk => chunks.push(chunk));
      response.once('end', () => resolve(new Response(Buffer.concat(chunks), {status: response.statusCode, headers: response.headers})));
    }); call.once('error', reject); call.setTimeout(10000, () => call.destroy(Error('Access smoke HTTP deadline')));
    call.end(body === undefined ? undefined : JSON.stringify(body));
  });
  const feedback = async (operation, input, token = manageToken) => {
    const response = await send(projectPath + 'api/v1/feedback-service/' + operation, input, token);
    assert.equal(response.status, 200); return response.json();
  };
  async function start() {
    const child = spawn(process.execPath, [...process.execArgv.filter(arg => !arg.startsWith('--test')), fileURLToPath(new URL('../run.mjs', import.meta.url)), 'serve'], {
      env: {...process.env, INSPECTION_CENTRAL_DATA: directories.data, INSPECTION_CENTRAL_PRIVATE: directories.private,
        INSPECTION_CENTRAL_HOST: '127.0.0.1'}, stdio: ['ignore', 'pipe', 'pipe']});
    const item = {child, output: '', closed: once(child, 'close')}; running = item; history.push(item);
    child.stdout.on('data', chunk => {item.output += chunk;}); child.stderr.on('data', chunk => {item.output += chunk;});
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Access smoke product readiness deadline')), 10000);
      const inspect = () => {if (item.output.split('\n').some(line => {try {return JSON.parse(line).event === 'central.ready';} catch {return false;}})) {clearTimeout(timer); resolve();}};
      child.stdout.on('data', inspect);
      child.once('error', () => {clearTimeout(timer); reject(Error('Access smoke product spawn failed'));});
      child.once('close', () => {clearTimeout(timer); reject(Error('Access smoke product exited before readiness'));});
    });
    {
      const root = bundledWorkbenchDirectory();
      async function verify(file) {
        const response = await send(base + 'ui/' + (file === 'index.html' ? '' : file), undefined, undefined, 'GET');
        assert.equal(response.status, 200, `Workbench asset ${file}`);
        const served = Buffer.from(await response.arrayBuffer()), source = await readFile(join(root, file));
        if (file === 'index.html') {
          const html = served.toString('utf8');
          const tag = html.match(/<script type="application\/json" id="inspection-service-bootstrap">([\s\S]*?)<\/script>/);
          assert(tag, 'Same Workbench needs the explicit service bootstrap');
          const bootstrap = JSON.parse(tag[1]); assert.equal(bootstrap.endpoint, publicOrigin + base);
          assert.equal(html.replace(tag[0], ''), source.toString('utf8'));
        } else assert.deepEqual(served, source);
      }
      await verify('index.html');
      for (const entry of await readdir(join(root, 'assets'), {recursive: true, withFileTypes: true})) {
        if (!entry.isFile()) continue;
        const file = 'assets/' + join(entry.parentPath, entry.name).slice(join(root, 'assets').length + 1);
        if (file.endsWith('.map')) {
          assert.equal((await send(base + 'ui/' + file, undefined, undefined, 'GET')).status, 404, `Source map ${file} must stay private`);
        } else await verify(file);
      }
    }
  }
  async function stop() {
    const item = running; if (!item) return;
    if (item.child.exitCode === null && item.child.signalCode === null) item.child.kill('SIGTERM');
    let timeout;
    try {
      const result = await Promise.race([item.closed, new Promise((_, reject) => {timeout = setTimeout(() => reject(Error('Access smoke shutdown deadline')), 10000);})]);
      assert.deepEqual(result, [0, null]);
    } finally {clearTimeout(timeout);}
    running = undefined;
  }
  try {
    const inputPath = join(temporary, 'bootstrap.json');
    await writeFile(inputPath, JSON.stringify({id: 'access', name: 'Access smoke', reviewLabel: 'Access review', serverOrigin: publicOrigin,
      allowLoopbackHttp: true, developers: [{id: 'local', principalId: 'original-editor', origin}]}));
    await admin('init', undefined, directories); await admin('migrate', undefined, directories); await admin('bootstrap', inputPath, directories);
    const privatePath = join(directories.private, 'access-local.json'), privateBefore = await readFile(privatePath, 'utf8');
    const native = JSON.parse(privateBefore), managedPath = join(temporary, 'managed.json');
    projectPath = base + 'projects/' + native.projectId + '/';
    await writeFile(join(directories.private, 'project-secrets.json'), JSON.stringify({SMOKE_SUBMIT: submitToken, SMOKE_MANAGE: manageToken}), {mode: 0o600});
    await writeFile(managedPath, JSON.stringify({publicOrigin, basePath: base, server: {id: 'access-smoke', name: 'Access smoke'},
      projects: [{id: native.projectId, name: 'Smoke', inspection: true, allowedOrigins: [origin],
        credentials: {submit: 'SMOKE_SUBMIT', manage: 'SMOKE_MANAGE'}}]}));
    await admin('configure-projects', managedPath, directories);
    const configPath = join(directories.private, 'projects.json'), configBefore = await readFile(configPath, 'utf8');
    await start();
    const discovery = await feedback('discovery', {});
    assert.deepEqual(discovery.access, {mode: 'token'});
    assert.equal(discovery.actor.id, 'service:' + native.projectId + ':manage');
    assert.equal(discovery.project.id, native.projectId);
    assert.equal(discovery.inspection.mode, 'authenticated');
    const portable = await openFeedbackClient({endpoint: publicOrigin + projectPath, serverId: discovery.server.id,
      expectedActorId: discovery.actor.id, headers: {authorization: 'Bearer ' + manageToken, origin}});
    const spaceId = native.projectId;
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
    const image = await portable.uploadAttachment({spaceId, requestId: 'managed-context-image', name: 'context.png',
      mediaType: 'image/png', purpose: 'context-image', bytes: png});
    assert.equal(image.state, 'saved');
    const capture = {snapshot: {kind: 'component', basis: 'runtime', page: {url: 'https://subject.example', title: 'Subject'}, capturedAt: '2026-10-30T12:00:00.000Z',
      component: {id: 'original-component', displayName: 'Original'}, scope: {sessionId: 'original-runtime'}, gaps: []},
      visual: [{role: 'page', basis: 'runtime', capturedAt: '2026-10-30T12:00:00.000Z', mediaType: 'image/png', resourceId: image.attachment.resourceId}]};
    const importPath = projectPath + 'api/v1/context/import';
    const retainedResponse = await send(importPath, {capture}, manageToken); assert.equal(retainedResponse.status, 200);
    const retained = await retainedResponse.json(); assert.equal(retained.result.state, 'saved');
    const contextUrl = new URL(retained.readUrl), contextPath = contextUrl.pathname + contextUrl.search;
    const imagePath = projectPath + 'api/v1/context/image?resourceAddress=' + encodeURIComponent(retained.result.reference.resourceAddress) + '&index=0';
    const proof = Buffer.from('original attachment bytes');
    const upload = await portable.uploadAttachment({spaceId, requestId: 'managed-proof', name: 'proof.txt', mediaType: 'text/plain', bytes: proof});
    assert.equal(upload.state, 'saved');
    const oldInlineId = 'old-inline-attachment';
    assert.equal((await send(projectPath + 'api/v1/feedback-service/create', {requestId: oldInlineId,
      body: 'Old request must be rejected', contextRefs: [], attachments: [{name: 'proof.txt', mediaType: 'text/plain', bytesBase64: 'eA=='}]}, manageToken)).status, 400);
    assert.equal((await portable.lookupRequest({spaceId, requestId: oldInlineId})).state, 'not-found');
    const input = {requestId: 'managed-original', body: 'Managed Feedback [#1]',
      contextRefs: [{markerId: 1, reference: {...retained.result.reference, projectId: native.projectId}}],
      attachmentRefs: [{resourceId: upload.attachment.resourceId}]};
    const saved = await feedback('create', input); assert.equal(saved.state, 'saved');
    const original = await feedback('feedback', {feedbackId: saved.feedbackId});
    async function readback() {
      assert.deepEqual(await feedback('feedback', {feedbackId: saved.feedbackId}), original);
      assert.deepEqual((await feedback('request', {requestId: input.requestId})).result, saved);
      assert.equal(original.attachments.items[0].resourceId, upload.attachment.resourceId);
      assert.deepEqual((await portable.lookupAttachmentUpload({spaceId, requestId: 'managed-proof'})).result, upload);
      assert.equal((await feedback('attachments', {feedbackId: saved.feedbackId, resourceId: upload.attachment.resourceId})).bytesBase64, proof.toString('base64'));
      const snapshot = await send(contextPath + '&lane=snapshot', undefined, manageToken, 'GET'); assert.equal(snapshot.status, 200);
      assert.deepEqual((await snapshot.json()).value, capture.snapshot);
      assert.deepEqual(Buffer.from(await (await send(imagePath, undefined, manageToken, 'GET')).arrayBuffer()), png);
    }
    const ticket = {id: 'access-ticket', type: 'request', method: 'server.issue_connection_ticket', params: {projectId: native.projectId, profile: 'durable-v1', role: 'client', origin}};
    const ticketPath = projectPath + 'api/v1/connection-tickets';
    assert.equal((await send(ticketPath, ticket)).status, 401);
    await readback(); await stop(); await start(); await readback();
    for (const credential of [undefined, 'incorrect', native.clientCredential]) {
      assert.equal((await send(projectPath + 'api/v1/feedback-service/discovery', {}, credential)).status, 401);
      assert.equal((await send(contextPath, undefined, credential, 'GET')).status, 401);
      assert.equal((await send(importPath, {capture}, credential)).status, 401);
    }
    assert.equal((await feedback('discovery', {}, submitToken)).project.capabilities.read, false);
    assert.equal((await send(ticketPath, ticket, manageToken)).status, 401);
    const nativeTicket = await (await send(ticketPath, ticket, native.clientCredential)).json();
    assert.equal(nativeTicket.ok, true);
    {
      const socket = new WebSocket('ws://127.0.0.1:8822' + projectPath + 'client', {origin, handshakeTimeout: 5000});
      try {
        await once(socket, 'open', {signal: AbortSignal.timeout(5000)});
        const answer = once(socket, 'message', {signal: AbortSignal.timeout(5000)});
        socket.send(JSON.stringify({id: 'unified-auth', type: 'request', method: 'server.authenticate',
          params: {protocolVersion: PROTOCOL_VERSION, profile: 'durable-v1', role: 'client', ticket: nativeTicket.result.ticket}}));
        assert.equal(JSON.parse((await answer)[0].toString()).ok, true);
        const closed = once(socket, 'close', {signal: AbortSignal.timeout(5000)}); socket.close(); await closed;
      } finally {socket.terminate();}
    }
    await stop();
    assert.equal(await readFile(configPath, 'utf8'), configBefore); assert.equal(await readFile(privatePath, 'utf8'), privateBefore);
    for (const item of history) {
      for (const secret of [submitToken, manageToken, native.clientCredential, native.runtimeCredential]) assert.equal(item.output.includes(secret), false, 'Private credentials excluded from product logs');
      assert.equal(item.output.split('\n').filter(Boolean).map(line => JSON.parse(line)).filter(event => event.event === 'host.closed').length, 1);
    }
    console.log('PASS: managed product smoke, same Workbench, Feedback/Context restart readback, separate native tickets and WebSocket, unchanged private configuration.');
  } finally {
    for (const item of history) if (item.child.exitCode === null && item.child.signalCode === null) {item.child.kill('SIGKILL'); await item.closed;}
    await rm(temporary, {recursive: true, force: true});
  }
}

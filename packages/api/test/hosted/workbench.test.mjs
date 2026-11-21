import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer, request} from 'node:http';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServerServiceFoundation, createSqliteRepositories, migrateSqliteRepositories} from '@dancingai/api/inspection/node';
import {createHostedApi} from '../../dist/hosted/host.mjs';
import {createContextClient, ContextTransportError, contextReadUrl, contextImageUrl} from '@dancingai/api/context';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {openRemoteApiClient} from '../../dist/sdk/client.js';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

for (const scheme of ['loopback', 'https-proxy']) for (const basePath of ['/', '/team/tools/inspect/']) test(`${scheme} ${basePath}: same service mounts immutable Workbench, portable APIs and native tickets`, async t => {
  const root = await mkdtemp(join(tmpdir(), 'unified-service-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const workspaceRoot = join(root, 'workspace'), directory = join(root, 'workbench');
  await mkdir(workspaceRoot); await mkdir(join(directory, 'assets'), {recursive: true});
  // Clearly isolated synthetic build bytes exercise mounting; final Workbench rendering is consumer-owned.
  const html = '<!doctype html><title>Synthetic Workbench fixture</title><script type="module" src="./assets/app.js"></script>';
  await writeFile(join(directory, 'index.html'), html);
  await writeFile(join(directory, 'assets', 'app.js'), 'export const fixture = true;');
  const reserve = createServer(); await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = reserve.address().port; await new Promise(resolve => reserve.close(resolve));
  const publicOrigin = scheme === 'loopback' ? `http://127.0.0.1:${port}` : 'https://unified.example.test';
  const filename = join(root, 'inspection.sqlite'), operatorSecret = 'disposable-unified-service-operator-at-least-32-characters';
  await migrateSqliteRepositories({filename});
  const foundation = () => ({repositories: createSqliteRepositories({filename}), operatorSecret});
  const seed = createServerServiceFoundation(foundation()); await seed.open();
  const operator = seed.authenticateOperator(operatorSecret);
  const project = await seed.projects.create(operator, {name: 'Unified fixture', mutationId: 'fixture', allowedOrigins: [publicOrigin]});
  const credential = await seed.auth.createCredential(await seed.forProject(operator, project.id), {principalId: 'reviewer', preset: 'editor', issuanceId: 'reviewer'});
  await seed.dispose();
  const events = [];
  const host = await createHostedApi({host: '127.0.0.1', port, publicOrigin, basePath, logger: event => events.push(event), workbench: {directory},
    inspection: {mode: 'hosted', profile: 'durable-v1', foundation: foundation()},
    projects: [{projectId: project.id, database: join(root, 'feedback.sqlite'), workspaceRoot}],
    portable: {server: {id: 'unified', name: 'Unified fixture'}, projectId: project.id,
      space: {id: 'one', name: 'One', directory: 'annotations'}, allowedOrigins: [publicOrigin], access: {mode: 'public', actor: {id: 'service:fixture'}}}});
  t.after(() => host.close());
  const send = (path, body, method = body === undefined ? 'GET' : 'POST', native = false, headers = {}) => new Promise((resolve, reject) => {
    const call = request({hostname: '127.0.0.1', port, path: path === '/.well-known/inspection' ? path : basePath + path.slice(1), method, headers: {host: new URL(publicOrigin).host, origin: publicOrigin,
      'content-type': 'application/json', 'x-feedback-server-id': 'unified', ...(native ? {authorization: `Bearer ${typeof native === 'string' ? native : credential.token}`} : {}), ...headers}}, response => {
      const chunks = []; response.on('data', chunk => chunks.push(chunk));
      response.once('end', () => resolve(new Response(method === 'HEAD' ? null : Buffer.concat(chunks), {status: response.statusCode, headers: response.headers})));
    }); call.once('error', reject); call.end(body === undefined || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  });
  const entry = await send('/'); assert.equal(entry.status, 308); assert.equal(entry.headers.get('location'), basePath + 'ui/');
  const document = await (await send('/ui/')).text(); assert.match(document, /inspection-service-bootstrap/);
  assert.ok(document.includes(publicOrigin + basePath)); assert.ok(document.includes('Synthetic Workbench fixture'));
  assert.equal((await send('/ui/', undefined, 'HEAD')).headers.get('content-length'), String(Buffer.byteLength(document)));
  assert.match(await (await send('/ui/assets/app.js')).text(), /fixture = true/);
  assert.deepEqual((await (await send('/.well-known/inspection')).json()).endpoints, [publicOrigin + basePath]);
  await writeFile(join(directory, 'assets', 'app.js'), 'changed after acquisition');
  assert.match(await (await send('/ui/assets/app.js')).text(), /fixture = true/);
  const discovery = await (await send('/api/v1/feedback-service/discovery', {})).json();
  assert.equal(discovery.protocol, 'feedback-service/v5'); assert.equal(discovery.spaces[0].capabilities.observeCurrent, false);
  assert.equal(discovery.inspection.mode, 'authenticated');
  assert.deepEqual(discovery.inspection.spaceBindings, [{spaceId: 'one', projectId: project.id}]);
  assert.equal(Object.hasOwn(discovery.inspection, 'projects'), false);
  const saved = await (await send('/api/v1/feedback-service/create', {spaceId: 'one', requestId: 'same-origin', body: 'Same-origin original', contextRefs: []})).json();
  assert.equal(saved.state, 'saved');
  const withinMount = value => {
    const url = new URL(value);
    assert.equal(url.origin, publicOrigin); assert.ok(url.pathname.startsWith(basePath));
    return '/' + url.pathname.slice(basePath.length) + url.search;
  };
  // Keep the selected public HTTPS address while forwarding its exact mount to the disposable listener.
  const transport = {endpoint: host.endpoint, fetch: async incoming => send(withinMount(incoming.url),
    incoming.body ? Buffer.from(await incoming.arrayBuffer()) : undefined, incoming.method, false, Object.fromEntries(incoming.headers))};
  const feedback = await openFeedbackClient(transport);
  const upload = await feedback.uploadAttachment({spaceId: 'one', requestId: 'workbench-context-image', name: 'context.png', mediaType: 'image/png',
    bytes: Buffer.from(PNG, 'base64'), purpose: 'context-image'});
  assert.equal(upload.state, 'saved', JSON.stringify(upload));
  const originalUpload = await feedback.lookupAttachmentUpload({spaceId: 'one', requestId: 'workbench-context-image'});
  assert.deepEqual(originalUpload, {state: 'found', result: upload});
  const capture = {snapshot: {kind: 'component', basis: 'runtime', page: {url: publicOrigin, title: 'Fixture'}, capturedAt: '2026-11-04T00:00:00.000Z', component: {id: 'fixture', displayName: 'Fixture'}, scope: {sessionId: 'fixture'}, gaps: []},
    visual: [{basis: 'runtime', capturedAt: '2026-11-04T00:00:00.000Z', mediaType: 'image/png', resourceId: upload.attachment.resourceId}]};
  const context = createContextClient(transport);
  const retained = await context.importCapture({capture});
  assert.equal(retained.result.state, 'saved', JSON.stringify(retained));
  const readUrl = new URL(retained.readUrl), resourceAddress = retained.result.reference.resourceAddress;
  assert.equal(readUrl.origin, publicOrigin); assert.equal(readUrl.pathname, basePath + 'api/v1/context/read');
  assert.deepEqual([...readUrl.searchParams], [['resourceAddress', resourceAddress]]);
  const snapshot = await (await send(withinMount(contextReadUrl(retained.readUrl, 'snapshot')))).json();
  assert.equal(snapshot.state, 'available'); assert.deepEqual(snapshot.value, capture.snapshot);
  assert.deepEqual((await context.read({resourceAddress, lane: 'snapshot'})).value, capture.snapshot);
  const image = await send(withinMount(contextImageUrl(retained.readUrl, 0)));
  assert.equal(image.status, 200); assert.equal(image.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), Buffer.from(PNG, 'base64'));
  const native = await openRemoteApiClient({...transport, projectId: project.id, nativeCredential: credential.token});
  t.after(() => native.close());
  const nativeVisual = await native.client.context.read({resourceAddress, lane: 'visual'});
  assert.equal(nativeVisual.state, 'available');
  assert.equal(nativeVisual.value[0].base64, PNG);
  const [{resourceId: _reference, ...originalVisual}] = capture.visual;
  await assert.rejects(native.client.context.importCapture({capture: {...capture, visual: [{...originalVisual, base64: PNG}]}}), {code: 'BAD_REQUEST'});
  if (scheme === 'loopback' && basePath !== '/') {
    const wrongMount = new URL(retained.readUrl); wrongMount.pathname = '/other/api/v1/context/read';
    const wrongResource = new URL(retained.readUrl); wrongResource.searchParams.set('resourceAddress', 'contexts/other.yaml');
    for (const changed of [wrongMount, wrongResource]) {
      let dispatches = 0;
      const changedReply = createContextClient({endpoint: host.endpoint, fetch: async incoming => {
        dispatches++; assert.equal(incoming.url, host.endpoint + 'api/v1/context/import');
        assert.deepEqual(await incoming.json(), {capture});
        return Response.json({...retained, readUrl: changed.href});
      }});
      await assert.rejects(changedReply.importCapture({capture}), error => {
        assert.ok(error instanceof ContextTransportError); assert.deepEqual(error.originalRequest, {capture}); return true;
      });
      assert.equal(dispatches, 1, 'changed saved evidence must preserve the original intent without replay');
    }
  }
  const ticket = await (await send('/api/v1/connection-tickets', {id: 'ticket', type: 'request', method: 'server.issue_connection_ticket', params: {projectId: project.id, profile: 'durable-v1', role: 'client', origin: publicOrigin}}, 'POST', true)).json();
  assert.equal(ticket.ok, true, JSON.stringify(ticket));
  assert.equal((await send(`/records/feedback/${project.id}/annotations%2Foriginal`)).status, 200);
  assert.equal((await send('/api/unknown')).status, 404); assert.equal((await send('/ui/assets/missing.js')).status, 404);
  assert.equal((await send('/health')).status, 200);
  await host.close();
  assert(events.some(event => event.event === 'host.closed'));
});

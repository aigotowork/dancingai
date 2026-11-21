/** S3/C1-C5, S4/C4: a real public binding on an existing listener. Integration executes; fixture assets do not establish bundled UI acceptance. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, mkdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {createInspectionServiceBinding, createServiceLocator} from '@dancingai/api/binding';

for (const kind of ['files', 'sqlite']) test(`${kind}: prefixed session save, attachment, observation, host handback and borrowed close`, async t => {
  const root = await mkdtemp(join(tmpdir(), 'service-binding-public-')); await mkdir(join(root, 'annotations'));
  const owner = await createFeedback({cwd: root, workspaceRoot: root, configFile: false,
    storage: kind === 'files' ? {kind} : {kind, database: join(root, 'feedback.sqlite')}});
  let binding;
  const server = createServer((request, response) => {
    void (async () => {
      if (binding && await binding.handleRequest(request, response)) return;
      if (request.url === '/host/body') {const chunks = []; for await (const chunk of request) chunks.push(chunk); response.end(Buffer.concat(chunks)); return;}
      if (request.url === '/.well-known/inspection') {response.setHeader('content-type', 'application/json'); response.end(JSON.stringify(createServiceLocator([binding.endpoint]))); return;}
      response.end('host alive');
    })().catch(error => {response.writeHead(500).end(error.message);});
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {await binding?.close(); await new Promise(resolve => server.close(resolve)); await owner.close(); await rm(root, {recursive: true, force: true});});
  const origin = `http://127.0.0.1:${server.address().port}`;
  let observation, authorized = true, gate, gateEntered;
  binding = await createInspectionServiceBinding({mount: {publicOrigin: origin, basePath: '/team/tools/inspect/'}, server: {id: 'server', name: 'Server'},
    feedback: {kind: 'borrowed', owner, space: {id: 'space', name: 'Space', directory: 'annotations'}}, maxPendingRequests: 1, allowedOrigins: ['http://localhost:5432'],
    workbench: {kind: 'assets', assets: new Map([['/index.html', {contentType: 'text/html', body: Buffer.from('<html><head></head><body>Fixture</body></html>')}]])},
    access: {mode: 'session', async authenticate(request) {if (gate) {gateEntered(); await gate;} return request.headers.cookie === 'host_session=accepted' && authorized ? {id: 'alice'} : undefined;},
      async authorize() {return {read: true, create: true, reply: true, setStatus: true, ...(observation ? {observation} : {})};}},
  });
  const client = await openFeedbackClient({endpoint: binding.endpoint, serverId: 'server', headers: {cookie: 'host_session=accepted'}});
  assert.equal(client.discovery.access.mode, 'session');
  assert.equal(client.discovery.spaces[0].capabilities.observeCurrent, false);
  await assert.rejects(client.observeCurrent({spaceId: 'space'}), error => error.status === 403);
  const upload = await client.uploadAttachment({spaceId: 'space', requestId: 'upload-proof', name: 'proof.txt', mediaType: 'text/plain', bytes: Buffer.from('original attachment')});
  assert.equal(upload.state, 'saved');
  const saved = await client.createFeedback({spaceId: 'space', requestId: 'original', body: 'Session feedback', contextRefs: [],
    attachmentRefs: [{resourceId: upload.attachment.resourceId}]});
  assert.equal(saved.state, 'saved');
  // A cross-origin Page must see the same actor/request identity headers as a same-origin Workbench.
  const recovered = await fetch(binding.endpoint + 'api/v1/feedback-service/request', {method: 'POST',
    headers: {'content-type': 'application/json', cookie: 'host_session=accepted', origin: 'http://localhost:5432', 'x-feedback-server-id': 'server', 'x-feedback-actor-id': 'alice'},
    body: JSON.stringify({spaceId: 'space', requestId: 'original'})});
  assert.equal(recovered.status, 200);
  assert.equal(recovered.headers.get('access-control-allow-origin'), 'http://localhost:5432');
  assert.equal(recovered.headers.get('access-control-expose-headers'), 'x-feedback-request-id, x-feedback-actor-id');
  assert.equal(recovered.headers.get('x-feedback-actor-id'), 'alice');
  assert.equal((await recovered.json()).result.feedbackId, saved.feedbackId);
  const record = await client.readFeedback({spaceId: 'space', feedbackId: saved.feedbackId});
  const attachment = await client.readAttachment({spaceId: 'space', feedbackId: saved.feedbackId, resourceId: record.attachments.items[0].resourceId});
  assert.equal(Buffer.from(attachment.bytesBase64, 'base64').toString(), 'original attachment');
  observation = {population: 'owner', generation: 'session-policy-1'};
  const page = await client.observeCurrent({spaceId: 'space'}); assert.equal(page.state, 'page'); assert.ok(page.items.some(item => item.address === saved.feedbackId));
  const html = await (await fetch(binding.endpoint + 'ui/')).text(); assert.match(html, /inspection-service-bootstrap/); assert.ok(html.includes(binding.endpoint));
  assert.equal((await fetch(binding.endpoint + 'ui/unknown.js')).status, 404);
  assert.equal((await fetch(binding.endpoint + 'api/unknown')).status, 404);
  assert.equal(await (await fetch(origin + '/host/body', {method: 'POST', body: 'untouched body'})).text(), 'untouched body');
  assert.deepEqual((await (await fetch(origin + '/.well-known/inspection')).json()).endpoints, [binding.endpoint]);
  let release; gate = new Promise(resolve => {release = resolve;});
  const entered = new Promise(resolve => {gateEntered = resolve;});
  const pending = client.discover(); await entered;
  assert.equal(await (await fetch(origin + '/host/body', {method: 'POST', body: 'host while busy'})).text(), 'host while busy');
  release(); await pending; gate = undefined;
  authorized = false;
  await assert.rejects(client.readFeedback({spaceId: 'space', feedbackId: saved.feedbackId}), error => error.status === 401);
  await binding.close(); await binding.close();
  assert.equal(await (await fetch(origin + '/host/health')).text(), 'host alive');
  const stillBorrowed = await owner.service.queries.read(saved.feedbackId);
  assert.equal(stillBorrowed.items[0].state, 'valid');
});

test('two owned mounts retain separate identities and closing one leaves the host and the other service available', async t => {
  const root = await mkdtemp(join(tmpdir(), 'binding-two-mounts-'));
  for (const directory of ['one', 'two']) await mkdir(join(root, directory));
  const bindings = [];
  const server = createServer((request, response) => {
    void (async () => {for (const binding of bindings) if (await binding.handleRequest(request, response)) return; response.end('host alive');})().catch(() => {if (!response.headersSent) response.writeHead(503); response.end();});
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {await Promise.all(bindings.map(binding => binding.close())); await new Promise(resolve => server.close(resolve)); await rm(root, {recursive: true, force: true});});
  const origin = `http://127.0.0.1:${server.address().port}`;
  for (const id of ['one', 'two']) bindings.push(await createInspectionServiceBinding({mount: {publicOrigin: origin, basePath: `/services/${id}/`}, server: {id, name: id}, workbench: false,
    feedback: {kind: 'owned', input: {cwd: join(root, id), workspaceRoot: join(root, id), configFile: false, storage: {kind: 'files'}}, space: {id: 'space', name: 'Space', directory: '.'}},
    access: {mode: 'public', async authenticate() {return {id: 'same-reader'};}, async authorize() {return {read: true, create: true, reply: true, setStatus: true};}},
  }));
  const one = await openFeedbackClient({endpoint: bindings[0].endpoint, serverId: 'one'});
  const two = await openFeedbackClient({endpoint: bindings[1].endpoint, serverId: 'two'});
  const input = {spaceId: 'space', requestId: 'same-request', contextRefs: []};
  const first = await one.createFeedback({...input, body: 'Only first owner'});
  const second = await two.createFeedback({...input, body: 'Only second owner'});
  assert.equal(first.state, 'saved'); assert.equal(second.state, 'saved');
  assert.equal((await one.readFeedback({spaceId: 'space', feedbackId: first.feedbackId})).record.record.content, 'Only first owner');
  assert.equal((await two.readFeedback({spaceId: 'space', feedbackId: second.feedbackId})).record.record.content, 'Only second owner');
  await assert.rejects(openFeedbackClient({endpoint: bindings[1].endpoint, serverId: 'one'}), error => error.status === 409);
  await bindings[0].close();
  assert.equal((await two.readFeedback({spaceId: 'space', feedbackId: second.feedbackId})).record.record.content, 'Only second owner');
  assert.equal(await (await fetch(origin + '/host/health')).text(), 'host alive');
});

for (const kind of ['files', 'sqlite']) test(`${kind}: failed asset acquisition releases an already-created owned provider`, async t => {
  const root = await mkdtemp(join(tmpdir(), 'binding-startup-release-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const input = {cwd: root, workspaceRoot: root, configFile: false, storage: kind === 'files' ? {kind} : {kind, database: join(root, 'feedback.sqlite')}};
  await assert.rejects(createInspectionServiceBinding({mount: {publicOrigin: 'http://127.0.0.1:8823'}, server: {id: 'failed', name: 'Failed'},
    feedback: {kind: 'owned', input, space: {id: 'one', name: 'One', directory: '.'}}, workbench: {kind: 'directory', directory: join(root, 'missing-assets')},
    access: {mode: 'public', async authenticate() {return {id: 'reader'};}, async authorize() {return {read: true, create: true, reply: true, setStatus: true};}},
  }));
  const reopened = await createFeedback(input);
  try {
    const created = await reopened.service.create('after-failure.yaml', {metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}}, content: 'Provider can be reacquired after failed composition'});
    assert.equal(created.ok, true);
  } finally {await reopened.close();}
});

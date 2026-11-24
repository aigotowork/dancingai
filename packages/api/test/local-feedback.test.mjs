import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLocalFeedbackApplication} from '../dist/local-feedback/node.js';
import {openLocalFeedbackClient, LocalFeedbackTransportError} from '../dist/local-feedback/client.js';
import {createFeedback} from '@dancingai/feedback/node';

const pageOrigin = 'http://localhost:4301';
const extensionOrigin = 'chrome-extension://' + 'a'.repeat(32);
const intent = (requestId, content = 'Save button overlaps') => ({requestId, content, observation: {capturedAt: new Date().toISOString(), selection: {type: 'element', selector: '#save'}, facts: {text: 'Save'}}, materials: [{name: 'screenshot', state: 'available', mediaType: 'image/png', base64: Buffer.from('actual acquired bytes').toString('base64')}, {name: 'source', state: 'unavailable', reason: 'No source mapping'}]});
async function fixture(t, rootOptions = {}) {
  const root = await mkdtemp(join(tmpdir(), 'api-native-file-'));
  await mkdir(join(root, 'admin'));
  const hosts = [];
  const open = async () => {
    const host = await createLocalFeedbackApplication({roots: [{directory: root, pageOrigins: [pageOrigin], ...rootOptions}], extensionOrigins: [extensionOrigin]});
    hosts.push(host); const origin = await host.start(); return {host, origin};
  };
  t.after(async () => {for (const host of hosts) {await host.close(); const closed = await host.whenClosed(); assert.equal(closed.providersClosed, true);} await rm(root, {recursive: true, force: true});});
  const current = await open();
  const connect = (origin = current.origin, clientOrigin = pageOrigin) => openLocalFeedbackClient({origin, clientOrigin});
  const connection = await connect();
  const bind = async (directory = 'admin', documentId = 'document-one') => connection.bind({rootId: connection.session.roots[0].rootId, directory, document: {documentId, url: pageOrigin + '/settings'}});
  return {root, ...current, open, connect, connection, bind};
}

test('large unrelated files never widen direct post-save reads or hide external query failure', async t => {
  const f = await fixture(t), selected = await f.bind('.');
  const saved = await selected.save(intent('large-root-save'));
  assert.equal(saved.state, 'saved');
  const files = await createFeedback({storage: {kind: 'files'}, cwd: f.root, workspaceRoot: f.root});
  t.after(() => files.close());
  const external = await files.service.create('admin/answer.yaml', {metadata: {schema: 'feedback-response', reply_to: '../' + saved.address}, content: 'Reply in another directory'});
  assert.equal(external.ok, true);
  const original = await readFile(join(f.root, '.icomments/comments.yaml'));
  assert.equal((await selected.discussion({address: saved.address})).responses.items.length, 1);
  // This input alone exceeds the listener's full-read budget, before parsing.
  await writeFile(join(f.root, 'unrelated.log'), 'x'.repeat(9 * 1024 * 1024));
  const [list, record, responses, subtree] = await Promise.all([
    selected.list({scope: 'directory'}), selected.read({address: saved.address}), selected.responses({address: saved.address, refresh: 'force'}), selected.list({scope: 'subtree'}),
  ]);
  assert.equal(list.items[0].address, saved.address);
  assert.equal(record.items[0].record.content, 'Save button overlaps');
  for (const result of [list, record]) {
    assert.equal(result.direct.kind, 'direct');
    assert.equal(result.observations, undefined);
    assert.equal(result.coverage.omissions.some(item => item.reason === 'nearby_read'), false);
    assert.equal(result.direct.paths.some(path => path === 'unrelated.log'), false);
  }
  // An indexed result either includes the actual remote reply, or reports its own
  // failure/incomplete coverage; the API cannot substitute a nearby empty thread.
  if (!('error' in responses)) {
    assert.equal(responses.coverage.omissions.some(item => item.reason === 'nearby_read'), false);
    assert.ok(!responses.coverage.complete || responses.items.some(item => item.address === 'admin/answer.yaml'));
  }
  if (!('error' in subtree)) assert.equal(subtree.direct, undefined);
  const links = await selected.resources({address: saved.address});
  const screenshot = links.value.items.find(item => item.resource?.record.metadata.name === 'screenshot').resource;
  assert.equal((await selected.readResource({address: saved.address, resource: screenshot.address})).value.state, 'bytes');
  const page = await selected.materials({address: saved.address});
  assert.equal(page.document.documentId, 'document-one');
  assert.equal(page.gaps.some(gap => gap.startsWith('Original page Resource is missing')), false);
  assert.deepEqual(await readFile(join(f.root, '.icomments/comments.yaml')), original);
  assert.equal((await f.connect()).session.instanceId, f.connection.session.instanceId);
  await rm(join(f.root, 'unrelated.log'));
  const recovered = await selected.discussion({address: saved.address, refresh: 'force'});
  assert.equal(recovered.responses.items.length, 1);
  assert.equal(recovered.responses.coverage.omissions.some(item => item.reason === 'nearby_read'), false);
});

test('two clients share one native Annotation, real material, CLI reply/status and restart reads', async t => {
  const f = await fixture(t);
  let wire;
  const client = await openLocalFeedbackClient({origin: f.origin, clientOrigin: pageOrigin, fetch: async (url, init) => {
    const response = await fetch(url, init);
    if (JSON.parse(init.body).method === 'save') wire = await response.clone().json();
    return response;
  }});
  const selected = await client.bind({rootId: client.session.roots[0].rootId, directory: 'admin', document: {documentId: 'document-one', url: pageOrigin + '/settings'}});
  const saved = await selected.save(intent('save-1'));
  assert.equal(saved.state, 'saved', JSON.stringify(saved));
  assert.match(saved.address, /^admin\/\.icomments\/comments\.yaml#comments\/c100$/);
  assert.equal(saved.gaps.length, 1);
  // The original v2 success decoder requires this exact wire literal.
  assert.equal(wire.protocol, 'local-feedback/v2');
  assert.equal(wire.result.state, 'saved');
  assert.equal(wire.result.recipe.executable, 'icomment');
  assert.match(wire.result.recipe.command, /^icomment file get /);
  assert.equal(saved.recipe.executable, 'dancingai');
  assert.equal(saved.recipe.command, 'dancingai' + wire.result.recipe.command.slice('icomment'.length));
  assert.deepEqual(saved.recipe.argv, wire.result.recipe.argv);
  assert.equal(saved.recipe.address, saved.address);
  assert.equal(saved.recipe.workspace, await realpath(f.root));
  const content = await readFile(join(f.root, 'admin/.icomments/comments.yaml'), 'utf8');
  assert.match(content, /Save button overlaps/);
  const list = await selected.list({scope: 'directory'});
  assert.equal(list.items.length, 1);
  assert.equal(list.diagnostics.length, 0, JSON.stringify(list.diagnostics));
  const replay = await selected.save(intent('save-1', 'Changed intent must not dispatch'));
  // Captured timestamp is part of intent; a changed retry must not dispatch.
  assert.equal(replay.state, 'refused');
  const original = intent('save-2', 'Original immutable request');
  const second = await selected.save(original), duplicate = await selected.save(original);
  assert.deepEqual(second, duplicate);
  const page = await selected.materials({address: saved.address});
  assert.equal('materials' in page, false);
  const links = await selected.resources({address: saved.address});
  const screenshot = links.value.items.find(item => item.resource?.record.metadata.name === 'screenshot').resource;
  const read = await selected.readResource({address: saved.address, resource: screenshot.address});
  assert.equal(Buffer.from(read.value.base64, 'base64').toString(), 'actual acquired bytes');
  const files = await createFeedback({storage: {kind: 'files'}, cwd: f.root, workspaceRoot: f.root});
  t.after(() => files.close());
  assert.equal((await files.createReply({to: saved.address, content: 'Fixed from local file client', author: 'Agent'})).ok, true);
  assert.equal((await files.service.setStatus(saved.address, 'addressed')).ok, true);
  const browser = await f.connect(f.origin, extensionOrigin);
  const other = await browser.bind({rootId: browser.session.roots[0].rootId, directory: 'admin', document: {documentId: 'extension-document', url: 'https://ordinary.example/settings'}});
  const refreshed = await other.discussion({address: saved.address});
  assert.equal(refreshed.record.items[0].record.metadata.status, 'addressed');
  assert.equal(refreshed.responses.items[0].read.record.content, 'Fixed from local file client');
  assert.equal((await other.reply({requestId: 'browser-reply', address: saved.address, content: 'Verified in browser'})).state, 'saved');
  await selected.revoke({});
  assert.equal((await selected.save(intent('after-revoke'))).state, 'refused');
  await f.host.close();
  const restarted = await f.open(), newConnection = await f.connect(restarted.origin);
  assert.notEqual(newConnection.session.instanceId, f.connection.session.instanceId);
  assert.notEqual(newConnection.session.roots[0].rootId, f.connection.session.roots[0].rootId);
  const directory = await newConnection.bind({rootId: newConnection.session.roots[0].rootId, directory: 'admin'});
  assert.equal((await directory.read({address: saved.address})).items[0].record.metadata.status, 'addressed');
  assert.equal((await directory.materials({address: saved.address})).document.documentId, 'document-one');
  assert.equal((await directory.readResource({address: saved.address, resource: screenshot.address})).value.digest, screenshot.record.metadata.digest);
  assert.equal((await directory.save(intent('no-document'))).state, 'refused');
});

test('root/Origin/Document, paths and material relationship reject wider authority', async t => {
  let current = true;
  const f = await fixture(t, {admitDocument: () => current});
  await assert.rejects(f.connect(f.origin, 'https://unconfigured.example'));
  await assert.rejects(f.connection.bind({rootId: 'guessed-root', directory: '.'}));
  await assert.rejects(f.connection.bind({rootId: f.connection.session.roots[0].rootId, directory: '../'}));
  await assert.rejects(f.connection.bind({rootId: f.connection.session.roots[0].rootId, directory: 'admin', document: {documentId: 'wrong-origin', url: 'https://other.example/'}}));
  await symlink(tmpdir(), join(f.root, 'outside'));
  await assert.rejects(f.connection.directories({rootId: f.connection.session.roots[0].rootId, directory: 'outside'}));
  const selected = await f.bind(), saved = await selected.save(intent('permitted'));
  assert.equal(saved.state, 'saved');
  await assert.rejects(selected.read({address: '../outside.yaml'}));
  assert.equal((await selected.readResource({address: saved.address, resource: 'secrets.yaml'})).ok, false);
  const raw = await fetch(f.origin + '/api/v1/local-feedback/rpc', {method: 'POST', headers: {origin: pageOrigin, 'content-type': 'application/json'}, body: JSON.stringify({protocol: 'local-feedback/v2', callId: 'forged', instanceId: f.connection.session.instanceId, bindingId: selected.binding.bindingId, documentId: 'other-document', method: 'save', input: intent('forged')})});
  assert.equal(raw.status, 403);
  current = false;
  assert.equal((await selected.save(intent('withdrawn'))).state, 'refused');
  await assert.rejects(selected.read({address: saved.address}), error => error instanceof LocalFeedbackTransportError && error.outcome === 'not-admitted');
});

test('partial attachment failures save one Annotation, external edits refresh, digest changes stay visible', async t => {
  const f = await fixture(t), selected = await f.bind();
  const input = intent('partial'); input.materials[0].base64 = 'not base64';
  const saved = await selected.save(input);
  assert.equal(saved.state, 'saved', JSON.stringify(saved));
  assert.equal(saved.materials.find(item => item.name === 'screenshot').state, 'unavailable');
  const file = join(f.root, 'admin/.icomments/comments.yaml');
  await writeFile(file, (await readFile(file, 'utf8')).replace('Save button overlaps', 'Manually edited comment'));
  assert.equal((await selected.read({address: saved.address})).items[0].record.content, 'Manually edited comment');
  const observation = saved.materials.find(item => item.state === 'saved');
  await writeFile(join(f.root, observation.path), 'changed material');
  assert.equal((await selected.readResource({address: saved.address, resource: observation.resource})).ok, false);
});

test('lost save reply remains unknown without automatic replay', async t => {
  const f = await fixture(t);
  let saves = 0;
  const connection = await openLocalFeedbackClient({origin: f.origin, clientOrigin: pageOrigin, fetch: async (url, init) => {
    const result = await fetch(url, init);
    if (JSON.parse(init.body).method === 'save') {saves++; await result.arrayBuffer(); throw new Error('Lost reply');}
    return result;
  }});
  const selected = await connection.bind({rootId: connection.session.roots[0].rootId, directory: 'admin', document: {documentId: 'lost-document', url: pageOrigin}});
  const saved = await selected.save(intent('lost'));
  assert.equal(saved.state, 'unknown'); assert.equal(saves, 1);
  const reader = await f.bind(); assert.equal((await reader.list({scope: 'directory'})).items.length, 1);
});

test('revoking a grant while Document admission waits prevents queued publication', async t => {
  let resume; const paused = new Promise(resolve => {resume = resolve;}); let entered; const waiting = new Promise(resolve => {entered = resolve;});
  let pause = false;
  const f = await fixture(t, {admitDocument: async () => {if (pause) {entered(); await paused;} return true;}});
  const selected = await f.bind(), input = intent('waiting-document'); pause = true;
  const saving = selected.save(input); await waiting;
  await selected.revoke({}); pause = false; resume();
  const result = await saving;
  assert.equal(result.state, 'refused');
  const reader = await f.bind(); assert.equal((await reader.list({scope: 'directory'})).items.length, 0);
});

test('native host closes admission immediately and drains admitted material selection', async t => {
  let resume; const paused = new Promise(resolve => {resume = resolve;}); let entered; const waiting = new Promise(resolve => {entered = resolve;});
  let pause = false;
  const f = await fixture(t, {admitDocument: async () => {if (pause) {entered(); await paused;} return true;}});
  const selected = await f.bind(), input = intent('closing-document'); pause = true;
  const saving = selected.save(input); await waiting;
  const closing = f.host.close();
  assert.equal(f.host.origin(), undefined);
  resume(); await saving;
  const result = await closing; assert.equal(result.drained, true); assert.equal(result.providersClosed, true);
});

test('Admin-root save retains the same target, materials and discussion from parent-root HTTP and CLI', async t => {
  const parent = await mkdtemp(join(tmpdir(), 'api-nested-roots-')), admin = join(parent, 'admin'); await mkdir(admin);
  const host = await createLocalFeedbackApplication({roots: [{directory: parent}, {directory: admin}]});
  t.after(async () => {await host.close(); await host.whenClosed(); await rm(parent, {recursive: true, force: true});});
  const origin = await host.start(), connection = await openLocalFeedbackClient({origin, clientOrigin: origin});
  const childRoot = connection.session.roots.find(root => root.label === 'admin'), parentRoot = connection.session.roots.find(root => root.rootId !== childRoot.rootId);
  const child = await connection.bind({rootId: childRoot.rootId, directory: '.', document: {documentId: 'nested', url: 'https://ordinary.example/'}});
  const saved = await child.save(intent('nested-save')); assert.equal(saved.state, 'saved', JSON.stringify(saved));
  const reader = await connection.bind({rootId: parentRoot.rootId, directory: 'admin'}), address = 'admin/' + saved.address;
  const selected = await reader.read({address});
  assert.ok(selected.items[0].record.metadata.target.ref.startsWith('./'));
  const materials = await reader.resources({address});
  const screenshot = materials.value.items.find(item => item.resource?.record.metadata.name === 'screenshot').resource;
  assert.equal(screenshot.location.file, 'admin/' + saved.materials.find(item => item.name === 'screenshot').path);
  const bytes = await reader.readResource({address, resource: screenshot.address});
  assert.equal(Buffer.from(bytes.value.base64, 'base64').toString(), 'actual acquired bytes');
  const {execFile} = await import('node:child_process'), {promisify} = await import('node:util');
  const cli = new URL('../../../hosts/cli/src/cli.mjs', import.meta.url);
  const command = await promisify(execFile)(process.execPath, [cli.pathname, 'file', 'get', '--workspace', parent, '--format', 'json', '--', address], {maxBuffer: 4 * 1024 * 1024});
  assert.match(command.stdout, /Save button overlaps/);
  const parentFiles = await createFeedback({storage: {kind: 'files'}, cwd: parent, workspaceRoot: parent});
  t.after(() => parentFiles.close());
  const annotations = await parentFiles.service.queries.summaries({kind: 'annotations', match: 'all'});
  assert.equal(annotations.items[0].target.address, 'admin/' + saved.target);
  assert.equal(annotations.items[0].target.resolution, 'resolved');
  const linked = await parentFiles.materials(address);
  assert.ok(linked.items.some(item => item.address === screenshot.location.file));
  assert.equal((await parentFiles.createReply({to: address, content: 'Reply through repository root'})).ok, true);
  const discussion = await child.discussion({address: saved.address});
  assert.equal(discussion.responses.items[0].read.record.content, 'Reply through repository root');
});

test('one native listener mounts real Inspection with separate page/client Origin and instance admission', async t => {
  const {createLocalInspectionBinding} = await import('@dancingai/api/inspection/node');
  const {WebSocket} = await import('ws');
  const {once} = await import('node:events');
  const root = await mkdtemp(join(tmpdir(), 'api-native-inspection-'));
  const inspection = createLocalInspectionBinding({projectId: 'actual-runtime-namespace', storageDir: join(root, 'inspection')});
  const host = await createLocalFeedbackApplication({roots: [{directory: root, pageOrigins: [pageOrigin]}], inspection, runtimeOrigins: ['http://localhost:4302'], pageClientOrigins: [pageOrigin]});
  t.after(async () => {await host.close(); await host.whenClosed(); await rm(root, {recursive: true, force: true});});
  const origin = await host.start(), connection = await openLocalFeedbackClient({origin, clientOrigin: pageOrigin});
  assert.deepEqual(connection.session.inspection, {clientPath: '/client'});
  assert.deepEqual(await connection.runtimeSessions({}), []);
  const {RPC_METHODS, PROTOCOL_VERSION} = await import('@dancingai/inspection-contracts/protocol');
  const runtime = new WebSocket(origin.replace('http:', 'ws:') + '/runtime', {origin: 'http://localhost:4302'}); t.after(() => runtime.terminate()); await once(runtime, 'open');
  const registered = once(runtime, 'message');
  runtime.send(JSON.stringify({id: 'native-register', type: 'request', method: RPC_METHODS.runtimeRegister, params: {role: 'runtime', protocolVersion: PROTOCOL_VERSION, appName: 'Native API scene', route: '/settings'}}));
  const registration = JSON.parse(String((await registered)[0])); assert.equal(registration.ok, true);
  const sessions = await connection.runtimeSessions({}); assert.equal(sessions[0].id, registration.result.id); assert.equal(sessions[0].projectId, 'actual-runtime-namespace');
  const url = origin.replace('http:', 'ws:') + '/client?instanceId=' + connection.session.instanceId;
  const socket = new WebSocket(url, {origin: pageOrigin}); socket.on('error', () => {}); t.after(() => socket.terminate()); await once(socket, 'open');
  for (const [endpoint, caller] of [[url.replace(connection.session.instanceId, 'old-instance'), pageOrigin], [url, 'http://localhost:4302']]) {
    const rejected = new WebSocket(endpoint, {origin: caller}); const [error] = await once(rejected, 'error'); assert.match(error.message, /403/); rejected.terminate();
  }
  const preflight = await fetch(origin + '/api/v1/local-feedback/rpc', {method: 'OPTIONS', headers: {origin: pageOrigin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type'}});
  assert.equal(preflight.status, 204); assert.equal(preflight.headers.get('access-control-allow-origin'), pageOrigin);
  assert.equal((await fetch(origin + '/api/v1/session')).status, 404);
  socket.terminate();
});

test('native composition failure closes the supplied Inspection provider before returning', async () => {
  let closed = 0;
  const inspection = {httpRoutes: [], websocketPaths: [], open: async () => {}, close: async () => {closed++;}, handleRequest: () => false, handleUpgrade: () => false, listSessions: () => []};
  await assert.rejects(createLocalFeedbackApplication({roots: [{directory: 'relative-root'}], inspection}), /absolute/);
  assert.equal(closed, 1);
});

test('empty page feedback is not rescued by automatic evidence when user content import fails', async t => {
  const f = await fixture(t), selected = await f.bind();
  const request = intent('content-failed', '');
  request.materials = [{name: 'original-user-image.png', purpose: 'content', state: 'available', mediaType: 'image/png', base64: 'malformed'}, {name: 'automatic.png', purpose: 'evidence', state: 'available', mediaType: 'image/png', base64: 'AQID'}];
  const saved = await selected.save(request);
  assert.equal(saved.state, 'refused');
  assert.match(saved.message, /No user-added content/);
  assert.ok(saved.materials.some(item => item.name === 'automatic.png' && item.state === 'saved'));
  assert.equal((await selected.list({scope: 'directory'})).items.length, 0);
});

test('directory, subtree and target list transports contain bounded summaries while selection reads the complete original', async t => {
  const f = await fixture(t), selected = await f.bind('.');
  await writeFile(join(f.root, 'source.ts'), 'export const source = true;');
  const content = 'Large original body 中文 '.repeat(12000);
  for (let index = 0; index < 4; index++) await writeFile(join(f.root, `entry-${index}.md`), `---\nschema: feedback-annotation\ndescription: Bounded description ${index}\nstatus: open\ntarget: {kind: file, ref: source.ts}\n---\n${content}`);
  await writeFile(join(f.root, 'invalid.md'), '---\nschema: feedback-annotation\ndescription: Invalid readable model\ntarget: {kind: file, ref: source.ts}\n---\nOriginal invalid body');
  const direct = await selected.list({scope: 'directory', limit: 20});
  const subtree = await selected.list({scope: 'subtree', limit: 20});
  const target = await selected.target({file: 'source.ts', includeAncestors: true, limit: 20});
  for (const value of [direct, subtree, target]) {
    assert.equal('error' in value, false, JSON.stringify(value));
    assert.ok(value.items.some(item => item.address === 'entry-0.md'));
    for (const item of value.items) {
      assert.equal(item.kind, 'summary'); assert.equal('record' in item, false); assert.equal('content' in item, false);
      assert.equal(typeof item.fingerprint, 'string');
      if (item.preview) assert.ok(Array.from(item.preview.text).length <= 160);
    }
    assert.ok(Buffer.byteLength(JSON.stringify(value.items)) < 16000);
  }
  assert.equal(direct.direct.kind, 'direct'); assert.equal(subtree.direct, undefined);
  assert.equal(direct.items.find(item => item.address === 'invalid.md').model, 'invalid');
  assert.ok(target.items.filter(item => item.address.startsWith('entry-')).every(item => item.applicability === 'direct'));
  const chosen = subtree.items.find(item => item.address === 'entry-0.md');
  await writeFile(join(f.root, chosen.address), `---\nschema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: source.ts}\n---\nFresh detail ${content}`);
  const detail = await selected.read({address: chosen.address});
  assert.equal(detail.items[0].record.content, 'Fresh detail ' + content);
  assert.notEqual(detail.items[0].fingerprint, chosen.fingerprint);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLocalFeedbackApplication} from '../dist/local-feedback/node.js';
import {openLocalFeedbackClient, prepareLocalFeedbackResource} from '../dist/local-feedback/client.js';
import {createFeedback} from '@dancingai/feedback/node';

const pageOrigin = 'http://localhost:4301';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aO7sAAAAASUVORK5CYII=', 'base64');
async function fixture(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'api-resources-')), admin = join(root, 'admin'); await mkdir(admin);
  const hosts = [];
  const open = async () => {
    const host = await createLocalFeedbackApplication({roots: [{directory: root, pageOrigins: [pageOrigin], ...options}, {directory: admin, pageOrigins: [pageOrigin]}]});
    hosts.push(host); const origin = await host.start();
    const connection = await openLocalFeedbackClient({origin, clientOrigin: pageOrigin});
    const selected = await connection.bind({rootId: connection.session.roots[0].rootId, directory: 'admin'});
    return {host, origin, connection, selected};
  };
  t.after(async () => {for (const host of hosts) {await host.close(); assert.equal((await host.whenClosed()).providersClosed, true);} await rm(root, {recursive: true, force: true});});
  return {root, admin, open, ...await open()};
}
async function imported(client, name, bytes, mediaType = 'application/octet-stream') {
  const input = await prepareLocalFeedbackResource({name, bytes, mediaType});
  const answer = await client.importResource(input);
  assert.equal(answer.state, 'returned', JSON.stringify(answer));
  assert.equal(answer.result.ok, true, JSON.stringify(answer));
  assert.deepEqual(answer.result.steps.map(step => step.effect), ['saved', 'saved']);
  return {input, resource: answer.result.value};
}
const saved = result => {assert.equal(result.state, 'saved', JSON.stringify(result)); return result.address;};

test('ordinary files and images create resource-only messages, shared links, outputs and explicit detach', async t => {
  const f = await fixture(t), client = f.selected;
  const image = await imported(client, '参考图.png', png, 'image/png');
  const binary = await imported(client, 'report.bin', Uint8Array.from([0, 255, 10, 128]));
  const empty = await imported(client, 'empty.txt', new Uint8Array(), 'text/plain');
  assert.equal((await client.list({scope: 'directory'})).items.length, 0, 'import does not publish a comment');
  const address = saved(await client.createAnnotation({requestId: 'image-only', content: '', resources: [image.resource.address]}));
  assert.equal((await client.read({address})).items[0].record.content, '');
  assert.equal(await client.materials({address}), null, 'ordinary attachment has no invented page');
  const reply = saved(await client.reply({requestId: 'reply-file', address, content: '', resources: [binary.resource.address]}));
  const outputs = await client.resources({address: reply});
  assert.equal(outputs.value.field, 'outputs');
  assert.equal(outputs.value.items[0].address, binary.resource.address);
  assert.equal((await client.read({address})).items[0].record.metadata.status, 'open');
  const second = saved(await client.createAnnotation({requestId: 'shared', content: 'Second message', resources: [image.resource.address]}));
  saved(await client.attachResource({requestId: 'append', address, resource: binary.resource.address}));
  saved(await client.attachResource({requestId: 'append-duplicate', address, resource: binary.resource.address}));
  assert.equal((await client.resources({address})).value.items.length, 2);
  saved(await client.detachResource({requestId: 'detach', address, resource: image.resource.address}));
  assert.equal((await client.readResource({address, resource: image.resource.address})).ok, false, 'removed relation withdraws bytes');
  const shared = await client.readResource({address: second, resource: image.resource.address});
  assert.deepEqual(Buffer.from(shared.value.base64, 'base64'), png);
  assert.equal((await client.detachResource({requestId: 'last', address, resource: binary.resource.address})).state, 'refused');
  assert.equal((await client.createAnnotation({requestId: 'empty-message', content: ''})).state, 'refused');
  assert.equal((await client.reply({requestId: 'empty-reply', address, content: ''})).state, 'refused');
  saved(await client.attachResource({requestId: 'empty-file', address, resource: empty.resource.address}));
  const zero = await client.readResource({address, resource: empty.resource.address});
  assert.equal(zero.ok, true); assert.equal(zero.value.byteLength, 0); assert.equal(zero.value.base64, '');
  assert.deepEqual(await readFile(join(f.root, image.resource.location.file)), png, 'detach does not delete shared bytes');
  const files = await createFeedback({storage: {kind: 'files'}, cwd: f.root, workspaceRoot: f.root});
  t.after(() => files.close());
  const cliResource = await files.importResource({directory: 'admin', name: 'from-files.dat', mediaType: 'application/octet-stream', bytes: new Uint8Array([42])});
  assert.equal(cliResource.ok, true);
  const external = await files.createReply({to: address, content: '', outputs: [cliResource.value.address]});
  assert.equal(external.ok, true);
  assert.equal((await client.readResource({address: external.value.address, resource: cliResource.value.address})).value.base64, 'Kg==');
});

test('child-root import is the same durable bytes after parent-root restart; missing and changed remain failures', async t => {
  const f = await fixture(t);
  const child = await f.connection.bind({rootId: f.connection.session.roots[1].rootId, directory: '.'});
  const file = await imported(child, 'original.png', png, 'image/png');
  const childAddress = saved(await child.createAnnotation({requestId: 'child', content: '', resources: [file.resource.address]}));
  await f.host.close();
  const next = await f.open(), address = 'admin/' + childAddress, resource = 'admin/' + file.resource.address;
  const linked = await next.selected.resources({address}); assert.equal(linked.value.items[0].address, resource);
  const content = await next.selected.readResource({address, resource});
  assert.deepEqual(Buffer.from(content.value.base64, 'base64'), png);
  const filePath = join(f.root, content.value.file);
  await writeFile(filePath, Buffer.alloc(png.length, 0));
  const changed = await next.selected.readResource({address, resource});
  assert.equal(changed.ok, false); assert.match(changed.error.message, /differ/);
  await rm(filePath);
  const missing = await next.selected.readResource({address, resource});
  assert.equal(missing.ok, false); assert.equal(missing.error.code, 'not_found');
  await rm(join(f.root, resource));
  const missingDescriptor = await next.selected.resources({address});
  assert.equal(missingDescriptor.ok, true); assert.equal(missingDescriptor.value.complete, false);
  assert.equal(missingDescriptor.value.items[0].error.code, 'not_found');
});

test('wire integrity and withdrawn grants refuse before importing; lost response retains only compact intent', async t => {
  const f = await fixture(t);
  const input = await prepareLocalFeedbackResource({name: 'unknown.bin', mediaType: 'application/octet-stream', bytes: Uint8Array.from([1, 2, 255]), source: {kind: 'original-material', position: 3}});
  const bad = await f.selected.importResource({...input, byteLength: 99});
  assert.equal(bad.state, 'refused'); assert.equal(bad.effect, 'none');
  let uploads = 0;
  const connection = await openLocalFeedbackClient({origin: f.origin, clientOrigin: pageOrigin, fetch: async (url, init) => {
    const response = await fetch(url, init);
    if (JSON.parse(init.body).method === 'importResource' && response.status === 200) {uploads++; await response.arrayBuffer(); throw new Error('Lost import response');}
    return response;
  }});
  const selected = await connection.bind({rootId: connection.session.roots[0].rootId, directory: 'admin'});
  const answer = await selected.importResource(input);
  assert.equal(answer.state, 'unknown'); assert.equal(uploads, 1);
  assert.equal('base64' in answer.originalRequest, false); assert.equal(answer.originalRequest.digest, input.digest);
  assert.deepEqual(answer.originalRequest.source, input.source);
  assert.equal((await readdir(join(f.admin, '.icomments/resources'))).length, 1);
  assert.equal((await f.selected.list({scope: 'directory'})).items.length, 0);
  await selected.revoke({});
  const revoked = await selected.importResource({...input, requestId: 'revoked'});
  assert.equal(revoked.state, 'refused');
  assert.equal((await readdir(join(f.admin, '.icomments/resources'))).length, 1);
});

test('original source persists through import and association; changed intent and invalid wire source are refused', async t => {
  const f = await fixture(t), client = f.selected;
  const source = {format: 'consumer/material@1', location: {runId: 'original', position: 4}, path: '/descriptive/not-authority'};
  const input = await prepareLocalFeedbackResource({name: 'material.json', mediaType: 'application/json', bytes: new TextEncoder().encode('{"retained":true}'), source});
  const result = await client.importResource(input);
  assert.equal(result.state, 'returned'); assert.equal(result.result.ok, true);
  assert.deepEqual(result.result.value.record.metadata.source, source);
  const address = saved(await client.createAnnotation({requestId: 'comment-with-material', content: 'original', resources: [result.result.value.address]}));
  const resources = await client.resources({address});
  assert.deepEqual(resources.value.items[0].resource.record.metadata.source, source);
  const changed = await client.importResource({...input, source: {...source, location: {runId: 'other', position: 4}}});
  assert.equal(changed.state, 'refused');
  const before = (await readdir(join(f.admin, '.icomments/resources'))).length;
  for (const value of [null, [], 'not-object']) {
    const invalid = await client.importResource({...input, requestId: crypto.randomUUID(), source: value});
    assert.equal(invalid.state, 'refused');
  }
  assert.equal((await readdir(join(f.admin, '.icomments/resources'))).length, before);
  const plain = await imported(client, 'plain.txt', new Uint8Array([1]), 'text/plain');
  assert.equal('source' in plain.resource.record.metadata, false);
});

test('public byte persistence rejects symlinks and preserves byte-only partial import effects', async t => {
  const f = await fixture(t);
  await mkdir(join(f.admin, '.icomments'));
  await writeFile(join(f.admin, '.icomments/resources'), 'blocks descriptor directory');
  const input = await prepareLocalFeedbackResource({name: 'partial.bin', mediaType: 'application/octet-stream', bytes: Uint8Array.from([7, 8])});
  const partial = await f.selected.importResource(input);
  assert.equal(partial.state, 'returned'); assert.equal(partial.result.ok, false);
  assert.equal(partial.result.effect, 'partial');
  assert.deepEqual(partial.result.steps.map(step => step.effect), ['saved', 'none']);
  assert.deepEqual(await readFile(join(f.root, partial.result.steps[0].address)), Buffer.from([7, 8]));
  assert.deepEqual(await f.selected.importResource(input), partial, 'same lifetime inspection does not repeat an import');
  assert.equal((await readdir(join(f.admin, '.icomments/attachments'))).length, 1);
  await rm(join(f.admin, '.icomments/attachments'), {recursive: true});
  await symlink(tmpdir(), join(f.admin, '.icomments/attachments'));
  const refused = await f.selected.importResource({...input, requestId: 'symlink'});
  assert.equal(refused.state, 'returned'); assert.equal(refused.result.ok, false); assert.equal(refused.result.effect, 'none');
});

test('page facts contain no attachment registry; only successful user content permits a blank comment', async t => {
  const f = await fixture(t);
  const client = await f.connection.bind({rootId: f.connection.session.roots[0].rootId, directory: 'admin', document: {documentId: 'page-doc', url: pageOrigin}});
  const input = {requestId: 'content-image', content: '', observation: {capturedAt: new Date().toISOString(), selection: {kind: 'page'}}, materials: [{name: 'chosen.png', purpose: 'content', state: 'available', mediaType: 'image/png', base64: png.toString('base64')}]};
  const answer = await client.save(input), address = saved(answer);
  const record = (await client.read({address})).items[0].record;
  assert.equal('materials' in record.metadata.pageFeedback, false);
  const links = await client.resources({address});
  const resource = links.value.items.find(item => item.resource?.record.metadata.name === 'chosen.png').address;
  const content = await client.readResource({address, resource});
  assert.deepEqual(Buffer.from(content.value.base64, 'base64'), png);
  const automatic = await client.save({...input, requestId: 'no-content', materials: [{...input.materials[0], purpose: 'evidence'}]});
  assert.equal(automatic.state, 'refused');
});

test('the configured host scan fences imports, new comments and linked byte reads', async t => {
  const f = await fixture(t, {feedback: {scan: {include: ['admin'], exclude: ['admin/private'], ignore: 'none'}}});
  const hidden = await f.connection.bind({rootId: f.connection.session.roots[0].rootId, directory: '.'});
  const input = await prepareLocalFeedbackResource({name: 'outside.bin', mediaType: 'application/octet-stream', bytes: new Uint8Array([1])});
  assert.equal((await hidden.importResource(input)).state, 'refused');
  assert.equal((await hidden.createAnnotation({requestId: 'outside-comment', content: 'Outside scan'})).state, 'refused');
  assert.equal((await readdir(f.root)).includes('.icomments'), false);
  await mkdir(join(f.admin, 'private')); await writeFile(join(f.admin, 'private/secret.bin'), new Uint8Array([99]));
  const files = await createFeedback({storage: {kind: 'files'}, cwd: f.root, workspaceRoot: f.root});
  t.after(() => files.close());
  const descriptor = 'admin/.icomments/hidden.yaml';
  assert.equal((await files.service.create(descriptor, {metadata: {schema: 'feedback-resource', location: {file: '../private/secret.bin'}}, content: ''})).ok, true);
  const created = await files.createAnnotation({directory: 'admin', draft: {metadata: {schema: 'feedback-annotation', target: {kind: 'directory', ref: 'admin'}, status: 'open', resources: [descriptor]}, content: 'Original relation'}});
  assert.equal(created.ok, true);
  await assert.rejects(f.selected.readResource({address: created.value.address, resource: descriptor}), error => error.outcome === 'not-admitted');
});

test('external resource URIs are returned as data, while readonly roots reject effects', async t => {
  const f = await fixture(t, {writable: false});
  const files = await createFeedback({storage: {kind: 'files'}, cwd: f.root, workspaceRoot: f.root});
  t.after(() => files.close());
  const resource = 'admin/external.yaml', uri = 'https://unfetched.invalid/reference';
  assert.equal((await files.service.create(resource, {metadata: {schema: 'feedback-resource', location: {uri}}, content: ''})).ok, true);
  const owner = await files.createAnnotation({directory: 'admin', draft: {metadata: {schema: 'feedback-annotation', target: {kind: 'directory', ref: 'admin'}, status: 'open', resources: [resource]}, content: 'Original external reference'}});
  const result = await f.selected.readResource({address: owner.value.address, resource});
  assert.equal(result.ok, true); assert.equal(result.value.state, 'external'); assert.equal(result.value.uri, uri);
  const input = await prepareLocalFeedbackResource({name: 'no-write', mediaType: 'application/octet-stream', bytes: png});
  assert.equal((await f.selected.importResource(input)).state, 'refused');
  assert.equal((await f.selected.detachResource({requestId: 'readonly', address: owner.value.address, resource})).state, 'refused');
});

test('lost association and reply responses retain the original bounded inputs without replay', async t => {
  const f = await fixture(t), file = await imported(f.selected, 'link.bin', new Uint8Array([11]));
  const address = saved(await f.selected.createAnnotation({requestId: 'original-owner', content: 'Original comment'}));
  let calls = 0;
  const connection = await openLocalFeedbackClient({origin: f.origin, clientOrigin: pageOrigin, fetch: async (url, init) => {
    const response = await fetch(url, init);
    if (['attachResource', 'reply'].includes(JSON.parse(init.body).method)) {calls++; await response.arrayBuffer(); throw new Error('Lost mutation reply');}
    return response;
  }});
  const client = await connection.bind({rootId: connection.session.roots[0].rootId, directory: 'admin'});
  const attachment = {requestId: 'one-link', address, resource: file.resource.address};
  const associating = client.attachResource(attachment); attachment.resource = 'changed-after-call.yaml';
  const unknown = await associating;
  assert.equal(unknown.state, 'unknown'); assert.equal(unknown.originalRequest.resource, file.resource.address);
  const reply = {requestId: 'one-reply', address, content: '', resources: [file.resource.address]};
  const response = await client.reply(reply);
  assert.equal(response.state, 'unknown'); assert.deepEqual(response.originalRequest, reply);
  assert.equal(calls, 2);
  assert.equal((await f.selected.resources({address})).value.items[0].address, file.resource.address);
  assert.equal((await f.selected.discussion({address})).responses.items.length, 1);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, mkdir, readFile, readdir, rename, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createFeedback, CURRENT_RESOURCE_MAX_BYTES} from '@dancingai/feedback/node';
import {checkCurrentRecord} from '@dancingai/feedback/model';

async function open(t, input) {
  const owner = await createFeedback({...input, storage: {kind: 'files'}});
  t.after(() => owner.close());
  return owner;
}

const good = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const saved = result => good(result).address;
const imported = (files, name = 'file.bin', bytes = new Uint8Array([0, 128, 255]), extra = {}) => files.importResource({directory: '.', name, mediaType: 'application/octet-stream', bytes, ...extra});
const draft = (resources = [], content = '') => ({metadata: {schema: 'feedback-annotation', target: {kind: 'directory', ref: '.'}, status: 'open', ...(resources.length ? {resources} : {})}, content});
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'current-resources-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const input = {cwd: root, workspaceRoot: root, configFile: false};
  return {root, input, files: await open(t, input)};
}

test('F10: PNG, general binary and zero bytes use shared owned copies and standard descriptor facts', async t => {
  const {root, files} = await fixture(t);
  const png = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXioAAAAASUVORK5CYII=', 'base64'));
  for (const [name, mediaType, bytes] of [['reference.png', 'image/png', png], ['report.zip', 'application/zip', new Uint8Array([0, 255, 32, 128])], ['empty.bin', 'application/octet-stream', new Uint8Array()]]) {
    const result = await imported(files, name, bytes, {mediaType, source: {kind: 'upload', label: 'Caller selection'}}), resource = good(result);
    assert.deepEqual(result.steps.map(step => step.effect), ['saved', 'saved']);
    assert.equal(resource.record.metadata.name, name); assert.equal(resource.record.metadata.mediaType, mediaType);
    assert.equal(resource.record.metadata.byteLength, bytes.length); assert.equal(resource.record.metadata.digest, 'sha256:' + createHash('sha256').update(bytes).digest('hex'));
    assert.ok(resource.record.metadata.location.file.startsWith('../attachments/'));
    const read = good(await files.readResource(resource.address));
    assert.equal(read.state, 'bytes'); assert.deepEqual(read.bytes, bytes); assert.deepEqual(read.verification, {byteLength: true, digest: true});
    assert.deepEqual(new Uint8Array(await readFile(join(root, read.file))), bytes);
    assert.equal(good(await files.describeResource(resource.address)).record.metadata.source.kind, 'upload');
  }
  const directory = await files.listDirectory({directory: '.', schema: 'feedback-resource'});
  assert.equal(directory.items.length, 3); // Binary coverage remains separate from Resource discovery.
  assert.ok(directory.items.every(item => item.kind === 'summary' && item.schema === 'feedback-resource' && item.fingerprint));
  assert.ok(directory.items.every(item => !('record' in item) && !('metadata' in item)));
});

test('F11: attachment-only Annotation/replies work; empty messages and unresolved newly attached resources are rejected', async t => {
  const {files} = await fixture(t), resource = good(await imported(files));
  const owner = saved(await files.createAnnotation({directory: '.', draft: draft([resource.address])}));
  const reply = saved(await files.createReply({to: owner, content: '', outputs: [resource.address]}));
  assert.equal(good(await files.resources(owner)).field, 'resources');
  assert.equal(good(await files.resources(reply)).field, 'outputs');
  assert.equal(good(await files.readResource(resource.address, {owner: reply})).state, 'bytes');
  for (const content of ['', ' \n']) {
    assert.equal((await files.createAnnotation({directory: '.', draft: draft([], content)})).ok, false);
    assert.equal((await files.createReply({to: owner, content})).ok, false);
  }
  assert.equal((await files.createAnnotation({directory: '.', draft: draft(['missing.yaml'])})).ok, false);
  assert.equal((await files.createReply({to: owner, content: '', outputs: ['missing.yaml']})).ok, false);
  const external = saved(await files.service.create('external-resource.yaml', {metadata: {schema: 'feedback-resource', location: {uri: 'https://example.invalid/not-fetched'}}, content: ''}));
  assert.equal(saved(await files.createAnnotation({directory: '.', draft: draft([external])})).endsWith('c101'), true);
  assert.equal(good(await files.readResource(external)).state, 'external');
  // Direct current-file editing remains possible even if a relationship later disappears.
  assert.equal(checkCurrentRecord({address: 'authored.yaml', ...draft(['missing.yaml'])}).valid, true);
});

test('F12: concurrent association is normalized/idempotent; detachment preserves shared bytes and refuses the final resource on blank messages', async t => {
  const {root, input, files} = await fixture(t), other = await open(t, input);
  const resource = good(await imported(files)), second = good(await imported(files, 'second.bin'));
  const owner = saved(await files.createAnnotation({directory: '.', draft: draft([], 'Text owner.')}));
  await Promise.all([files.attachResource(owner, resource.address), other.attachResource(owner, second.address), files.attachResource(owner, resource.address)]).then(results => results.forEach(good));
  assert.equal(good(await files.resources(owner)).items.length, 2);
  const shared = saved(await files.createAnnotation({directory: '.', draft: draft([resource.address])}));
  good(await files.detachResource(owner, resource.address)); good(await files.detachResource(owner, resource.address));
  assert.equal(good(await files.resources(owner)).items.length, 1);
  assert.equal((await files.detachResource(shared, resource.address)).effect, 'none');
  assert.equal((await files.readResource(resource.address, {owner})).error.code, 'out_of_scope');
  assert.equal(good(await files.readResource(resource.address, {owner: shared})).state, 'bytes');
  assert.ok((await readFile(join(root, resource.location.file))).length > 0);
  good(await files.service.edit(shared, {content: 'Now text remains.'}));
  good(await files.detachResource(shared, resource.address));
  assert.equal(good(await files.resources(shared)).items.length, 0);
});

test('F10/F12: invalid capacity/media/name fail before writes; byte changes, missing and symlinks remain explicit', async t => {
  const {root, files} = await fixture(t);
  assert.equal(CURRENT_RESOURCE_MAX_BYTES, 8 * 1024 * 1024);
  for (const override of [{name: '../outside'}, {name: ''}, {mediaType: 'image/png; charset=utf-8'}, {mediaType: 'bogus'}, {maxBytes: 0}, {maxBytes: 2}]) {
    const result = await imported(files, 'data.bin', new Uint8Array([1, 2, 3]), override);
    assert.equal(result.ok, false); assert.equal(result.effect, 'none'); assert.deepEqual(result.steps, []);
  }
  assert.deepEqual(await readdir(root), []);
  const resource = good(await imported(files));
  assert.equal((await files.readResource(resource.address, {maxBytes: 2})).ok, false);
  await writeFile(join(root, resource.location.file), new Uint8Array([1, 2, 3]));
  const changed = await files.readResource(resource.address);
  assert.equal(changed.error.diagnostics[0].code, 'resource_changed');
  await rm(join(root, resource.location.file));
  assert.equal((await files.readResource(resource.address)).error.code, 'not_found');
  await symlink('/etc/hosts', join(root, resource.location.file));
  assert.equal((await files.readResource(resource.address)).error.code, 'out_of_scope');
  await writeFile(join(root, 'reference.yaml'), 'schema: feedback-resource\nlocation: {file: ../outside.bin}\n');
  assert.equal((await files.describeResource('reference.yaml')).error.code, 'out_of_scope');
});

test('F12: Admin imports and attachments remain the same bytes from parent root and missing descriptors stay in relation slots', async t => {
  const {root, files: parent} = await fixture(t);
  await mkdir(join(root, 'admin'));
  const admin = await open(t, {cwd: join(root, 'admin'), workspaceRoot: join(root, 'admin'), configFile: false});
  const resource = good(await imported(admin)), owner = saved(await admin.createAnnotation({directory: '.', draft: draft([resource.address])}));
  const read = good(await parent.readResource('admin/' + resource.address, {owner: 'admin/' + owner}));
  assert.deepEqual(read.bytes, new Uint8Array([0, 128, 255]));
  const links = good(await parent.resources('admin/' + owner)); assert.equal(links.items[0].address, 'admin/' + resource.address);
  await rename(join(root, 'admin', resource.address), join(root, 'admin', resource.address + '.moved'));
  const missing = good(await parent.resources('admin/' + owner));
  assert.equal(missing.complete, false); assert.equal(missing.items[0].error.code, 'not_found');
});

test('custom placement controls the resource home, and reference-only Resources read existing bytes without importing another copy', async t => {
  const {root, input} = await fixture(t);
  await mkdir(join(root, 'admin/src'), {recursive: true});
  await writeFile(join(root, '.icomment.yaml'), 'schema: icomment-workspace\nrules:\n  - scope: admin\n    placement: {base: scope-directory, directory: reviews/feedback, filename_prefix: note-}\n');
  const files = await open(t, {...input, configFile: undefined});
  const value = good(await imported(files, 'doc.bin', new Uint8Array([1]), {directory: 'admin/src'}));
  assert.ok(value.address.startsWith('admin/reviews/feedback/resources/'));
  assert.ok(value.location.file.startsWith('admin/reviews/feedback/attachments/'));
  assert.equal((await files.listDirectory({directory: 'admin', schema: 'feedback-resource'})).items.length, 1);
  await writeFile(join(root, 'existing.bin'), new Uint8Array([10, 20]));
  const ref = saved(await files.service.create('reference.yaml', {metadata: {schema: 'feedback-resource', location: {file: './existing.bin'}}, content: ''}));
  const content = good(await files.readResource(ref));
  assert.deepEqual(content.bytes, new Uint8Array([10, 20])); assert.deepEqual(content.verification, {byteLength: false, digest: false});
  assert.equal((await readdir(join(root, 'admin/reviews/feedback/attachments'))).length, 1);
  await writeFile(join(root, 'existing.bin'), new Uint8Array([30]));
  assert.deepEqual(good(await files.readResource(ref)).bytes, new Uint8Array([30]));
});

test('adjacent placement retains its filename prefix and resource directory ownership', async t => {
  const {root, input} = await fixture(t);
  await mkdir(join(root, 'admin'));
  await writeFile(join(root, '.icomment.yaml'), 'schema: icomment-workspace\nplacement: {directory: ., filename_prefix: .icomment-}\n');
  const files = await open(t, {...input, configFile: undefined});
  const resource = good(await imported(files, 'file.bin', new Uint8Array([5]), {directory: 'admin'}));
  assert.match(resource.address, /^admin\/resources\/\.icomment-[a-f0-9]{12}\.yaml$/);
  assert.equal(files.handoff(resource.address).directory, 'admin');
  assert.equal((await files.listDirectory({directory: 'admin', schema: 'feedback-resource'})).items.length, 1);
  assert.deepEqual(good(await files.readResource(resource.address)).bytes, new Uint8Array([5]));
});

test('retained resource imports/link writes are immediately readable and all resource operations reject after owner closes', async t => {
  const {input} = await fixture(t), session = await open(t, input);
  t.after(() => session.close());
  const files = await session.bind({...input, storage: {kind: 'files'}});
  await files.service.queries.summaries({kind: 'annotations', match: 'all'});
  const resource = good(await imported(files));
  const owner = saved(await files.createAnnotation({directory: '.', draft: draft([resource.address])}));
  assert.equal((await files.service.queries.read(owner)).items[0].record.content, '');
  assert.equal(good(await files.readResource(resource.address, {owner})).state, 'bytes');
  const reply = saved(await files.createReply({to: owner, content: '', outputs: [resource.address]}));
  assert.equal((await files.service.queries.read(reply)).items[0].record.content, '');
  await session.close();
  for (const action of [() => imported(files), () => files.resources(owner), () => files.describeResource(resource.address), () => files.readResource(resource.address), () => files.attachResource(owner, resource.address), () => files.detachResource(owner, resource.address)]) await assert.rejects(action(), /closed/);
});

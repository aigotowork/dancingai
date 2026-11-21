/** The same public Service scenarios execute against both real persistent bindings. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, rm, writeFile, readdir, realpath, mkdir, symlink} from 'node:fs/promises';
import {join, dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {createFeedback} from '@dancingai/feedback/node';

const good = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const query = result => {assert.equal('error' in result, false, JSON.stringify(result)); return result;};
for (const kind of ['files', 'sqlite']) {
  test(`${kind}: one public service handles edits, replies, reviews, bytes, persistence and drain`, async t => {
    const root = await mkdtemp(join(tmpdir(), 'feedback-common-'));
    t.after(() => rm(root, {recursive: true, force: true}));
    await writeFile(join(root, 'target.md'), '# Target');
    const input = {cwd: root, workspaceRoot: root, configFile: false,
      ...(kind === 'files' ? {storage: {kind}, query: {index: 'memory', refresh: {intervalMs: 0}}} : {storage: {kind, database: join(root, 'feedback.sqlite')}})};
    let feedback = await createFeedback(input);
    t.after(() => feedback.close());
    const annotation = good(await feedback.createAnnotation({directory: '.', draft: {content: 'Clarify this.', metadata: {schema: 'feedback-annotation', target: {kind: 'file', ref: 'target.md'}, status: 'open'}}})).address;
    assert(query(await feedback.listDirectory({directory: '.'})).items.some(item => item.address === annotation));
    good(await feedback.service.edit(annotation, {metadata: {set: {custom: {retained: 42}}}, content: 'Clarify the example.'}));
    const first = good(await feedback.createReply({to: annotation, content: 'First reply.'})).address;
    const second = good(await feedback.createReply({to: first, content: 'Reply to reply.'})).address;
    const rootRecord = query(await feedback.records.read(annotation)).items[0].record;
    assert.equal(rootRecord.metadata.status, 'open');
    assert.deepEqual(rootRecord.metadata.custom, {retained: 42});
    const secondRecord = query(await feedback.records.read(second)).items[0].record;
    assert.equal(feedback.paths.reference(second, secondRecord.metadata.reply_to), first);
    assert.equal(feedback.paths.reference(second, secondRecord.metadata.thread), annotation);
    assert.equal(secondRecord.metadata.sequence, 2);
    good(await feedback.service.setStatus(annotation, 'addressed'));
    const review = kind === 'files' ? 'review.md' : 'reviews/selected';
    good(await feedback.service.create(review, {content: 'Selected review', metadata: {schema: 'feedback-review', members: [annotation]}}));
    assert.equal(query(await feedback.records.reviewMembers(review)).items[0].read.record.address, annotation);
    const replies = query(await feedback.service.queries.responses(annotation));
    assert.deepEqual(replies.items.map(item => item.address), [first, second]);
    const matches = query(await feedback.service.queries.summaries({kind: 'annotations', match: 'file', file: 'target.md'}));
    assert.deepEqual(matches.items.map(item => item.address), [annotation]);
    assert.equal(matches.coverage.observation, kind === 'files' ? 'per-file' : 'database');
    const bytes = new Uint8Array([0, 255, 128, 10]);
    const resource = good(await feedback.importResource({directory: '.', name: 'evidence.bin', mediaType: 'application/octet-stream', bytes}));
    good(await feedback.attachResource(annotation, resource.address));
    assert.deepEqual(good(await feedback.readResource(resource.address, {owner: annotation})).bytes, bytes);
    if (kind === 'sqlite') assert.equal(resource.location.kind, 'blob');
    const handed = feedback.handoff(annotation);
    assert.equal(handed.storage.kind, kind);
    if (kind === 'sqlite') assert.equal(handed.storage.database, await realpath(input.storage.database));
    const admitted = feedback.service.setStatus(annotation, 'resolved');
    const closing = feedback.close();
    await assert.rejects(feedback.records.read(annotation), /closed/);
    good(await admitted); await closing;
    feedback = await createFeedback(input);
    assert.equal(query(await feedback.records.read(annotation)).items[0].record.metadata.status, 'resolved');
    assert.deepEqual(good(await feedback.readResource(resource.address, {owner: annotation})).bytes, bytes);
    assert.equal(query(await feedback.records.reviewMembers(review)).items.length, 1);
    if (kind === 'sqlite') assert.deepEqual((await readdir(root)).filter(name => !name.startsWith('feedback.sqlite')), ['target.md']);
    const invalid = await feedback.createReply({to: 'missing', content: 'No parent.'});
    assert.equal(invalid.ok, false); assert.equal(invalid.effect, 'none');
  });
}

test('file binding never treats an explicit blob key as a same-named physical file', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-file-blob-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  await writeFile(join(root, 'original.bin'), 'physical source');
  const owner = await createFeedback({cwd: root, configFile: false, storage: {kind: 'files'}});
  t.after(() => owner.close());
  good(await owner.service.create('resource.yaml', {content: '', metadata: {schema: 'feedback-resource', name: 'source.bin',
    mediaType: 'application/octet-stream', location: {blob: 'original.bin'}}}));
  const result = await owner.readResource('resource.yaml');
  assert.equal(result.ok, false); assert.equal(result.error.code, 'invalid_input'); assert.equal(result.value, undefined);
});

test('SQLite owners of one real database serialize the whole reply use case', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-common-concurrent-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const input = {cwd: root, storage: {kind: 'sqlite', database: join(root, 'feedback.sqlite')}};
  const one = await createFeedback(input), two = await createFeedback(input);
  t.after(async () => {await one.close(); await two.close();});
  const annotation = good(await one.createAnnotation({directory: '.', draft: {content: 'Discuss', metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}}}})).address;
  const replies = await Promise.all(Array.from({length: 12}, (_, i) => (i % 2 ? one : two).createReply({to: annotation, content: String(i)})));
  replies.forEach(good);
  const result = query(await one.service.queries.responses(annotation));
  assert.deepEqual(result.items.map(item => item.read.record.metadata.sequence), Array.from({length: 12}, (_, i) => i + 1));
});

test('public SQLite target reads refuse traversal and external file or directory symlinks', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-sqlite-target-boundary-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const workspace = join(root, 'workspace'), outside = join(root, 'outside'), databases = join(root, 'databases');
  await Promise.all([workspace, outside, databases].map(directory => mkdir(directory)));
  const secret = 'outside-target-content-must-never-be-returned';
  await writeFile(join(outside, 'secret.txt'), secret);
  await writeFile(join(workspace, 'local.txt'), 'admitted local text');
  await symlink(join(outside, 'secret.txt'), join(workspace, 'linked.txt'));
  await symlink(outside, join(workspace, 'linked-directory'), 'dir');
  const feedback = await createFeedback({cwd: workspace, workspaceRoot: workspace, storage: {kind: 'sqlite', database: join(databases, 'feedback.sqlite')}});
  t.after(() => feedback.close());
  // Ordinary saved refs remain repairable data; only admitted physical targets may be read.
  const targets = ['../outside/secret.txt', 'linked.txt', 'linked-directory/secret.txt'];
  for (const [index, ref] of targets.entries()) {
    const address = `annotations/refused-${index}`;
    good(await feedback.service.create(address, {content: 'Check this source', metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref}}}));
    const read = query(await feedback.records.read(address));
    assert.equal(read.items[0].state, 'valid'); assert.notEqual(read.relations.validity, 'valid');
    const material = await feedback.materials(address);
    assert.equal(material.complete, false); assert.equal(material.items[0].state, 'unavailable');
    assert.equal(material.items[0].content, undefined); assert.ok(material.items[0].diagnostics.length);
    assert.equal(JSON.stringify(material).includes(secret), false);
    const resource = `resources/refused-${index}`;
    good(await feedback.service.create(resource, {content: '', metadata: {schema: 'feedback-resource', location: {file: ref}}}));
    const resourceMaterial = await feedback.materials(resource);
    assert.equal(resourceMaterial.complete, false); assert.equal(resourceMaterial.items[0].state, 'unavailable');
    assert.equal(JSON.stringify(resourceMaterial).includes(secret), false);
  }
  assert.equal((await feedback.service.queries.forFile('../outside/secret.txt')).error.code, 'invalid_request');
  assert.throws(() => feedback.paths.relative(join(outside, 'secret.txt')));
  for (const target of targets.slice(1)) {
    const found = query(await feedback.service.queries.forFile(target));
    assert.equal(found.items.length, 1); assert.equal(found.items[0].target.resolution, 'unscanned');
    assert.equal(found.coverage.complete, false);
  }
  good(await feedback.service.create('annotations/local', {content: 'Allowed', metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: 'local.txt'}}}));
  const local = await feedback.materials('annotations/local');
  assert.equal(local.complete, true); assert.equal(local.items[0].content, 'admitted local text');
  assert.equal(query(await feedback.service.queries.forFile('local.txt')).coverage.complete, true);
});

test('public SQLite record storage remains independent from each explicit target workspace', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-sqlite-separate-authorities-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const databases = join(root, 'databases'), workspaceA = join(root, 'source-a'), workspaceB = join(root, 'source-b');
  await Promise.all([databases, workspaceA, workspaceB].map(directory => mkdir(directory)));
  await writeFile(join(databases, 'target.txt'), 'database-directory is not the target workspace');
  await writeFile(join(workspaceA, 'target.txt'), 'workspace A text');
  await writeFile(join(workspaceB, 'target.txt'), 'workspace B text');
  const database = join(databases, 'feedback.sqlite');
  const one = await createFeedback({cwd: databases, workspaceRoot: workspaceA, storage: {kind: 'sqlite', database}});
  const two = await createFeedback({cwd: databases, workspaceRoot: workspaceB, storage: {kind: 'sqlite', database}});
  t.after(async () => {await one.close(); await two.close();});
  good(await one.service.create('annotations/shared', {content: 'One SQL-owned opinion', metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: 'target.txt'}}}));
  assert.equal(query(await two.records.read('annotations/shared')).items[0].record.content, 'One SQL-owned opinion');
  assert.equal((await one.materials('annotations/shared')).items[0].content, 'workspace A text');
  assert.equal((await two.materials('annotations/shared')).items[0].content, 'workspace B text');
  const handoffA = one.handoff('annotations/shared'), handoffB = two.handoff('annotations/shared');
  assert.equal(handoffA.storage.database, await realpath(database)); assert.equal(handoffB.storage.database, handoffA.storage.database);
  assert.notEqual(handoffA.workspace, handoffB.workspace);
  assert.deepEqual(await readdir(workspaceA), ['target.txt']); assert.deepEqual(await readdir(workspaceB), ['target.txt']);
  assert.ok((await readdir(databases)).every(name => name === 'target.txt' || name.startsWith('feedback.sqlite')));
  await one.close(); await two.close();
  const reopened = await createFeedback({cwd: databases, workspaceRoot: workspaceB, storage: {kind: 'sqlite', database}});
  try {
    assert.equal(query(await reopened.records.read('annotations/shared')).items[0].record.content, 'One SQL-owned opinion');
    assert.equal((await reopened.materials('annotations/shared')).items[0].content, 'workspace B text');
  } finally {await reopened.close();}
});

test('public SQLite instances never mix same-key records, replies, reviews or imported blobs', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-sqlite-instance-isolation-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const workspace = join(root, 'workspace'), databases = join(root, 'databases');
  await Promise.all([workspace, databases].map(directory => mkdir(directory)));
  await writeFile(join(workspace, 'target.txt'), 'Shared source, independent feedback');
  const one = await createFeedback({cwd: workspace, storage: {kind: 'sqlite', database: join(databases, 'one.sqlite')}});
  const two = await createFeedback({cwd: workspace, storage: {kind: 'sqlite', database: join(databases, 'two.sqlite')}});
  t.after(async () => {await one.close(); await two.close();});
  for (const [feedback, label] of [[one, 'one'], [two, 'two']]) {
    good(await feedback.service.create('annotations/same', {content: `Opinion ${label}`, metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: 'target.txt'}}}));
    good(await feedback.service.create('responses/same', {content: `Reply ${label}`, metadata: {schema: 'feedback-response', reply_to: 'annotations/same'}}));
    good(await feedback.service.create('reviews/same', {content: `Review ${label}`, metadata: {schema: 'feedback-review', members: ['annotations/same']}}));
  }
  const bytesOne = new Uint8Array([0, 1, 255]), bytesTwo = new Uint8Array([254, 2, 0]);
  const resourceOne = good(await one.importResource({directory: '.', name: 'evidence.bin', mediaType: 'application/octet-stream', bytes: bytesOne}));
  const resourceTwo = good(await two.importResource({directory: '.', name: 'evidence.bin', mediaType: 'application/octet-stream', bytes: bytesTwo}));
  good(await one.attachResource('annotations/same', resourceOne.address)); good(await two.attachResource('annotations/same', resourceTwo.address));
  assert.deepEqual(good(await one.readResource(resourceOne.address)).bytes, bytesOne);
  assert.deepEqual(good(await two.readResource(resourceTwo.address)).bytes, bytesTwo);
  for (const [feedback, foreign] of [[one, resourceTwo], [two, resourceOne]]) {
    const absent = await feedback.readResource(foreign.address);
    assert.equal(absent.ok, false); assert.equal(absent.error.code, 'not_found');
  }
  good(await one.service.setStatus('annotations/same', 'resolved'));
  assert.equal(query(await one.records.read('annotations/same')).items[0].record.metadata.status, 'resolved');
  assert.equal(query(await two.records.read('annotations/same')).items[0].record.metadata.status, 'open');
  for (const [feedback, label] of [[one, 'one'], [two, 'two']]) {
    assert.equal(query(await feedback.service.queries.forFile('target.txt')).items[0].read.record.content, `Opinion ${label}`);
    assert.equal(query(await feedback.records.reviewMembers('reviews/same')).items[0].read.record.content, `Opinion ${label}`);
    assert.equal(query(await feedback.service.queries.responses('annotations/same')).items[0].read.record.content, `Reply ${label}`);
  }
  assert.notEqual(one.handoff('annotations/same').storage.database, two.handoff('annotations/same').storage.database);
  good(await one.service.remove('responses/same'));
  assert.deepEqual(query(await one.service.queries.responses('annotations/same')).items, []);
  assert.equal(query(await two.service.queries.responses('annotations/same')).items.length, 1);
  await one.close();
  assert.equal(query(await two.records.read('annotations/same')).items[0].record.content, 'Opinion two');
});

test('public SQLite sibling placement preserves namespace and bind refuses changed authority or limits', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-sqlite-bind-boundary-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  await writeFile(join(root, 'target.txt'), 'Admitted source');
  const input = {cwd: root, workspaceRoot: root, maxRecords: 25, budgets: {max_file_bytes: 1024},
    storage: {kind: 'sqlite', database: join(root, 'feedback.sqlite'), busyTimeoutMs: 100}};
  const feedback = await createFeedback(input);
  t.after(() => feedback.close());
  assert.equal(feedback.paths.sibling({sibling: 'namespace/nested/original', name: 'next'}), 'namespace/nested/next');
  assert.equal(feedback.paths.sibling({sibling: 'original', name: 'next'}), 'next');
  assert.throws(() => feedback.paths.sibling({sibling: 'namespace/original', name: '../escape'}));
  good(await feedback.service.create('annotation', {content: 'Existing record', metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: 'target.txt'}}}));
  const bound = await feedback.bind(structuredClone(input));
  assert.equal(query(await bound.records.read('annotation')).items[0].record.content, 'Existing record');
  for (const changed of [
    {...input, maxRecords: 26}, {...input, budgets: {max_file_bytes: 2048}},
    {...input, storage: {...input.storage, busyTimeoutMs: 101}},
  ]) await assert.rejects(feedback.bind(changed), /new Feedback owner/);
  const otherRoot = join(root, 'other-workspace'); await mkdir(otherRoot);
  await assert.rejects(feedback.bind({...input, workspaceRoot: otherRoot}), /new Feedback owner/);
  const other = await createFeedback({...input, storage: {...input.storage, database: join(root, 'other.sqlite')}});
  try {await assert.rejects(feedback.bind({...input, storage: other.storage}), /new Feedback owner/);} finally {await other.close();}
  assert.equal(query(await feedback.records.read('annotation')).items[0].record.content, 'Existing record');
});

test('public SQLite readResource distinguishes same-key physical files and blobs and preserves source refusal and digest checks', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-sqlite-resource-location-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const workspace = join(root, 'workspace'), databases = join(root, 'databases'), outside = join(root, 'outside');
  await Promise.all([workspace, databases, outside].map(directory => mkdir(directory)));
  const feedback = await createFeedback({cwd: workspace, workspaceRoot: workspace, storage: {kind: 'sqlite', database: join(databases, 'feedback.sqlite')}});
  t.after(() => feedback.close());
  const fileBytes = new Uint8Array([0, 1, 2, 255]), blobBytes = new Uint8Array([255, 2, 1, 0]);
  const digest = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
  const imported = good(await feedback.importResource({directory: '.', name: 'same-key.bin', mediaType: 'application/octet-stream', bytes: blobBytes}));
  assert.equal(imported.location.kind, 'blob');
  const key = imported.location.key;
  await mkdir(dirname(join(workspace, key)), {recursive: true});
  await writeFile(join(workspace, key), fileBytes);
  const descriptor = async (address, location, bytes, declaredDigest = digest(bytes)) => good(await feedback.service.create(address, {
    content: '', metadata: {schema: 'feedback-resource', location, byteLength: bytes.byteLength, digest: declaredDigest},
  }));
  await descriptor('resources/physical', {file: key}, fileBytes);
  await descriptor('resources/stored', {blob: key}, blobBytes);
  const physical = good(await feedback.readResource('resources/physical'));
  const stored = good(await feedback.readResource('resources/stored'));
  assert.equal(physical.state, 'bytes'); assert.equal(physical.file, key); assert.equal('key' in physical, false);
  assert.equal(stored.state, 'bytes'); assert.equal(stored.key, key); assert.equal('file' in stored, false);
  assert.deepEqual(new Uint8Array(physical.bytes), fileBytes); assert.deepEqual(new Uint8Array(stored.bytes), blobBytes);
  assert.notEqual(physical.digest, stored.digest);
  assert.deepEqual(physical.verification, {byteLength: true, digest: true}); assert.deepEqual(stored.verification, {byteLength: true, digest: true});
  for (const address of ['resources/physical', 'resources/stored']) assert.equal((await feedback.readResource(address, {maxBytes: 1})).ok, false);
  await writeFile(join(outside, 'secret.bin'), fileBytes);
  await symlink(join(outside, 'secret.bin'), join(workspace, 'external.bin'));
  await descriptor('resources/external', {file: 'external.bin'}, fileBytes);
  const denied = await feedback.readResource('resources/external');
  assert.equal(denied.ok, false); assert.equal(denied.error.code, 'out_of_scope'); assert.equal('value' in denied, false);
  assert.equal(good(await feedback.describeResource('resources/external')).location.kind, 'file');
  // Same lengths deliberately isolate digest verification from the byte-length check.
  await descriptor('resources/physical-wrong-digest', {file: key}, fileBytes, digest(blobBytes));
  await descriptor('resources/stored-wrong-digest', {blob: key}, blobBytes, digest(fileBytes));
  for (const address of ['resources/physical-wrong-digest', 'resources/stored-wrong-digest']) {
    const changed = await feedback.readResource(address);
    assert.equal(changed.ok, false); assert.equal(changed.error.code, 'invalid_document'); assert.equal('value' in changed, false);
    assert.ok(changed.error.diagnostics.some(value => value.code === 'resource_changed' && value.address === key));
  }
  assert.deepEqual(new Uint8Array(good(await feedback.readResource('resources/physical')).bytes), fileBytes);
  assert.deepEqual(new Uint8Array(good(await feedback.readResource('resources/stored')).bytes), blobBytes);
});

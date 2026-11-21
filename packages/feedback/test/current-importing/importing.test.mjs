/** @aiPurpose Verify native full-batch current imports using real files and public provider/owner consumers. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, mkdir, writeFile, readFile, rm, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createFeedback, createFileImportPlacement} from '@dancingai/feedback/node';
import {composeCurrentImporting, CURRENT_IMPORT_LIMITS} from '@dancingai/feedback/importing';
import {resolveFileFeedbackWorkspace, openFileFeedbackStore} from '@dancingai/feedback/storage/files';
import {readCurrentNativeImport} from '@icomment/sources/cli/current-import';

const good = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const hash = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex');
const bytes = new TextEncoder().encode('\uFEFFfirst\r\nsecond\n');
const record = (id, override = {}) => ({externalRecordId: id, resource: {externalId: 'document-1', label: 'Original document'},
  revision: {externalId: 'version-1', capturedAt: null}, text: {path: 'original.txt', digest: hash(bytes), byteLength: bytes.length},
  body: 'Look at this line: ' + id, selection: {start: 1, end: 6}, ...override});
async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'current-import-'));
  const root = join(home, 'workspace'), source = join(home, 'external');
  await mkdir(root); await mkdir(source);
  const input = {cwd: root, workspaceRoot: root, configFile: false};
  const files = await createFeedback({...input, storage: {kind: 'files'}});
  t.after(async () => {await files.close(); await rm(home, {recursive: true, force: true});});
  await writeFile(join(source, 'original.txt'), bytes);
  async function native(records = [record('row-a'), record('row-b')], scope = {}) {
    await writeFile(join(source, 'batch.json'), JSON.stringify({schemaVersion: 'icomment.native/1', provider: 'external-test', collection: 'review-1', records, ...scope}));
    return readCurrentNativeImport({rootDirectory: source, input: 'batch.json'});
  }
  const load = () => readCurrentNativeImport({rootDirectory: source, input: 'batch.json'});
  return {home, root, source, input, files, native, load};
}
async function submit(service, batch, directory = '.') {
  const preview = good(await service.preview({directory, batch}));
  assert.equal(preview.canSubmit, true, JSON.stringify(preview));
  const result = await service.submit({directory, batch, expectedVersion: preview.version});
  assert.equal(result.ok, true, JSON.stringify(result));
  return {preview, result};
}

test('native multiple records share exact material; reimport and a fresh process recognize existing records without receipts', async t => {
  const {root, files, native, source} = await fixture(t), batch = await native();
  const preview = good(await files.importing.preview({directory: '.', batch}));
  assert.deepEqual(await readdir(root), []);
  assert.deepEqual(preview.items.map(item => item.state), ['new', 'new']);
  const result = await files.importing.submit({directory: '.', batch, expectedVersion: preview.version});
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.deepEqual(result.items.map(item => item.steps.map(step => step.effect)), [['saved', 'saved', 'saved'], ['none', 'none', 'saved']]);
  const item = preview.items[0];
  assert.deepEqual(good(await files.readResource(item.resource, {owner: item.address})).bytes, bytes);
  const read = await files.records.read(item.address);
  assert.equal(read.items[0].record.metadata.target.kind, 'resource');
  assert.equal(read.items[0].record.metadata.target.selectors[0].exact, 'first');
  assert.equal(read.items[0].record.metadata.imported.capturedAt, null);
  const again = await submit(files.importing, batch);
  assert.deepEqual(again.preview.items.map(item => item.state), ['existing', 'existing']);
  assert.equal(again.result.effect, 'none');
  // Current human edits are preserved while source identity remains unchanged.
  good(await files.service.edit(item.address, {content: 'Current authored clarification', metadata: {set: {status: 'resolved'}}}));
  assert.equal(good(await files.importing.preview({directory: '.', batch})).items[0].state, 'existing');
  await files.close();
  const child = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', `
    import {createFeedback} from '@dancingai/feedback/node';
    import {readCurrentNativeImport} from '@icomment/sources/cli/current-import';
    const files = await createFeedback({storage: {kind: 'files'}, cwd: process.argv[1], workspaceRoot: process.argv[1], configFile:false});
    try {const batch = await readCurrentNativeImport({rootDirectory:process.argv[2],input:'batch.json'});
      const result = await files.importing.preview({directory:'.',batch});
      process.stdout.write(JSON.stringify(result));} finally {await files.close();}
  `, root, source], {cwd: new URL('../..', import.meta.url), maxBuffer: 1024 * 1024});
  assert.deepEqual(JSON.parse(child.stdout).value.items.map(item => item.state), ['existing', 'existing']);
});

test('source keys are scoped; duplicate keys reject; same resource next version has a new observation and keeps old bytes', async t => {
  const {files, native, source} = await fixture(t);
  await assert.rejects(native([record('same'), record('same')]), /duplicate external record/);
  const first = await submit(files.importing, await native([record('first')]));
  const nextBytes = new TextEncoder().encode('new source text\n');
  await writeFile(join(source, 'next.txt'), nextBytes);
  const second = await submit(files.importing, await native([record('second', {revision: {externalId: 'version-2', capturedAt: '2026-10-10T00:00:00.000Z'},
    text: {path: 'next.txt', digest: hash(nextBytes), byteLength: nextBytes.length}})]));
  assert.notEqual(first.preview.items[0].resource, second.preview.items[0].resource);
  assert.deepEqual(good(await files.readResource(first.preview.items[0].resource)).bytes, bytes);
  assert.deepEqual(good(await files.readResource(second.preview.items[0].resource)).bytes, nextBytes);
  const changedKey = good(await files.importing.preview({directory: '.', batch: await native([record('first', {body: 'Changed source body'})])}));
  assert.equal(changedKey.items[0].state, 'source_changed'); assert.equal(changedKey.canSubmit, false);
  const other = await submit(files.importing, await native([record('first')], {collection: 'another'}));
  assert.notEqual(other.preview.items[0].address, first.preview.items[0].address);
});

test('missing source, later missing original bytes, and partial destinations block the complete batch without repair', async t => {
  const {files, root, source, native, load} = await fixture(t);
  const batch = await native([record('one')]), first = await submit(files.importing, batch), item = first.preview.items[0];
  await rm(join(source, 'original.txt'));
  let preview = good(await files.importing.preview({directory: '.', batch: await load()}));
  assert.equal(preview.items[0].state, 'missing'); assert.equal(preview.canSubmit, false);
  await writeFile(join(source, 'original.txt'), bytes);
  await rm(join(root, item.file));
  preview = good(await files.importing.preview({directory: '.', batch: await native([record('one'), record('two')])}));
  assert.deepEqual(preview.items.map(item => item.state), ['missing', 'missing']);
  const result = await files.importing.submit({directory: '.', batch: await load(), expectedVersion: preview.version});
  assert.equal(result.effect, 'none'); assert.equal(result.ok, false);
  await assert.rejects(readFile(join(root, item.file)), /ENOENT/);
});

test('input, current destination and original workspace changes after preview reject before any import writes', async t => {
  const {files, root, native, input} = await fixture(t), batch = await native([record('one')]);
  const preview = good(await files.importing.preview({directory: '.', batch}));
  const modified = structuredClone(batch); modified.records[0].body = 'new input';
  let result = await files.importing.submit({directory: '.', batch: modified, expectedVersion: preview.version});
  assert.equal(result.effect, 'none'); assert.equal(result.ok, false); assert.deepEqual(await readdir(root), []);
  await mkdir(join(root, 'other'));
  result = await files.importing.submit({directory: 'other', batch, expectedVersion: preview.version});
  assert.equal(result.effect, 'none'); assert.equal(result.ok, false);
  const other = await createFeedback({storage: {kind: 'files'}, ...input, workspaceRoot: join(root, 'other'), cwd: join(root, 'other')});
  try {result = await other.importing.submit({directory: '.', batch, expectedVersion: preview.version});
    assert.equal(result.effect, 'none'); assert.equal(result.ok, false);} finally {await other.close();}
  good(await files.service.create(preview.items[0].address, {metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}}, content: 'Someone else'}));
  result = await files.importing.submit({directory: '.', batch, expectedVersion: preview.version});
  assert.equal(result.effect, 'none'); assert.equal(result.ok, false);
});

test('second-item refusal and committed lost reply retain exact steps and never continue or replay', async t => {
  for (const mode of ['refuse', 'unknown']) {
    const {input, native, files} = await fixture(t), batch = await native([record('one'), record('two'), record('three')]);
    const workspace = await resolveFileFeedbackWorkspace(input), store = openFileFeedbackStore(workspace);
    let feedbackWrites = 0;
    const service = composeCurrentImporting({placement: createFileImportPlacement(workspace), reader: store, bytes: store, writer: {async create(document) {
      if (document.metadata.schema === 'feedback-annotation' && ++feedbackWrites === 2) {
        if (mode === 'unknown') {good(await store.create(document)); throw new Error('reply lost after save');}
        return {ok: false, effect: 'none', error: {code: 'io_error', message: 'second item refused'}};
      }
      return store.create(document);
    }}});
    const preview = good(await service.preview({directory: '.', batch}));
    const result = await service.submit({directory: '.', batch, expectedVersion: preview.version});
    assert.equal(result.effect, mode === 'unknown' ? 'unknown' : 'partial', JSON.stringify(result));
    assert.equal(result.items[1].steps[2].effect, mode === 'unknown' ? 'unknown' : 'none');
    assert.ok(result.items[2].steps.every(step => step.effect === 'not_attempted'));
    assert.equal(feedbackWrites, 2);
    const replay = await service.submit({directory: '.', batch, expectedVersion: preview.version});
    assert.equal(replay.ok, false); assert.equal(replay.effect, 'none'); assert.equal(feedbackWrites, 2);
    const now = good(await files.importing.preview({directory: '.', batch}));
    assert.equal(now.items[1].state, mode === 'unknown' ? 'existing' : 'new');
  }
});

test('original owner clones before queueing, drains close, and revokes facade after rebind', async t => {
  const {files, root, input, native} = await fixture(t), batch = await native([record('one')]);
  const preview = good(await files.importing.preview({directory: '.', batch}));
  const promise = files.importing.submit({directory: '.', batch, expectedVersion: preview.version});
  batch.records[0].body = 'mutation after admission'; batch.records[0].material.bytes.fill(0);
  await files.close();
  assert.equal((await promise).ok, true);
  await assert.rejects(files.importing.preview({directory: '.', batch}), /closed/);
  const owner = await createFeedback({...input, storage: {kind: 'files'}});
  try {
    const old = await owner.bind({...input, storage: {kind: 'files'}}); await mkdir(join(root, 'new-root'));
    await owner.bind({storage: {kind: 'files'}, ...input, cwd: join(root, 'new-root'), workspaceRoot: join(root, 'new-root')});
    await assert.rejects(old.importing.submit({directory: '.', batch, expectedVersion: preview.version}), /configuration changed/);
  } finally {await owner.close();}
});

test('finite input budgets are enforced without truncating; material mismatch never writes', async t => {
  const {files, native, root} = await fixture(t), batch = await native([record('one')]);
  batch.records[0].material.bytes[0] = 0;
  assert.equal((await files.importing.preview({directory: '.', batch})).ok, false);
  const over = await native([record('one')]); over.records = Array.from({length: CURRENT_IMPORT_LIMITS.records + 1}, (_, index) => ({...over.records[0], externalRecordId: String(index)}));
  assert.equal((await files.importing.preview({directory: '.', batch: over})).ok, false);
  assert.deepEqual(await readdir(root), []);
});

test('one source version cannot silently change bytes; split UTF-16 selectors and partial materials are explicit', async t => {
  const {files, native, source, root} = await fixture(t);
  const first = await submit(files.importing, await native([record('first')]));
  const replacement = Buffer.from('different content');
  await writeFile(join(source, 'replacement.txt'), replacement);
  const changed = await native([record('second', {text: {path: 'replacement.txt', digest: hash(replacement), byteLength: replacement.length}})]);
  const preview = good(await files.importing.preview({directory: '.', batch: changed}));
  assert.equal(preview.items[0].state, 'conflict'); assert.equal(preview.canSubmit, false);
  const emoji = Buffer.from('A😀Z'); await writeFile(join(source, 'emoji.txt'), emoji);
  const split = await native([record('emoji', {text: {path: 'emoji.txt', digest: hash(emoji), byteLength: emoji.length}, selection: {start: 2, end: 3}})]);
  const refused = await files.importing.preview({directory: '.', batch: split});
  assert.equal(refused.ok, false); assert.match(refused.error.message, /surrogate/);
  await rm(join(root, first.preview.items[0].resource));
  const missing = good(await files.importing.preview({directory: '.', batch: await native([record('first')])}));
  assert.equal(missing.items[0].state, 'missing');
});

test('change between material save and feedback creation stops with partial, retaining saved original destinations', async t => {
  const {input, native} = await fixture(t), batch = await native([record('one'), record('two')]);
  const workspace = await resolveFileFeedbackWorkspace(input), store = openFileFeedbackStore(workspace);
  let creates = 0;
  const service = composeCurrentImporting({placement: createFileImportPlacement(workspace), reader: store, bytes: store, writer: {async create(document) {
    const result = await store.create(document); creates++;
    if (document.metadata.schema === 'feedback-resource' && result.ok)
      good(await store.update(document.address, {metadata: {set: {description: 'Changed concurrently'}}}));
    return result;
  }}});
  const preview = good(await service.preview({directory: '.', batch}));
  const result = await service.submit({directory: '.', batch, expectedVersion: preview.version});
  assert.equal(result.effect, 'partial'); assert.equal(creates, 1);
  assert.deepEqual(result.items[0].steps.map(step => step.effect), ['saved', 'saved', 'not_attempted']);
  assert.ok(result.items[1].steps.every(step => step.effect === 'not_attempted'));
});

/** Real dual-backend imports and fixed shares; failure injection changes replies, never the persistence mechanism. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createFeedback, createFileImportPlacement} from '@dancingai/feedback/node';
import {composeCurrentImporting} from '@dancingai/feedback/importing';
import {createFeedbackShareStore} from '@dancingai/feedback/storage/sharing';
import {createFileFeedbackShareStore} from '@dancingai/feedback/storage/files/sharing';
import {openFileFeedbackStore, resolveFileFeedbackWorkspace} from '@dancingai/feedback/storage/files';
import {openSqliteFeedbackStore} from '@dancingai/feedback/storage/sqlite';
import {feedbackShareContentJson} from '@dancingai/feedback/model/sharing';

const good = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const digest = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex');
const original = new TextEncoder().encode('\uFEFFfirst\r\nsecond\n');
const batch = () => ({source: {provider: 'original-source', collection: 'review'}, records: ['one', 'two'].map(externalRecordId => ({
  externalRecordId, resource: {externalId: 'document', label: 'Original document'}, version: {externalId: 'v1', capturedAt: null},
  text: {name: 'source.txt', digest: digest(original), byteLength: original.length}, body: 'Comment ' + externalRecordId,
  selection: {start: 1, end: 6}, material: {state: 'bytes', bytes: new Uint8Array(original)},
}))});
async function temporary(t) {
  const root = await mkdtemp(join(tmpdir(), 'feedback-extensions-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  return {root, database: join(root, 'feedback.sqlite')};
}
async function binding(t, kind) {
  const {root, database} = await temporary(t);
  const workspace = await resolveFileFeedbackWorkspace({cwd: root, workspaceRoot: root, configFile: false});
  const store = kind === 'files' ? openFileFeedbackStore(workspace) : await openSqliteFeedbackStore({database});
  if (kind === 'sqlite') t.after(() => store.close());
  const placement = kind === 'files' ? createFileImportPlacement(workspace) : {
    identity: {kind, database},
    place: ({recordKey, resourceKey}) => ({address: `imports/records/${recordKey}`, resource: `imports/resources/${resourceKey}`, bytes: `imports/blobs/${resourceKey}`}),
    reference: (_from, to) => to,
    resourceLocation: (_resource, key) => ({blob: key}),
  };
  return {root, database, store, placement};
}

for (const kind of ['files', 'sqlite']) {
  test(`${kind}: public owner imports complete batches, freezes original bytes and reopens without source dependence`, async t => {
    const {root, database} = await temporary(t);
    const input = {cwd: root, workspaceRoot: root, configFile: false,
      ...(kind === 'files' ? {query: {index: 'memory'}, storage: {kind}} : {storage: {kind, database}})};
    let owner = await createFeedback(input);
    t.after(() => owner.close());
    const source = batch(), preview = good(await owner.importing.preview({directory: '.', batch: source}));
    assert.equal(preview.canSubmit, true);
    assert.deepEqual(preview.items.map(item => item.state), ['new', 'new']);
    assert.equal(preview.items[0].resource, preview.items[1].resource);
    const submitted = await owner.importing.submit({directory: '.', batch: source, expectedVersion: preview.version});
    assert.equal(submitted.ok, true, JSON.stringify(submitted));
    assert.deepEqual(submitted.items.map(item => item.steps.map(step => step.effect)), [['saved', 'saved', 'saved'], ['none', 'none', 'saved']]);
    const item = preview.items[0], content = good(await owner.readResource(item.resource, {owner: item.address}));
    assert.deepEqual(content.bytes, original);
    assert.equal(content.resource.location.kind, kind === 'files' ? 'file' : 'blob');
    if (kind === 'sqlite') {assert.equal(content.key, item.file); assert.equal(Object.hasOwn(content, 'file'), false);}
    const current = await owner.records.read(item.address);
    assert.equal(current.items[0].record.metadata.target.selectors[0].exact, 'first');
    const selection = {kind: 'addresses', addresses: preview.items.map(item => item.address)};
    const sharePreview = good(await owner.sharing.preview(selection));
    assert.equal(sharePreview.content.coverage.complete, true, JSON.stringify(sharePreview.content));
    const fixed = good(await owner.sharing.submit({selection, destination: 'shares/selected', title: 'Imported originals', expectedVersion: sharePreview.version}));
    const asset = fixed.share.content.resources[0].content.asset;
    assert.deepEqual(good(await owner.sharing.reader.readAsset(fixed, asset)), original);
    good(await owner.service.edit(item.address, {content: 'Human clarification'}));
    const repeated = good(await owner.importing.preview({directory: '.', batch: source}));
    assert.deepEqual(repeated.items.map(item => item.state), ['existing', 'existing']);
    assert.equal((await owner.importing.submit({directory: '.', batch: source, expectedVersion: repeated.version})).effect, 'none');
    const changed = batch(); changed.records[0].body = 'Different source';
    assert.equal(good(await owner.importing.preview({directory: '.', batch: changed})).items[0].state, 'source_changed');
    await owner.close();
    owner = await createFeedback(input);
    assert.deepEqual(good(await owner.importing.preview({directory: '.', batch: source})).items.map(item => item.state), ['existing', 'existing']);
    assert.equal(good(await owner.sharing.reader.read(fixed.address, fixed.digest)).share.content.members[0].read.record.content, 'Comment one');
    assert.deepEqual(good(await owner.sharing.reader.readAsset(fixed, asset)), original);
    await owner.close();
    if (kind === 'sqlite') {
      assert.deepEqual(await readdir(root), ['feedback.sqlite']);
      const sql = new DatabaseSync(database, {readOnly: true});
      try {
        assert.equal(sql.prepare('SELECT count(*) AS n FROM feedback_documents').get().n, 3);
        assert.equal(sql.prepare("SELECT count(*) AS n FROM feedback_bytes WHERE typeof(bytes) = 'blob'").get().n, 3);
      } finally {sql.close();}
    }
  });

  for (const mode of ['refuse', 'unknown']) test(`${kind}: import ${mode} preserves committed destinations and never replays a stale preview`, async t => {
    const {store, placement} = await binding(t, kind);
    let creates = 0;
    const importing = composeCurrentImporting({placement, reader: store, bytes: store, writer: {async create(document) {
      if (document.metadata.schema === 'feedback-annotation' && ++creates === 2) {
        if (mode === 'unknown') {good(await store.create(document)); throw new Error('lost original reply');}
        return {ok: false, effect: 'none', error: {code: 'io_error', message: 'refused second annotation'}};
      }
      return store.create(document);
    }}});
    const source = batch(), preview = good(await importing.preview({directory: '.', batch: source}));
    const failed = await importing.submit({directory: '.', batch: source, expectedVersion: preview.version});
    assert.equal(failed.ok, false); assert.equal(failed.effect, mode === 'unknown' ? 'unknown' : 'partial');
    assert.deepEqual(failed.items[0].steps.map(step => step.effect), ['saved', 'saved', 'saved']);
    assert.equal(failed.items[1].steps[2].effect, mode === 'unknown' ? 'unknown' : 'none');
    assert.deepEqual(good(await store.readBytes(preview.items[0].file, original.length)), original);
    const replay = await importing.submit({directory: '.', batch: source, expectedVersion: preview.version});
    assert.equal(replay.ok, false); assert.equal(replay.effect, 'none'); assert.equal(creates, 2);
  });

  test(`${kind}: shared manifest bytes, partial asset effects and digest verification use the selected byte store`, async t => {
    const {root, database, store} = await binding(t, kind), asset = digest(original);
    const content = {selection: {kind: 'addresses', addresses: ['opinion']},
      members: [{position: 0, ref: 'opinion', address: 'opinion', read: {state: 'valid', record: {address: 'opinion', content: 'Original',
        metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}, resources: ['resource']}}}}],
      discussions: [], resources: [{owner: 'opinion', ref: 'resource', address: 'resource', record: {address: 'resource', content: '',
        metadata: {schema: 'feedback-resource', location: {blob: 'source-bytes'}, digest: asset, byteLength: original.length}},
        content: {state: 'copied', asset, digest: asset, byteLength: original.length}}],
      coverage: {complete: true, observation: 'sequential', targets: 'references-only', gaps: []}};
    const share = {format: 'feedback-share/1', createdAt: '2026-10-13T00:00:00.000Z', title: 'Fixed', source: 'Original authority',
      version: digest(feedbackShareContentJson(content)), content};
    const sharing = createFeedbackShareStore({bytes: store});
    assert.equal(createFileFeedbackShareStore, createFeedbackShareStore);
    const saved = good(await sharing.create('fixed', share, [{id: asset, bytes: original}]));
    assert.deepEqual(good(await sharing.readAsset(saved, asset)), original);
    assert.deepEqual(good(await createFileFeedbackShareStore({bytes: store}).read('fixed', saved.digest)), saved);
    const raw = good(await store.readBytes('fixed', 100000));
    assert.equal(JSON.parse(new TextDecoder().decode(raw)).format, 'feedback-share-manifest/1');
    for (const mode of ['refuse', 'unknown']) {
      let attempts = 0;
      const destination = `failed-${mode}`, failing = createFeedbackShareStore({bytes: {readBytes: store.readBytes.bind(store), async createBytes(address, bytes, limit) {
        attempts++;
        if (address === destination) {
          if (mode === 'unknown') {good(await store.createBytes(address, bytes, limit)); throw new Error('lost manifest reply');}
          return {ok: false, effect: 'none', error: {code: 'io_error', message: 'manifest refused'}};
        }
        return store.createBytes(address, bytes, limit);
      }}});
      const failed = await failing.create(destination, share, [{id: asset, bytes: original}]);
      assert.equal(failed.ok, false); assert.equal(failed.effect, mode === 'unknown' ? 'unknown' : 'partial');
      assert.deepEqual(failed.steps.map(step => step.effect), ['saved', mode === 'unknown' ? 'unknown' : 'none']);
      assert.equal((await failing.read(destination)).ok, mode === 'unknown'); assert.equal(attempts, 2);
    }
    const key = `fixed.assets/${asset.slice(7)}.bin`, corrupt = new Uint8Array(original); corrupt[0] ^= 1;
    if (kind === 'files') await writeFile(join(root, key), corrupt);
    else {
      const sql = new DatabaseSync(database);
      try {sql.prepare('UPDATE feedback_bytes SET bytes = ? WHERE address = ?').run(corrupt, key);} finally {sql.close();}
    }
    assert.equal((await sharing.readAsset(saved, asset)).error.code, 'invalid_share');
    assert.equal((await sharing.read('fixed', 'sha256:' + '0'.repeat(64))).error.code, 'conflict');
    if (kind === 'files') assert.deepEqual(new Uint8Array(await readFile(join(root, 'fixed'))), raw);
    else assert.deepEqual(await readdir(root), ['feedback.sqlite']);
  });
}

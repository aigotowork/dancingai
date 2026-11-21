import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {cp, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {promisify} from 'node:util';
import {test} from 'node:test';
import {getPlatformProxy} from 'wrangler';
import '../sqlite-query-source-loader.mjs';
import {currentDocumentFingerprint} from '@dancingai/feedback/model';
import {
  createD1FeedbackStore, createR2FeedbackBytes, MAX_D1_DOCUMENT_BYTES, MAX_R2_FEEDBACK_BYTES,
} from '../../dist/storage/cloudflare/index.js';

const exec = promisify(execFile);
const require = createRequire(import.meta.url);
const wrangler = join(dirname(require.resolve('wrangler/package.json')), 'bin/wrangler.js');
const space = {serverId: 'test-service', spaceId: 'team-a'};
const other = {...space, spaceId: 'team-b'};
const record = (address, metadata = {}, content = '') => ({address, metadata, content});
const annotation = {schema: 'feedback-annotation', status: 'open'};
const value = result => {
  assert.equal(result.ok, true, JSON.stringify(result.error));
  return result.value;
};
function fails(result, code, effect, diagnostic) {
  assert.equal(result.ok, false);
  assert.equal(result.error.code, code, result.error.message);
  if (effect) assert.equal(result.effect, effect);
  if (diagnostic) assert.equal(result.error.diagnostics?.[0]?.code, diagnostic);
}

// Keep real D1 operations. Wrap only the transport acknowledgment or schedule
// reads around a race, to make rare failure paths deterministic.
function wrapD1(db, {read = work => work(), write = work => work()} = {}) {
  return {prepare(sql) {
    return {bind(...params) {
      const statement = db.prepare(sql).bind(...params);
      return {
        all: () => read(() => statement.all()),
        run: () => write(() => statement.run()),
      };
    }};
  }};
}

test('Cloudflare Feedback storage on isolated Wrangler local D1 and R2', {timeout: 180_000}, async t => {
  const temp = await mkdtemp(join(tmpdir(), 'dancingai-cloudflare-storage-'));
  const configPath = join(temp, 'wrangler.json'), state = join(temp, 'state');
  let proxy;
  t.after(async () => {
    try {await proxy?.dispose();} finally {await rm(temp, {recursive: true, force: true});}
  });

  await cp(new URL('../../../../deploy/cloudflare/migrations/', import.meta.url), join(temp, 'migrations'), {recursive: true});
  await writeFile(configPath, JSON.stringify({
    name: 'feedback-storage-test',
    compatibility_date: '2026-11-21',
    d1_databases: [{binding: 'FEEDBACK_DB', database_name: 'feedback-test', database_id: '00000000-0000-4000-8000-000000000001',
      migrations_dir: 'migrations', remote: false}],
    r2_buckets: [{binding: 'FEEDBACK_BYTES', bucket_name: 'feedback-test', remote: false}],
  }));
  await exec(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'FEEDBACK_DB',
    '--config', configPath, '--local', '--persist-to', state], {
    cwd: temp, env: {...process.env, WRANGLER_SEND_METRICS: 'false'}, timeout: 120_000,
  });
  const open = () => getPlatformProxy({configPath, persist: {path: join(state, 'v3')}, remoteBindings: false});
  proxy = await open();
  const {FEEDBACK_DB: db, FEEDBACK_BYTES: r2} = proxy.env;
  const documents = createD1FeedbackStore(db, space);
  const bytes = createR2FeedbackBytes(r2, space);

  await t.test('isolates addresses, observes lossless documents, and enforces exclusive create and size', async () => {
    const original = record('crud/路径', JSON.parse('{"schema":"feature","keep":{"nested":true},"drop":7,"__proto__":"authored"}'), '\u0000\ud800🌻');
    value(await documents.create(original));
    fails(await documents.create({...original, content: 'duplicate'}), 'already_exists', 'none');
    assert.deepEqual(value(await documents.read(original.address)), original);
    const observed = value(await documents.observe(original.address));
    assert.match(observed.fingerprint, /^[0-9a-f]{64}$/);
    assert.equal(value(await documents.observe(original.address)).fingerprint, observed.fingerprint);
    value(await documents.update(original.address, {metadata: {set: {fresh: true}, remove: ['drop']}, content: ''}));
    const patched = value(await documents.observe(original.address));
    assert.notEqual(patched.fingerprint, observed.fingerprint);
    assert.deepEqual(patched.document, record(original.address,
      JSON.parse('{"schema":"feature","keep":{"nested":true},"__proto__":"authored","fresh":true}')));
    const tooBig = '界'.repeat(Math.ceil(MAX_D1_DOCUMENT_BYTES / 3));
    fails(await documents.update(original.address, {content: tooBig}), 'invalid_input', 'none', 'resource_too_large');
    assert.deepEqual(value(await documents.read(original.address)), patched.document);
    fails(await documents.create(record('crud/oversize', {}, tooBig)), 'invalid_input', 'none', 'resource_too_large');
    fails(await documents.read('crud/oversize'), 'not_found');
    const largeSchema = 'x'.repeat(MAX_D1_DOCUMENT_BYTES - 15);
    value(await documents.create(record('crud/large-schema', {schema: largeSchema})));
    assert.equal(value(await documents.read('crud/large-schema')).metadata.schema, largeSchema);
    const isolated = createD1FeedbackStore(db, other);
    fails(await isolated.read(original.address), 'not_found');
    value(await isolated.create(record(original.address, {}, 'other space')));
    value(await documents.remove(original.address));
    fails(await documents.remove(original.address), 'not_found', 'none');
    fails(await documents.update(original.address, {}), 'not_found', 'none');
    assert.equal(value(await isolated.read(original.address)).content, 'other space');
  });

  await t.test('a conditional status write never retries against an edited D1 row', async () => {
    const original = record('concurrency/reviewed', annotation, 'original body');
    value(await documents.create(original));
    let attempts = 0;
    const racing = createD1FeedbackStore(wrapD1(db, {async write(work) {
      attempts++;
      value(await documents.update(original.address, {content: 'new body'}));
      return work();
    }}), space);
    fails(await racing.updateIf(original.address, {metadata: {set: {status: 'addressed'}}},
      await currentDocumentFingerprint(original)), 'basis_conflict', 'none');
    assert.equal(attempts, 1);
    assert.deepEqual(value(await documents.read(original.address)), {...original, content: 'new body'});
  });

  await t.test('preserves unrelated fields after real concurrent CAS and never replays an uncertain write', async () => {
    const address = 'concurrency/shared';
    value(await documents.create(record(address, {keep: true})));
    let reads = 0, release;
    const bothRead = new Promise(resolve => {release = resolve;});
    let conditionalMisses = 0;
    const racing = createD1FeedbackStore(wrapD1(db, {async read(work) {
      const rows = await work();
      if (++reads <= 2) {
        if (reads === 2) release();
        await bothRead;
      }
      return rows;
    }, async write(work) {
      const result = await work();
      if (result.meta.changes === 0) conditionalMisses++;
      return result;
    }}), space);
    const patches = await Promise.all([
      racing.update(address, {metadata: {set: {left: 1}}}),
      racing.update(address, {metadata: {set: {right: 2}}}),
    ]);
    patches.forEach(value);
    assert.equal(conditionalMisses, 1);
    assert.deepEqual(value(await documents.read(address)).metadata, {keep: true, left: 1, right: 2});

    let attempted = 0;
    const uncertain = createD1FeedbackStore(wrapD1(db, {async write(work) {
      attempted++;
      await work();
      throw new Error('Acknowledgment lost after D1 write');
    }}), space);
    fails(await uncertain.update(address, {metadata: {set: {persisted: true}}}), 'io_error', 'unknown');
    assert.equal(attempted, 1);
    assert.equal(value(await documents.read(address)).metadata.persisted, true);

    const unavailable = createD1FeedbackStore(wrapD1(db, {read() {throw new Error('No D1 read response');}}), space);
    fails(await unavailable.update(address, {content: 'not attempted'}), 'io_error', 'none');
  });

  await t.test('filters before pagination and limits payload without losing subsequent records', async () => {
    const directory = 'select/％_%', pageUrl = 'https://example.test/page', projectId = 'repo', buildId = 'build-1';
    const anchor = {...space, pageUrl}, build = {...space, projectId, buildId};
    const generated = {evidence: {kind: 'generated', build: {projectId, buildId}}};
    const anno = (key, service) => record(directory + key, {...annotation, feedbackService: {...space, ...service}});
    const inserted = [
      anno('/00-wrong', {pageAnchors: [{pageUrl: pageUrl + '?different'}]}),
      anno('/02-match', {pageAnchors: ['ignored', {pageUrl}], sourceBuild: {projectId, buildId}}),
      anno('/03-nested/deep', {pageAnchors: [{pageUrl}], sourceCapture: {positions: ['ignored', generated]}}),
      anno('/04-legacy', {pageAnchors: [{pageUrl}], sourceCapture: {positions: [generated]}}),
      anno('/05-override', {sourceBuild: {projectId, buildId: 'other'}, sourceCapture: {positions: [generated]}}),
      anno('/06-wrong-space', {spaceId: other.spaceId, pageAnchors: [{pageUrl}], sourceCapture: {positions: [generated]}}),
      anno('X/07-lookalike', {pageAnchors: [{pageUrl}]}),
      record(directory + '/01-not-annotation', {schema: 'feedback-response', feedbackService: {...space, pageAnchors: [{pageUrl}]}}),
    ];
    value(await documents.create(record(directory)));
    for (const document of inserted.reverse()) value(await documents.create(document));
    const ids = page => page.documents.map(document => document.address);
    const first = value(await documents.list({pageAnchor: anchor, prefix: directory + '/', direct: true, limit: 1}));
    assert.deepEqual({ids: ids(first), complete: first.complete, offset: first.nextOffset},
      {ids: [directory + '/02-match'], complete: false, offset: 1});
    const next = value(await documents.list({pageAnchor: anchor, prefix: directory, direct: true, limit: 1, offset: first.nextOffset}));
    assert.deepEqual({ids: ids(next), complete: next.complete}, {ids: [directory + '/04-legacy'], complete: true});
    assert.deepEqual(ids(value(await documents.list({sourceBuild: build, prefix: directory}))),
      ['/02-match', '/03-nested/deep', '/04-legacy'].map(suffix => directory + suffix));
    fails(await documents.list({sourceBuild: build, pageAnchor: anchor}), 'invalid_input');

    const content = 'a'.repeat(MAX_D1_DOCUMENT_BYTES - 4); // '{}' and quoted content.
    for (let index = 0; index < 6; index++) value(await documents.create(record('large/' + index, {}, content)));
    const bulky = value(await documents.list({prefix: 'large', limit: 1000}));
    assert.equal(bulky.complete, false);
    assert.ok(bulky.documents.length > 0 && bulky.documents.length < 6);
    const tail = value(await documents.list({prefix: 'large', offset: bulky.nextOffset}));
    assert.equal(tail.complete, true);
    assert.deepEqual([...ids(bulky), ...ids(tail)], ['large/0', 'large/1', 'large/2', 'large/3', 'large/4', 'large/5']);
  });

  await t.test('scans literal annotation keys, preserving oversized matches and later fitting candidates', async () => {
    for (const document of [
      record('scan/组#member', annotation, 'x'.repeat(300)),
      record('scan/组/closed', {...annotation, status: 'closed'}),
      record('scan/组/small', annotation, 'small'),
      record('scan/组x/outsider', annotation),
      record('scan/组/response', {schema: 'feedback-response', status: 'open'}),
    ]) value(await documents.create(document));
    const base = {prefix: 'scan/组', statuses: ['open'], maxReadBytes: 90};
    const page = value(await documents.scanAnnotations({...base, after: '', limit: 2}));
    assert.deepEqual(page, {rows: [
      {address: 'scan/组#member', matches: true, omitted: 'read_budget'},
      {address: 'scan/组/closed', matches: false},
    ], exhausted: false, readBytes: 0});
    const next = value(await documents.scanAnnotations({...base, after: page.rows.at(-1).address, limit: 2}));
    assert.deepEqual(next.rows, [{address: 'scan/组/small', matches: true, document: record('scan/组/small', annotation, 'small')}]);
    assert.equal(next.exhausted, true);
    const both = value(await documents.scanAnnotations({...base, after: '', limit: 5}));
    assert.deepEqual(both.rows, [...page.rows, ...next.rows]);
    assert.equal(both.readBytes, Buffer.byteLength(JSON.stringify(annotation)) + Buffer.byteLength('"small"'));
    fails(await documents.scanAnnotations({...base, after: '', limit: 1, statuses: []}), 'invalid_input');
  });

  await t.test('atomically creates private R2 bytes and preserves committed data after Worker restart', async () => {
    const address = 'attachments/' + '路径'.repeat(700);
    const candidates = [Uint8Array.of(0, 255, 7), Uint8Array.of(1, 2, 3), Uint8Array.of(5, 6, 7)];
    const outcomes = await Promise.all(candidates.map(candidate => bytes.createBytes(address, candidate, 3)));
    const winning = candidates.filter((candidate, index) => outcomes[index].ok);
    assert.equal(winning.length, 1);
    outcomes.filter(result => !result.ok).forEach(result => fails(result, 'already_exists', 'none'));
    assert.deepEqual(value(await bytes.readBytes(address, 3)), winning[0]);
    fails(await bytes.readBytes(address, 2), 'invalid_input', undefined, 'resource_too_large');
    fails(await bytes.createBytes('too-big', Uint8Array.of(1, 2), 1), 'invalid_input', 'none', 'resource_too_large');
    const overPlatformBudget = MAX_R2_FEEDBACK_BYTES + 1;
    fails(await bytes.createBytes('too-big', new Uint8Array(overPlatformBudget), overPlatformBudget), 'invalid_input', 'none', 'resource_too_large');
    fails(await bytes.readBytes('too-big', MAX_R2_FEEDBACK_BYTES), 'not_found');
    const isolated = createR2FeedbackBytes(r2, other);
    fails(await isolated.readBytes(address, 3), 'not_found');
    value(await isolated.createBytes(address, Uint8Array.of(), 1));
    assert.equal(value(await isolated.readBytes(address, 1)).byteLength, 0);

    let attempted = 0;
    const uncertain = createR2FeedbackBytes({get: key => r2.get(key), async put(...args) {
      attempted++;
      await r2.put(...args);
      throw new Error('Acknowledgment lost after R2 put');
    }}, space);
    fails(await uncertain.createBytes('unknown', Uint8Array.of(42), 1), 'io_error', 'unknown');
    assert.equal(attempted, 1);

    await proxy.dispose();
    proxy = await open();
    assert.deepEqual(value(await createR2FeedbackBytes(proxy.env.FEEDBACK_BYTES, space).readBytes(address, 3)), winning[0]);
    assert.deepEqual(value(await createR2FeedbackBytes(proxy.env.FEEDBACK_BYTES, space).readBytes('unknown', 1)), Uint8Array.of(42));
    assert.equal(value(await createD1FeedbackStore(proxy.env.FEEDBACK_DB, space).read('concurrency/shared')).metadata.persisted, true);
  });
});

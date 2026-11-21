import assert from 'node:assert/strict';
import {mkdtemp, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {openSqliteFeedbackStore} from '@dancingai/feedback/storage/sqlite';
import {pathToFileURL} from 'node:url';
const dist = process.env.HARNESS_FEEDBACK_DIST ? pathToFileURL(process.env.HARNESS_FEEDBACK_DIST + '/') : new URL('../dist/', import.meta.url);
const {createDatabaseFeedbackQueries} = await import(new URL('bindings/database/queries.js', dist));

const references = {reference(_owner, ref) {if (ref.startsWith('./') || ref.startsWith('../')) throw new Error('Database references are canonical keys.'); return ref;}};
const annotation = (address, kind = 'file', ref = 'docs/a.md') => ({address, metadata: {schema: 'feedback-annotation', status: 'open', target: {kind, ref}}, content: `Opinion ${address}`});
const response = (address, reply_to, thread, sequence = 1) => ({address, metadata: {schema: 'feedback-response', reply_to, ...(thread ? {thread} : {}), sequence}, content: `Reply ${address}`});
const review = (address, members) => ({address, metadata: {schema: 'feedback-review', members}, content: ''});
const result = answer => {assert.ok(!('error' in answer), JSON.stringify(answer)); return answer;};
const addresses = answer => result(answer).items.map(item => item.address);
async function fixture(t, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'feedback-sqlite-query-'));
  const database = join(directory, 'records.sqlite');
  const store = await openSqliteFeedbackStore({database});
  t.after(async () => {await store.close(); await rm(directory, {recursive: true, force: true});});
  const binding = createDatabaseFeedbackQueries({documents: store, bytes: store, references, ...options});
  const seed = async (...documents) => {for (const document of documents) assert.equal((await store.create(document)).ok, true);};
  return {store, directory, database, seed, ...binding};
}

test('SQL-backed filtering precedes result limits, preserves ancestor semantics and reports database evidence', async t => {
  const f = await fixture(t);
  await f.seed(annotation('a/irrelevant', 'file', 'elsewhere'), annotation('b/scope', 'directory', 'docs'),
    annotation('c/root', 'directory', '.'), annotation('d/sibling', 'directory', 'docs/a'), annotation('z/direct'));
  assert.deepEqual(addresses(await f.queries.forFile('docs/a.md', {limit: 1})), ['z/direct']);
  const context = result(await f.queries.fileContext('docs/a.md'));
  assert.deepEqual(context.items.map(item => [item.address, item.applicability]), [['z/direct', 'direct'], ['b/scope', 'scope'], ['c/root', 'scope']]);
  assert.equal(context.items.every(item => item.target.resolution === 'unscanned'), true);
  assert.equal(context.coverage.observation, 'database');
  assert.equal(context.coverage.change_detection, 'database');
  assert.equal(context.coverage.freshness, 'database-read');
  assert.deepEqual(context.coverage.formats, ['feedback-record']);
  assert.deepEqual(context.coverage.ignore, {policy: 'none', sources: []});
  assert.ok(context.coverage.selection.include.every(value => value.startsWith('feedback:')));
  for (const forbidden of ['direct', 'provenance', 'observations', 'inputQuality']) assert.equal(forbidden in context, false);
  assert.deepEqual(addresses(await f.queries.forProject()), ['c/root']);
  const subtree = await f.queries.summaries({kind: 'annotations', match: 'subtree', directory: 'docs'});
  assert.deepEqual(addresses(subtree), ['b/scope', 'd/sibling']);
  const listed = result(await f.queries.summaries({kind: 'records', schema: 'feedback-annotation'}, {limit: 1}));
  assert.equal(listed.items.length, 1); assert.equal(listed.coverage.truncated, true);
  const sql = new DatabaseSync(f.database, {readOnly: true});
  try {
    const table = sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND sql LIKE '%content_json%'").get();
    assert.ok(table);
    assert.equal(sql.prepare(`SELECT count(*) AS count FROM "${table.name.replaceAll('"', '""')}"`).get().count, 5);
  } finally {sql.close();}
  assert.ok((await readdir(f.directory)).every(name => !/\.ya?ml$/i.test(name)));
});

test('summaries paginate beyond the storage page and namespace filters precede user limit', async t => {
  const f = await fixture(t);
  for (let index = 0; index < 1001; index++) await f.seed(annotation(`a/${String(index).padStart(4, '0')}`, 'file', 'other'));
  await f.seed(annotation('z/hit'), annotation('ns/a/deep'), annotation('ns/z'), review('ns/review', []));
  assert.deepEqual(addresses(await f.queries.forFile('docs/a.md', {limit: 1})), ['ns/a/deep']);
  assert.deepEqual(addresses(await f.listDirectory({directory: 'ns', schema: 'feedback-annotation', limit: 1})), ['ns/z']);
  assert.deepEqual(addresses(await f.listDirectory({directory: 'ns', recursive: true, schema: 'feedback-annotation'})), ['ns/a/deep', 'ns/z']);
  const summaries = result(await f.queries.summaries({kind: 'records', schema: 'feedback-review'}, {limit: 1}));
  assert.equal(summaries.items[0].address, 'ns/review'); assert.equal(summaries.coverage.complete, true);
});

test('finite inventory and direct reads never claim an exhaustive empty answer', async t => {
  const f = await fixture(t, {maxRecords: 2});
  await f.seed(annotation('a', 'file', 'other'), annotation('b', 'file', 'other'), annotation('z'));
  const answer = result(await f.queries.forFile('docs/a.md', {limit: 1}));
  assert.deepEqual(answer.items, []); assert.equal(answer.coverage.complete, false); assert.equal(answer.coverage.truncated, true);
  assert.ok(answer.coverage.omissions.some(value => value.reason === 'max_records'));
  const missing = result(await f.queries.read('missing'));
  assert.equal(missing.items[0].state, 'unavailable'); assert.equal(missing.items[0].reason, 'not_found');
  assert.equal(missing.coverage.complete, false);
  assert.equal((await f.queries.read('a', {limit: 0})).error.code, 'invalid_request');
  assert.equal((await f.queries.summaries({kind: 'annotations', match: 'subtree', directory: '../escape'})).error.code, 'invalid_request');
  await f.seed(response('reply/first', 'z', 'z', 1), response('reply/nested', 'reply/first', 'z', 2));
  const chain = result(await f.queries.read('reply/nested'));
  assert.equal(chain.coverage.complete, false); assert.equal(chain.relations.validity, 'incomplete');
  assert.ok(chain.diagnostics.some(value => value.code === 'incomplete_reply_chain'));
});

test('new query operations and reopen observe current SQL records while invalid bodies remain readable', async t => {
  const f = await fixture(t);
  await f.seed(annotation('a'), {address: 'invalid', metadata: {schema: 'feedback-annotation', status: 9}, content: ''});
  const first = result(await f.queries.read('a')).items[0];
  assert.equal(first.state, 'valid'); assert.ok(first.fingerprint);
  assert.equal((await f.store.update('a', {content: 'Updated SQL body'})).ok, true);
  const second = result(await f.queries.read('a')).items[0];
  assert.equal(second.record.content, 'Updated SQL body'); assert.notEqual(first.fingerprint, second.fingerprint);
  const invalid = result(await f.queries.read('invalid'));
  assert.equal(invalid.items[0].state, 'invalid'); assert.equal(invalid.relations.validity, 'invalid');
  assert.ok(invalid.diagnostics.length);
  await f.store.close();
  const reopened = await openSqliteFeedbackStore({database: f.database});
  try {
    const binding = createDatabaseFeedbackQueries({documents: reopened, bytes: reopened, references});
    assert.equal(result(await binding.queries.read('a')).items[0].record.content, 'Updated SQL body');
    assert.deepEqual(addresses(await binding.queries.forFile('docs/a.md')), ['a']);
  } finally {await reopened.close();}
});

test('Review members retain authored positions, missing slots, duplicates and wrong schemas', async t => {
  const f = await fixture(t);
  await f.seed(annotation('a'), annotation('b'), response('reply', 'a', 'a'), review('review', ['b', 'missing', 'b', 'reply', 'a']));
  const answer = result(await f.queries.reviewMembers('review'));
  assert.deepEqual(answer.items.map(value => [value.position, value.ref, value.relation.resolution]), [
    [0, 'b', 'resolved'], [1, 'missing', 'missing'], [2, 'b', 'invalid'], [3, 'reply', 'invalid'], [4, 'a', 'resolved'],
  ]);
  assert.equal(answer.items[1].read.state, 'unavailable'); assert.equal(answer.relations.validity, 'invalid');
  const limited = result(await f.queries.reviewMembers('review', {limit: 2}));
  assert.equal(limited.items.length, 2); assert.equal(limited.coverage.truncated, true);
});

test('response reads return ordered legal descendants and preserve independent Review/member roots', async t => {
  const f = await fixture(t);
  await f.seed(annotation('a'), annotation('b'), review('review', ['a']),
    response('a/first', 'a', 'a', 1), response('a/nested', 'a/first', 'a', 2), response('a/deep', 'a/nested', 'a', 3),
    response('review/first', 'review', 'review', 1), response('b/first', 'b', 'b', 1),
    response('bad/wrong', 'a', 'b', 4), response('bad/child', 'bad/wrong', 'a', 5), response('bad/missing', 'gone', 'a', 6),
    response('bad/cycle1', 'bad/cycle2', 'a', 7), response('bad/cycle2', 'bad/cycle1', 'a', 8));
  assert.deepEqual(addresses(await f.queries.responses('a')), ['a/first', 'a/nested', 'a/deep']);
  assert.deepEqual(addresses(await f.queries.responses('a/first')), ['a/nested', 'a/deep']);
  assert.deepEqual(addresses(await f.queries.responses('review')), ['review/first']);
  const combined = result(await f.queries.responses('review', {includeMembers: true}));
  assert.deepEqual(combined.items.map(value => value.address), ['a/first', 'review/first', 'a/nested', 'a/deep']);
  assert.equal(combined.items[0].replyTo.to.path, 'a');
  assert.ok(combined.diagnostics.some(value => value.code === 'invalid_reply_chain'));
  const limited = result(await f.queries.responses('a', {limit: 1}));
  assert.equal(limited.items.length, 1); assert.equal(limited.coverage.truncated, true);
  const discussion = await f.queries.discussion('a');
  assert.equal(result(discussion.record).items[0].record.address, 'a');
  assert.deepEqual(addresses(discussion.responses), ['a/first', 'a/nested', 'a/deep']);
  assert.equal(result(await f.queries.read('bad/cycle1')).relations.validity, 'invalid');
});

test('materials retain records, original blobs and external URI without inventing physical availability', async t => {
  const f = await fixture(t), bytes = new TextEncoder().encode('stored original text');
  assert.equal((await f.store.createBytes('blob/text', bytes, 1000)).ok, true);
  assert.equal((await f.store.createBytes('blob/binary', new Uint8Array([255, 0, 1]), 1000)).ok, true);
  await f.seed({address: 'resource/text', metadata: {schema: 'feedback-resource', location: {blob: 'blob/text'}, byteLength: bytes.length,
    digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`}, content: ''},
    {address: 'resource/binary', metadata: {schema: 'feedback-resource', location: {blob: 'blob/binary'}}, content: ''},
    {address: 'resource/uri', metadata: {schema: 'feedback-resource', location: {uri: 'https://invalid.example/no-fetch'}}, content: ''},
    {address: 'resource/physical', metadata: {schema: 'feedback-resource', location: {file: 'blob/text'}}, content: ''},
    {...annotation('a', 'resource', 'resource/text'), metadata: {...annotation('a', 'resource', 'resource/text').metadata, resources: ['resource/binary', 'resource/uri']}});
  const target = result(await f.queries.read('a'));
  assert.equal(target.relations.validity, 'valid');
  const materials = await f.materials('a');
  assert.equal(materials.complete, true);
  assert.equal(materials.items.find(item => item.address === 'blob/text').content, 'stored original text');
  assert.equal(materials.items.find(item => item.address === 'blob/text').state, 'blob');
  assert.equal(materials.items.find(item => item.address === 'blob/binary').state, 'blob');
  assert.ok(materials.items.some(item => item.state === 'external' && item.uri === 'https://invalid.example/no-fetch'));
  const physical = await f.materials('resource/physical');
  assert.equal(physical.complete, false); assert.equal(physical.items[0].state, 'unavailable');
  const clipped = await f.materials('resource/text', {maxChars: 4});
  assert.equal(clipped.items[0].content, 'stor'); assert.equal(clipped.complete, false);
  await f.store.update('resource/text', {metadata: {set: {byteLength: 999}}});
  const corrupted = await f.materials('resource/text');
  assert.equal(corrupted.items[0].state, 'unavailable'); assert.equal(corrupted.complete, false);
  assert.equal(corrupted.items[0].diagnostics[0].code, 'integrity_mismatch');
  await f.store.close();
  assert.equal(result(await f.queries.read('a')).items[0].state, 'unavailable');
});

test('explicit target ports inspect real files/directories and provide bounded materials without changing SQL evidence', async t => {
  const {mkdir, writeFile, stat, readFile} = await import('node:fs/promises');
  const f = await fixture(t);
  await mkdir(join(f.directory, 'docs'));
  await writeFile(join(f.directory, 'docs', 'target.txt'), 'original physical text');
  await f.seed(annotation('a', 'file', 'docs/target.txt'), annotation('scope', 'directory', 'docs'), annotation('project', 'directory', '.'),
    {address: 'resource/file', metadata: {schema: 'feedback-resource', location: {file: 'docs/target.txt'}}, content: ''});
  const inspected = [], textReads = [], admitted = new Set(['.', 'docs', 'docs/target.txt', 'docs/gone']);
  const targets = {
    async inspect(address) {
      inspected.push(address);
      if (!admitted.has(address)) return {kind: 'unavailable', reason: 'Explicit target admission rejected this address.'};
      try {const value = await stat(join(f.directory, address)); return {kind: value.isDirectory() ? 'directory' : 'file'};}
      catch (error) {return error.code === 'ENOENT' ? {kind: 'missing'} : {kind: 'unavailable', reason: String(error)};}
    },
    async readText(address, maxChars) {
      textReads.push([address, maxChars]);
      if (!admitted.has(address)) return {ok: false, reason: 'Explicit target admission rejected this address.'};
      const text = await readFile(join(f.directory, address), 'utf8');
      return {ok: true, text: text.slice(0, maxChars), complete: text.length <= maxChars};
    },
  };
  const binding = createDatabaseFeedbackQueries({documents: f.store, bytes: f.store, references, targets});
  const context = result(await binding.queries.fileContext('docs/target.txt'));
  assert.deepEqual(context.items.map(value => value.target.resolution), ['resolved', 'resolved', 'resolved']);
  assert.equal(context.coverage.complete, true); assert.equal(context.relations.validity, 'valid');
  assert.equal(context.coverage.observation, 'database'); assert.equal('direct' in context, false); assert.equal('provenance' in context, false);
  const summary = result(await binding.queries.summaries({kind: 'annotations', match: 'file', file: 'docs/target.txt'}));
  assert.equal(summary.items[0].target.address, 'docs/target.txt'); assert.equal(summary.items[0].target.resolution, 'resolved');
  const file = await binding.materials('resource/file');
  assert.equal(file.complete, true); assert.equal(file.items[0].state, 'file'); assert.equal(file.items[0].content, 'original physical text');
  const directory = await binding.materials('scope');
  assert.equal(directory.complete, true); assert.equal(directory.items[0].state, 'directory');
  const clipped = await binding.materials('a', {maxChars: 4});
  assert.equal(clipped.items[0].content, 'orig'); assert.equal(clipped.complete, false);
  assert.deepEqual(textReads.at(-1), ['docs/target.txt', 4]);
  assert.ok(inspected.includes('.'));
  const withoutText = createDatabaseFeedbackQueries({documents: f.store, bytes: f.store, references, targets: {inspect: targets.inspect}});
  assert.equal((await withoutText.materials('a')).items[0].state, 'unavailable');
});

test('target refusals, missing paths, wrong kinds and failed text stay visible; blob never calls target ports', async t => {
  const f = await fixture(t), calls = [];
  const targets = {
    async inspect(address) {
      calls.push(['inspect', address]);
      if (address === 'denied') return {kind: 'unavailable', reason: 'Not admitted'};
      if (address === 'missing') return {kind: 'missing'};
      if (address === 'throws') throw new Error('Observer unavailable');
      if (address === 'directory') return {kind: 'directory'};
      return {kind: 'file'};
    },
    async readText(address) {calls.push(['readText', address]); return {ok: false, reason: 'Source changed after inspection'};},
  };
  const binding = createDatabaseFeedbackQueries({documents: f.store, bytes: f.store, references, targets});
  await f.seed(annotation('a/denied', 'file', 'denied'), annotation('a/missing', 'file', 'missing'), annotation('a/throws', 'file', 'throws'),
    annotation('a/wrong', 'file', 'directory'), annotation('a/fragment', 'file', 'physical#record'), annotation('a/text', 'file', 'text'),
    {address: 'resource/blob', metadata: {schema: 'feedback-resource', location: {blob: 'blob/key'}}, content: ''},
    {address: 'resource/missing', metadata: {schema: 'feedback-resource', location: {blob: 'blob/missing'}}, content: ''});
  for (const name of ['denied', 'throws']) {
    const read = result(await binding.queries.read(`a/${name}`));
    assert.equal(read.relations.validity, 'incomplete'); assert.equal(read.coverage.complete, false);
  }
  const missing = result(await binding.queries.forFile('missing'));
  assert.equal(missing.items[0].target.resolution, 'missing'); assert.equal(missing.coverage.complete, false);
  assert.equal(result(await binding.queries.forFile('directory')).items[0].target.resolution, 'invalid');
  assert.equal(result(await binding.queries.read('a/fragment')).relations.validity, 'invalid');
  assert.ok(!calls.some(value => value[1] === 'physical#record'));
  const changed = await binding.materials('a/text');
  assert.equal(changed.complete, false); assert.equal(changed.items[0].state, 'unavailable');
  assert.equal(changed.items[0].diagnostics[0].message, 'Source changed after inspection');
  assert.equal((await f.store.createBytes('blob/key', new TextEncoder().encode('SQL only'), 1000)).ok, true);
  calls.length = 0;
  const blob = await binding.materials('resource/blob');
  assert.equal(blob.items[0].state, 'blob'); assert.equal(blob.items[0].content, 'SQL only');
  const absent = await binding.materials('resource/missing');
  assert.equal(absent.complete, false); assert.equal(absent.items[0].state, 'unavailable');
  assert.deepEqual(calls, []);
});

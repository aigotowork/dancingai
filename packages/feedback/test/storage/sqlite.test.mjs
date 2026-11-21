import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';

const {openSqliteFeedbackStore} = await import(process.env.FEEDBACK_SQLITE_MODULE ?? '../dist/sqlite/index.js');
const value = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const failed = (result, code, effect) => {
  assert.equal(result.ok, false, JSON.stringify(result)); assert.equal(result.error.code, code);
  if (effect !== undefined) assert.equal(result.effect, effect);
  return result;
};
const document = (address, metadata = {}, content = 'body') => ({address, metadata, content});
async function fixture(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'feedback-sqlite-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const database = join(root, 'feedback.sqlite');
  const store = await openSqliteFeedbackStore({database, ...options});
  t.after(() => store.close());
  return {root, database, store};
}
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

test('ordinary logical records preserve extension JSON, opaque paths and body text across reopen without YAML', async t => {
  const {root, database, store} = await fixture(t);
  const metadata = JSON.parse('{"schema":"not-a-domain-schema","content":"an extension field","__proto__":{"authored":true},"nested":{"unknown":[null,true,17,"文字"]},"custom_status":"bespoke"}');
  const documents = ['annotation/one', 'docs/.icomments/comments.yaml#comments/c100', '/absolute/a.md#replies/r2', 'odd\0key', 'not/../normalized'];
  for (const address of documents) value(await store.create(document(address, metadata, '\0raw\ud800body\r\n')));
  value(await store.createBytes('annotation/one', new Uint8Array([0, 255, 128]), 3));
  await store.close();
  const reopened = await openSqliteFeedbackStore({database}); t.after(() => reopened.close());
  for (const address of documents) assert.deepEqual(value(await reopened.read(address)), document(address, metadata, '\0raw\ud800body\r\n'));
  assert.deepEqual(value(await reopened.readBytes('annotation/one', 3)), new Uint8Array([0, 255, 128]));
  assert.deepEqual((await readdir(root)).sort(), ['feedback.sqlite']);
  const sql = new DatabaseSync(database, {readOnly: true});
  try {
    assert.equal(sql.prepare('PRAGMA application_id').get().application_id, 0x46444231);
    assert.equal(sql.prepare('PRAGMA user_version').get().user_version, 1);
    assert.equal(sql.prepare('SELECT count(*) AS n FROM feedback_documents').get().n, documents.length);
    assert.equal(sql.prepare('SELECT typeof(bytes) AS type FROM feedback_bytes').get().type, 'blob');
  } finally {sql.close();}
});

test('exclusive create, top-level patch, remove and missing results retain operation effects', async t => {
  const {store} = await fixture(t);
  value(await store.create(document('key', {schema: 'old', untouched: {a: [1, 2]}, removed: true, replaced: [1]}, 'initial')));
  failed(await store.create(document('key')), 'already_exists', 'none');
  value(await store.update('key', {metadata: {remove: ['removed', 'replaced'], set: {replaced: [2], schema: 'new'}}}));
  assert.deepEqual(value(await store.read('key')), document('key', {schema: 'new', untouched: {a: [1, 2]}, replaced: [2]}, 'initial'));
  value(await store.update('key', {metadata: {set: JSON.parse('{"__proto__":{"value":4}}')}, content: ''}));
  const after = value(await store.read('key'));
  assert.equal(after.content, ''); assert.deepEqual(after.metadata.__proto__, {value: 4});
  assert.deepEqual(value(await store.list({schema: 'old'})).documents, []);
  assert.equal(value(await store.list({schema: 'new'})).documents.length, 1);
  value(await store.remove('key'));
  failed(await store.read('key'), 'not_found');
  failed(await store.update('key', {}), 'not_found', 'none');
  failed(await store.remove('key'), 'not_found', 'none');
  value(await store.create(document('key')));
});

test('storage rejects lossy non-JSON input while permitting business-invalid ordinary documents', async t => {
  const {store} = await fixture(t);
  const cycle = {}; cycle.self = cycle;
  const getter = {}; Object.defineProperty(getter, 'x', {enumerable: true, get() {throw new Error('must not be called');}});
  const invalid = [null, [], {value: undefined}, {value: NaN}, {value: Infinity}, {value: 1n}, {value: new Date()}, {value: new Array(1)}, cycle, getter, {[Symbol('hidden')]: 1}];
  for (const metadata of invalid) failed(await store.create(document('bad', metadata)), 'invalid_input', 'none');
  failed(await store.read('bad'), 'not_found');
  for (const address of ['', 'a'.repeat(16385), 'bad\ud800key', undefined]) failed(await store.create(document(address)), 'invalid_input', 'none');
  value(await store.create(document('raw', {schema: 'feedback-annotation', status: 27})));
  failed(await store.update('raw', {metadata: {set: null}}), 'invalid_input', 'none');
  failed(await store.update('raw', {metadata: {remove: [3]}}), 'invalid_input', 'none');
  failed(await store.update('raw', {content: null}), 'invalid_input', 'none');
  assert.deepEqual(value(await store.read('raw')).metadata, {schema: 'feedback-annotation', status: 27});
});

test('list filters schema and literal directory prefixes before stable bounded pagination', async t => {
  const {store} = await fixture(t);
  for (const address of ['a/outside', 'scope', 'scope-a', 'scope/a', 'scope/b', 'scope/c', 'scope0/a', 'scope2/a', 'scope/deep/z', 'scope/bad']) {
    value(await store.create(document(address, {schema: address === 'scope/bad' ? 'other' : 'wanted'})));
  }
  const first = value(await store.list({schema: 'wanted', prefix: 'scope', limit: 2}));
  assert.deepEqual(first.documents.map(item => item.address), ['scope', 'scope/a']);
  assert.equal(first.complete, false); assert.equal(first.nextOffset, 2);
  const second = value(await store.list({schema: 'wanted', prefix: 'scope/', limit: 2, offset: first.nextOffset}));
  assert.deepEqual(second.documents.map(item => item.address), ['scope/b', 'scope/c']);
  const last = value(await store.list({schema: 'wanted', prefix: 'scope', limit: 2, offset: second.nextOffset}));
  assert.deepEqual(last.documents.map(item => item.address), ['scope/deep/z']);
  assert.equal(last.complete, true); assert.equal(last.nextOffset, undefined);
  assert.deepEqual(value(await store.list({schema: 'missing'})), {documents: [], complete: true});
  for (const prefix of ['wild%_', "a' OR 1=1 --", '汉字', 'with\0nul']) {
    for (const address of [prefix, `${prefix}/child`, `${prefix}extra/child`]) value(await store.create(document(address)));
    assert.deepEqual(value(await store.list({prefix})).documents.map(item => item.address), [prefix, `${prefix}/child`]);
  }
  value(await store.create(document('/root/child')));
  assert.deepEqual(value(await store.list({prefix: '///'})).documents.map(item => item.address), ['/root/child']);
});

test('inventory defaults to a finite page and validates explicit pagination budgets', async t => {
  const {store} = await fixture(t);
  for (let i = 100; i >= 0; i--) value(await store.create(document(`key/${String(i).padStart(3, '0')}`)));
  const first = value(await store.list());
  assert.equal(first.documents.length, 100); assert.equal(first.complete, false); assert.equal(first.nextOffset, 100);
  assert.equal(first.documents[0].address, 'key/000');
  assert.deepEqual(value(await store.list({offset: 100})).documents.map(item => item.address), ['key/100']);
  assert.deepEqual(value(await store.list({offset: 101})), {documents: [], complete: true});
  for (const input of [{limit: 0}, {limit: 1001}, {limit: NaN}, {limit: 1.5}, {offset: -1}, {offset: Infinity}, {offset: Number.MAX_SAFE_INTEGER}, {schema: 3}, {prefix: 3}, null]) {
    failed(await store.list(input), 'invalid_input');
  }
});

test('actual BLOB sizes, exclusive creation and detached original reads respect finite limits', async t => {
  const {store, database} = await fixture(t);
  const source = new Uint8Array([0, 128, 255, 10]);
  value(await store.createBytes('bytes', source, 4)); source[0] = 9;
  failed(await store.createBytes('bytes', new Uint8Array([5]), 1), 'already_exists', 'none');
  const first = value(await store.readBytes('bytes', 4)); assert.deepEqual(first, new Uint8Array([0, 128, 255, 10])); first[1] = 0;
  assert.equal(value(await store.readBytes('bytes', 4))[1], 128);
  failed(await store.readBytes('bytes', 3), 'invalid_input');
  failed(await store.createBytes('large', source, 3), 'invalid_input', 'none');
  failed(await store.readBytes('large', 4), 'not_found');
  value(await store.createBytes('empty', new Uint8Array(), 1)); assert.equal(value(await store.readBytes('empty', 1)).byteLength, 0);
  for (const maxBytes of [0, -1, 1.5, NaN, Infinity]) {
    failed(await store.createBytes('invalid', source, maxBytes), 'invalid_input', 'none');
    failed(await store.readBytes('bytes', maxBytes), 'invalid_input');
  }
  failed(await store.createBytes('invalid', [1, 2], 10), 'invalid_input', 'none');
  const sql = new DatabaseSync(database);
  try {sql.prepare('UPDATE feedback_bytes SET bytes = zeroblob(4096) WHERE address = ?').run('bytes');} finally {sql.close();}
  failed(await store.readBytes('bytes', 1024), 'invalid_input');
  assert.equal(value(await store.readBytes('bytes', 4096)).byteLength, 4096);
});

test('one-read fingerprint follows actual stored fields and survives reopen', async t => {
  const {store, database} = await fixture(t);
  value(await store.create(document('key', {extension: {a: 1}})));
  const before = value(await store.observe('key'));
  assert.deepEqual(before.document, value(await store.read('key')));
  value(await store.update('key', {})); assert.equal(value(await store.observe('key')).fingerprint, before.fingerprint);
  value(await store.update('key', {metadata: {set: {extension: {a: 2}}}}));
  const changed = value(await store.observe('key')); assert.notEqual(changed.fingerprint, before.fingerprint);
  await store.close();
  const reopened = await openSqliteFeedbackStore({database}); t.after(() => reopened.close());
  assert.equal(value(await reopened.observe('key')).fingerprint, changed.fingerprint);
  failed(await reopened.observe('missing'), 'not_found');
});

test('unknown, historical and corrupt files are rejected without byte changes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-sqlite-reject-')); t.after(() => rm(root, {recursive: true, force: true}));
  for (const [name, setup] of [
    ['history', db => db.exec("CREATE TABLE projects(id TEXT); INSERT INTO projects VALUES ('original'); PRAGMA user_version = 7")],
    ['empty-unmarked', db => db.exec('VACUUM')],
    ['foreign-id', db => db.exec('PRAGMA application_id = 33')],
  ]) {
    const database = join(root, name), sql = new DatabaseSync(database); setup(sql); sql.close();
    const before = digest(await readFile(database));
    await assert.rejects(openSqliteFeedbackStore({database}), /unrecognized|unmarked/i);
    assert.equal(digest(await readFile(database)), before);
  }
  const database = join(root, 'corrupt'); await writeFile(database, 'This is not a SQLite database.');
  const before = digest(await readFile(database));
  await assert.rejects(openSqliteFeedbackStore({database})); assert.equal(digest(await readFile(database)), before);
  assert.deepEqual((await readdir(root)).sort(), ['corrupt', 'empty-unmarked', 'foreign-id', 'history']);
});

test('recognized identity also requires the original schema and supported version', async t => {
  const {database, store} = await fixture(t); await store.close();
  const sql = new DatabaseSync(database); sql.exec('PRAGMA user_version = 2'); sql.close();
  let before = digest(await readFile(database));
  await assert.rejects(openSqliteFeedbackStore({database}), /unrecognized/i); assert.equal(digest(await readFile(database)), before);
  const changed = new DatabaseSync(database); changed.exec('PRAGMA user_version = 1; CREATE TABLE surprise(value TEXT)'); changed.close();
  before = digest(await readFile(database));
  await assert.rejects(openSqliteFeedbackStore({database}), /unrecognized/i); assert.equal(digest(await readFile(database)), before);
});

test('factory rejects invalid location/budgets and can initialize an explicitly empty file', async t => {
  for (const options of [{database: 'relative.sqlite'}, {database: ':memory:'}, {database: '/tmp/not-used', busyTimeoutMs: -1}, {database: '/tmp/not-used', busyTimeoutMs: 1.5}]) {
    await assert.rejects(openSqliteFeedbackStore(options));
  }
  const root = await mkdtemp(join(tmpdir(), 'feedback-sqlite-empty-')); t.after(() => rm(root, {recursive: true, force: true}));
  const database = join(root, 'zero'); await writeFile(database, '');
  const store = await openSqliteFeedbackStore({database, busyTimeoutMs: 0}); t.after(() => store.close());
  value(await store.create(document('ordinary-key')));
});

test('busy writer and blocked commit report no effect after rollback, leaving both connections usable', async t => {
  const {database, store} = await fixture(t, {busyTimeoutMs: 0});
  const blocker = new DatabaseSync(database); t.after(() => blocker.close());
  blocker.exec('BEGIN IMMEDIATE');
  failed(await store.create(document('blocked')), 'io_error', 'none'); blocker.exec('ROLLBACK');
  failed(await store.read('blocked'), 'not_found');
  value(await store.create(document('key', {}, 'before')));
  blocker.exec('BEGIN'); blocker.prepare('SELECT * FROM feedback_documents').all();
  failed(await store.update('key', {content: 'after'}), 'io_error', 'none'); blocker.exec('ROLLBACK');
  assert.equal(value(await store.read('key')).content, 'before');
  value(await store.update('key', {content: 'after'})); assert.equal(value(await store.read('key')).content, 'after');
});

test('failure after a real commit reports unknown and retains the committed record without replay', async t => {
  const {store, database} = await fixture(t);
  const original = DatabaseSync.prototype.exec;
  let armed = true;
  const mock = t.mock.method(DatabaseSync.prototype, 'exec', function(sql) {
    const result = original.call(this, sql);
    if (sql === 'COMMIT' && armed) {armed = false; throw new Error('injected lost commit result');}
    return result;
  });
  failed(await store.create(document('once')), 'io_error', 'unknown'); mock.mock.restore();
  assert.equal(value(await store.list()).documents.length, 1);
  assert.deepEqual(value(await store.read('once')), document('once'));
  await store.close();
  const reopened = await openSqliteFeedbackStore({database}); t.after(() => reopened.close());
  assert.deepEqual(value(await reopened.read('once')), document('once'));
});

test('failed rollback reports unknown and stops further admission until close releases the transaction', async t => {
  const {store, database} = await fixture(t);
  value(await store.create(document('key', {}, 'before')));
  const original = DatabaseSync.prototype.exec;
  const mock = t.mock.method(DatabaseSync.prototype, 'exec', function(sql) {
    if (sql === 'COMMIT' || sql === 'ROLLBACK') throw new Error('injected commit/rollback failure');
    return original.call(this, sql);
  });
  failed(await store.update('key', {content: 'unconfirmed'}), 'io_error', 'unknown');
  failed(await store.read('key'), 'io_error'); mock.mock.restore();
  await store.close();
  const reopened = await openSqliteFeedbackStore({database}); t.after(() => reopened.close());
  assert.equal(value(await reopened.read('key')).content, 'before');
});

test('close drains admitted synchronous operations, is idempotent and rejects every later port call', async t => {
  const {store, database} = await fixture(t);
  const admitted = store.create(document('accepted'));
  const closing = store.close(); assert.equal(store.close(), closing); value(await admitted); await closing;
  for (const result of [await store.read('accepted'), await store.observe('accepted'), await store.list(), await store.readBytes('x', 1)]) failed(result, 'io_error');
  for (const result of [await store.create(document('late')), await store.update('accepted', {}), await store.remove('accepted'), await store.createBytes('x', new Uint8Array(), 1)]) failed(result, 'io_error', 'none');
  const reopened = await openSqliteFeedbackStore({database}); t.after(() => reopened.close());
  assert.deepEqual(value(await reopened.read('accepted')), document('accepted'));
});

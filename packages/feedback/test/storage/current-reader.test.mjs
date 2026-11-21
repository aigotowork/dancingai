import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, rm, symlink, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {openFileFeedbackReader, openFileFeedbackStore, resolveFileFeedbackWorkspace} from '@dancingai/feedback/storage/files';
import {checkCurrentRecord} from '@dancingai/feedback/model';

const limits = {maxFileBytes: 64 * 1024, maxTotalBytes: 256 * 1024, maxDirectoryEntries: 1000, maxRecords: 100};
const allowed = async () => ({ok: true, value: undefined});
function value(result) {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;}
const codes = result => result.error.diagnostics.map(item => item.code);
async function fixture(t, configuration) {
  const root = await mkdtemp(join(tmpdir(), 'feedback-direct-reader-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  if (configuration) await writeFile(join(root, '.icomment.yaml'), configuration);
  const workspace = await resolveFileFeedbackWorkspace({cwd: root, workspaceRoot: root, configFile: configuration ? undefined : false});
  function reader(options = {}) {
    const current = openFileFeedbackReader(workspace, {...limits, admit: allowed, ...options});
    t.after(() => current.close()); return current;
  }
  return {root, workspace, reader, store: openFileFeedbackStore(workspace)};
}
const annotation = (address, content = 'Original body') => ({address, content,
  metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}}});

test('S1/S3: exact member reads share one carrier version, original bytes and all logical records', async t => {
  const {root, reader} = await fixture(t);
  const source = '\uFEFFschema: feedback-collection\r\ncomments:\r\n  c100:\r\n    status: open\r\n    target: {kind: directory, ref: .}\r\n    content: Original🙂\r\n    replies:\r\n      r1: {content: Reply}\r\n  other: {content: Missing status and target}\r\n';
  await writeFile(join(root, 'comments.yaml'), source);
  const size = Buffer.byteLength(source), current = reader({maxTotalBytes: size});
  const results = await Promise.all(['comments.yaml#comments/c100', 'comments.yaml#comments/c100/replies/r1', 'comments.yaml#comments/other'].map(address => current.observe(address)));
  const observed = value(results[0]);
  assert.equal(observed.source, source);
  assert.equal(observed.fingerprint, `sha256:${createHash('sha256').update(Buffer.from(source)).digest('hex')}`);
  assert.equal(observed.document.content, 'Original🙂');
  assert.equal(observed.carrierDocument.metadata.schema, 'feedback-collection');
  assert.equal(observed.records.length, 3);
  assert.equal(value(results[1]).document.metadata.reply_to, 'comments.yaml#comments/c100');
  assert.equal(value(results[1]).fingerprint, observed.fingerprint);
  assert.equal(checkCurrentRecord(value(results[2]).document).valid, false);
  assert.equal(value(await current.readText('comments.yaml')), source);
  assert.deepEqual(value(await current.readBytes('comments.yaml')), new Uint8Array(Buffer.from(source)));
  observed.document.content = 'consumer mutation';
  assert.equal(value(await current.read('comments.yaml#comments/c100')).content, 'Original🙂');
  await writeFile(join(root, 'comments.yaml'), source.replace('Original🙂', 'Changed'));
  assert.equal(value(await current.read('comments.yaml#comments/c100')).content, 'Original🙂');
  assert.equal(value(await reader().read('comments.yaml#comments/c100')).content, 'Changed');
  assert.equal((await current.read('comments.yaml#comments/absent')).error.code, 'not_found');
});

test('S2: configured finite locations preserve arbitrary known schemas, invalid documents, resources and filter-before-limit', async t => {
  const {root, store, reader} = await fixture(t, 'schema: icomment-workspace\nplacement: {directory: notes/feedback, filename_prefix: review-}\nrules: [{scope: d, placement: {base: scope-directory}}]\n');
  value(await store.create(annotation('d/arbitrary.yaml')));
  value(await store.create({address: 'd/aaa.yaml', content: '', metadata: {schema: 'feedback-review', members: []}}));
  value(await store.create(annotation('d/notes/feedback/review-root.md')));
  value(await store.create({address: 'd/notes/feedback/resources/material.yaml', content: '', metadata: {schema: 'feedback-resource', location: {file: './binary.bin'}}}));
  value(await store.create({address: 'd/.icomments/invalid.md', content: 'Readable invalid', metadata: {schema: 'feedback-annotation', status: 42}}));
  value(await store.create(annotation('d/child/.icomments/unrelated.md')));
  value(await store.create(annotation('sibling/.icomments/unrelated.md')));
  await writeFile(join(root, 'd/plain.md'), 'An ordinary non-feedback document.');
  await writeFile(join(root, 'd/.icomments/broken.yaml'), 'schema: [broken');
  await writeFile(join(root, 'd/.icomments/unknown.yaml'), 'schema: unknown\n');
  const visits = [], current = reader({admit: async path => {visits.push(path); return allowed();}});
  const result = value(await current.listDirectory('d', {schemas: ['feedback-annotation'], limit: 2}));
  assert.deepEqual(result.records.map(item => item.document.address), ['d/.icomments/invalid.md', 'd/arbitrary.yaml']);
  assert.equal(result.truncated, true);
  assert(result.diagnostics.some(item => item.address === 'd/.icomments/broken.yaml'));
  assert(result.diagnostics.some(item => item.code === 'unsupported_feedback_schema'));
  assert(!result.diagnostics.some(item => item.address === 'd/plain.md'));
  assert(!visits.some(path => path.startsWith('d/child') || path.startsWith('sibling')));
  const resources = value(await current.listDirectory('d', {schemas: ['feedback-resource']}));
  assert.deepEqual(resources.records.map(item => item.document.address), ['d/notes/feedback/resources/material.yaml']);
  const child = value(await reader().listDirectory('d/child'));
  assert.deepEqual(child.records.map(item => item.document.address), ['d/child/.icomments/unrelated.md']);
  assert(!child.locations.some(item => item.path === 'd/notes/feedback'));
  const absent = value(await reader().listDirectory('absent'));
  assert.equal(absent.complete, true); assert.equal(absent.truncated, false);
  assert(absent.locations.every(item => item.status === 'missing'));
});

test('S7: per-file, operation, logical-record and enumeration budgets report explicit finite failures', async t => {
  const {root, store, reader} = await fixture(t);
  value(await store.create(annotation('a.md')));
  value(await store.create(annotation('b.md')));
  const source = await readFile(join(root, 'a.md'));
  assert(codes(await reader({maxFileBytes: source.length - 1}).read('a.md')).includes('resource_too_large'));
  const current = reader({maxTotalBytes: source.length});
  value(await current.read('a.md'));
  assert(codes(await current.read('b.md')).includes('input_budget_exceeded'));
  await writeFile(join(root, 'members.yaml'), 'schema: feedback-collection\ncomments:\n  c100: {content: A}\n  c101: {content: B}\n');
  assert(codes(await reader({maxRecords: 1}).observe('members.yaml')).includes('record_budget_exceeded'));
  const listing = value(await reader({maxDirectoryEntries: 1}).listDirectory('.'));
  assert.equal(listing.truncated, true); assert.equal(listing.complete, false);
  assert(listing.locations.some(item => item.status === 'truncated'));
  assert.throws(() => reader({maxTotalBytes: Infinity}), /positive safe integer/);
  assert.throws(() => reader({admit: undefined}), /admit callback/);
});

test('S7: policy applies to every explicit path and cached read; missing/kinds, symlinks, binary and special files stay distinct', async t => {
  const {root, store, reader} = await fixture(t);
  value(await store.create(annotation('a.md')));
  let deny = false;
  const failure = {code: 'out_of_scope', address: 'a.md', message: 'Ignored by canonical policy.', diagnostics: [{code: 'ignored', message: 'original policy diagnostic', address: 'a.md'}]};
  const current = reader({admit: async path => deny && path === 'a.md' ? {ok: false, error: failure} : allowed()});
  value(await current.read('a.md')); deny = true;
  assert.deepEqual((await current.read('a.md')).error, failure);
  assert.deepEqual((await current.readBytes('a.md')).error, failure);
  assert.equal(value(await current.inspect('absent')).kind, 'missing');
  assert.equal(value(await current.inspect('.')).kind, 'directory');
  await symlink(join(root, 'a.md'), join(root, 'link.md'));
  await symlink(root, join(root, 'linked'));
  for (const path of ['link.md', 'linked/a.md']) assert.equal((await current.read(path)).error.code, 'out_of_scope');
  assert.equal((await current.read('../a.md')).ok, false);
  assert.equal((await current.read('a.md#bad')).error.code, 'invalid_input');
  await writeFile(join(root, 'binary.bin'), new Uint8Array([0xff, 0xfe, 0]));
  assert.deepEqual(value(await current.readBytes('binary.bin')), new Uint8Array([0xff, 0xfe, 0]));
  assert(codes(await current.readText('binary.bin')).includes('invalid_encoding'));
  assert(codes(await current.readBytes('binary.bin', 2)).includes('resource_too_large'));
  await writeFile(join(root, 'empty.bin'), '');
  assert.equal(value(await current.readBytes('empty.bin')).length, 0);
  if (process.platform !== 'win32') {
    execFileSync('mkfifo', [join(root, 'pipe.yaml')]);
    assert(codes(await current.read('pipe.yaml')).includes('wrong_kind'));
  }
});

test('malformed collection slots retain diagnoses and readable siblings without hiding invalid domain content', async t => {
  const {root, reader} = await fixture(t);
  await writeFile(join(root, 'comments.yaml'), 'schema: feedback-collection\ncomments:\n  c100: {content: Good}\n  c101: {content: 42}\n  bad/key: {content: Bad identity}\n  c102: {content: Root, replies: []}\n');
  const result = value(await reader().observe('comments.yaml#comments/c100'));
  assert.deepEqual(result.records.map(item => item.address), ['comments.yaml#comments/c100', 'comments.yaml#comments/c102']);
  assert.equal(result.diagnostics.length, 3);
  assert(result.diagnostics.some(item => item.address.endsWith('/c101') && item.code === 'invalid_content'));
  assert.equal(checkCurrentRecord(result.document).valid, false);
});

test('selected record diagnostics include owned malformed replies without unrelated collection siblings', async t => {
  const {root, reader} = await fixture(t);
  await writeFile(join(root, 'comments.yaml'), 'schema: feedback-collection\ncomments:\n  c100:\n    content: Root\n    replies:\n      r1: {content: Readable}\n      r2: {content: 42}\n  c101: {content: Sibling, replies: []}\n  c102: {content: 42}\n');
  const current = reader();
  const rootRecord = value(await current.observeRecord('comments.yaml#comments/c100'));
  assert.deepEqual(rootRecord.diagnostics.map(item => item.address), ['comments.yaml#comments/c100/replies/r2']);
  assert.deepEqual(value(await current.observeRecord('comments.yaml#comments/c100/replies/r1')).diagnostics, []);
  assert.deepEqual(value(await current.observeRecord('comments.yaml#comments/c101')).diagnostics.map(item => item.address), ['comments.yaml#comments/c101']);
  assert.equal(value(await current.observe('comments.yaml#comments/c100')).diagnostics.length, 3);
  rootRecord.diagnostics[0].message = 'Caller mutation';
  assert.notEqual(value(await current.observeRecord('comments.yaml#comments/c100')).diagnostics[0].message, 'Caller mutation');
});

test('close drains already admitted work, rejects later calls, and does not close borrowed policy', async t => {
  const {store, reader} = await fixture(t);
  value(await store.create(annotation('a.md')));
  let release;
  const gate = new Promise(resolve => {release = resolve;});
  const current = reader({admit: async () => {await gate; return allowed();}});
  const pending = current.observe('a.md'), closing = current.close();
  assert.equal(current.close(), closing);
  assert(codes(await current.read('a.md')).includes('reader_closed'));
  release(); value(await pending); await closing;
});

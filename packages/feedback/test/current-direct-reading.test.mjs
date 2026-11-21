import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import {mkdtemp, mkdir, writeFile, rm, symlink, readFile} from 'node:fs/promises';
import {syncBuiltinESMExports} from 'node:module';
import {tmpdir} from 'node:os';
import {join, relative} from 'node:path';
import {createHash} from 'node:crypto';
import {resolveFileFeedbackWorkspace} from '@dancingai/feedback/storage/files';
import {withDirectReader} from '../dist/bindings/files/direct.js';

const result = value => {assert.ok(!('error' in value), JSON.stringify(value)); return value;};
const first = value => result(value).items[0];
const address = 'd/.icomments/comments.yaml#comments/c100';
const source = 'schema: feedback-collection\ncomments:\n  c100:\n    status: open\n    target: {kind: file, ref: ../source.txt}\n    content: Original body\n    replies:\n      r2: {content: Later reply, sequence: 2}\n      r1: {content: First reply, sequence: 1}\n  invalid:\n    status: 42\n    content: Editable invalid body\n';
async function fixture(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'application-direct-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  await mkdir(join(root, 'd/.icomments'), {recursive: true});
  await writeFile(join(root, 'd/.icomments/comments.yaml'), source);
  await writeFile(join(root, 'd/source.txt'), 'Saved target');
  const workspace = await resolveFileFeedbackWorkspace({cwd: root, workspaceRoot: root, configFile: false, ...options});
  const prepared = {workspace, readingScope: workspace.scan, queryInput: {}};
  return {root, prepared, direct: action => withDirectReader(prepared, action)};
}
function noDiscovery(t) {
  t.mock.method(fs, 'readdir', async () => {throw new Error('Unexpected tree enumeration');});
  t.mock.method(fs, 'opendir', async () => {throw new Error('Unexpected directory enumeration');});
  syncBuiltinESMExports();
  t.after(() => {t.mock.restoreAll(); syncBuiltinESMExports();});
}

test('S1/S3: exact reading never enumerates or opens query resources; same-carrier replies are explicit partial evidence', async t => {
  const {root, direct} = await fixture(t);
  await mkdir(join(root, 'unrelated/large'), {recursive: true});
  await writeFile(join(root, 'unrelated/large/broken.yaml'), 'schema: [broken');
  noDiscovery(t);
  const observed = result(await direct(reader => reader.read(address)));
  assert.equal(observed.items[0].record.content, 'Original body');
  assert.equal(observed.items[0].fingerprint, `sha256:${createHash('sha256').update(source).digest('hex')}`);
  assert.deepEqual(observed.direct.paths, ['d/.icomments/comments.yaml', 'd/source.txt']);
  assert.deepEqual(observed.coverage.selection.include, observed.direct.paths);
  assert.equal(observed.coverage.observation, 'per-file'); assert.equal(observed.coverage.complete, true);
  assert.equal(observed.provenance, undefined); assert.equal(observed.observations, undefined);
  assert.equal(observed.relations.validity, 'valid');
  assert.deepEqual(observed.embeddedResponses.map(value => value.address), [address + '/replies/r1', address + '/replies/r2']);
  assert.ok(observed.embeddedResponses.every(value => value.replyTo.resolution === 'resolved'));
  await assert.rejects(fs.stat(join(root, '.xschema-cache')), {code: 'ENOENT'});
});

test('S6: fingerprint protects Markdown/YAML hydration; new exact operations observe edits and deletion', async t => {
  const {root, direct} = await fixture(t); noDiscovery(t);
  await writeFile(join(root, 'a.md'), '---\nschema: feedback-review\nmembers: []\n---\nOriginal Markdown');
  for (const selected of [address, 'a.md']) {
    const before = first(await direct(reader => reader.hydrate(selected))), file = join(root, selected.split('#')[0]);
    await writeFile(file, (await readFile(file, 'utf8')).replace('Original', 'Changed'));
    const stale = result(await direct(reader => reader.hydrate(selected, before.fingerprint)));
    assert.equal(stale.items[0].state, 'unavailable'); assert.equal(stale.items[0].reason, 'stale_observation');
    assert.equal(stale.coverage.complete, false); assert.ok(stale.diagnostics.some(value => value.code === 'stale_observation'));
    assert.ok(!JSON.stringify(stale).includes('Changed'));
    assert.match(first(await direct(reader => reader.hydrate(selected))).record.content, /Changed/);
  }
  await rm(join(root, 'a.md'));
  const missing = first(await direct(reader => reader.hydrate('a.md', `sha256:${'0'.repeat(64)}`)));
  assert.equal(missing.state, 'unavailable'); assert.ok(['ENOENT', 'not_found'].includes(missing.reason));
});

test('S1/S7: one operation shares carrier bytes, preserves invalid bodies and always closes', async t => {
  const {root, prepared} = await fixture(t); noDiscovery(t);
  prepared.queryInput.budgets = {max_total_bytes: Buffer.byteLength(source)};
  let borrowed;
  await withDirectReader(prepared, async reader => {
    borrowed = reader.reader;
    const reads = await Promise.all([address, address + '/replies/r1', 'd/.icomments/comments.yaml#comments/invalid'].map(value => reader.hydrate(value)));
    assert.equal(first(reads[0]).state, 'valid'); assert.equal(first(reads[1]).state, 'valid');
    assert.equal(first(reads[2]).state, 'invalid'); assert.equal(first(reads[2]).document.content, 'Editable invalid body');
    await writeFile(join(root, 'd/.icomments/comments.yaml'), source.replace('Original', 'Changed'));
    assert.equal(first(await reader.hydrate(address)).record.content, 'Original body');
    assert.equal((await reader.reader.readText('d/.icomments/comments.yaml')).value, source);
  });
  assert.equal((await borrowed.read(address)).ok, false);
  await assert.rejects(withDirectReader(prepared, async reader => {borrowed = reader.reader; throw new Error('Action failure');}), /Action failure/);
  assert.equal((await borrowed.read(address)).ok, false);
});

test('S7: Review slots retain duplicates, malformed refs, missing and denied records', async t => {
  const {root, prepared, direct} = await fixture(t, {scan: {include: ['.'], exclude: ['denied.yaml']}}); noDiscovery(t);
  await writeFile(join(root, 'review.yaml'), `schema: feedback-review\nmembers:\n  - ${address}\n  - ${address}\n  - missing.yaml\n  - denied.yaml\n  - 42\n  - '../escape.yaml'\ncontent: Readable malformed Review\n`);
  const review = result(await direct(reader => reader.read('review.yaml')));
  assert.equal(review.items[0].state, 'invalid'); assert.equal(review.items[0].document.content, 'Readable malformed Review');
  const members = result(await direct(reader => reader.reviewMembers('review.yaml')));
  assert.deepEqual(members.items.map(value => value.position), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(members.items.map(value => value.relation.resolution), ['resolved', 'invalid', 'missing', 'unscanned', 'invalid', 'invalid']);
  assert.equal(members.items[0].read.record.address, members.items[1].read.record.address);
  assert.equal(members.relations.validity, 'invalid'); assert.ok(members.diagnostics.some(value => value.code === 'outside_scope'));
  assert.ok(members.diagnostics.some(value => value.code === 'duplicate_reference'));
  const limited = result(await withDirectReader(prepared, reader => reader.reviewMembers('review.yaml', {limit: 2})));
  assert.equal(limited.items.length, 2); assert.equal(limited.coverage.truncated, true);
});

test('normalized duplicate Review members invalidate relations while preserving both readable slots', async t => {
  const {root, direct} = await fixture(t); noDiscovery(t);
  await writeFile(join(root, 'review.yaml'), `schema: feedback-review\nmembers: [${address}, './${address}']\n`);
  const members = result(await direct(reader => reader.reviewMembers('review.yaml')));
  assert.deepEqual(members.items.map(value => value.position), [0, 1]);
  assert.deepEqual(members.items.map(value => value.ref), [address, './' + address]);
  assert.deepEqual(members.items.map(value => value.relation.resolution), ['resolved', 'invalid']);
  assert.ok(members.items.every(value => value.read.state === 'valid' && value.read.record.address === address));
  assert.equal(members.relations.validity, 'invalid');
  assert.equal(members.coverage.complete, true);
  assert.ok(members.diagnostics.some(value => value.code === 'duplicate_reference' && value.evidence.field[1] === 1));
  const read = result(await direct(reader => reader.read('review.yaml')));
  assert.equal(read.items[0].state, 'valid'); assert.equal(read.relations.validity, 'invalid');
});

test('S7: ignore, symlink, oversized and malformed input never broaden direct authority', async t => {
  const {root, prepared, direct} = await fixture(t); noDiscovery(t);
  await writeFile(join(root, '.gitignore'), 'ignored.yaml\n');
  await writeFile(join(root, 'ignored.yaml'), 'schema: feedback-review\nmembers: []');
  await symlink(join(root, 'ignored.yaml'), join(root, 'linked.yaml'));
  await writeFile(join(root, 'huge.yaml'), 'schema: [' + 'x'.repeat(8192)); await writeFile(join(root, 'bad.yaml'), 'schema: [');
  assert.equal(first(await direct(reader => reader.read('ignored.yaml'))).reason, 'ignored');
  assert.equal(first(await direct(reader => reader.read('linked.yaml'))).reason, 'symlink');
  assert.equal(first(await direct(reader => reader.read('bad.yaml'))).state, 'unavailable');
  prepared.queryInput.budgets = {max_file_bytes: 4096};
  const oversized = result(await direct(reader => reader.read('huge.yaml')));
  assert.equal(oversized.items[0].reason, 'resource_too_large'); assert.equal(oversized.coverage.truncated, true);
  assert.equal((await direct(reader => reader.read('../escape.yaml'))).error.code, 'invalid_request');
  assert.equal((await direct(reader => reader.read('x'.repeat(100000)))).error.code, 'invalid_request');
  assert.equal((await direct(reader => reader.read(address, {limit: Infinity}))).error.code, 'invalid_request');
});

test('S2: finite configured directory locations filter before limit without visiting business subtrees', async t => {
  const {root, prepared} = await fixture(t);
  await writeFile(join(root, '.icomment.yaml'), 'schema: icomment-workspace\nplacement: {directory: notes/feedback, filename_prefix: review-}\nrules: [{scope: d, placement: {base: scope-directory}}]\n');
  prepared.workspace = await resolveFileFeedbackWorkspace({cwd: root, workspaceRoot: root}); prepared.readingScope = prepared.workspace.scan;
  await mkdir(join(root, 'd/notes/feedback/resources'), {recursive: true}); await mkdir(join(root, 'd/child/deep'), {recursive: true}); await mkdir(join(root, 'sibling'), {recursive: true});
  await writeFile(join(root, 'd/arbitrary.yaml'), 'schema: feedback-review\nmembers: []\n');
  await writeFile(join(root, 'd/notes/feedback/resources/proof.yaml'), 'schema: feedback-resource\nlocation: {uri: "https://never.example"}\n');
  await writeFile(join(root, 'd/.icomments/bad.yaml'), 'schema: [');
  const entries = [], original = fs.opendir;
  t.mock.method(fs, 'opendir', async (...args) => {entries.push(relative(prepared.workspace.root, String(args[0]))); return original(...args);}); syncBuiltinESMExports();
  t.after(() => {t.mock.restoreAll(); syncBuiltinESMExports();});
  const selected = result(await withDirectReader(prepared, reader => reader.listDirectory({directory: 'd', schema: 'feedback-review', limit: 1})));
  assert.deepEqual(selected.items.map(value => value.address), ['d/arbitrary.yaml']);
  assert.ok(selected.diagnostics.some(value => value.subject?.path === 'd/.icomments/bad.yaml'));
  assert.ok(entries.includes('d/notes/feedback/resources'));
  assert.ok(!entries.some(value => value.startsWith('d/child') || value.startsWith('sibling')));
  const empty = result(await withDirectReader(prepared, reader => reader.listDirectory({directory: 'absent'})));
  assert.deepEqual(empty.items, []); assert.equal(empty.coverage.complete, true); assert.ok(empty.direct.paths.every(value => value.startsWith('absent')));
  assert.equal((await withDirectReader(prepared, reader => reader.listDirectory({directory: 'd', recursive: true}))).error.code, 'invalid_request');
});

test('S1/S7: materials share exact reader for descriptors/plaintext and preserve unavailable refs without URI fetch', async t => {
  const {root, direct} = await fixture(t); noDiscovery(t);
  await writeFile(join(root, 'owner.yaml'), 'schema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: d/source.txt}\nresources: [resource.yaml, url.yaml, invalid.yaml, missing.yaml]\ncontent: Body\n');
  await writeFile(join(root, 'resource.yaml'), 'schema: feedback-resource\nlocation: {file: evidence.txt}\ncontent: Resource\n');
  await writeFile(join(root, 'url.yaml'), 'schema: feedback-resource\nlocation: {uri: "https://never.example"}\n');
  await writeFile(join(root, 'invalid.yaml'), 'schema: feedback-resource\nlocation: {file: 42}\ncontent: Repairable resource\n');
  await writeFile(join(root, 'evidence.txt'), 'Evidence retained');
  t.mock.method(globalThis, 'fetch', async () => {throw new Error('URI was fetched');});
  const observed = await direct(reader => reader.materials('owner.yaml'));
  assert.equal(observed.complete, false);
  assert.ok(observed.items.some(value => value.address === 'evidence.txt' && value.content === 'Evidence retained'));
  assert.ok(observed.items.some(value => value.uri === 'https://never.example' && value.state === 'external'));
  assert.ok(observed.items.some(value => value.address === 'invalid.yaml' && value.content === 'Repairable resource' && value.diagnostics.length));
  assert.ok(observed.items.some(value => value.address === 'missing.yaml' && value.state === 'unavailable'));
  const limited = await direct(reader => reader.materials('owner.yaml', {limit: 1}));
  assert.equal(limited.complete, false); assert.ok(limited.items.some(value => value.diagnostics.some(d => d.code === 'truncated')));
  const excerpt = await direct(reader => reader.materials('resource.yaml', {maxChars: 3}));
  assert.equal(excerpt.items[0].content, 'Evi'); assert.equal(excerpt.complete, false);
});

test('directory summaries bound large bodies, keep exact identities and invalid models, and do not open targets', async t => {
  const {root, prepared} = await fixture(t);
  await mkdir(join(root, 'summaries'));
  const body = '😀'.repeat(50000), longRef = 'missing/' + 'a'.repeat(17000);
  await writeFile(join(root, 'summaries/comment.yaml'), JSON.stringify({schema: 'feedback-annotation', status: 's'.repeat(257),
    author: '😀'.repeat(256), description: 'Description', target: {kind: 'file', ref: longRef}, resources: ['missing.yaml'], content: body}));
  await writeFile(join(root, 'summaries/invalid.yaml'), 'schema: feedback-annotation\nstatus: 42\ntarget: {kind: directory, ref: .}\ncontent: Invalid readable record\n');
  prepared.queryInput.budgets = {max_result_bytes: 2500};
  const listing = result(await withDirectReader(prepared, async direct => {
    t.mock.method(direct.reader, 'observeRecord', async () => {throw new Error('Summary opened a record/target');});
    return direct.listDirectory({directory: 'summaries'});
  }));
  assert.equal(listing.items.length, 2); assert.equal(listing.coverage.truncated, false);
  const summary = listing.items.find(item => item.address === 'summaries/comment.yaml');
  assert.equal(summary.kind, 'summary'); assert.equal(summary.record, undefined); assert.equal(summary.metadata, undefined); assert.equal(summary.content, undefined);
  assert.equal(summary.preview.text, '😀'.repeat(160)); assert.equal(summary.preview.truncated, true);
  assert.equal(summary.author, '😀'.repeat(256)); assert.equal(summary.status, undefined);
  assert.deepEqual(new Set(summary.omittedFields), new Set(['status', 'preview', 'target.ref']));
  assert.equal(summary.resourceCount, 1); assert.deepEqual(summary.target, {kind: 'file', resolution: 'unchecked'});
  assert.equal(listing.items.find(item => item.address === 'summaries/invalid.yaml').model, 'invalid');
  assert.ok(listing.diagnostics.some(item => item.subject?.path === 'summaries/invalid.yaml'));
  assert.ok(!listing.direct.paths.some(path => path.startsWith('missing')));
  assert.ok(Buffer.byteLength(JSON.stringify(listing.items)) < 2500);
  await writeFile(join(root, 'summaries/comment.yaml'), 'schema: feedback-annotation\nstatus: open\ntarget: {kind: directory, ref: .}\ncontent: Current body after selection\n');
  const selected = first(await withDirectReader(prepared, direct => direct.read(summary.address)));
  assert.equal(selected.record.content, 'Current body after selection'); assert.notEqual(selected.fingerprint, summary.fingerprint);
});

test('S7: explicit reply cycles are bounded and preserve readable response bodies', async t => {
  const {root, direct} = await fixture(t); noDiscovery(t);
  await writeFile(join(root, 'a.yaml'), 'schema: feedback-response\nreply_to: b.yaml\ncontent: A\n'); await writeFile(join(root, 'b.yaml'), 'schema: feedback-response\nreply_to: a.yaml\ncontent: B\n');
  const observed = result(await direct(reader => reader.read('a.yaml')));
  assert.equal(observed.items[0].state, 'valid'); assert.equal(observed.relations.validity, 'invalid');
  assert.ok(observed.diagnostics.some(value => value.code === 'reply_cycle'));
  assert.deepEqual(observed.direct.paths, ['a.yaml', 'b.yaml']);
});

test('finite result limits stop repeated member expansion and oversized body hydration', async t => {
  const {root, prepared} = await fixture(t); noDiscovery(t);
  await writeFile(join(root, 'review.yaml'), `schema: feedback-review\nmembers: [${Array(20).fill(address).join(', ')}]\n`);
  prepared.queryInput.budgets = {max_result_bytes: 2500};
  const members = result(await withDirectReader(prepared, reader => reader.reviewMembers('review.yaml')));
  assert.ok(members.items.length > 0 && members.items.length < 20);
  assert.equal(members.coverage.truncated, true); assert.ok(members.coverage.omissions.some(value => value.reason === 'result_limit'));
  prepared.queryInput.budgets.max_result_bytes = 100;
  const body = result(await withDirectReader(prepared, reader => reader.hydrate(address)));
  assert.equal(body.items[0].state, 'unavailable'); assert.equal(body.items[0].reason, 'result_limit');
  assert.ok(!JSON.stringify(body).includes('Original body'));
});

test('cached carrier observations recheck authority after path replacement by a symlink', async t => {
  const {root, direct} = await fixture(t); noDiscovery(t);
  const carrier = join(root, 'd/.icomments/comments.yaml');
  await writeFile(join(root, 'replacement.yaml'), source);
  await direct(async reader => {
    assert.equal(first(await reader.hydrate(address)).state, 'valid');
    await rm(carrier); await symlink(join(root, 'replacement.yaml'), carrier);
    const denied = first(await reader.hydrate(address));
    assert.equal(denied.state, 'unavailable'); assert.equal(denied.reason, 'symlink');
  });
});

test('Response outputs can describe Resources or plain Markdown and binary material never becomes invented text', async t => {
  const {root, direct} = await fixture(t); noDiscovery(t);
  await writeFile(join(root, 'reply.yaml'), `schema: feedback-response\nreply_to: ${address}\noutputs: [resource.yaml, plain.md]\ncontent: Reply\n`);
  await writeFile(join(root, 'resource.yaml'), 'schema: feedback-resource\nlocation: {file: binary.bin}\n');
  await writeFile(join(root, 'plain.md'), 'Plain output without metadata');
  await writeFile(join(root, 'binary.bin'), Buffer.from([0xff, 0xfe, 0x00]));
  const materials = await direct(reader => reader.materials('reply.yaml'));
  assert.ok(materials.items.some(value => value.address === 'resource.yaml' && value.state === 'record'));
  assert.ok(materials.items.some(value => value.address === 'plain.md' && value.content === 'Plain output without metadata'));
  assert.ok(materials.items.some(value => value.address === 'binary.bin' && value.state === 'unavailable' && value.diagnostics.some(d => d.code === 'invalid_encoding')));
  assert.equal(materials.complete, false);
});

test('collection hydration clones only selected records and keeps fresh admission for every hit', async t => {
  const {root, prepared} = await fixture(t); noDiscovery(t);
  const count = 80, body = 'Member body '.repeat(20);
  const source = 'schema: feedback-collection\ncomments:\n' + Array.from({length: count}, (_, i) =>
    `  c${i + 100}: {status: open, target: {kind: directory, ref: .}, content: '${body}'}\n`).join('');
  await writeFile(join(root, 'bulk.yaml'), source);
  prepared.queryInput.budgets = {max_total_bytes: Buffer.byteLength(source)};
  const clone = globalThis.structuredClone;
  let clones = 0, clonedBytes = 0;
  t.mock.method(globalThis, 'structuredClone', (...args) => {
    const value = args[0];
    if (value?.document?.address?.startsWith('bulk.yaml#')) {
      clones++; clonedBytes += Buffer.byteLength(JSON.stringify(value));
      assert.equal(value.carrierDocument, undefined); assert.equal(value.records, undefined);
    }
    return clone(...args);
  });
  await withDirectReader(prepared, async direct => {
    t.mock.method(direct.reader, 'observe', async () => {throw new Error('Hydration requested a complete carrier projection');});
    for (let index = 0; index < count; index++) {
      const read = first(await direct.hydrate(`bulk.yaml#comments/c${index + 100}`));
      assert.equal(read.state, 'valid'); assert.equal(read.record.content, body);
    }
    await rm(join(root, 'bulk.yaml')); await symlink(join(root, 'd/.icomments/comments.yaml'), join(root, 'bulk.yaml'));
    assert.equal(first(await direct.hydrate('bulk.yaml#comments/c100')).reason, 'symlink');
  });
  assert.equal(clones, count);
  assert.ok(clonedBytes < Buffer.byteLength(source) * 4, `${clonedBytes} projected bytes should scale with selected records, not ${count} complete carriers`);
});

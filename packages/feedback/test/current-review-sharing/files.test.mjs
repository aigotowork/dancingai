import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, readFile, rm, writeFile, mkdir, cp} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createFeedback} from '@dancingai/feedback/node';
import {createCurrentFeedbackSharing} from '@dancingai/feedback/sharing';
import {createFileFeedbackShareStore} from '@dancingai/feedback/storage/files/sharing';
import {openFileFeedbackStore} from '@dancingai/feedback/storage/files';

const good = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const exec = promisify(execFile);
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'feedback-sharing-'));
  const feedback = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false, query: {index: 'memory'}});
  t.after(async () => {await feedback.close(); await rm(root, {recursive: true, force: true});});
  const bytes = openFileFeedbackStore(feedback.workspace), store = createFileFeedbackShareStore({bytes});
  const source = {source: root, queries: feedback.service.queries, resources: feedback, resolveReference: feedback.paths.reference};
  const sharing = createCurrentFeedbackSharing({source, store});
  return {root, feedback, sharing, bytes, store, source};
}
const draft = (content, resources = []) => ({metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}, resources}, content});
async function sample(f) {
  const asset = good(await f.feedback.importResource({directory: '.', name: 'proof.bin', mediaType: 'application/octet-stream', bytes: new Uint8Array([0, 255, 4, 42])}));
  const annotation = good(await f.feedback.createAnnotation({directory: '.', draft: draft('Original opinion', [asset.address])})).address;
  const reply = good(await f.feedback.createReply({to: annotation, content: 'Original reply', outputs: [asset.address]})).address;
  const second = good(await f.feedback.createAnnotation({directory: '.', draft: draft('Second opinion')})).address;
  good(await f.feedback.service.create('round.yaml', {metadata: {schema: 'feedback-review', members: [annotation, 'missing.yaml', second]}, content: 'Round summary'}));
  return {asset, annotation, reply};
}

test('W5/W6 real Review submission preserves ordered holes, replies, original bytes and new-process offline reading', async t => {
  const f = await fixture(t), {asset, annotation, reply} = await sample(f);
  const selection = {kind: 'review', address: 'round.yaml'};
  const preview = good(await f.sharing.preview(selection));
  assert.deepEqual(preview.content.members.map(member => [member.position, member.read.state]), [[0, 'valid'], [1, 'unavailable'], [2, 'valid']]);
  const submitted = good(await f.sharing.submit({selection, destination: 'shares/round.feedback-share.json', title: 'Review round', author: 'Reviewer', expectedVersion: preview.version}));
  assert.equal(submitted.share.content.review.record.content, 'Round summary');
  assert.equal(submitted.share.content.discussions.find(value => value.owner === annotation).responses[0].record.content, 'Original reply');
  const copied = submitted.share.content.resources.find(value => value.content.state === 'copied').content;
  assert.deepEqual(good(await f.sharing.reader.readAsset(submitted, copied.asset)), new Uint8Array([0, 255, 4, 42]));
  const resource = good(await f.feedback.readResource(asset.address));
  good(await f.feedback.service.edit(annotation, {content: 'Changed opinion'}));
  good(await f.feedback.service.edit(reply, {content: 'Changed reply'}));
  good(await f.feedback.service.setMembers('round.yaml', []));
  await rm(join(f.root, resource.file));
  good(await f.feedback.service.remove(asset.address));
  const retained = good(await f.sharing.reader.read(submitted.address, submitted.digest));
  assert.equal(retained.share.content.members[0].read.record.content, 'Original opinion');
  assert.equal(retained.share.content.members.length, 3);
  assert.deepEqual(good(await f.sharing.reader.readAsset(retained, copied.asset)), new Uint8Array([0, 255, 4, 42]));
  const bundle = await readFile(join(f.root, submitted.address));
  const offline = join(f.root, 'isolated'); await mkdir(offline);
  await writeFile(join(offline, 'copied.json'), bundle);
  await cp(join(f.root, `${submitted.address}.assets`), join(offline, 'copied.json.assets'), {recursive: true});
  const script = `
    import {resolveFileFeedbackWorkspace,openFileFeedbackStore} from '@dancingai/feedback/storage/files';
    import {createFileFeedbackShareStore} from '@dancingai/feedback/storage/files/sharing';
    const workspace = await resolveFileFeedbackWorkspace({cwd:process.argv[1],workspaceRoot:process.argv[1],configFile:false});
    const reader = createFileFeedbackShareStore({bytes:openFileFeedbackStore(workspace)});
    const read = await reader.read('copied.json',process.argv[2]);
    if (!read.ok) throw new Error(JSON.stringify(read));
    const asset = read.value.share.content.resources.find(r=>r.content.state==='copied').content.asset;
    const bytes = await reader.readAsset(read.value,asset);
    if (!bytes.ok) throw new Error(JSON.stringify(bytes));
    process.stdout.write(JSON.stringify({body:read.value.share.content.members[0].read.record.content,bytes:[...bytes.value]}));
  `;
  const child = await exec(process.execPath, ['--input-type=module', '-e', script, offline, submitted.digest], {cwd: new URL('../../', import.meta.url)});
  assert.deepEqual(JSON.parse(child.stdout), {body: 'Original opinion', bytes: [0, 255, 4, 42]});
});

test('direct selection freezes missing/external attachment gaps and unchanged previews submit without a saved plan', async t => {
  const f = await fixture(t);
  good(await f.feedback.service.create('external.yaml', {metadata: {schema: 'feedback-resource', location: {uri: 'https://example.invalid/no-fetch'}}, content: ''}));
  const annotation = good(await f.feedback.createAnnotation({directory: '.', draft: draft('Body', ['external.yaml'])})).address;
  good(await f.feedback.service.edit(annotation, {metadata: {set: {resources: ['external.yaml', 'missing-resource.yaml']}}}));
  const selection = {kind: 'addresses', addresses: [annotation]};
  const preview = good(await f.sharing.preview(selection));
  assert.deepEqual(preview.content.resources.map(value => value.content.state), ['external', 'unavailable']);
  assert.equal(preview.content.coverage.complete, false);
  const submitted = good(await f.sharing.submit({selection, destination: 'explicit.json', title: 'Explicit selection', expectedVersion: preview.version}));
  assert.equal(submitted.share.content.selection.kind, 'addresses');
  assert.equal(submitted.share.content.review, undefined);
  assert.equal(submitted.share.content.members[0].read.record.content, 'Body');
  assert.ok(submitted.share.content.coverage.gaps.some(value => value.kind === 'resource'));
});

test('source changes reject expected preview before write; an existing destination is never replaced', async t => {
  const f = await fixture(t), {annotation} = await sample(f), selection = {kind: 'addresses', addresses: [annotation]};
  const preview = good(await f.sharing.preview(selection));
  good(await f.feedback.service.edit(annotation, {content: 'Updated after preview'}));
  const conflict = await f.sharing.submit({selection, destination: 'conflict.json', title: 'Round', expectedVersion: preview.version});
  assert.equal(conflict.ok, false); assert.equal(conflict.error.code, 'conflict'); assert.equal(conflict.effect, 'none');
  assert.equal((await f.bytes.readBytes('conflict.json', 100)).error.code, 'not_found');
  const first = good(await f.sharing.submit({selection, destination: 'once.json', title: 'Round'}));
  const refused = await f.sharing.submit({selection, destination: 'once.json', title: 'Replace'});
  assert.equal(refused.ok, false); assert.equal(refused.error.code, 'already_exists'); assert.equal(refused.effect, 'none');
  assert.equal(good(await f.store.read('once.json')).digest, first.digest);
});

test('unknown completed and partial writes retain the original effect and are never replayed', async t => {
  const f = await fixture(t), annotation = good(await f.feedback.createAnnotation({directory: '.', draft: draft('Original')})).address;
  for (const partial of [false, true]) {
    let attempts = 0;
    const store = createFileFeedbackShareStore({bytes: {...f.bytes, async createBytes(address, bytes, maxBytes) {
      attempts++; good(await f.bytes.createBytes(address, partial ? bytes.slice(0, 45) : bytes, maxBytes));
      return {ok: false, effect: 'unknown', error: {code: 'io_error', message: 'Lost write reply', address}};
    }}});
    const sharing = createCurrentFeedbackSharing({source: f.source, store});
    const destination = `unknown-${partial}.json`;
    const result = await sharing.submit({selection: {kind: 'addresses', addresses: [annotation]}, destination, title: 'Unknown'});
    assert.equal(result.ok, false); assert.equal(result.effect, 'unknown'); assert.equal(attempts, 1);
    assert.ok((await readFile(join(f.root, destination))).length > 0);
    const read = await store.read(destination);
    assert.equal(read.ok, !partial);
    if (!read.ok) assert.equal(read.error.code, 'invalid_share');
    assert.equal(attempts, 1);
  }
});

test('fixed reader rejects tampering and a different bundle at the same path', async t => {
  const f = await fixture(t), annotation = good(await f.feedback.createAnnotation({directory: '.', draft: draft('Body')})).address;
  const selection = {kind: 'addresses', addresses: [annotation]};
  const a = good(await f.sharing.submit({selection, destination: 'a.json', title: 'First'}));
  const b = good(await f.sharing.submit({selection, destination: 'b.json', title: 'Second'}));
  await writeFile(join(f.root, 'a.json'), await readFile(join(f.root, 'b.json')));
  assert.equal((await f.store.read('a.json', a.digest)).error.code, 'conflict');
  const bundle = JSON.parse(await readFile(join(f.root, 'b.json'), 'utf8'));
  bundle.share.content.members[0].read.record.content = 'Tampered';
  await writeFile(join(f.root, 'b.json'), JSON.stringify(bundle));
  assert.equal((await f.store.read('b.json', b.digest)).error.code, 'invalid_share');
});

test('bounded selection refuses dropped slots; copied asset bounds remain visible as gaps', async t => {
  const f = await fixture(t), {annotation} = await sample(f);
  const bounded = createCurrentFeedbackSharing({source: f.source, store: f.store, limits: {members: 1, totalAssetBytes: 1}});
  const tooMany = await bounded.preview({kind: 'addresses', addresses: [annotation, 'missing.yaml']});
  assert.equal(tooMany.ok, false); assert.equal(tooMany.error.code, 'limit_exceeded');
  const preview = good(await bounded.preview({kind: 'addresses', addresses: [annotation]}));
  assert.ok(preview.content.resources.every(value => value.content.state === 'unavailable'));
  assert.equal(preview.content.coverage.complete, false);
});

test('a source edit during sampling is retained as a known change, never a mixed-state completeness claim', async t => {
  const f = await fixture(t), {annotation} = await sample(f);
  let changed = false;
  const source = {...f.source, queries: {...f.source.queries, async responses(address, options) {
    const result = await f.source.queries.responses(address, options);
    if (!changed) {changed = true; good(await f.feedback.service.edit(annotation, {content: 'Edited during sampling'}));}
    return result;
  }}};
  const service = createCurrentFeedbackSharing({source, store: f.store});
  const result = good(await service.submit({selection: {kind: 'addresses', addresses: [annotation, annotation]}, destination: 'sampling.json', title: 'Sampled'}));
  assert.equal(result.share.content.members[0].read.record.content, 'Original opinion');
  assert.equal(result.share.content.members[1].read.record.content, 'Original opinion');
  assert.ok(result.share.content.coverage.gaps.some(value => value.kind === 'changed_source' && value.address === annotation));
  assert.equal(result.share.content.coverage.complete, false);
});

test('incomplete reply discovery is saved with original evidence and selected source text', async t => {
  const f = await fixture(t), annotation = good(await f.feedback.createAnnotation({directory: '.', draft: draft('Selected text')})).address;
  for (let i = 0; i < 3; i++) good(await f.feedback.createReply({to: annotation, content: `Reply ${i}`}));
  const service = createCurrentFeedbackSharing({source: f.source, store: f.store, limits: {repliesPerOwner: 1}});
  const result = good(await service.submit({selection: {kind: 'addresses', addresses: [annotation]}, destination: 'bounded.json', title: 'Bounded replies'}));
  const discussion = result.share.content.discussions[0];
  assert.equal(discussion.responses.length, 1);
  assert.equal(discussion.complete, false);
  assert.equal(discussion.evidence.coverage.truncated, true);
  assert.ok(result.share.content.coverage.gaps.some(gap => gap.kind === 'discussion'));
});

test('manifest-only reads and selected-asset reads retain independent missing/tampered byte results', async t => {
  const f = await fixture(t), {annotation} = await sample(f);
  const result = good(await f.sharing.submit({selection: {kind: 'addresses', addresses: [annotation]}, destination: 'separate.json', title: 'Separate resources'}));
  assert.deepEqual(result.share.content.resources.map(item => item.record.metadata.schema), ['feedback-resource', 'feedback-resource']);
  const reads = [];
  const reader = createFileFeedbackShareStore({bytes: {...f.bytes, async readBytes(address, limit) {reads.push(address); return f.bytes.readBytes(address, limit);}}});
  const fixed = good(await reader.read(result.address));
  assert.deepEqual(reads, ['separate.json']);
  const resource = fixed.share.content.resources[0].content;
  const assetPath = `${result.address}.assets/${resource.asset.slice(7)}.bin`;
  good(await reader.readAsset(fixed, resource.asset));
  assert.deepEqual(reads.slice(1), ['separate.json', assetPath]);
  await writeFile(join(f.root, assetPath), new Uint8Array([1, 2, 3, 4]));
  assert.equal((await reader.readAsset(fixed, resource.asset)).error.code, 'invalid_share');
  good(await reader.read(result.address)); // Manifest describes original material even while its copied bytes are damaged.
  await rm(join(f.root, assetPath));
  assert.equal((await reader.readAsset(fixed, resource.asset)).error.code, 'not_found');
  good(await reader.read(result.address));
});

test('a manifest refusal after saved assets reports partial effects without deleting or retrying copies', async t => {
  const f = await fixture(t), {annotation} = await sample(f);
  const attempts = [];
  const store = createFileFeedbackShareStore({bytes: {...f.bytes, async createBytes(address, bytes, limit) {
    attempts.push(address);
    if (address === 'partial.json') return {ok: false, effect: 'none', error: {code: 'io_error', address, message: 'Manifest write refused'}};
    return f.bytes.createBytes(address, bytes, limit);
  }}});
  const service = createCurrentFeedbackSharing({source: f.source, store});
  const result = await service.submit({selection: {kind: 'addresses', addresses: [annotation]}, destination: 'partial.json', title: 'Partial'});
  assert.equal(result.ok, false); assert.equal(result.effect, 'partial');
  assert.deepEqual(result.steps.map(step => [step.kind, step.effect]), [['asset', 'saved'], ['manifest', 'none']]);
  assert.equal(attempts.length, 2);
  assert.deepEqual(good(await f.bytes.readBytes(result.steps[0].address, 20)), new Uint8Array([0, 255, 4, 42]));
  assert.equal((await store.read('partial.json')).error.code, 'not_found');
});

test('zero-byte fixed copies remain valid and unknown asset writes prevent manifest publication', async t => {
  const f = await fixture(t);
  const imported = good(await f.feedback.importResource({directory: '.', name: 'empty.bin', mediaType: 'application/octet-stream', bytes: new Uint8Array()}));
  const annotation = good(await f.feedback.createAnnotation({directory: '.', draft: draft('Empty material', [imported.address])})).address;
  const selection = {kind: 'addresses', addresses: [annotation]};
  const empty = good(await f.sharing.submit({selection, destination: 'empty.json', title: 'Empty asset'}));
  assert.equal(good(await f.store.readAsset(empty, empty.share.content.resources[0].content.asset)).byteLength, 0);
  let calls = 0;
  const store = createFileFeedbackShareStore({bytes: {...f.bytes, async createBytes(address, bytes, limit) {
    calls++; good(await f.bytes.createBytes(address, bytes, limit));
    return {ok: false, effect: 'unknown', error: {code: 'io_error', message: 'Reply lost', address}};
  }}});
  const service = createCurrentFeedbackSharing({source: f.source, store});
  const result = await service.submit({selection, destination: 'unknown-asset.json', title: 'Unknown asset'});
  assert.equal(result.ok, false); assert.equal(result.effect, 'unknown'); assert.equal(calls, 1);
  assert.deepEqual(result.steps.map(step => [step.kind, step.effect]), [['asset', 'unknown']]);
  assert.equal((await store.read('unknown-asset.json')).error.code, 'not_found');
});

test('selected asset reading requires its original manifest digest', async t => {
  const f = await fixture(t), {annotation} = await sample(f);
  const result = good(await f.sharing.submit({selection: {kind: 'addresses', addresses: [annotation]}, destination: 'identity.json', title: 'Original identity'}));
  const asset = result.share.content.resources[0].content.asset;
  assert.equal((await f.store.readAsset({address: result.address}, asset)).error.code, 'invalid_input');
  assert.equal((await f.store.readAsset({...result, digest: 'sha256:' + '0'.repeat(64)}, asset)).error.code, 'conflict');
});

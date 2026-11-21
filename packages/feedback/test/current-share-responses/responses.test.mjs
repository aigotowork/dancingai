import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, readFile, writeFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {createFeedback} from '@dancingai/feedback/node';
import {createCurrentShareResponses, parseShareResponses, decodeShareResponses, readCurrentShareResponse} from '@dancingai/feedback/sharing/responses';

const good = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const exec = promisify(execFile);
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'feedback-responses-'));
  const feedback = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false, query: {index: 'memory'}});
  t.after(async () => {await feedback.close(); await rm(root, {recursive: true, force: true});});
  const asset = good(await feedback.importResource({directory: '.', name: 'original.bin', mediaType: 'application/octet-stream', bytes: new Uint8Array([7, 8, 9])}));
  const make = content => feedback.createAnnotation({directory: '.', draft: {metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}, resources: [asset.address]}, content}});
  const first = good(await make('First original')).address, second = good(await make('Second original')).address;
  const sharing = feedback.sharing;
  const fixed = good(await sharing.submit({selection: {kind: 'addresses', addresses: [first, second]}, destination: 'shares/round.json', title: 'Original round'}));
  const service = createCurrentShareResponses({source: feedback.workspace.root, fixed: sharing.reader, current: feedback.shareResponses});
  const response = {format: 'feedback-share-responses/1', shareDigest: fixed.digest, replies: [{position: 0, address: first, content: 'External suggestion', resources: [0]}]};
  const input = {share: fixed.address, response, author: 'Importing user', destinations: ['imported/first.yaml']};
  return {root, feedback, fixed, first, second, sharing, service, response, input};
}

test('fixed share → external text → read-only preview → explicit current reply → new-process saved-basis read', async t => {
  const f = await fixture(t);
  await writeFile(join(f.root, 'external.json'), JSON.stringify(f.response));
  const before = good(await f.feedback.shareResponses.readTarget(f.first));
  const preview = good(await f.service.preview(f.input));
  assert.equal(preview.entries[0].basis.member.record.content, 'First original');
  assert.equal(preview.entries[0].resources[0].availability, 'available');
  assert.equal((await f.feedback.shareResponses.readTarget(f.input.destinations[0])).ok, false);
  const saved = await f.service.import({...f.input, expectedVersion: preview.version});
  assert.deepEqual(saved.steps.map(step => step.effect), ['saved']); good(saved);
  const after = good(await f.feedback.shareResponses.readTarget(f.first));
  assert.deepEqual(after, before); // No status/sequence reservation write.
  const reply = good(await f.feedback.shareResponses.readTarget(f.input.destinations[0]));
  const interpreted = readCurrentShareResponse(reply);
  assert.equal(interpreted.kind, 'shared-response');
  assert.equal(reply.metadata.share_response.member.record.content, 'First original');
  assert.equal(reply.metadata.reply_to, f.first); assert.equal(reply.metadata.author, 'Importing user');
  assert.equal(reply.metadata.sequence, undefined); assert.equal(reply.metadata.handling, undefined);
  const discussion = await f.feedback.service.queries.responses(f.first);
  assert.equal('error' in discussion, false);
  assert.ok(discussion.items.some(item => item.address === f.input.destinations[0] && item.read.state === 'valid'));
  good(await f.feedback.service.edit(f.first, {content: 'Current text later'}));
  await rm(join(f.root, 'external.json')); await rm(join(f.root, f.fixed.address));
  const script = `
    import {createFeedback} from '@dancingai/feedback/node';
    import {readCurrentShareResponse} from '@dancingai/feedback/sharing/responses';
    const feedback = await createFeedback({storage: {kind: 'files'}, cwd:process.argv[1],workspaceRoot:process.argv[1],configFile:false});
    try {const result = await feedback.shareResponses.readTarget(process.argv[2]);
      if (!result.ok) throw new Error(JSON.stringify(result));
      const interpreted = readCurrentShareResponse(result.value);
      process.stdout.write(JSON.stringify({kind:interpreted.kind,content:result.value.content,basis:result.value.metadata.share_response.member.record.content}));
    } finally {await feedback.close();}
  `;
  const child = await exec(process.execPath, ['--input-type=module', '-e', script, f.root, f.input.destinations[0]], {cwd: new URL('../../', import.meta.url)});
  assert.deepEqual(JSON.parse(child.stdout), {kind: 'shared-response', content: 'External suggestion', basis: 'First original'});
});

test('strict codec rejects action authority, duplicate input, malformed path/digest and oversized text', () => {
  const valid = {format: 'feedback-share-responses/1', shareDigest: 'sha256:' + 'a'.repeat(64), replies: [{position: 0, address: 'a.yaml', content: 'Text', resources: []}]};
  assert.deepEqual(decodeShareResponses(JSON.stringify(valid)), valid);
  for (const extra of ['status', 'action', 'author', 'destination', 'workspace']) assert.throws(() => parseShareResponses({...valid, [extra]: 'resolved'}));
  assert.throws(() => parseShareResponses({...valid, replies: [{...valid.replies[0], action: 'resolve'}]}));
  assert.throws(() => parseShareResponses({...valid, replies: [...valid.replies, ...valid.replies]}));
  assert.throws(() => parseShareResponses({...valid, replies: [{...valid.replies[0], resources: [0, 0]}]}));
  assert.throws(() => parseShareResponses({...valid, replies: [{...valid.replies[0], address: '../escape.yaml'}]}));
  assert.throws(() => parseShareResponses({...valid, shareDigest: 'latest'}));
  assert.throws(() => parseShareResponses({...valid, replies: [{...valid.replies[0], content: '汉'.repeat(400000)}]}));
});

test('wrong fixed digest/member/address/resource and another current workspace are refused without writes', async t => {
  const f = await fixture(t);
  const mutations = [
    value => {value.shareDigest = 'sha256:' + '0'.repeat(64);},
    value => {value.replies[0].position = 8;},
    value => {value.replies[0].address = f.second;},
    value => {value.replies[0].resources = [1];},
    value => {value.replies[0].resources = [999];},
    value => {value.replies[0].status = 'resolved';},
  ];
  for (const mutate of mutations) {const response = structuredClone(f.response); mutate(response); assert.equal((await f.service.preview({...f.input, response})).ok, false);}
  const other = createCurrentShareResponses({source: '/another/workspace', fixed: f.sharing.reader, current: f.feedback.shareResponses});
  assert.equal((await other.preview(f.input)).error.code, 'out_of_scope');
  assert.equal((await f.feedback.shareResponses.readTarget(f.input.destinations[0])).ok, false);
});

test('current changes are visible in preview, later changes/text/destinations conflict, missing original target refuses', async t => {
  const f = await fixture(t);
  good(await f.feedback.service.edit(f.first, {content: 'Changed since sharing'}));
  const preview = good(await f.service.preview(f.input));
  assert.equal(preview.entries[0].currentState, 'changed');
  const newText = structuredClone(f.input); newText.response.replies[0].content = 'New external text';
  assert.equal((await f.service.import({...newText, expectedVersion: preview.version})).error.code, 'conflict');
  assert.equal((await f.service.import({...f.input, destinations: ['different.yaml'], expectedVersion: preview.version})).error.code, 'conflict');
  good(await f.feedback.service.edit(f.first, {content: 'Changed after preview'}));
  assert.equal((await f.service.import({...f.input, expectedVersion: preview.version})).error.code, 'conflict');
  good(await f.feedback.service.remove(f.first));
  assert.equal((await f.service.preview(f.input)).ok, false);
  assert.equal((await f.feedback.shareResponses.readTarget(f.input.destinations[0])).ok, false);
});

test('copied material lost after preview conflicts; a new preview exposes and retains the gap', async t => {
  const f = await fixture(t), preview = good(await f.service.preview(f.input));
  const resource = f.fixed.share.content.resources[0].content;
  await rm(join(f.root, `${f.fixed.address}.assets/${resource.asset.slice(7)}.bin`));
  assert.equal((await f.service.import({...f.input, expectedVersion: preview.version})).error.code, 'conflict');
  const missing = good(await f.service.preview(f.input));
  assert.equal(missing.entries[0].resources[0].availability, 'unavailable');
  good(await f.service.import({...f.input, expectedVersion: missing.version}));
  const saved = good(await f.feedback.shareResponses.readTarget(f.input.destinations[0]));
  assert.equal(saved.metadata.share_response.resources[0].availability, 'unavailable');
});

test('multi-reply import preserves partial result and an existing destination is never an idempotent success', async t => {
  const f = await fixture(t);
  const input = structuredClone(f.input);
  input.response.replies.push({position: 1, address: f.second, content: 'Second external reply', resources: [1]});
  input.destinations.push('imported/second.yaml');
  good(await f.feedback.service.create(input.destinations[1], {metadata: {schema: 'feedback-review', members: []}, content: 'Existing unrelated file'}));
  const preview = good(await f.service.preview(input));
  const result = await f.service.import({...input, expectedVersion: preview.version});
  assert.equal(result.ok, false); assert.equal(result.effect, 'partial'); assert.equal(result.error.code, 'already_exists');
  assert.deepEqual(result.steps.map(step => step.effect), ['saved', 'none']);
  assert.equal(good(await f.feedback.shareResponses.readTarget(input.destinations[1])).content, 'Existing unrelated file');
  const again = await f.service.import({...input, expectedVersion: preview.version});
  assert.equal(again.ok, false); assert.equal(again.effect, 'none'); assert.equal(again.error.code, 'already_exists');
  assert.deepEqual(again.steps.map(step => step.effect), ['none', 'not_attempted']);
});

test('write succeeds then reply is lost: stop subsequent entries and preserve unknown original address', async t => {
  const f = await fixture(t), input = structuredClone(f.input);
  input.response.replies.push({position: 1, address: f.second, content: 'Later reply', resources: []}); input.destinations.push('later.yaml');
  let calls = 0;
  const service = createCurrentShareResponses({source: f.feedback.workspace.root, fixed: f.sharing.reader, current: {...f.feedback.shareResponses, async append(value) {
    calls++; good(await f.feedback.shareResponses.append(value)); throw new Error('Reply lost after durable write');
  }}});
  const preview = good(await service.preview(input)), result = await service.import({...input, expectedVersion: preview.version});
  assert.equal(result.ok, false); assert.equal(result.effect, 'unknown'); assert.equal(calls, 1);
  assert.deepEqual(result.steps.map(step => step.effect), ['unknown', 'not_attempted']);
  assert.equal(good(await f.feedback.shareResponses.readTarget(input.destinations[0])).content, 'External suggestion');
  assert.equal((await f.feedback.shareResponses.readTarget(input.destinations[1])).ok, false);
});

test('owner append checks fresh targets, snapshots input and refuses a revoked facade', async t => {
  const f = await fixture(t), preview = good(await f.service.preview(f.input)), entry = preview.entries[0];
  const command = {address: entry.destination, to: entry.to, expectedTarget: entry.current, author: preview.author, content: entry.content, basis: entry.basis};
  const pending = f.feedback.shareResponses.append(command);
  command.content = 'Mutated after call'; command.address = 'redirect.yaml'; command.basis.member.address = f.second;
  good(await pending);
  assert.equal(good(await f.feedback.shareResponses.readTarget(entry.destination)).content, 'External suggestion');
  const changedPreview = good(await f.service.preview({...f.input, destinations: ['fresh.yaml']}));
  const next = changedPreview.entries[0];
  good(await f.feedback.service.edit(f.first, {content: 'Raced after preview'}));
  assert.equal((await f.feedback.shareResponses.append({address: next.destination, to: next.to, expectedTarget: next.current, author: 'User', content: next.content, basis: next.basis})).ok, false);
  await f.feedback.bind({storage: {kind: 'files'}, cwd: f.root, workspaceRoot: f.root, configFile: false, scan: {include: ['other'], exclude: []}});
  await assert.rejects(() => f.feedback.shareResponses.readTarget(f.first));
  await assert.rejects(() => f.feedback.shareResponses.append({...command, address: 'revoked.yaml'}));
  await f.feedback.close();
  await assert.rejects(() => f.feedback.shareResponses.readTarget(f.first));
});

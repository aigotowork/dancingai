import assert from 'node:assert/strict';
import {mkdtemp, mkdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {crc32} from 'node:zlib';
import {createHostedApi} from '@dancingai/api/hosted';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {contextImageUrl, createContextClient} from '@dancingai/api/context';

const capturedAt = '2026-11-21T12:00:00.000Z';
const snapshot = {kind: 'component', basis: 'runtime', capturedAt,
  page: {url: 'https://subject.example/', title: 'Original subject'}, component: {id: 'save', displayName: 'Save'}, scope: {sessionId: 'original'}, gaps: []};
const visual = {role: 'page', basis: 'runtime', capturedAt, mediaType: 'image/png'};
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const inline = {capture: {snapshot, visual: [{...visual, base64: png.toString('base64')}]}};
function largePng() {
  // Preserve an actual PNG by inserting a valid ancillary chunk before IEND.
  const text = Buffer.alloc(7 * 1024 * 1024, 0x61);
  text.write('Comment\0');
  const type = Buffer.from('tEXt'), header = Buffer.alloc(4), checksum = Buffer.alloc(4);
  header.writeUInt32BE(text.byteLength);
  checksum.writeUInt32BE(crc32(text, crc32(type)));
  return Buffer.concat([png.subarray(0, -12), header, type, text, checksum, png.subarray(-12)]);
}

test('project Context only accepts admitted image uploads and reads their original bytes after restart', {timeout: 60_000}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'context-upload-'));
  const ui = join(root, 'ui');
  let host;
  t.after(async () => {try {await host?.close();} finally {await rm(root, {recursive: true, force: true});}});
  await mkdir(ui);
  await writeFile(join(ui, 'index.html'), '<html><head></head><body></body></html>');
  const credentials = id => ({submit: id.toUpperCase() + '_SUBMIT', manage: id.toUpperCase() + '_MANAGE'});
  const secret = ref => 'disposable-context-upload-credential-' + ref;
  const configuration = {server: {id: 'context-upload', name: 'Context upload'},
    projects: ['first', 'second'].map(id => ({id, name: id, allowedOrigins: [], credentials: credentials(id)}))};
  const open = () => createHostedApi({managed: {dataDirectory: root, configuration, resolveSecret: secret}, basePath: '/contexts-test/',
    workbench: {directory: ui}, logger() {}});
  const options = (id, role) => ({endpoint: host.endpoint + 'projects/' + id + '/', headers: {authorization: 'Bearer ' + secret(credentials(id)[role])}});
  const caller = (id, role) => createContextClient(options(id, role));
  host = await open();

  const submitter = caller('first', 'submit'), manager = caller('first', 'manage'), unrelated = caller('second', 'manage');
  const feedback = await openFeedbackClient(options('first', 'submit'));
  const sendUpload = async (requestId, purpose, bytes = png) => {
    const result = await feedback.uploadAttachment({spaceId: 'first', requestId, name: 'context.png', mediaType: 'image/png', purpose, bytes});
    assert.equal(result.state, 'saved', JSON.stringify(result));
    return result.attachment.resourceId;
  };
  const ordinary = await sendUpload('ordinary-attachment', 'attachment');
  const nonImage = await sendUpload('incorrect-media', 'context-image', Uint8Array.of(0, 1, 2));
  const original = await sendUpload('capture-visual', 'context-image');
  const importInput = (resourceId, mediaType = visual.mediaType) => ({capture: {snapshot, visual: [{...visual, resourceId, mediaType}]}});
  const dispatch = (input, connection = options('first', 'submit')) => fetch(connection.endpoint + 'api/v1/context/import', {
    method: 'POST', headers: {...connection.headers, 'content-type': 'application/json'}, body: JSON.stringify(input),
  });
  assert.equal((await dispatch(inline)).status, 400);
  assert.equal((await dispatch(importInput(original), {...options('first', 'submit'), headers: {
    ...options('first', 'submit').headers, 'x-feedback-actor-id': 'wrong-actor',
  }})).status, 409);
  for (const [client, input] of [[manager, importInput(original)], [unrelated, importInput(original)],
    [submitter, importInput(ordinary)], [submitter, importInput(nonImage)],
    [submitter, importInput(original, 'image/jpeg')], [submitter, importInput('missing-resource')]]) {
    const result = (await client.importCapture(input)).result;
    assert.equal(result.state, 'failed', JSON.stringify(result));
    assert.equal(result.effect, 'none');
    assert.deepEqual(result.steps, []);
  }
  const retained = await submitter.importCapture(importInput(original));
  assert.equal(retained.result.state, 'saved', JSON.stringify(retained));
  assert.equal(retained.result.steps.length, 2, 'Only the manifest bytes and their Resource were created');
  const resourceAddress = retained.result.reference.resourceAddress;
  assert.deepEqual((await manager.read({resourceAddress, lane: 'visual'})).value, inline.capture.visual);
  const portableManager = await openFeedbackClient(options('first', 'manage'));
  assert.deepEqual((await portableManager.readContext({resourceAddress, lane: 'visual'})).value, inline.capture.visual);
  assert.notEqual((await unrelated.read({resourceAddress, lane: 'visual'})).state, 'available');
  assert.equal((await manager.read({resourceAddress: original, lane: 'visual'})).state, 'unavailable');
  const big = largePng(), bigImage = await sendUpload('large-image', 'context-image', big);
  const combined = {capture: {snapshot, visual: Array(2).fill({...visual, resourceId: bigImage})}};
  assert.deepEqual((await submitter.importCapture(combined)).result,
    {state: 'failed', effect: 'none', message: 'Original Context image unavailable or outside the byte budget', steps: []});
  const large = await submitter.importCapture(importInput(bigImage));
  assert.equal(large.result.state, 'saved', JSON.stringify(large));
  const originalLarge = await manager.read({resourceAddress: large.result.reference.resourceAddress, lane: 'visual'});
  assert.equal(originalLarge.state, 'available', originalLarge.message);
  assert.deepEqual(Buffer.from(originalLarge.value[0].base64, 'base64'), big);

  await host.close();
  host = await open();
  const nextReadUrl = new URL('api/v1/context/read', options('first', 'manage').endpoint);
  nextReadUrl.searchParams.set('resourceAddress', resourceAddress);
  const response = await fetch(contextImageUrl(nextReadUrl.href, 0), {headers: options('first', 'manage').headers});
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLocalFeedbackApplication} from '../dist/local-feedback/node.js';
import {openLocalFeedbackClient, localFeedbackSaveIntent} from '../dist/local-feedback/client.js';
const pageOrigin = 'http://localhost:4301';
async function fixture(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'submit-feedback-'));
  await mkdir(join(root, 'notes'));
  const host = await createLocalFeedbackApplication({roots: [{directory: root, pageOrigins: [pageOrigin], ...options}]});
  const origin = await host.start();
  t.after(async () => {await host.close(); assert.equal((await host.whenClosed()).providersClosed, true); await rm(root, {recursive: true, force: true});});
  const connection = await openLocalFeedbackClient({origin, clientOrigin: pageOrigin});
  const selected = await connection.bind({rootId: connection.session.roots[0].rootId, directory: 'notes'});
  return {root, host, origin, connection, selected};
}
const file = (name, bytes, mediaType = 'application/octet-stream') => ({name, purpose: 'content', state: 'available', mediaType, base64: Buffer.from(bytes).toString('base64')});
test('body-only directory submission writes one Annotation without page Resource or observation', async t => {
  const f = await fixture(t), input = {requestId: 'body', content: 'Independent feedback'};
  const result = await f.selected.submitFeedback(input);
  assert.equal(result.state, 'saved', JSON.stringify(result)); assert.equal(result.target, undefined);
  assert.deepEqual(result.materials, []); assert.deepEqual(result.gaps, []);
  assert.deepEqual(await f.selected.submitFeedback(input), result);
  assert.equal((await f.selected.submitFeedback({...input, content: 'Changed'})).state, 'refused');
  assert.equal((await f.selected.list({scope: 'directory'})).items.length, 1);
  assert.equal(await f.selected.materials({address: result.address}), null);
  const content = await readFile(join(f.root, 'notes/.icomments/comments.yaml'), 'utf8');
  assert.match(content, /Independent feedback/); assert.doesNotMatch(content, /pageFeedback|pageDocument|observation|feedback-resource/);
  assert.equal((await readdir(join(f.root, 'notes/.icomments'))).some(name => name === 'resources' || name === 'attachments'), false);
});
test('refs JSON and binary attachments retain original bytes and one shared Annotation', async t => {
  const f = await fixture(t), refs = JSON.stringify({references: [{id: 1, readUrl: 'http://127.0.0.1:5440/api/v1/context/read?resourceAddress=contexts/a.yaml'}]}), binary = Buffer.from([0, 255, 13, 10]);
  const result = await f.selected.submitFeedback({requestId: 'materials', content: 'Review references', materials: [file('references.json', refs, 'application/json'), file('bytes.bin', binary)]});
  assert.equal(result.state, 'saved', JSON.stringify(result)); assert.equal(result.materials.length, 2); assert.equal(result.target, undefined);
  const links = await f.selected.resources({address: result.address}); assert.equal(links.value.items.length, 2);
  for (const [index, material] of result.materials.entries()) {
    assert.equal(material.state, 'saved'); assert.equal(material.importResult.ok, true);
    const read = await f.selected.readResource({address: result.address, resource: material.resource});
    assert.deepEqual(Buffer.from(read.value.base64, 'base64'), index ? binary : Buffer.from(refs));
  }
  assert.equal((await f.selected.list({scope: 'directory'})).items.length, 1);
  const resourceOnly = await f.selected.submitFeedback({requestId: 'reuse', content: '', resources: [result.materials[0].resource]});
  assert.equal(resourceOnly.state, 'saved'); assert.equal(resourceOnly.materials.length, 0);
});
test('byte-only partial import remains visible and is not repeated; empty failed content refuses', async t => {
  const f = await fixture(t); await mkdir(join(f.root, 'notes/.icomments'));
  await writeFile(join(f.root, 'notes/.icomments/resources'), 'descriptor destination blocked');
  const input = {requestId: 'partial', content: 'Keep feedback with attachment gap', materials: [file('original.bin', [7, 8])]};
  const result = await f.selected.submitFeedback(input);
  assert.equal(result.state, 'saved', JSON.stringify(result)); assert.equal(result.gaps.length, 1);
  const original = result.materials[0].importResult; assert.equal(original.ok, false); assert.equal(original.effect, 'partial');
  assert.deepEqual(original.steps.map(step => step.effect), ['saved', 'none']);
  assert.deepEqual(await readFile(join(f.root, original.steps[0].address)), Buffer.from([7, 8]));
  assert.deepEqual(await f.selected.submitFeedback(input), result);
  assert.equal((await readdir(join(f.root, 'notes/.icomments/attachments'))).length, 1);
  const rejected = await f.selected.submitFeedback({...input, requestId: 'empty', content: ''});
  assert.equal(rejected.state, 'refused'); assert.equal(rejected.materials[0].importResult.effect, 'partial');
  assert.equal((await f.selected.list({scope: 'directory'})).items.length, 1);
});
test('lost reply retains compact no-observation original intent and does not replay', async t => {
  const f = await fixture(t); let calls = 0;
  const connection = await openLocalFeedbackClient({origin: f.origin, clientOrigin: pageOrigin, fetch: async (url, init) => {
    const response = await fetch(url, init);
    if (JSON.parse(init.body).method === 'submitFeedback') {calls++; await response.arrayBuffer(); throw new Error('Lost original reply');}
    return response;
  }});
  const selected = await connection.bind({rootId: connection.session.roots[0].rootId, directory: 'notes'});
  const input = {requestId: 'unknown', content: 'Original', materials: [file('original.bin', [1, 255])]};
  const result = await selected.submitFeedback(input);
  assert.equal(result.state, 'unknown'); assert.equal(calls, 1);
  assert.deepEqual(result.originalRequest, await localFeedbackSaveIntent(input));
  assert.equal('observation' in result.originalRequest, false); assert.equal('base64' in result.originalRequest.materials[0], false);
  assert.equal(result.originalRequest.materials[0].byteLength, 2);
  assert.equal((await f.selected.list({scope: 'directory'})).items.length, 1);
});
test('Document-bound submission still honors original admission and revocation', async t => {
  let permitted = true;
  const f = await fixture(t, {admitDocument: () => permitted});
  const selected = await f.connection.bind({rootId: f.connection.session.roots[0].rootId, directory: 'notes', document: {documentId: 'original', url: pageOrigin}});
  permitted = false;
  assert.equal((await selected.submitFeedback({requestId: 'withdrawn', content: 'No write'})).state, 'refused');
  assert.equal((await f.selected.list({scope: 'directory'})).items.length, 0);
});

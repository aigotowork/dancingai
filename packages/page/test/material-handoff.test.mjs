import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prepareConversationCopy} from '../dist/feedback-ui/context-composer/handoff.js';
import {createMaterialPublisher} from '../dist/service-feedback/materials.js';
const resource={id:1,source:'file',name:'截图.png',mediaType:'image/png',base64:'cGl4ZWxz'};
const content={body:'按钮错位 [#1]',references:[],resources:[resource],nextId:2};
const source={url:'https://page.test/editor',title:'编辑器'};
test('resource copy requires real publication and preserves exact bytes and page context',async()=>{
 await assert.rejects(prepareConversationCopy(content,{source}),/连接反馈服务/);
 let supplied;const text=await prepareConversationCopy(content,{source,publish:async items=>{supplied=items;return items.map(item=>({...item,readUrl:'https://service.test/material/1'}));}});
 assert.equal(supplied[0].bytesBase64,resource.base64);assert.match(text,/我正在反馈一个页面问题/);assert.match(text,/https:\/\/page.test\/editor/);assert.match(text,/https:\/\/service.test\/material\/1/);assert.doesNotMatch(text,/未随文字复制|cGl4ZWxz/);
});
const doc = {defaultView: {crypto: globalThis.crypto}};
const discovery = {endpoint: 'https://service.test/', server: {id:'s'}, actor: {id:'a'}, spaces: [{id: 'one', capabilities: {attachmentUpload: true, create: true}}]};
const saved = ({requestId, name, mediaType, spaceId, bytes}) => ({state: 'saved', serverId: 's', requestId, spaceId,
  attachment: {resourceId: 'object/' + requestId, name, mediaType, byteLength: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), readUrl: 'https://service.test/material/' + requestId}});
test('publisher checks the original upload after a lost response and emits only the confirmed SDK URL', async () => {
  let original, writes = 0, lookups = 0;
  const client = {discovery, async uploadAttachment(input) {writes++; original = input; return {state: 'unknown', serverId: 's', spaceId: input.spaceId, requestId: input.requestId};},
    async lookupAttachmentUpload(input) {lookups++; assert.equal(input.requestId, original.requestId); return {state: 'found', result: saved(original)};}};
  const publish = createMaterialPublisher(doc, () => client, () => 'one');
  const materials = [{name: 'proof.png', mediaType: 'image/png', bytesBase64: 'AP8='}];
  await assert.rejects(publish(materials), /待核对/);
  assert.deepEqual(original.bytes, new Uint8Array([0, 255]));
  const [first, second] = await Promise.all([publish(materials), publish(materials)]);
  assert.deepEqual(first, [{name: materials[0].name, mediaType: materials[0].mediaType, readUrl: saved(original).attachment.readUrl}]);
  assert.deepEqual(first, second);
  assert.equal(writes, 1); assert.equal(lookups, 1);
});
test('publisher keeps attachment order and never uploads later items after scope changes', async () => {
  let destination = 'one', writes = 0;
  const items = [{name: 'one.png', mediaType: 'image/png', bytesBase64: 'YQ=='}, {name: 'two.png', mediaType: 'image/png', bytesBase64: 'Yg=='}];
  const client = {discovery, async uploadAttachment(input) {writes++; destination = 'other'; return saved(input);}};
  const publish = createMaterialPublisher(doc, () => client, () => destination);
  await assert.rejects(publish(items), /已变化/);
  assert.equal(writes, 1);
});

test('explicit Context retention uploads each original with the Context purpose and never resends an uncertain manifest', async () => {
  const {createMaterialUploader} = await import('../dist/service-feedback/materials.js');
  const {createContextRetention} = await import('../dist/service-feedback/context-retention.js');
  let sent, uploaded, writes = 0;
  const connection = {discovery, async uploadAttachment(input) {uploaded = input; return saved(input);}};
  const retain = createContextRetention(createMaterialUploader(doc, () => connection, () => 'one'));
  const capture = {snapshot: {kind: 'element', basis: 'dom-derived', page: {url: 'https://page.test/editor', title: 'Editor'},
    capturedAt: '2026-11-21T00:00:00Z', element: {tag: 'html', text: ''}, locators: []},
    visual: [{role: 'page', basis: 'runtime', mediaType: 'image/png', capturedAt: '2026-11-21T00:00:00Z', base64: 'AP8='}]};
  const options = {client: {async importCapture(value) {writes++; sent = value; throw Error('Manifest response unknown');}},
    binding: 'admitted original', current: () => true, signal: new AbortController().signal};
  await assert.rejects(retain(capture, options), /Manifest response unknown/);
  await assert.rejects(retain(capture, options), /Manifest response unknown/);
  assert.equal(writes, 1);
  assert.equal(uploaded.purpose, 'context-image');
  assert.deepEqual(uploaded.bytes, new Uint8Array([0, 255]));
  assert.deepEqual(sent.capture.visual, [{role: 'page', basis: 'runtime', mediaType: 'image/png', capturedAt: '2026-11-21T00:00:00Z', resourceId: 'object/' + uploaded.requestId}]);
  assert.equal(capture.visual[0].base64, 'AP8=');
});

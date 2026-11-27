import test from 'node:test';
import assert from 'node:assert/strict';
import {createFeedbackServiceAdapter, getPromptAttachments, formatPageContextPrompt} from '../../../dist/feedback-ui/context-composer/index.js';
import {feedbackServiceContract} from '@dancingai/api/feedback';
function setup() {
  const calls=[];
  const client={discovery:{server:{id:'server'},actor:{id:'actor'},spaces:[{id:'space',capabilities:{create:true,attachmentUpload:true}}]},
    async submitFeedback(input){calls.push(input);return saved(input);},
    async lookupRequest(input){calls.push(input);return {state:'not-found'};}};
  return {client,calls,adapter:createFeedbackServiceAdapter({client,serverId:'server',spaceId:'space'})};
}
const plan = (adapter, content, attachments = [], requestId = 'request-1') => adapter.prepareMany({requestId, contents: [content], attachments});
const prepare = (adapter, references=[]) => plan(adapter, {body:'Keep [#2]',references,nextId:3}, [{name:'a.png',mediaType:'image/png',bytesBase64:'YQ=='}]).original;
const snapshot = {kind:'component',basis:'runtime',page:{url:'https://example.test/',title:'Example'},capturedAt:'2026-10-30',component:{id:'button',displayName:'Button',source:{file:'Button.tsx',line:3}},scope:{sessionId:'original-runtime'},state:{open:true},gaps:[],huge:'never sent'};
const retained = {id:2,context:snapshot,retention:{state:'saved',steps:[],reference:{resourceAddress:'resource-2',readUrl:'https://example.test/context/2',summary:{kind:'component',basis:'runtime',label:'Button',page:{url:'https://example.test',title:'Example'},capturedAt:'2026-10-30T12:00:00Z',lanes:['summary','snapshot']}}}};
test('service preparation freezes exact marker/reference/attachment input without snapshots or reader metadata',()=>{
 const {adapter}=setup();const item=structuredClone(retained);const input=prepare(adapter,[item]);item.retention.reference.summary.label='changed';
 assert.equal(input.conversations[0].comments[0].body,'Keep [#2]');assert.deepEqual(input.conversations[0].comments[0].contextRefs,[{markerId:2,reference:{resourceAddress:'resource-2',summary:retained.retention.reference.summary}}]);
 assert.ok(Object.isFrozen(input.conversations[0].comments[0].contextRefs[0].reference.summary));assert.ok(Object.isFrozen(input.conversations[0].comments[0].attachmentRefs));assert.equal(JSON.stringify(input).includes('never sent'),false);
 assert.throws(()=>prepare(adapter,[{...retained,id:2},{...retained,id:2}]),/无效|重复/);
 for(const retention of [undefined,{state:'failed',effect:'unknown',message:'original unknown',steps:[]}]) {
   const local = plan(adapter, {body: 'Keep [#2]', references: [{...retained,retention}], nextId: 3}); assert.equal(local.original.conversations[0].comments[0].contextRefs.length, 0); assert.ok(local.uploads.some(item => item.name === 'context-2.json'));
 }
});
test('service preparation forwards the conversation title while preserving the original body',()=>{
 const {adapter}=setup();
 const {original: input} = plan(adapter, {title:'Native title pending',body:'Body',references:[],nextId:1}, [], 'title-request');
 assert.equal(input.conversations[0].title,'Native title pending');
 assert.equal(input.conversations[0].comments[0].body,'Body');
});
test('saved identity is storage independent; failed only for exact refused original',async()=>{
 const {adapter,client}=setup();const input=prepare(adapter);
 assert.equal((await adapter.submit(input)).state,'saved');assert.deepEqual((await adapter.submit(input)).conversationIds,['feedback-7']);
 client.submitFeedback=async()=>({state:'refused',effect:'none',serverId:'server',spaceId:'space',message:'Denied',originalRequest:structuredClone(input)});
 assert.equal((await adapter.submit(input)).state,'failed');assert.equal((await adapter.submit(input)).message,'Denied');
 client.submitFeedback=async()=>({state:'refused',effect:'none',serverId:'server',spaceId:'space',message:'Denied',originalRequest:{...input,requestId:'different'}});
 assert.equal((await adapter.submit(input)).state,'unknown');
 for(const result of [{state:'saved',serverId:'other',spaceId:'space',feedbackId:'id'},null,{state:'refused',effect:'partial',message:'Partial',originalRequest:input}]) {
  client.submitFeedback=async()=>result;assert.equal((await adapter.submit(input)).state,'unknown');
 }
 client.submitFeedback=async()=>{throw Error('lost')};assert.equal((await adapter.submit(input)).state,'unknown');
});
test('recovery only looks up original IDs, never replays not-found or transport failures',async()=>{
 const {adapter,client,calls}=setup();const input=prepare(adapter);
 assert.equal((await adapter.recover(input)).state,'unknown');assert.deepEqual(calls,[{spaceId:'space',requestId:'request-1'}]);
 client.lookupRequest=async()=>({state:'found',result:saved(input,'id')});
 assert.deepEqual((await adapter.recover(input)).conversationIds,['id']);
 client.lookupRequest=async()=>{throw Error('offline')};assert.equal((await adapter.recover(input)).state,'unknown');
 assert.equal((await adapter.submit({...input,spaceId:'other'})).state,'unknown');assert.equal(calls.length,1);
 client.discovery.actor.id='changed';assert.throws(()=>prepare(adapter),/改变/);assert.equal((await adapter.recover(input)).state,'unknown');
});

test('create recovery keeps a canonical handling result unknown without dispatch or loss of original input', async () => {
  const {adapter, client, calls} = setup(), input = prepare(adapter), original = structuredClone(input);
  const originalRequest = {spaceId: 'space', requestId: input.requestId, author: 'Reviewer', explanation: 'Original processing observation',
    basis: {schema: 'feedback-decision-basis/1', observedAt: '2026-10-30T12:00:00Z',
      feedback: {address: 'annotation.yaml', metadata: {schema: 'feedback-annotation', status: 'open', facts: {enabled: false, count: 0}}, content: 'Keep the original requirement'},
      selectedMaterials: [], materials: [], coverage: {records: 'selected-and-declared-materials', attachmentBytes: 'not-retained', atomic: false}}};
  for (const value of [{state: 'unknown'}, {state: 'refused', effect: 'none', message: 'Handling admission refused'}]) {
    const result = feedbackServiceContract.reportHandling['~orpc'].outputSchema.parse({serverId: 'server', spaceId: 'space', originalRequest, ...value});
    client.lookupRequest = async query => {calls.push(query); return {state: 'found', result};};
    assert.equal((await adapter.recover(input)).state, 'unknown');
    assert.deepEqual(input, original);
  }
  assert.deepEqual(calls, [{spaceId: 'space', requestId: input.requestId}, {spaceId: 'space', requestId: input.requestId}]);
});

test('admitted service context locators project native refs only within their original scope',()=>{
 const {adapter}=setup();const item=structuredClone(retained);delete item.retention.reference.readUrl;
 item.retention.reference.service={serverId:'server',spaceId:'space'};
 item.retention.reference.readUrl='https://example.test/api/v1/context/read?resourceAddress=resource-2';
 const input=prepare(adapter,[item]);assert.equal(input.conversations[0].comments[0].contextRefs[0].markerId,2);assert.equal('service' in input.conversations[0].comments[0].contextRefs[0].reference,false);
 item.retention.reference.service.spaceId='other';assert.throws(()=>prepare(adapter,[item]),/其他服务或空间/);
 item.retention.reference.service={serverId:'',spaceId:'space'};assert.throws(()=>prepare(adapter,[item]),/scope/);
});

test('one original conversation submission carries local JSON, labelled visual bytes and pasted bytes with stable associations', async () => {
  const {adapter, calls} = setup();
  const content = {body: 'Unsaved [#1] [#2] [#3]', nextId: 4, references: [
    {id: 1, context: snapshot, structure: {basis: 'runtime', capturedAt: snapshot.capturedAt, nodes: [{id: 'button', label: 'Button'}], gaps: []}, visual: [{role: 'page', basis: 'runtime', capturedAt: snapshot.capturedAt, mediaType: 'image/png', base64: 'YQ=='}]},
    retained,
  ], images: [{id: 3, source: 'clipboard', name: '用户.png', mediaType: 'image/png', base64: 'Yg=='}]};
  const {original: input, uploads} = plan(adapter, content, [{name: 'existing.txt', mediaType: 'text/plain', bytesBase64: 'Yw=='}], 'local-original');
  assert.equal(calls.length, 0); assert.equal(input.conversations[0].comments[0].contextRefs.length, 1); assert.equal(input.conversations[0].comments[0].contextRefs[0].markerId, 2);
  assert.deepEqual(uploads.map(item => item.name), ['existing.txt', 'context-1-page.png', 'context-1.json', '[#3] 用户.png']);
  assert.equal(uploads[1].bytesBase64, 'YQ=='); assert.equal(uploads[3].bytesBase64, 'Yg==');
  const material = JSON.parse(Buffer.from(uploads[2].bytesBase64, 'base64').toString('utf8'));
  assert.equal(material.markerId, 1); assert.equal(material.snapshot.component.id, 'button'); assert.equal(material.visual[0].role, 'page');
  assert.equal(material.visual[0].name, 'context-1-page.png'); assert.equal('base64' in material.visual[0], false);
  assert.match(input.conversations[0].comments[0].body, /Images: Visible page/); assert.match(input.conversations[0].comments[0].body, /\[#3\] Pasted image: 用户.png/); assert.doesNotMatch(input.conversations[0].comments[0].body, /context-1.json|文字复制不含/);
  content.images[0].base64 = 'Yw=='; assert.equal(uploads[3].bytesBase64, 'Yg==');
  assert.equal((await adapter.submit(input)).state, 'saved'); assert.equal(calls.length, 1);
});

test('saved file descriptions retain markers and bytes without clipboard-only notices', () => {
  const {adapter} = setup();
  const resource = {id: 1, source: 'file', name: 'original.bin', mediaType: 'application/octet-stream', base64: 'AP8='};
  const content = {body: 'Original false / 0 [#1]', references: [], resources: [resource], nextId: 2};
  const {original: input, uploads} = plan(adapter, content, [], 'file-original');
  assert.equal(input.conversations[0].comments[0].body, 'Original false / 0 [#1]\n\n[#1] File: original.bin');
  assert.deepEqual(uploads.map(({requestId, byteLength, ...attachment}) => attachment), [{name: '[#1] original.bin', mediaType: 'application/octet-stream', bytesBase64: 'AP8='}]);
  assert.match(formatPageContextPrompt([], content.body, content.resources), /Files are not included in the copied text/);
  assert.equal(content.body, 'Original false / 0 [#1]');
});

test('malformed or colliding image IDs and excessive attachments fail before any dispatch', () => {
  const {adapter, calls} = setup();
  const content = {body: '', references: [retained], images: [{id: 2, source: 'clipboard', name: 'a.png', mediaType: 'image/png', base64: 'YQ=='}], nextId: 3};
  assert.throws(() => getPromptAttachments(content), /重复/);
  assert.throws(() => plan(adapter, {...content, images: []}, Array(17).fill({name: 'a', mediaType: 'text/plain', bytesBase64: 'YQ=='}), 'invalid'), /16/);
  assert.equal(calls.length, 0);
});

function saved(originalRequest, address='feedback-7') {
 const steps=originalRequest.conversations.flatMap((conversation,index)=>{
  const id=conversation.clientId??String(index);
  return [{kind:'conversation',id,address,effect:'saved'},...conversation.comments.flatMap((comment,index)=>{
   const key=id+'/'+(comment.clientId??String(index));
   return [{kind:'annotation',id:key,address:address+'/comment/'+index,effect:'saved'}];
  })];
 });
 return {state:'returned',serverId:'server',spaceId:originalRequest.spaceId,originalRequest,result:{ok:true,value:{requestId:originalRequest.requestId,address:'original.yaml',signature:'signature',state:'complete',steps}}};
}

/** Run with --experimental-transform-types --import ./packages/api/test/feedback-source-loader.mjs. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {createContextService} from '@dancingai/inspection-contracts/context';

async function uploaded(client, requestId = 'original-attachment') {
 const result = await client.uploadAttachment({spaceId:'one',requestId,name:'proof.txt',mediaType:'text/plain',bytes:Buffer.from('proof')});
 assert.equal(result.state, 'saved', JSON.stringify(result));
 return [{resourceId:result.attachment.resourceId}];
}
const comment = (body, extra={}) => ({body,contextRefs:[],...extra});
async function fixture(t, kind) {
  const root=await mkdtemp(join(tmpdir(),'portable-conversations-'));
  let owner,binding,server,endpoint,revoked=false;
  const actor=request=>revoked?undefined:{id:request.headers.authorization === 'Bearer bob' ? 'bob' : 'alice',spaceIds:['one','two']};
  async function start() {
    owner=await createFeedback({storage:kind==='files'?{kind}:{kind,database:join(root,'feedback.db')},cwd:root,workspaceRoot:root,configFile:false});
    server=createServer((req,res)=>void binding.handle(req,res).then(handled=>{if(!handled)res.writeHead(404).end();}));
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));endpoint=`http://127.0.0.1:${server.address().port}/`;
    binding=createFeedbackServiceBinding({endpoint,server:{id:'server',name:'Server'},actor:async request=>actor(request),spaces:['one','two'].map(id=>({id,name:id,feedback:owner,directory:'.'}))});
    return openFeedbackClient({endpoint,serverId:'server'});
  }
  async function stop() {await binding.dispose();await new Promise(resolve=>server.close(resolve));await owner.close();}
  t.after(async()=>{await stop();await rm(root,{recursive:true,force:true});});
  return {client:await start(),get owner(){return owner;},get endpoint(){return endpoint;},revoke(){revoked=true;},restore(){revoked=false;},async restart(){await stop();return start();}};
}
function delivery(result) {assert.equal(result.state,'returned',JSON.stringify(result));assert.equal(result.result.ok,true,JSON.stringify(result));return result.result.value;}
for(const kind of ['files','sqlite']) test(`${kind}: portable multi-conversation batch, independent material, append, Context reply and restart lookup`,async t=>{
 const f=await fixture(t,kind),client=f.client;
 const contexts=createContextService({resources:f.owner,directory:'contexts'});
 const retained=await contexts.importCapture({capture:{snapshot:{kind:'component',basis:'runtime',page:{url:'https://example.test',title:'Subject'},capturedAt:'2026-10-30T12:00:00.000Z',component:{id:'button',displayName:'Save'},scope:{sessionId:'runtime-original'},state:{count:3},gaps:[]}}});
 assert.equal(retained.state,'saved');contexts.stopAdmission();await contexts.whenDrained();
 const contextRefs=[{markerId:1,reference:retained.reference}], attachmentRefs = await uploaded(client);
 const input={spaceId:'one',requestId:'batch',conversations:[{clientId:'first',title:'First topic',comments:[comment('First [#1]',{clientId:'a',contextRefs}),comment('',{clientId:'material',attachmentRefs})]},{clientId:'second',title:'Second topic',comments:[comment('Independent third'),comment('Independent fourth')]}]};
 const result=await client.submitFeedback(input),saved=delivery(result);assert.equal(saved.state,'complete',JSON.stringify(saved));
 assert.deepEqual(await client.submitFeedback(input),result);
 assert.equal((await client.submitFeedback({...input,conversations:[{...input.conversations[0],title:'changed'}]})).state,'refused');
 const threads=saved.steps.filter(s=>s.kind==='conversation');const comments=saved.steps.filter(s=>s.kind==='annotation');
 assert.equal(threads.length,2);assert.equal(comments.length,4);assert.equal(new Set(comments.map(s=>s.address)).size,4);assert.ok(comments.some(s=>s.id==='first/material'));
 const listing=await client.listConversations({spaceId:'one'});assert.equal(listing.items.length,2);assert.equal(listing.coverage.complete,true);
 const thread=await client.readConversation({spaceId:'one',conversationId:threads[0].address});assert.equal(thread.ok,true);assert.equal(thread.value.members.items.length,2);assert.equal(thread.value.progress.open,2);
 const linked=await client.readFeedback({spaceId:'one',feedbackId:comments[0].address});assert.deepEqual(linked.record.record.metadata.feedbackService.contextRefs,contextRefs);
 const attachmentComment=await client.readFeedback({spaceId:'one',feedbackId:comments[1].address});assert.equal(attachmentComment.record.record.content.trim(),'');assert.equal(attachmentComment.attachments.items.length,1);
 assert.equal(Buffer.from((await client.readAttachment({spaceId:'one',feedbackId:comments[1].address,resourceId:attachmentComment.attachments.items[0].resourceId})).bytesBase64,'base64').toString(),'proof');
 const appended=delivery(await client.submitFeedback({spaceId:'one',requestId:'append',conversations:[{conversationId:threads[0].address,comments:[comment('Fifth independent')]}]}));assert.equal(appended.state,'complete');
 assert.equal((await client.readConversation({spaceId:'one',conversationId:threads[0].address})).value.members.items.length,3);
 const replyInput={spaceId:'one',requestId:'reply',feedbackId:comments[0].address,body:'',contextRefs,attachmentRefs};
 const reply=await client.reply(replyInput);assert.equal(reply.state,'saved',JSON.stringify(reply));assert.ok(reply.responseId);assert.equal(reply.feedbackId,comments[0].address);assert.notEqual(reply.responseId,reply.feedbackId);
 const response=await client.readFeedback({spaceId:'one',feedbackId:reply.responseId});assert.deepEqual(response.record.record.metadata.feedbackService.contextRefs,contextRefs);assert.equal(response.attachments.items.length,1);
 assert.deepEqual((await client.lookupRequest({spaceId:'one',requestId:'reply'})).result,reply);
 await assert.rejects(client.submitFeedback({spaceId:'foreign',requestId:'foreign',conversations:input.conversations}).then(value=>{if(value.state==='unknown')throw new Error('refused boundary');}));
 const first = comments[0].address;
 const occupiedStatus = await client.setStatus({spaceId:'one',requestId:input.requestId,feedbackId:first,status:'closed'});
 assert.equal(occupiedStatus.code, 'request-conflict');
 const occupiedUpload = await client.uploadAttachment({spaceId:'one',requestId:input.requestId,name:'collision.txt',mediaType:'text/plain',bytes:Buffer.from('collision')});
 assert.equal(occupiedUpload.code, 'request-conflict');
 const bob = await openFeedbackClient({endpoint:f.endpoint,headers:{authorization:'Bearer bob'}});
 assert.equal((await bob.submitFeedback(input)).code, 'request-conflict');
 assert.equal((await bob.lookupRequest({spaceId:'one',requestId:input.requestId})).state, 'unknown');
 assert.equal((await client.createFeedback({spaceId:'two',requestId:input.requestId,body:'identical ID, separate project',contextRefs:[]})).state,'saved');
 assert.equal((await client.readFeedbackSubject({spaceId:'one',feedbackId:first})).record.record.metadata.status,'open');
 const restarted=await f.restart();assert.deepEqual((await restarted.lookupRequest({spaceId:'one',requestId:'batch'})).result,result);assert.deepEqual((await restarted.lookupRequest({spaceId:'one',requestId:'reply'})).result,reply);
 assert.equal((await restarted.listFeedback({spaceId:'one'})).items.length,5);
});
for(const kind of ['files','sqlite']) test(`${kind}: lost batch reply and revoked mid-batch authority reconcile without redispatch`,async t=>{
 const f=await fixture(t,kind),client=f.client;
 const input={spaceId:'one',requestId:'lost',conversations:[{comments:[comment('one'),comment('two')]}]};
 const lossy=await openFeedbackClient({endpoint:f.endpoint,fetch:async request=>{const response=await fetch(request);if(new URL(request.url).pathname.endsWith('/submit'))throw new Error('lost reply');return response;}});
 assert.equal((await lossy.submitFeedback(input)).state,'unknown');assert.equal(delivery((await client.lookupRequest({spaceId:'one',requestId:'lost'})).result).state,'complete');
 assert.equal((await client.listFeedback({spaceId:'one'})).items.length,2);
 const original=f.owner.conversations.submit;let annotationCreates=0;
 f.owner.conversations.submit=(value,options)=>original(value,{...options,admit:async op=>{if(op.kind==='create'&&op.document?.metadata.schema==='feedback-annotation'&&++annotationCreates===2)f.revoke();await options.admit(op);}});
 const interrupted={...input,requestId:'interrupted'};assert.equal((await client.submitFeedback(interrupted)).state,'unknown');f.restore();
 const recovered=delivery((await client.lookupRequest({spaceId:'one',requestId:'interrupted'})).result);assert.notEqual(recovered.state,'complete');assert.ok(recovered.steps.some(step=>step.effect==='saved'));assert.equal(annotationCreates,2);
 const again=delivery(await client.submitFeedback(interrupted));assert.deepEqual(again,recovered);assert.equal(annotationCreates,2);
 const restarted=await f.restart();
 assert.deepEqual(delivery((await restarted.lookupRequest({spaceId:'one',requestId:interrupted.requestId})).result),recovered);
});

for(const kind of ['files','sqlite']) test(`${kind}: conversation server/space/member admission and precise resource ownership`,async t=>{
 const f=await fixture(t,kind),client=f.client;
 const input={spaceId:'one',requestId:'admission',conversations:[{comments:[comment('admitted')]}]};
 const saved=delivery(await client.submitFeedback(input));const conversationId=saved.steps.find(step=>step.kind==='conversation').address;
 const foreign=f.owner.paths.place({directory:'.',name:'foreign'});
 assert.equal((await f.owner.service.create(foreign,{metadata:{schema:'feedback-annotation',status:'private-status',target:{kind:'directory',ref:'.'},feedbackService:{serverId:'server',spaceId:'foreign'}},content:'private foreign comment'})).ok,true);
 const current=await f.owner.service.queries.read(conversationId);const members=current.items[0].record.metadata.members;
 assert.equal((await f.owner.service.edit(conversationId,{metadata:{set:{members:[...members,f.owner.paths.reference(conversationId,foreign)]}}})).ok,true);
 const read=await client.readConversation({spaceId:'one',conversationId});assert.equal(read.ok,true);assert.equal(read.value.progress.unavailable,1);assert.equal(read.value.progress.open,1);assert.ok(!JSON.stringify(read).includes('private foreign comment'));
 const other=f.owner.paths.place({directory:'.',name:'foreign-review'});
 assert.equal((await f.owner.service.create(other,{metadata:{schema:'feedback-review',members:[],conversation:{format:'feedback-conversation/1'},feedbackService:{serverId:'server',spaceId:'foreign'}},content:''})).ok,true);
 await assert.rejects(client.readConversation({spaceId:'one',conversationId:other}));
 assert.equal((await client.submitFeedback({...input,requestId:'append-foreign',conversations:[{conversationId:other,comments:[comment('must refuse')]}]})).state,'refused');
 const raw=async(serverId,spaceId)=>fetch(f.endpoint+'api/v1/feedback-service/conversation',{method:'POST',headers:{'content-type':'application/json','x-feedback-server-id':serverId},body:JSON.stringify({spaceId,conversationId})});
 assert.equal((await raw('wrong','one')).status,409);assert.equal((await raw('server','foreign')).status,403);
 const root=saved.steps.find(step=>step.kind==='annotation').address;
 const reply=await client.reply({spaceId:'one',feedbackId:root,requestId:'response-resource',body:'',attachmentRefs:await uploaded(client)});assert.equal(reply.state,'saved');
 const response=await client.readFeedback({spaceId:'one',feedbackId:reply.responseId});
 await assert.rejects(client.readAttachment({spaceId:'one',feedbackId:root,resourceId:response.attachments.items[0].resourceId}));
 await assert.rejects(client.submitFeedback({...input,requestId:'duplicate-ids',conversations:[{clientId:'same',comments:[comment('a')]},{clientId:'same',comments:[comment('b')]}]}));
 assert.equal((await client.lookupRequest({spaceId:'one',requestId:'duplicate-ids'})).state,'not-found');
});

test('a durable claim without native execution is found after restart and cannot dispatch on retry', async t => {
 const f=await fixture(t,'sqlite');
 const input={spaceId:'one',requestId:'before-native-start',conversations:[{comments:[comment('only claimed')]}]};
 f.owner.conversations.submit = async () => {throw Error('interrupted before native execution starts');};
 assert.equal((await f.client.submitFeedback(input)).state,'unknown');
 const client = await f.restart();
 const found = await client.lookupRequest({spaceId:'one',requestId:input.requestId});
 assert.equal(found.state,'found');
 assert.equal(found.result.state,'unknown');
 assert.deepEqual(found.result.originalRequest,input);
 assert.deepEqual(await client.submitFeedback(input),found.result);
 assert.equal((await client.listFeedback({spaceId:'one'})).items.length,0);
});

test('reply lookup keeps the saved sequence when the original Response write fails', async t => {
 const f = await fixture(t, 'sqlite'), client = f.client;
 const created = await client.createFeedback({spaceId:'one',requestId:'before-partial-reply',body:'Original feedback',contextRefs:[]});
 assert.equal(created.state, 'saved');
 const input = {spaceId:'one',requestId:'partial-reply',feedbackId:created.feedbackId,body:'Original reply'};
 const native = f.owner.conversations.reply;
 f.owner.conversations.reply = (request, options) => native(request, {...options, async admit(operation) {
   await options.admit(operation);
   if (operation.kind === 'create' && operation.document?.metadata.schema === 'feedback-response') throw Error('Response write refused after sequence reservation');
 }});
 const result = await client.reply(input);
 assert.equal(result.state,'unknown');
 assert.equal(result.delivery.ok,true,JSON.stringify(result));
 assert.deepEqual(result.delivery.value.steps.map(step => [step.kind,step.effect]), [['sequence','saved'],['reply','none']]);
 const restarted = await f.restart();
 assert.deepEqual((await restarted.lookupRequest({spaceId:'one',requestId:input.requestId})).result,result);
 assert.deepEqual(await restarted.reply(input),result);
 assert.equal((await restarted.readFeedback({spaceId:'one',feedbackId:created.feedbackId})).discussion.responses.items.length,0);
});

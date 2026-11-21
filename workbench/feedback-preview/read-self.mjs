/** Independent read-only verification of the one frozen native self-feedback submission. */
import assert from 'node:assert/strict';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {createContextClient} from '@dancingai/api/context';
const out='workbench/feedback-preview/evidence/self',state=JSON.parse(await readFile('/tmp/workbench-feedback-real-state.json','utf8')),receipt=JSON.parse(await readFile(out+'/original-receipt.json','utf8'));
assert.equal(receipt.state,'returned');assert(receipt.result.ok);assert.equal(receipt.result.value.state,'complete');
const input=receipt.originalRequest,comment=input.conversations[0].comments[0],steps=receipt.result.value.steps,feedbackId=steps.find(s=>s.kind==='annotation').address,conversationId=steps.find(s=>s.kind==='conversation').address;
const client=await openFeedbackClient({endpoint:state.endpoint,serverId:state.serverId}),scope={spaceId:state.spaceId,feedbackId};
const record=await client.readFeedback(scope);assert.equal(record.record.state,'valid');assert.equal(record.record.record.content,comment.body);assert.deepEqual(record.record.record.metadata.feedbackService.contextRefs,comment.contextRefs);
const contextClient=createContextClient({endpoint:state.endpoint}),contextRef=comment.contextRefs[0].reference,snapshot=await contextClient.read({resourceAddress:contextRef.resourceAddress,lane:'snapshot'}),source=await contextClient.read({resourceAddress:contextRef.resourceAddress,lane:'source'});
assert(JSON.stringify(snapshot).includes('FeedbackSubject'));assert(JSON.stringify(snapshot).includes(state.service));assert(JSON.stringify(source).includes('FeedbackDetail.tsx'));
const resources=await client.readResources(scope);await writeFile(out+'/read-structure.json',JSON.stringify({record,resources,snapshot,source},null,2));
console.log(JSON.stringify({resourceKeys:Object.keys(resources),firstResource:resources.items?.[0]??resources.resources?.[0],annotation:feedbackId,conversation:conversationId,context:contextRef.resourceAddress},null,2));
const attachment=await client.readAttachment({...scope,resourceId:resources.items[0].resourceId});
await writeFile(out+'/attachment-structure.json',JSON.stringify({...attachment,bytesBase64:attachment.bytesBase64?'[bytes omitted]':undefined},null,2));
console.log('attachment keys',Object.keys(attachment));

assert.equal(attachment.mediaType,comment.attachments[0].mediaType);
assert(Buffer.from(attachment.bytesBase64,'base64').equals(Buffer.from(comment.attachments[0].bytesBase64,'base64')));
const hash=createHash('sha256').update(Buffer.from(attachment.bytesBase64,'base64')).digest('hex');
await writeFile(out+'/workbench-page.webp',Buffer.from(attachment.bytesBase64,'base64'));
const lookup=await client.lookupRequest({spaceId:state.spaceId,requestId:input.requestId});assert.equal(lookup.state,'found');
for(const originalId of state.feedbackIds){const original=await client.readFeedback({spaceId:state.spaceId,feedbackId:originalId});assert.equal(original.record.state,'valid');}
const originalConversation=await client.readConversation({spaceId:state.spaceId,conversationId:state.conversationIds[0]});assert(originalConversation.ok);assert.equal(originalConversation.value.members.items.length,5);
await writeFile(out+'/readback.json',JSON.stringify({pass:true,pid:state.pid,root:state.root,candidate:state.candidate,requestId:input.requestId,feedbackId,conversationId,context:contextRef,snapshot,source,image:{mediaType:attachment.mediaType,byteLength:Buffer.from(attachment.bytesBase64,'base64').length,sha256:hash,originalBytesEqual:true},lookup,originalEightAnnotationsReadable:true,originalFirstReviewMembers:5},null,2));console.log('Independent native record/Context/source/image bytes/request lookup all passed.');

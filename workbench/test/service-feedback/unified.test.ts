/** @aiPurpose Protect batch identity, independent materials, original-receipt recovery and conversation navigation. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {feedbackServiceContract} from '@dancingai/api/feedback';
import {newSubmission, newComment, newConversation, submissionInput, validSubmission, submissionState} from '../../src/service-feedback/conversations/drafts';
import {lookupDraftAttachments, newAttachment, needsUploadLookup, replaceUpload, uploadDraftAttachments} from '../../src/service-feedback/conversations/attachment-drafts';
import type {ServiceAdmission} from '../../src/service-feedback/admission';
import {recoverSubmission} from '../../src/service-feedback/recovery/results';
import {serviceHref, serviceLocation} from '../../src/service-feedback/navigation';

test('an unknown upload retains the exact ID, checks only its receipt and resumes an explicit submit without repeating bytes', async () => {
  let files = [newAttachment({name:'original.bin', mediaType:'application/octet-stream', bytes:Uint8Array.of(0, 255, 19)})];
  const file = files[0], requests: string[] = [];
  let found = false;
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(file.bytes as Uint8Array))), x=>x.toString(16).padStart(2,'0')).join('');
  const identity = {serverId:'server',spaceId:'space',requestId:file.requestId};
  const owner = {isCurrent:()=>true, client:{discovery:{server:{id:'server'}},
    async uploadAttachment(input: {requestId:string;bytes:Uint8Array}) {
      assert.equal(files[0].upload?.state, 'pending');
      assert.deepEqual(input.bytes, file.bytes);
      requests.push('write:' + input.requestId);
      return {state:'unknown', ...identity};
    },
    async lookupAttachmentUpload(input: {requestId:string}) {
      requests.push('lookup:' + input.requestId);
      return found ? {state:'found',result:{state:'saved',...identity,attachment:{resourceId:'uploaded/original',name:file.name,mediaType:file.mediaType,byteLength:3,sha256}}}
        : {state:'not-found'};
    }}} as unknown as ServiceAdmission;
  const store: Parameters<typeof uploadDraftAttachments>[3] = (id, upload) => {files = replaceUpload(files, id, upload);};
  assert.equal(await uploadDraftAttachments(owner,'space',files,store), undefined);
  assert.equal(await uploadDraftAttachments(owner,'space',files,store), undefined);
  await lookupDraftAttachments(owner,'space',files,store);
  assert.equal(needsUploadLookup(files), true);
  found = true;
  await lookupDraftAttachments(owner,'space',files,store);
  assert.equal(needsUploadLookup(files), false);
  assert.deepEqual(await uploadDraftAttachments(owner,'space',files,store), [{resourceId:'uploaded/original'}]);
  assert.deepEqual(requests, ['write:', 'lookup:', 'lookup:'].map(action=>action+file.requestId));
});

test('one public submission retains multiple conversations, independent comments, target and material-only content', () => {
  const draft = newSubmission(), first = draft.conversations[0], second = newConversation();
  first.title = 'Layout'; first.target = 'https://example.test/layout'; first.comments[0].body = 'Keep the main action visible';
  const material = newComment(); material.attachments = [{...newAttachment({name:'original.txt',mediaType:'text/plain',bytes:Uint8Array.of(0,255)}),upload:{state:'saved',resourceId:'resource-original'}}];
  first.comments.push(material); second.comments[0].body = 'Separate keyboard issue'; draft.conversations.push(second);
  const before = structuredClone(draft), input = submissionInput(draft, 'space', 'original-batch');
  assert.equal(validSubmission(draft,'space'),true);
  assert.deepEqual(feedbackServiceContract.submitFeedback['~orpc'].inputSchema!.parse(input),input);
  const inline = {...input, conversations: [{comments: [{body:'Rejected old inline shape',contextRefs:[],attachments:[{bytesBase64:'aA=='}]}]}]};
  assert.equal(feedbackServiceContract.submitFeedback['~orpc'].inputSchema!.safeParse(inline).success,false);
  assert.equal(input.conversations.length,2); assert.equal(input.conversations[0].comments.length,2);
  assert.equal(input.conversations[0].comments[0].body,first.comments[0].body);
  assert.equal(input.conversations[0].comments[1].body,'');
  assert.deepEqual(input.conversations[0].comments[1].attachmentRefs,[{resourceId:'resource-original'}]);
  assert.deepEqual(input.conversations[1].comments[0].attachmentRefs,undefined);
  assert.equal(new Set(input.conversations.flatMap(item=>[item.clientId,...item.comments.map(comment=>comment.clientId)])).size,5);
  assert.deepEqual(draft,before);
  const empty = newSubmission(); assert.equal(validSubmission(empty,'space'),false);
});

test('append preserves opaque original conversation identity and independent comment identifiers', () => {
  const draft = newSubmission('folder/review #1?原.yaml');
  draft.conversations[0].comments[0].body='A new actionable comment';
  const input = submissionInput(draft,'space','append');
  assert.equal(input.conversations[0].conversationId,'folder/review #1?原.yaml');
  assert(!('feedbackId' in input.conversations[0]));
  assert.equal(validSubmission(draft,'space'),true);
});

test('batch receipt recovery validates full original request, material order, append identity and authority', () => {
  const draft = newSubmission('review.yaml'), first = draft.conversations[0];
  first.comments[0].body='Original'; first.comments.push({...newComment(),body:'Second'});
  first.comments[0].attachments=[{...newAttachment({name:'a',mediaType:'text/plain',bytes:Uint8Array.of(97)}),upload:{state:'saved',resourceId:'resource-a'}}];
  const input = submissionInput(draft,'space','batch');
  const receipt = {serverId:'server',spaceId:'space',originalRequest:structuredClone(input),state:'unknown'};
  assert.deepEqual(recoverSubmission(input,receipt,'server'),receipt);
  const reordered={...receipt,originalRequest:Object.fromEntries(Object.entries(input).reverse())};
  assert.deepEqual(recoverSubmission(input,reordered,'server'),receipt);
  for (const field of ['serverId','spaceId']) assert.equal(recoverSubmission(input,{...receipt,[field]:'other'},'server'),undefined);
  for (const change of [(value:any)=>value.conversations[0].comments.reverse(),(value:any)=>value.conversations[0].conversationId='other',
    (value:any)=>value.conversations[0].comments[0].attachmentRefs[0].resourceId='resource-b',(value:any)=>value.requestId='other']) {
    const changed=structuredClone(input); change(changed);
    assert.equal(recoverSubmission(input,{...receipt,originalRequest:changed},'server'),undefined);
  }
  assert.equal(recoverSubmission(input,{state:'saved',serverId:'server',spaceId:'space',feedbackId:'other'},'server'),undefined);
  assert.equal(submissionState(receipt as any),'unknown');
  for(const state of ['partial','unknown','complete']) {
    const result={...receipt,state:'returned',result:{ok:true,value:{requestId:input.requestId,address:'receipt.yaml',signature:'original',state,steps:[{kind:'annotation',id:first.id+'/'+first.comments[0].id,address:'comment.yaml',effect:'saved'}]}}};
    assert.deepEqual(recoverSubmission(input,result,'server'),result);
    assert.equal(submissionState(result as any),state);
  }
});

test('conversation/comment, collection filters and original material return survive opaque deep links', () => {
  const conversation='reviews/组 #1?.yaml',feedback='comments/意见 #2?.yaml';
  const initial={...serviceLocation('#/feedback'),conversationId:conversation,feedbackId:feedback,filter:{queue:'all' as const,search:'保存 & 返回'},page:3};
  const detail=serviceLocation(serviceHref(initial));
  assert.equal(detail.conversationId,conversation); assert.equal(detail.feedbackId,feedback);
  const context=serviceLocation(serviceHref(detail,{area:'contexts',resource:'context:?raw#1',returnFeedbackId:feedback}));
  assert.equal(context.conversationId,conversation); assert.equal(context.returnFeedbackId,feedback);
  const returned=serviceLocation(serviceHref(context,{area:'feedback',feedbackId:context.returnFeedbackId,returnFeedbackId:''}));
  assert.deepEqual(returned.filter,initial.filter); assert.equal(returned.page,3);
  assert.equal(returned.conversationId,conversation); assert.equal(returned.feedbackId,feedback);
  const legacy=serviceLocation('#/feedback?space=space&feedback=old.yaml');
  assert.equal(legacy.collection,'annotations'); assert.equal(legacy.conversationId,'');
  assert.equal(serviceLocation(serviceHref(legacy,{collection:'conversations'})).collection,'conversations');
});

/** @aiPurpose Keep original reply and status attempts with the selected admitted feedback. */
import {createCompactId} from '@dancingai/ui/dom';
import {useEffect,useRef,useState} from 'react';
import {ServiceConnectionError, type FeedbackAttachmentReference, type FeedbackClient, type FeedbackMutationResult} from '@dancingai/api/feedback';
import {useServiceRead} from '../../service-feedback/use-service-read';
import type {ServiceLocation} from '../../service-feedback/navigation';
import type {ServiceAdmission} from '../../service-feedback/admission';
import {createDraftMemory} from '../../service-feedback/recovery/drafts';
import {recoverMutation} from '../../service-feedback/recovery/results';
import {rememberRequestLocation} from '../../service-feedback/recovery/request-location';
import type {FeedbackAttempt as Attempt,FeedbackEditorValue as Editor} from '../../service-feedback/feedback/FeedbackEditor';
import {attachmentUploadMessage, lookupDraftAttachments, needsUploadLookup, replaceUpload, uploadDraftAttachments} from '../../service-feedback/conversations/attachment-drafts';
// UI input and original attempts only; current domain records remain with the scoped public reader.
export const feedbackEditors = createDraftMemory<Editor>();
const editors = feedbackEditors;
function editorKey(admission: ServiceAdmission, location: ServiceLocation) {return JSON.stringify([admission.namespace, location.spaceId, location.feedbackId]);}
async function readWithLegacyFallback<T, U>(read: (() => Promise<T>) | undefined, legacy: () => Promise<U>, signal: AbortSignal) {
  if (read) {
    try {return await read();}
    catch (error) {
      if (!(error instanceof ServiceConnectionError) || error.status !== 404 || error.code !== 'not-found') throw error;
      signal.throwIfAborted();
    }
  }
  return legacy();
}
export function readSelectedFeedback(client: FeedbackClient, input: {spaceId:string;feedbackId:string}, signal: AbortSignal) {
  return readWithLegacyFallback(client.readFeedbackSubject && (()=>client.readFeedbackSubject(input,{signal})),
    ()=>client.readFeedback(input,{signal}), signal);
}
export function readSelectedConversation(client: FeedbackClient, input: {spaceId:string;conversationId:string}, signal: AbortSignal) {
  return readWithLegacyFallback(client.readConversationMembers && (()=>client.readConversationMembers(input,{signal})),
    ()=>client.readConversation(input,{signal}), signal);
}

/** @aiPurpose Keep writes bound to their original authority and literal request across disclosure and navigation. @aiUsage Key this view by admission, space and feedback identity. */
/** Shared effect controller for the actual page and its same-contract visual reference. */
export function useFeedbackDetailController({admission,location,onChanged}:{admission:ServiceAdmission;location:ServiceLocation;onChanged():void}) {
  const identity = editorKey(admission, location);
  const editor = editors.use(identity, () => ({body:'', status:'', attempts:[]}));
  const [checking, setChecking] = useState(false);
  const active = useRef(true), lookingUp = useRef(false);
  useEffect(() => {active.current = true; return () => {active.current = false;};}, []);
  function update(value: Editor) {editors.set(identity, value);}
  function edit(change:(current:Editor)=>Editor) {
    const current=editors.get(identity);
    if(!current.uploading && !current.attempts.some(attempt=>attempt.state==='pending'||attempt.state==='unknown'))update(change(current));
  }
  const input = {spaceId:location.spaceId, feedbackId:location.feedbackId}, key = `${admission.generation}:${identity}`;
  const subject = useServiceRead(key, signal => readSelectedFeedback(admission.client,input,signal), true);
  const {value,error,refreshing} = subject;
  const staged = !!value && !('discussion' in value);
  const replies = useServiceRead(staged ? key : '', signal => staged
    ? admission.client.readFeedbackDiscussion(input,{signal}) : Promise.resolve(undefined), true);
  const responses = value && 'discussion' in value ? value.discussion.responses : replies.value?.responses;
  function refresh() {subject.refresh(); if (staged) replies.refresh();}
  const blocked = editor.attempts.some(value => value.state === 'pending' || value.state === 'unknown');
  const capabilities = admission.client.discovery.spaces.find(space => space.id === location.spaceId)!.capabilities;
  const record = value?.feedbackId===location.feedbackId && value?.record.state === 'valid' ? value.record.record : undefined;
  function changed() {if (active.current && admission.isCurrent()) {refresh(); onChanged();}}
  const storeUpload: Parameters<typeof uploadDraftAttachments>[3] = (id, upload) => {
    const current = editors.get(identity);
    update({...current, attachments: replaceUpload(current.attachments ?? [], id, upload)});
  };
  async function lookupUploads() {
    const current = editors.get(identity);
    if (current.uploading || !admission.isCurrent() || !capabilities.reply) return;
    update({...current, uploading: true});
    try {await lookupDraftAttachments(admission, location.spaceId, current.attachments ?? [], storeUpload);}
    finally {update({...editors.get(identity), uploading: false});}
  }
  const replyAttachments = editor.attachments ?? [], uploadMessage = editor.uploading ? '' : attachmentUploadMessage(replyAttachments);
  async function submit(kind: Attempt['kind'], nextStatus?:string) {
    let current = editors.get(identity);
    const status=nextStatus??current.status;
    if (!admission.isCurrent() || !record || current.uploading || current.attempts.some(value => value.state === 'pending' || value.state === 'unknown') || (kind === 'reply' ? !capabilities.reply || (!current.body.trim()&&!current.attachments?.length) : !capabilities.setStatus || !status)) return;
    let attachmentRefs: FeedbackAttachmentReference[] | undefined = undefined;
    if (kind === 'reply' && current.attachments?.length) {
      if (!capabilities.attachmentUpload || attachmentUploadMessage(current.attachments)) return;
      update({...current, uploading: true});
      try {
        attachmentRefs = await uploadDraftAttachments(admission, location.spaceId, current.attachments, storeUpload);
        if (!attachmentRefs) return;
      } finally {update({...editors.get(identity), uploading: false});}
      current = editors.get(identity);
    }
    const requestId = createCompactId();
    const attempt: Attempt = kind === 'reply'
      ? {kind, request:{spaceId:location.spaceId,feedbackId:location.feedbackId,requestId,body:current.body,...(attachmentRefs?.length?{attachmentRefs}:{})},state:'pending'}
      : {kind, request:{spaceId:location.spaceId,feedbackId:location.feedbackId,requestId,status},state:'pending'};
    rememberRequestLocation(admission.namespace,requestId,location);
    update({...current,attempts:[...current.attempts,attempt]});
    let result: FeedbackMutationResult;
    try {result = attempt.kind === 'reply' ? await admission.client.reply(attempt.request) : await admission.client.setStatus(attempt.request);}
    catch {result = {state:'unknown',originalRequest:attempt.request};}
    attempt.result = result; attempt.state = result.state;
    if (result.state === 'refused') attempt.message = result.message;
    const latest = editors.get(identity);
    update(result.state === 'saved' && attempt.kind === 'reply' ? {...latest,attachments:undefined,body:''} : {...latest});
    if (result.state === 'saved') changed();
  }
  async function lookup(attempt: Attempt) {
    if (lookingUp.current || attempt.state!=='unknown' || !admission.isCurrent()) return;
    lookingUp.current=true;setChecking(true);
    try {
      const result = await admission.client.lookupRequest({spaceId:location.spaceId,requestId:attempt.request.requestId});
      if (result.state === 'found') {
        const recovered = recoverMutation(attempt,result.result,admission.client.discovery.server.id);
        if (!recovered) throw Error('原请求回执类型、范围或输入不匹配；原输入保持冻结，不会重发。');
        attempt.result = recovered; attempt.state = recovered.state; attempt.message = recovered.state === 'refused' ? recovered.message : undefined;
      } else attempt.message = result.state === 'not-found' ? '未找到原回执；这不允许重发。' : result.message;
      const latest = editors.get(identity);
      update(attempt.state === 'saved' && attempt.kind === 'reply' ? {...latest,attachments:undefined,body:''} : {...latest});
      if (attempt.state === 'saved') changed();
    } catch(error) {attempt.message = String(error); update({...editors.get(identity)});}
    finally {lookingUp.current=false;if (active.current) setChecking(false);}
  }
  return {identity,editor,update,edit,blocked,value,error,refresh,refreshing,record,capabilities,checking,submit,lookup,changed,
    uploadMessage,uploadUnknown:needsUploadLookup(replyAttachments),lookupUploads,
    responses, discussionLoading:staged && replies.refreshing, discussionError:staged ? replies.error : undefined, refreshDiscussion:replies.refresh};
}


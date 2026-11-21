/** @aiPurpose Retain native batch drafts, exact submissions and original-request recovery. */
import {useRef,useState} from 'react';
import {createCompactId} from '@dancingai/ui/dom';
import type {ServiceAdmission} from '../../service-feedback/admission';
import type {ServiceLocation} from '../../service-feedback/navigation';
import {recoverSubmission} from '../../service-feedback/recovery/results';
import {rememberRequestLocation} from '../../service-feedback/recovery/request-location';
import {feedbackSubmissions,newSubmission,newComment,newConversation,submissionInput,validSubmission,submissionState,type CommentDraft,type ConversationDraft,type SubmissionDraft} from '../../service-feedback/conversations/drafts';
import {attachmentUploadMessage, lookupDraftAttachments, needsUploadLookup, replaceUpload, uploadDraftAttachments} from '../../service-feedback/conversations/attachment-drafts';
/** @aiPurpose Retain original submission effects until explicitly known. @aiUsage releaseCompleted frees the active product draft after complete; partial and unknown always stay frozen. */
export function useSubmissionController({admission,location,conversationId,onChanged,releaseCompleted=false}:{admission:ServiceAdmission;location:ServiceLocation;conversationId?:string;onChanged?():void;releaseCompleted?:boolean}){
  const key = JSON.stringify([admission.namespace, location.spaceId, conversationId ?? '']);
  const remembered = feedbackSubmissions.use(key, () => newSubmission(conversationId));
  const [completed,setCompleted] = useState<SubmissionDraft>();
  const draft=completed??remembered;
  const [open,setOpen]=useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [selected, setSelected] = useState(''), [selectedComment, setSelectedComment] = useState(''), inFlight = useRef(false);
  const capabilities = admission.client.discovery.spaces.find(space => space.id === location.spaceId)?.capabilities;
  const allowed = capabilities?.create && (!conversationId || capabilities.reply), blocked = !!draft.attempt;
  const conversation = draft.conversations.find(item => item.id === selected) ?? draft.conversations[0];
  const comment = conversation.comments.find(item => item.id === selectedComment) ?? conversation.comments[0];
  const count = draft.conversations.reduce((sum, item) => sum + item.comments.length, 0), state = submissionState(draft.attempt?.result);
  const uploading = draft.pendingUploads > 0, editable = !!allowed && !blocked && !uploading;
  const draftFiles = (value: SubmissionDraft) => value.conversations.flatMap(row => row.comments.flatMap(entry => entry.attachments));
  const files = draftFiles(draft), uploadUnknown = needsUploadLookup(files);
  const canUpload = !!capabilities?.attachmentUpload;
  const canSubmit = editable && !attachmentUploadMessage(files) && (!files.length || canUpload);
  function trackUpload(active: boolean) {const current = feedbackSubmissions.get(key); feedbackSubmissions.set(key, {...current,pendingUploads:Math.max(0,current.pendingUploads + (active ? 1 : -1))});}
  function change(update: (current: SubmissionDraft) => SubmissionDraft) {
    const current = feedbackSubmissions.get(key);
    if (allowed && !current.attempt && !current.pendingUploads) feedbackSubmissions.set(key, update(current));
  }
  function editConversation(id: string, update: Partial<ConversationDraft>) {change(current => ({...current, conversations:current.conversations.map(item => item.id === id ? {...item, ...update} : item)}));}
  function editComment(conversationId: string, commentId: string, update: Partial<CommentDraft> | ((current:CommentDraft)=>Partial<CommentDraft>)) {
    change(current => ({...current, conversations:current.conversations.map(item => item.id === conversationId ? {...item, comments:item.comments.map(entry => entry.id === commentId ? {...entry, ...(typeof update==='function'?update(entry):update)} : entry)} : item)}));
  }
  function addConversation() {const item = newConversation(); change(current => ({...current, conversations:[...current.conversations, item]})); setSelected(item.id); setSelectedComment('');}
  function addComment() {const entry = newComment(); editConversation(conversation.id, {comments:[...conversation.comments, entry]}); setSelectedComment(entry.id);}
  function storeReceipt(original:SubmissionDraft,attempt:NonNullable<SubmissionDraft['attempt']>) {
    const latest=feedbackSubmissions.get(key);
    if(latest.attempt?.input.requestId!==attempt.input.requestId)return;
    if(releaseCompleted&&submissionState(attempt.result)==='complete'){
      setCompleted({...original,attempt});
      feedbackSubmissions.set(key,newSubmission(conversationId));
    } else feedbackSubmissions.set(key,{...latest,attempt});
  }
  function reset() {
    if(completed)setCompleted(undefined);
    else if(['refused','rejected'].includes(state))feedbackSubmissions.set(key,newSubmission(conversationId));
    setSelected('');setSelectedComment('');setMessage('');
  }
  const storeUpload: Parameters<typeof uploadDraftAttachments>[3] = (id, upload) => {
    const current = feedbackSubmissions.get(key);
    feedbackSubmissions.set(key, {...current, conversations: current.conversations.map(row => ({...row,
      comments: row.comments.map(entry => ({...entry, attachments: replaceUpload(entry.attachments, id, upload)}))}))});
  };
  async function lookupUploads() {
    const current = feedbackSubmissions.get(key);
    if (!allowed || current.attempt || current.pendingUploads || !admission.isCurrent()) return;
    trackUpload(true);
    try {await lookupDraftAttachments(admission, location.spaceId, draftFiles(current), storeUpload);}
    finally {trackUpload(false);}
  }
  async function submit() {
    let current = feedbackSubmissions.get(key);
    if (completed || !allowed || !admission.isCurrent() || inFlight.current || current.pendingUploads > 0 || current.attempt || !validSubmission(current, location.spaceId)) return;
    const files = draftFiles(current);
    if (attachmentUploadMessage(files) || files.length && !canUpload) return;
    if (files.length) {
      trackUpload(true);
      try {
        if (!await uploadDraftAttachments(admission, location.spaceId, files, storeUpload)) return;
      } finally {trackUpload(false);}
      current = feedbackSubmissions.get(key);
    }
    const input = structuredClone(submissionInput(current, location.spaceId, createCompactId()));
    rememberRequestLocation(admission.namespace,input.requestId,location);
    const attempt: NonNullable<SubmissionDraft['attempt']> = {input};
    feedbackSubmissions.set(key, {...current, attempt}); inFlight.current = true; setBusy(true); setMessage('');
    try {attempt.result = await admission.client.submitFeedback(input);}
    catch {attempt.result = {state:'unknown', serverId:admission.client.discovery.server.id, spaceId:input.spaceId, originalRequest:input};}
    finally {storeReceipt(current,attempt); inFlight.current = false; setBusy(false); if (admission.isCurrent() && attempt.result?.state==='returned') onChanged?.();}
  }
  async function lookup() {
    const current = feedbackSubmissions.get(key), attempt = current.attempt;
    if (!attempt?.result || inFlight.current || !admission.isCurrent()) return;
    inFlight.current = true; setBusy(true); setMessage('');
    try {
      const value = await admission.client.lookupRequest({spaceId:attempt.input.spaceId, requestId:attempt.input.requestId});
      const recovered = value.state === 'found' ? recoverSubmission(attempt.input, value.result, admission.client.discovery.server.id) : undefined;
      if (recovered) {storeReceipt(current,{input:attempt.input,result:recovered}); if (admission.isCurrent()&&recovered.state==='returned') onChanged?.();}
      else setMessage(value.state === 'unknown' ? value.message : '未找到匹配的原回执；保留全部原输入，不会重发。');
    } catch (error) {setMessage(String(error));}
    finally {inFlight.current = false; setBusy(false);}
  }
  return {key,draft,open,setOpen,busy,message:message || (!uploading ? attachmentUploadMessage(files) : ''),setMessage,setSelected,setSelectedComment,allowed,blocked,conversation,comment,count,state,
    uploading,editable,canSubmit,canUpload,uploadUnknown,lookupUploads,change,editConversation,editComment,addConversation,addComment,submit,lookup,reset};
}

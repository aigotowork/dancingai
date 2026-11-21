/** @aiPurpose Present native handling and submission without treating an unknown effect as a retryable rejection. */
import {useEffect,useRef,useState} from 'react';
import {X} from 'lucide-react';
import type {FeedbackContextLink} from '@dancingai/api/feedback';
import type {CurrentRecord} from '@dancingai/feedback/model';
import type {ResponseMatch} from '@dancingai/feedback/service';
import type {ServiceAdmission} from '../../service-feedback/admission';
import {serviceHref,type ServiceLocation} from '../../service-feedback/navigation';
import {useServiceRead} from '../../service-feedback/use-service-read';
import {validSubmission} from '../../service-feedback/conversations/drafts';
import {useNotify} from '../presentation/notifications';
import {useHandlingController} from './handling-controller';
import {useSubmissionController} from './submission-controller';
import {AttachmentButton} from './feedback-controls';
import {filesToDrafts} from '../../service-feedback/conversations/attachment-drafts';
import * as UI from '../presentation';

type Disclosure = {admission:ServiceAdmission;location:ServiceLocation;open:boolean;onOpenChange(v:boolean):void;changed():void};
const effectLabels = {not_attempted:'尚未提交',none:'未写入',saved:'已保存',unknown:'结果未知'};
const actionLabels = {report:'报告已处理',confirm:'确认解决',reopen:'继续处理'};
/** @aiPurpose Keep ordinary status, processing claims and independent human confirmation separate. @aiUsage An admitted read-only subject can still observe and compare its original basis. */
export function ProductHandling({admission,location,record,responses,identity,open,onOpenChange,changed,writable}:Disclosure&{
 record:CurrentRecord;responses:ResponseMatch[];identity:string;writable:boolean;
}) {
 const notify=useNotify(),observed=useRef('');
 const c=useHandlingController({admission,location,record,responses,identity,onChanged:changed,writable});
 useEffect(()=>{if(open&&c.error)notify(c.error,{tone:'error'});},[open,c.error]);
 const messages={saved:'处理记录已保存',partial:'处理未完整保存，请核对结果',unknown:'处理结果待核对',refused:'处理未保存'};
 useEffect(()=>{
   if(!open||!c.activity||c.activity==='pending'||!c.draft.attempt)return;
   const key=`${c.draft.attempt.input.requestId}:${c.activity}`;
   if(observed.current===key)return;observed.current=key;
   notify(messages[c.activity],{tone:c.activity==='saved'?'success':'error'});
 },[open,c.activity,c.draft.attempt?.input.requestId]);
 const basis=<>
   <label className="form-field">处理声明<select disabled={c.busy||!!c.draft.attempt} value={c.draft.processing}
     onChange={e=>{c.edit({processing:e.target.value});c.setBasis(undefined);c.setComparison(undefined);}}>
     <option value="">未选择</option>{c.processing.map(p=><option key={p.address} value={p.address}>{p.value.kind==='handling'?p.value.record.content:p.address}</option>)}
   </select></label>
   <UI.Button disabled={c.busy||!!c.draft.attempt} onClick={()=>void c.observe()}>读取核对依据</UI.Button>
   {c.basis&&<>
     <UI.CodeReading title="原要求、处理声明与材料依据" value={JSON.stringify(c.basis,null,2)}/>
     <UI.Button disabled={c.busy} onClick={()=>void c.compare()}>核对依据变化</UI.Button>
   </>}
   {c.comparison&&<UI.CodeReading title="依据比较结果" value={JSON.stringify(c.comparison,null,2)}/>}
 </>;
 const editDisabled=c.busy||!!c.draft.attempt;
 const report=writable&&<>
   <label className="form-field">记录人<input value={c.draft.author} disabled={editDisabled} onChange={e=>c.edit({author:e.target.value})}/></label>
   <UI.DraftField label="处理或核对说明" value={c.draft.explanation} onChange={explanation=>c.edit({explanation})} disabled={editDisabled}/>
 </>;
 const result=c.result;
 const results=<>
   {c.error&&<p role="alert">{c.error}</p>}
   {c.draft.attempt&&<>
     <p role="status">{c.activity==='pending'?'正在保存处理操作':c.activity&&messages[c.activity]}</p>
     {result?.state==='refused'&&<p role="alert">{result.message}</p>}
     {result?.state==='returned'&&<ul>{result.result.steps.map((step,i)=><li key={i}>{step.kind==='record'?'说明记录':'当前状态'}：{effectLabels[step.effect]}{step.error&&` · ${step.error.message}`}</li>)}</ul>}
     <details><summary>原处理输入与回执</summary><UI.CodeReading title="原输入与分步回执" value={JSON.stringify(c.draft.attempt,null,2)}/></details>
     {(c.activity==='partial'||c.activity==='unknown')&&<UI.Button disabled={c.busy} onClick={()=>void c.lookup()}>核对原处理回执</UI.Button>}
     {c.clearable&&writable&&<UI.Button onClick={()=>{c.edit({attempt:undefined,explanation:''});c.setBasis(undefined);c.setComparison(undefined);}}>开始新的处理操作</UI.Button>}
   </>}
 </>;
 return <UI.HandlingDialog open={open} onOpenChange={onOpenChange} id={location.feedbackId} basis={basis} report={report}
   decision={writable&&c.actions.some(a=>a!=='report')&&<label><input type="checkbox" checked={c.confirmed} disabled={editDisabled}
     onChange={e=>c.setConfirmed(e.target.checked)}/>我已独立对照原要求、处理说明和材料</label>}
   results={results} footer={<>{!writable&&<span>当前范围只读</span>}
     {writable&&!c.draft.attempt&&c.actions.map(action=><UI.Button key={action}
       disabled={c.busy||!c.basis||!c.draft.author.trim()||!c.draft.explanation.trim()||(action!=='report'&&!c.confirmed)||(action==='confirm'&&!c.basis.processing)}
       onClick={()=>void c.submit(action)}>{actionLabels[action]}</UI.Button>)}</>}/>;
}

const submissionMessages:Record<string,string>={complete:'反馈已提交',partial:'部分反馈已保存，请核对结果',unknown:'提交结果待核对',refused:'反馈未提交',rejected:'反馈未保存'};
/** @aiPurpose Edit original submission drafts and show per-item delivery effects. @aiUsage For existing conversations pass conversationId and require both create and reply grants. */
export function ProductSubmission({admission,location,conversationId,initialConversationId,open,onOpenChange,changed}:Disclosure&{conversationId?:string;initialConversationId?:string}) {
 const notify=useNotify(),observed=useRef('');
 const c=useSubmissionController({admission,location,conversationId,onChanged:changed,releaseCompleted:true});
 useEffect(()=>{if(open&&initialConversationId)c.setSelected(initialConversationId);},[open,initialConversationId]);
 useEffect(()=>{if(c.message)notify(c.message,{tone:'error'});},[c.message]);
 useEffect(()=>{
   if(!c.draft.attempt||c.state==='pending')return;
   const key=`${c.draft.attempt.input.requestId}:${c.state}`;
   if(observed.current===key)return;observed.current=key;
   notify(submissionMessages[c.state]??'反馈未提交',{tone:c.state==='complete'?'success':'error'});
 },[c.state,c.draft.attempt?.input.requestId]);
 function files(selected:FileList|null) {
   if(!selected||!c.editable||!c.canUpload)return;
   if(selected.length+c.comment.attachments.length>16){c.setMessage('每条评论最多包含 16 份附件');return;}
   const conversation=c.conversation.id,comment=c.comment.id;
   try{const attachments=filesToDrafts(selected);c.editComment(conversation,comment,entry=>({attachments:[...entry.attachments,...attachments]}));c.setMessage('');}
   catch(error){c.setMessage(error instanceof Error ? error.message : '无法添加附件');}
 }
 const conversations=<>
   {!conversationId&&<>
     <select aria-label="编辑会话" value={c.conversation.id} onChange={e=>{c.setSelected(e.target.value);c.setSelectedComment('');}}>
       {c.draft.conversations.map((v,i)=><option key={v.id} value={v.id}>{i+1}. {v.title||'未命名会话'}</option>)}
     </select>
     <UI.Button disabled={!c.editable||c.count>=100} onClick={c.addConversation}>添加会话</UI.Button>
     {c.draft.conversations.length>1&&<UI.Button disabled={!c.editable} onClick={()=>{c.change(current=>({...current,conversations:current.conversations.filter(row=>row.id!==c.conversation.id)}));c.setSelected('');c.setSelectedComment('');}}>移除此会话</UI.Button>}
     <label className="form-field">会话标题<input value={c.conversation.title} disabled={!c.editable} onChange={e=>c.editConversation(c.conversation.id,{title:e.target.value})}/></label>
     <label className="form-field">页面地址<input type="url" value={c.conversation.target} disabled={!c.editable} onChange={e=>c.editConversation(c.conversation.id,{target:e.target.value})}/></label>
   </>}
 </>;
 const members=<>
   <select aria-label="编辑评论" value={c.comment.id} onChange={e=>c.setSelectedComment(e.target.value)}>
     {c.conversation.comments.map((v,i)=><option key={v.id} value={v.id}>{i+1}. {v.body.slice(0,32)||'未填写正文'}</option>)}
   </select>
   <UI.Button disabled={!c.editable||c.count>=100} onClick={c.addComment}>添加评论</UI.Button>
   {c.conversation.comments.length>1&&<UI.Button disabled={!c.editable} onClick={()=>{c.editConversation(c.conversation.id,{comments:c.conversation.comments.filter(row=>row.id!==c.comment.id)});c.setSelectedComment('');}}>移除此评论</UI.Button>}
 </>;
 const materials=<>
   <AttachmentButton label="反馈附件" disabled={!c.editable||!c.canUpload||c.comment.attachments.length>=16} onFiles={files}/>
   {c.uploading&&<span role="status">正在处理附件上传…</span>}
   {c.comment.attachments.map(a=><span className="reply-attachment" key={a.requestId}>{a.name}
     <UI.IconButton variant="quiet" label={`移除附件 ${a.name}`} disabled={!c.editable} onClick={()=>c.editComment(c.conversation.id,c.comment.id,{attachments:c.comment.attachments.filter(file=>file.requestId!==a.requestId)})}><X/></UI.IconButton>
   </span>)}
   {open&&<SubmissionContext admission={admission} location={location} blocked={!c.editable}
     add={reference=>c.editComment(c.conversation.id,c.comment.id,current=>({contextRefs:[...current.contextRefs,{markerId:Math.max(0,...current.contextRefs.map(item=>item.markerId))+1,reference}]}))}/>}
   {c.comment.contextRefs.map(r=><p key={r.markerId}>{r.reference.summary.label} · {r.reference.resourceAddress}
     <UI.IconButton variant="quiet" label={`移除现场 ${r.reference.summary.label}`} disabled={!c.editable}
       onClick={()=>c.editComment(c.conversation.id,c.comment.id,current=>({contextRefs:current.contextRefs.filter(item=>item.markerId!==r.markerId)}))}><X/></UI.IconButton>
   </p>)}
 </>;
 const attempt=c.draft.attempt,receipt=attempt?.result;
 const steps=receipt?.state==='returned'&&receipt.result.ok?receipt.result.value.steps:[];
 const destination=(step:typeof steps[number])=>{
   const rowId=step.id.split('/')[0];
   const review=steps.find(item=>item.kind==='conversation'&&item.effect==='saved'&&item.id===rowId)?.address;
   return serviceHref(location,{area:'feedback',collection:review?'conversations':'annotations',conversationId:review??'',feedbackId:step.address});
 };
 const savedComments=steps.filter(step=>step.kind==='annotation'&&step.effect==='saved');
 const selectedSaved=savedComments.find(step=>step.id===`${c.conversation.id}/${c.comment.id}`)??savedComments.find(step=>step.id.startsWith(c.conversation.id+'/'))??savedComments[0];
 const results=<>
   {c.message&&<p role="alert">{c.message}</p>}
   {c.uploadUnknown&&!c.uploading&&<UI.Button onClick={()=>void c.lookupUploads()}>核对原上传</UI.Button>}
   {attempt&&<>
     <p role="status">{c.state==='pending'?'等待提交回执':submissionMessages[c.state]??'反馈未提交'}</p>
     {receipt?.state==='refused'&&<p role="alert">{receipt.message}</p>}
     {receipt?.state==='returned'&&(receipt.result.ok?<ul>{receipt.result.value.steps.map((step,i)=><li key={i}>
       {step.kind==='annotation'&&step.effect==='saved'?<a href={destination(step)}
         onClick={()=>onOpenChange(false)}>打开已保存评论</a>:<span>{step.address} · {effectLabels[step.effect]}</span>}{step.error&&` · ${step.error.message}`}
     </li>)}</ul>:<p role="alert">{receipt.result.error.message}</p>)}
     <details><summary>原批次输入与逐项回执</summary><UI.CodeReading title="原批次与逐项回执" value={JSON.stringify(attempt,null,2)}/></details>
     {(c.state==='unknown'||c.state==='partial')&&<UI.Button disabled={c.busy} onClick={()=>void c.lookup()}>核对原提交回执</UI.Button>}
   </>}
 </>;
 return <UI.CreateFeedbackDialog open={open} onOpenChange={onOpenChange} mode={<strong>{conversationId?'向原会话追加独立评论':'新建会话'} · {c.count} 条评论</strong>}
   conversations={conversations} members={members} materials={materials} results={results}
   editor={<UI.DraftField label="评论正文" value={c.comment.body} onChange={body=>c.editComment(c.conversation.id,c.comment.id,{body})} disabled={!c.editable}/>}
   footer={<>{!c.allowed&&<span>当前范围没有{conversationId?'创建并追加':'创建'}权限</span>}
     {attempt&&c.allowed&&['complete','refused','rejected'].includes(c.state)&&<UI.Button onClick={c.reset}>开始另一项提交</UI.Button>}
     {c.state==='complete'&&selectedSaved?<UI.Button variant="primary" onClick={()=>{window.location.hash=destination(selectedSaved);onOpenChange(false);}}>查看已保存反馈</UI.Button>
     :<UI.Button variant="primary" pending={c.busy||c.uploading} disabled={!c.canSubmit||!validSubmission(c.draft,location.spaceId)} onClick={()=>void c.submit()}>
       {conversationId?'追加全部评论':'提交全部会话'}
     </UI.Button>}
   </>}/>;
}
function SubmissionContext({admission,location,blocked,add}:{admission:ServiceAdmission;location:ServiceLocation;blocked:boolean;add(reference:FeedbackContextLink['reference']):void}) {
 const [address,setAddress]=useState('');
 const read=useServiceRead(JSON.stringify([admission.generation,location.spaceId]),signal=>admission.client.listContexts({spaceId:location.spaceId},{signal}));
 const reference=read.value?.items.find(r=>r.resourceAddress===address);
 return <div><label>已保存 Context<select aria-label="添加已保存Context" value={address} disabled={blocked} onChange={e=>setAddress(e.target.value)}>
   <option value="">选择材料</option>{read.value?.items.map(r=><option key={r.resourceAddress} value={r.resourceAddress}>{r.summary.label}</option>)}
 </select></label><UI.Button disabled={blocked||!reference} onClick={()=>{if(reference)add(reference);}}>添加引用</UI.Button>{read.error&&<p role="alert">{read.error}</p>}</div>;
}

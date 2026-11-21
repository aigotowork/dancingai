/** @aiPurpose Read the selected original material using the admitted feedback/response owner. */
import {useState,useRef,useEffect} from 'react';
import type {ServiceAdmission} from '../../service-feedback/admission';
import {serviceHref,type ServiceLocation} from '../../service-feedback/navigation';
import {useServiceRead} from '../../service-feedback/use-service-read';
import {contextEvidenceViews,contextViewKey} from '../../service-feedback/contexts/view-memory';
import {feedbackAttachmentInput,feedbackMaterialsView} from '../model/feedback';
import * as UI from '../presentation';
import {ProductContextReader} from './contexts';
import {readSelectedFeedback} from './feedback-controller';

type FeedbackValue=Awaited<ReturnType<ServiceAdmission['client']['readFeedbackSubject']>>;
type AttachmentValue=Awaited<ReturnType<ServiceAdmission['client']['readAttachment']>>;
export type FeedbackAttachmentCache=Map<string,AttachmentValue>;

type ReaderScope={admission:ServiceAdmission;location:ServiceLocation};
/** @aiPurpose Disclose original reply materials on demand. @aiUsage The parent annotation is only a return destination; all reads use the response owner. */
export function ResponseMaterials({admission,location,address}:ReaderScope&{address:string}) {
 const [open,setOpen]=useState(false), attachmentCache=useRef<FeedbackAttachmentCache>(new Map());
 const owner={...location,resource:'',feedbackId:address,returnFeedbackId:location.feedbackId};
 return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>此回复的原材料</summary>
   {open&&<ResponseEvidence admission={admission} location={owner} attachmentCache={attachmentCache.current}/>}
 </details>;
}
function ResponseEvidence({admission,location,attachmentCache}:ReaderScope&{attachmentCache:FeedbackAttachmentCache}) {
 const read=useServiceRead(JSON.stringify([admission.generation,location.spaceId,location.feedbackId]),signal=>readSelectedFeedback(admission.client,{spaceId:location.spaceId,feedbackId:location.feedbackId},signal));
 if(read.error)return <div><p role="alert">{read.error}</p><UI.Button onClick={read.refresh}>重试读取原回复</UI.Button></div>;
 if(!read.value)return <p role="status">正在读取原回复材料…</p>;
 return <ProductEvidence admission={admission} location={location} value={read.value} attachmentCache={attachmentCache}/>;
}
/** @aiPurpose Preview the selected attachment or saved Context immediately. @aiUsage exact prevents an explicit Context deeplink from selecting any substitute. The response owner, when present, is location.feedbackId. */
export function ProductEvidence({admission,location,value,requestedContext,exact=false,attachmentCache}:ReaderScope&{value:FeedbackValue;requestedContext?:string;exact?:boolean;attachmentCache?:FeedbackAttachmentCache}) {
 const materials=value.record.state==='valid'?feedbackMaterialsView(value.record.record):undefined;
 const refs=materials?.contexts??[], attachments=value.attachments.items;
 const viewKey=contextViewKey(admission,location.spaceId,'evidence',location.feedbackId);
 const remembered=contextEvidenceViews.use(viewKey,()=>({selected:'',view:'attachments'}));
 type Selection={kind:'context'|'attachment';id:string};
 const [explicit,setExplicit]=useState<Selection|undefined>(requestedContext?{kind:'context',id:requestedContext}:undefined);
 const material=explicit??{kind:remembered.view==='context'?'context':'attachment',id:remembered.selected};
 useEffect(()=>{
   if(requestedContext)contextEvidenceViews.set(viewKey,{selected:requestedContext,view:'context'});
 },[viewKey,requestedContext]);
 function setMaterial(next:Selection){
   if(requestedContext)setExplicit(next);
   contextEvidenceViews.set(viewKey,{selected:next.id,view:next.kind==='context'?'context':'attachments'});
 }
 const cache=useRef<FeedbackAttachmentCache>(new Map());
 const reference=refs.find(r=>r.reference.resourceAddress===material?.id)?.reference??(!exact||!requestedContext?refs[0]?.reference:undefined);
 const index=attachments.findIndex((item,i)=>attachmentKey(item,i)===material.id);
 const selectedAttachment=attachments[Math.max(0,index)];
 const kind=material?.kind==='context'&&reference?'context':material?.kind==='attachment'&&selectedAttachment?'attachment':selectedAttachment?'attachment':'context';
 if(exact&&requestedContext&&!refs.some(r=>r.reference.resourceAddress===requestedContext))return <p role="alert">找不到原 Context 引用：{requestedContext}</p>;

 return <>
  {materials?.targetInvalid&&<p role="alert">原目标声明无效</p>}
  {materials?.invalidReferences.map((r,i)=><p key={i} role="alert">原引用 {r.position}：{r.message}</p>)}
  <div className="detail-tabs">
    {!!refs.length&&<button className={kind==='context'?'active':''} aria-pressed={kind==='context'} onClick={()=>setMaterial({kind:'context',id:reference?.resourceAddress??refs[0].reference.resourceAddress})}>检查现场 · {refs.length}</button>}
    {!!attachments.length&&<button className={kind==='attachment'?'active':''} aria-pressed={kind==='attachment'} onClick={()=>setMaterial({kind:'attachment',id:attachmentKey(selectedAttachment,Math.max(0,index))})}>附件 · {attachments.length}</button>}
  </div>
  {!value.attachments.complete&&<p role="status">{value.attachments.message??'附件目录未完整读取'}</p>}
  {kind==='context'&&reference?<><label className="form-field">关联 Context<select aria-label="关联Context" value={reference.resourceAddress} onChange={e=>setMaterial({kind:'context',id:e.target.value})}>
    {refs.map((r,i)=><option key={i} value={r.reference.resourceAddress}>{r.reference.summary.label}</option>)}
  </select></label>
  {!exact&&<UI.Button onClick={()=>{window.location.hash=serviceHref(location,{area:'contexts',resource:reference.resourceAddress,returnFeedbackId:location.returnFeedbackId||location.feedbackId});}}>在材料页打开</UI.Button>}
  <ProductContextReader key={reference.resourceAddress} admission={admission} location={location} address={reference.resourceAddress} title={reference.summary.label} available={reference.summary.lanes}/>
  </>:kind==='attachment'&&selectedAttachment?<>{attachments.length>1&&<label className="form-field">附件<select aria-label="选择附件" value={attachmentKey(selectedAttachment,Math.max(0,index))}
    onChange={e=>setMaterial({kind:'attachment',id:e.target.value})}>{attachments.map((item,i)=><option key={attachmentKey(item,i)} value={attachmentKey(item,i)}>{item.name??item.ref}</option>)}</select></label>}
    <ProductAttachment key={attachmentKey(selectedAttachment,Math.max(0,index))} admission={admission} location={location} item={selectedAttachment} cache={attachmentCache??cache.current}/>
  </>:value.attachments.complete&&<UI.FeedbackEmptyState title="暂无关联材料"/>}
 </>;
}
function attachmentKey(item:FeedbackValue['attachments']['items'][number],position:number){return JSON.stringify([item.resourceId??item.ref,position]);}
function ProductAttachment({admission,location,item,cache}:ReaderScope&{cache:FeedbackAttachmentCache;item:FeedbackValue['attachments']['items'][number]}){
 const input=feedbackAttachmentInput(location.spaceId,location.feedbackId,item);
 const key=JSON.stringify([admission.generation,input]);
 const {value,error,refresh}=useServiceRead(key,async signal=>{
   if(!input||!admission.isCurrent())return;
   const retained=cache.get(key);
   if(retained)return retained;
   const result=await admission.client.readAttachment(input,{signal});
   if(!signal.aborted&&admission.isCurrent())cache.set(key,result);
   return result;
 });
 const src=value?`data:${value.mediaType};base64,${value.bytesBase64}`:'';
 const text=value&&(value.mediaType.startsWith('text/')||value.mediaType==='application/json')?attachmentText(value.bytesBase64):undefined;
 return <section className="evidence-section"><h3>{item.name??item.ref}</h3>
  {item.error&&<p role="alert">{item.error}</p>}
  {value?<><p>{value.mediaType} · {atob(value.bytesBase64).length} bytes</p>
    {value.mediaType.startsWith('image/')?<UI.ContextMedia src={src} alt={value.name} downloadName={value.name}/>
      :text!==undefined?<UI.CodeReading title="附件文本" value={text} actions={null}/>:<p>下载读取原二进制材料。</p>}
    <a href={src} download={value.name}>下载原材料</a>
  </>:error?<><p role="alert">{error}</p><UI.Button onClick={refresh}>重新加载附件</UI.Button></>
    :input?<p role="status">正在加载附件…</p>:<p>附件地址不可用</p>}
 </section>;
}
function attachmentText(base64:string){
 try{return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Uint8Array.from(atob(base64),c=>c.charCodeAt(0)));}
 catch{return undefined;}
}

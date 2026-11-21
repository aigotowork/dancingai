/** @aiPurpose Preview explicit current content and require one confirmed immutable fixed submission. */
import {createCompactId} from '@dancingai/ui/dom';
import {useState,useRef} from 'react';
import {Button,Field,Input,Notice} from '@dancingai/ui';
import type {CurrentFeedbackSharePreview} from '@dancingai/feedback/sharing';
import type {FeedbackSharingWorkspaceProps} from './contracts.js';
import {useSharingJournal,saved,noEffect} from './journal.js';
import {ContentView} from './ContentView.js';
import {AttemptResult} from './AttemptResult.js';
/** @aiPurpose Show exact preview and retained submit results for a review or direct batch. @aiUsage The host supplies a stable draftKey; preview versions, destination and input remain attached to the original attempt. */
export function ShareComposer(props:FeedbackSharingWorkspaceProps & {journalKey:string}) {
  const location=props.location;if(location.kind!=='compose')throw new Error('compose location required');
  const selection=location.selection;
  const journal=useSharingJournal(props.journalKey,{title:location.title??'本次反馈交接',content:'',author:'',members:[]});
  const [preview,setPreview]=useState<CurrentFeedbackSharePreview>(),[loading,setLoading]=useState(false),[error,setError]=useState(''),[confirmed,setConfirmed]=useState(false);const generation=useRef(0);
  const {value,busy}=journal,shown=value.attempt?.preview??preview,frozen=!!value.attempt||busy||loading||!!journal.error;
  async function observe(refreshReplies=false){
    if(frozen||!journal.alive.current)return;
    const owners=refreshReplies?[...new Set(preview?.content.discussions.map(d=>d.owner)??[])]:[];
    const id=++generation.current;setLoading(true);setPreview(undefined);setConfirmed(false);setError('');
    try{
      for(const address of owners){
        const replies=await props.client.responses({address,refresh:'force'});
        if(!journal.alive.current||id!==generation.current)return;
        if('error' in replies)throw new Error(replies.error.message);
      }
      const result=await props.client.previewShare(selection);
      if(!journal.alive.current||id!==generation.current)return;
      if(result.ok)setPreview(result.value);else setError(result.error.message);
    }catch(cause){if(journal.alive.current&&id===generation.current)setError(String(cause));}
    finally{if(journal.alive.current&&id===generation.current)setLoading(false);}
  }
  async function submit(){if(frozen||!preview||!confirmed||!value.draft.title.trim()||!props.client.binding.writable||!props.root.writable)return;let destination:string;try{destination=value.destination??props.allocateAddress('share');}catch(cause){setError(String(cause));return;}if(!journal.retain({...value,destination}))return;const input={requestId:createCompactId(),selection:structuredClone(selection),destination,title:value.draft.title,...(value.draft.author.trim()?{author:value.draft.author}:{}),expectedVersion:preview.version};await journal.dispatch({kind:'share',scope:props.client.binding,input,preview},()=>props.client.submitShare(input),()=>props.onChanged?.());}
  const result=value.attempt?.result,fixed=result?.state==='returned'&&result.result.ok&&'share' in result.result.value?result.result.value:undefined;
  return <section aria-label="固定提交预览"><header className="sharing-heading"><div><p>{location.selection.kind==='review'?'提交这一轮评审':'直接交接所选反馈，无需登记评审'}</p><h2>准备固定材料</h2></div></header><div className="sharing-fields"><Field label="本次交接名称">{c=><Input {...c} value={value.draft.title} disabled={frozen} onChange={e=>{journal.edit({...value.draft,title:e.target.value});setConfirmed(false);}}/>}</Field><Field label="提交人（可选）">{c=><Input {...c} value={value.draft.author} disabled={frozen} onChange={e=>journal.edit({...value.draft,author:e.target.value})}/>}</Field></div>
    {(error||journal.error)&&<Notice title="暂时不能提交" tone="warning" role="alert">{error||journal.error}</Notice>}
    {!value.attempt&&<Button disabled={frozen} onClick={()=>void observe()}>{loading?'正在读取预览…':preview?'重新预览当前内容':'读取提交预览'}</Button>}
    {!value.attempt&&preview&&<Button disabled={frozen} onClick={()=>void observe(true)}>刷新回复并重新预览</Button>}
    {shown&&<ContentView content={shown.content} onOpenFeedback={props.onOpenFeedback}/>}
    {!value.attempt&&<div className="sharing-confirm"><label><input type="checkbox" checked={confirmed} disabled={!preview||frozen} onChange={e=>setConfirmed(e.target.checked)}/>我已核对所选正文、回复、材料及缺口，提交为本次固定内容</label><p>原反馈继续变化；本次清单与已复制材料保持独立。预览后来源变化会拒绝提交并要求重新预览。</p><Button variant="primary" disabled={!preview||!confirmed||frozen||!value.draft.title.trim()||!props.client.binding.writable||!props.root.writable} onClick={()=>void submit()}>确认提交一次</Button></div>}
    <AttemptResult attempt={value.attempt} busy={busy}/>{fixed&&<Button variant="primary" onClick={()=>props.onNavigate({kind:'fixed',address:fixed.address,digest:fixed.digest})}>阅读本次固定内容</Button>}
    {fixed&&<Button onClick={()=>{if(journal.beginNext()){setPreview(undefined);setConfirmed(false);setError('');}}}>准备下一次交接</Button>}
    {noEffect(result)&&<Button onClick={()=>{if(journal.clearKnown()){setPreview(undefined);setConfirmed(false);setError('');}}}>重新核对并预览</Button>}
    {value.attempt&&!saved(result)&&!noEffect(result)&&'destination' in value.attempt.input&&<Button onClick={()=>props.onNavigate({kind:'fixed',address:(value.attempt!.input as {destination:string}).destination})}>只读核对原目的</Button>}
    <details><summary>保存范围与固定目的</summary><p>{props.root.label} / {props.client.binding.directory}</p><code>{value.destination??'在明确提交时由宿主分配'}</code></details>
  </section>;
}

/** Read-only original request recovery, shared with new prototype presentation. */
import {useRef,useState} from 'react';
import type {ServiceAdmission} from '../../service-feedback/admission';
import {serviceLocation, type ServiceLocation} from '../../service-feedback/navigation';
import {feedbackEditors} from './feedback-controller';
import {handlingDrafts} from './handling-controller';
import {feedbackSubmissions as feedbackCreates,submissionState} from '../../service-feedback/conversations/drafts';
import {recoverMutation,recoverHandling,recoverSubmission} from '../../service-feedback/recovery/results';
export function useRecoveryController({admission,location}:{admission:ServiceAdmission;location:ServiceLocation}){
  const [selected,setSelected]=useState(''),[pane,setPane]=useState<'list'|'detail'>('list'),heading=useRef<HTMLHeadingElement>(null),directory=useRef<HTMLDivElement>(null);
  const [,update]=useState(0),[busy,setBusy]=useState(''),[message,setMessage]=useState('');
  const matches=(key:string)=>{try{return JSON.parse(key)[0]===admission.namespace;}catch{return false;}};
  const replies=feedbackEditors.entries().filter(([key])=>matches(key)).flatMap(([key,draft])=>draft.attempts.map(attempt=>({key,draft,attempt})));
  const handling=handlingDrafts.entries().filter(([key,draft])=>matches(key)&&draft.attempt);
  async function lookup(id:string,apply:(result:unknown)=>void,spaceId:string){if(busy||!admission.isCurrent())return;setBusy(id);setMessage('');try{const value=await admission.client.lookupRequest({spaceId,requestId:id});if(value.state==='found')apply(value.result);else setMessage(value.state==='not-found'?'未找到原回执；原输入保持冻结，不允许重发。':value.message);}catch(error){setMessage(String(error));}finally{setBusy('');update(v=>v+1);}}
  const creations=feedbackCreates.entries().filter(([key,d])=>matches(key)&&d.attempt).map(([key,draft])=>{
    const a=draft.attempt!,result=a.result,steps=result?.state==='returned'&&result.result.ok?result.result.value.steps:[];
    const conversation=steps.find(step=>step.kind==='conversation'&&step.effect==='saved'),annotation=steps.find(step=>step.kind==='annotation'&&step.effect==='saved');
    return {id:a.input.requestId,title:'会话批量提交原请求',state:submissionState(result),conversationId:conversation?.address??'',feedbackId:conversation?'':annotation?.address??'',spaceId:a.input.spaceId,input:a.input,result,disabled:!result,apply:(result:unknown)=>{
      const recovered=recoverSubmission(a.input,result,admission.client.discovery.server.id);
      if(!recovered)throw Error('原批量回执与服务、范围或完整输入不匹配。');
      feedbackCreates.set(key,{...feedbackCreates.get(key),attempt:{input:a.input,result:recovered}});
    }};
  });
  const entries=[...creations,...replies.map(({key,draft,attempt})=>({id:attempt.request.requestId,title:attempt.kind==='reply'?'回复原请求':'普通状态原请求',state:attempt.state,feedbackId:attempt.request.feedbackId,spaceId:attempt.request.spaceId,input:attempt.request,result:attempt.result??{state:attempt.state,message:attempt.message},disabled:attempt.state==='pending',apply:(result:unknown)=>{const recovered=recoverMutation(attempt,result,admission.client.discovery.server.id);if(!recovered)throw Error('原回执与操作、范围或输入不匹配。');attempt.result=recovered;attempt.state=recovered.state;attempt.message=recovered.state==='refused'?recovered.message:undefined;const latest=feedbackEditors.get(key); const clear=attempt.kind==='reply'&&attempt.state==='saved'&&latest.attempts.at(-1)===attempt&&latest.body===attempt.request.body;feedbackEditors.set(key,clear?{...latest,body:'',attachments:undefined}:{...latest});}})),...handling.map(([key,draft])=>{const a=draft.attempt!,scope=JSON.parse(key) as string[];return {id:a.input.requestId,title:'原处理操作',state:a.result?.state??'pending',feedbackId:scope[2]!,spaceId:a.input.spaceId,input:a.input,result:a.result,disabled:!a.result,apply:(result:unknown)=>{const recovered=recoverHandling(a.input,result,admission.client.discovery.server.id);if(!recovered)throw Error('原处理回执与依据或身份不匹配。');a.result=recovered;handlingDrafts.set(key,{...draft,attempt:a});}};})];
  const item=entries.find(e=>e.id===selected)??entries[0];
  function choose(id:string){setSelected(id);setPane('detail');requestAnimationFrame(()=>heading.current?.focus());}
  function back(){setPane('list');requestAnimationFrame(()=>directory.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus());}
  return {selected,setSelected,pane,setPane,heading,directory,busy,message,entries,item,lookup,choose,back};
}

/** Match the saved request, not the conversation currently open or an unrelated creation origin. */
export function recoveryFeedbackDestination(
  item: {spaceId:string; feedbackId?:string; conversationId?:string},
  original: ServiceLocation | undefined,
): ServiceLocation {
  const saved = original?.spaceId === item.spaceId ? original : undefined;
  const feedbackId = item.feedbackId ?? '';
  // Batch results own their destination; reply/status/handling retain the originally selected conversation.
  const conversationId = 'conversationId' in item ? item.conversationId ?? ''
    : feedbackId && saved?.feedbackId === feedbackId ? saved.conversationId : '';
  const base = saved ?? serviceLocation('');
  return {...base, area:'feedback', spaceId:item.spaceId, feedbackId, conversationId,
    collection: conversationId ? 'conversations' : feedbackId ? 'annotations' : base.collection};
}

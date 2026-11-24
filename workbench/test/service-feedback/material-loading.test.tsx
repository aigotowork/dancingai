/** @aiPurpose Protect automatic, scoped material loading and cancellation on reader replacement. */
import React,{act} from 'react';
import {ServiceConnectionError} from '@dancingai/api/feedback';
import {newAttachment} from '../../src/service-feedback/conversations/attachment-drafts';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {ProductEvidence,ProductFeedback as FeedbackPage} from '../../src/product/application/feedback';
import type {ServiceAdmission} from '../../src/service-feedback/admission';
import {serviceLocation} from '../../src/service-feedback/navigation';
import {useServiceRead} from '../../src/service-feedback/use-service-read';
import {NotificationProvider,useNotify} from '../../src/product/presentation/notifications';
import {feedbackEditors} from '../../src/product/application/feedback-controller';

function ProductFeedback(props:Parameters<typeof FeedbackPage>[0]){return <NotificationProvider><FeedbackPage {...props}/></NotificationProvider>}
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
// jsdom has no layout observer or native dialog lifecycle; actual geometry is checked in Chromium.
globalThis.ResizeObserver=class {observe(){} unobserve(){} disconnect(){}};
HTMLDialogElement.prototype.close=function(){this.removeAttribute('open')};
HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')};
let root:Root|undefined,host:HTMLDivElement;
afterEach(async()=>{await act(async()=>root?.unmount());host?.remove();root=undefined;});
function mount(){host=document.createElement('div');document.body.append(host);root=createRoot(host);return root;}
const location={...serviceLocation('#/feedback?space=space-a&collection=annotations'),feedbackId:'annotation-a'};
const attachment={ref:'image',resourceId:'resource-a',name:'saved.png',mediaType:'image/png'};
function admission(readAttachment:ReturnType<typeof vi.fn>){return {generation:1,namespace:'original-authority',isCurrent:()=>true,client:{readAttachment}} as unknown as ServiceAdmission;}
function evidence(items:typeof attachment[]){return {record:{state:'unavailable'},attachments:{items,complete:true}} as unknown as Parameters<typeof ProductEvidence>[0]['value'];}

function withContexts(items:typeof attachment[],addresses=['contexts/.icomments/resources/context-a.yaml','contexts/.icomments/resources/context-b.yaml']){
  return {...evidence(items),record:{state:'valid',record:{address:'annotation-a',metadata:{schema:'feedback-annotation',feedbackService:{contextRefs:addresses.map((resourceAddress,i)=>({markerId:i+1,reference:{resourceAddress,summary:{kind:'component',basis:'runtime',page:{url:'http://example.com',title:'Page'},capturedAt:'2026-11-17T00:00:00Z',label:`Scene ${i+1}`,lanes:['summary']}}}))}},content:'Feedback'}}} as Parameters<typeof ProductEvidence>[0]['value'];
 }

describe('feedback materials',()=>{
 it('opens the populated attachment category and automatically displays its image',async()=>{
  const read=vi.fn().mockResolvedValue({name:'saved.png',mediaType:'image/png',bytesBase64:'aGVsbG8='});const owner=admission(read);
  await act(async()=>mount().render(<ProductEvidence admission={owner} location={location} value={evidence([attachment])}/>));
  expect(read).toHaveBeenCalledOnce();expect(read.mock.calls[0][0]).toEqual({spaceId:'space-a',feedbackId:'annotation-a',resourceId:'resource-a'});
  expect(host.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,aGVsbG8=');expect(host.textContent).not.toContain('Context · 0');expect(host.textContent).not.toContain('读取原材料');
 });
 it('aborts an unfinished attachment when the panel closes',async()=>{
  const read=vi.fn(()=>new Promise(()=>{}));await act(async()=>mount().render(<ProductEvidence admission={admission(read)} location={location} value={evidence([attachment])}/>));
  const signal=read.mock.calls[0][1].signal as AbortSignal;expect(signal.aborted).toBe(false);await act(async()=>root!.unmount());root=undefined;expect(signal.aborted).toBe(true);
 });
 it('keeps failure recoverable with explicit retry',async()=>{
  const read=vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({name:'saved.png',mediaType:'image/png',bytesBase64:'aA=='});
  await act(async()=>mount().render(<ProductEvidence admission={admission(read)} location={location} value={evidence([attachment])}/>));
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('offline');
  await act(async()=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent==='重新加载附件')!.click());expect(read).toHaveBeenCalledTimes(2);expect(host.querySelector('img')).not.toBeNull();
 });
 it('does not fetch anything for an empty material set',async()=>{
  const read=vi.fn();await act(async()=>mount().render(<ProductEvidence admission={admission(read)} location={location} value={evidence([])}/>));expect(read).not.toHaveBeenCalled();expect(host.textContent).toContain('暂无关联材料');
 });

 it('opens an explicitly requested scene even when attachments are present, then reuses loaded attachments across tabs',async()=>{
  const read=vi.fn().mockResolvedValue({name:'saved.png',mediaType:'image/png',bytesBase64:'aA=='}),readContext=vi.fn().mockResolvedValue({state:'unavailable'}),owner=admission(read);
  Object.assign(owner.client,{readContext});
  await act(async()=>mount().render(<ProductEvidence admission={owner} location={location} value={withContexts([attachment])} requestedContext="contexts/.icomments/resources/context-b.yaml"/>));
  expect(read).not.toHaveBeenCalled();expect(readContext.mock.calls[0][0].resourceAddress).toContain('context-b.yaml');
  const tab=(name:string)=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent?.startsWith(name))!;
  await act(async()=>tab('附件').click());expect(read).toHaveBeenCalledOnce();
  await act(async()=>tab('检查现场').click());await act(async()=>tab('附件').click());
  expect(read).toHaveBeenCalledOnce();expect(host.querySelector('img')).not.toBeNull();
 });
 it('falls back to populated attachments after the selected scene is removed by refresh',async()=>{
  const read=vi.fn().mockResolvedValue({name:'saved.png',mediaType:'image/png',bytesBase64:'aA=='}),owner=admission(read);Object.assign(owner.client,{readContext:vi.fn().mockResolvedValue({state:'unavailable'})});
  await act(async()=>mount().render(<ProductEvidence admission={owner} location={location} value={withContexts([attachment])} requestedContext="contexts/.icomments/resources/context-b.yaml"/>));
  await act(async()=>root!.render(<ProductEvidence admission={owner} location={location} value={withContexts([attachment],[])}/>));
  expect(host.querySelector('img')).not.toBeNull();expect(host.textContent).not.toContain('检查现场 ·');
 });
 it('loads only queue summaries on landing, without reading feedback, conversations, contexts or attachments',async()=>{
  const read=vi.fn(),owner=admission(read),readFeedbackSubject=vi.fn(),readConversationMembers=vi.fn(),listContexts=vi.fn();
  Object.assign(owner.client,{discovery:{server:{id:'test-server'},actor:{id:'tester'},spaces:[{id:'space-a',capabilities:{create:false,reply:false,setStatus:false}}]},listFeedback:vi.fn().mockResolvedValue({items:[],complete:true}),readFeedbackSubject,readConversationMembers,listContexts});
  await act(async()=>mount().render(<ProductFeedback admission={owner} location={{...location,feedbackId:''}}/>));
  expect(owner.client.listFeedback).toHaveBeenCalledOnce();expect(readFeedbackSubject).not.toHaveBeenCalled();expect(readConversationMembers).not.toHaveBeenCalled();expect(listContexts).not.toHaveBeenCalled();expect(read).not.toHaveBeenCalled();
 });
 it('shows the selected body and materials while replies load independently',async()=>{
  const readAttachment=vi.fn().mockResolvedValue({name:'saved.png',mediaType:'image/png',bytesBase64:'aA=='}),owner=admission(readAttachment);
  let failReplies!:(reason:Error)=>void;
  const readFeedbackDiscussion=vi.fn().mockImplementationOnce(()=>new Promise((_resolve,reject)=>{failReplies=reject;}))
    .mockResolvedValue({feedbackId:location.feedbackId,responses:{items:[],coverage:{complete:true},relations:{validity:'valid'}}});
  const readFeedbackSubject=vi.fn().mockResolvedValue({...withContexts([attachment],[]),feedbackId:location.feedbackId});
  const readFeedback=vi.fn();
  Object.assign(owner.client,{discovery:{server:{id:'test-server'},actor:{id:'tester'},spaces:[{id:'space-a',capabilities:{create:false,reply:false,setStatus:false}}]},
    listFeedback:vi.fn().mockResolvedValue({items:[],complete:true}),readFeedbackSubject,readFeedbackDiscussion,readFeedback});
  await act(async()=>mount().render(<ProductFeedback admission={owner} location={location}/>));
  expect(host.querySelector('[data-ui-block="feedback-subject"] h2')?.textContent).toBe('Feedback');
  expect(host.textContent).toContain('正在读取回复');
  await act(async()=>host.querySelector<HTMLButtonElement>('[aria-label="现场与关联"]')!.click());
  expect(readAttachment).toHaveBeenCalledOnce();
  await act(async()=>failReplies(Error('offline')));
  expect(host.textContent).toContain('回复读取失败：offline');
  await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent==='重试读取回复')!.click());
  expect(readFeedbackDiscussion).toHaveBeenCalledTimes(2);
  expect(readFeedbackSubject).toHaveBeenCalledOnce();
  expect(readFeedback).not.toHaveBeenCalled();
 });
 it.each(['feedback-subject','conversation-members'])('shows an explicit 404 in %s without a full read',async(lane)=>{
  const owner=feedbackOwner(), error=new ServiceConnectionError(404,'not-found');
  const readFeedback=vi.fn(), readConversation=vi.fn(), readFeedbackSubject=vi.fn().mockRejectedValue(error),
    readConversationMembers=vi.fn().mockRejectedValue(error);
  Object.assign(owner.client,{readFeedback,readConversation,readFeedbackSubject,readConversationMembers});
  const selected=lane==='feedback-subject' ? location : {...location,collection:'conversations' as const,conversationId:'review-a'};
  await act(async()=>mount().render(<ProductFeedback admission={owner} location={selected}/>));
  expect(host.textContent).toContain('404');
  expect(lane==='feedback-subject'?readFeedbackSubject:readConversationMembers).toHaveBeenCalledOnce();
  expect(readFeedback).not.toHaveBeenCalled();
  expect(readConversation).not.toHaveBeenCalled();
  expect(owner.client.readFeedbackDiscussion).not.toHaveBeenCalled();
 });
 it('selects a conversation member by its real address and keeps the reader when that same member is explicitly selected',async()=>{
  const owner=admission(vi.fn()),readFeedbackSubject=vi.fn().mockResolvedValue({...withContexts([]),feedbackId:'annotation-a'}),member={address:'annotation-a',metadata:{schema:'feedback-annotation'},content:'Member feedback'};
  Object.assign(owner.client,{discovery:{server:{id:'test-server'},actor:{id:'tester'},spaces:[{id:'space-a',capabilities:{create:false,reply:false,setStatus:false}}]},listConversations:vi.fn().mockResolvedValue({items:[]}),readFeedbackDiscussion:vi.fn(async ({feedbackId})=>({feedbackId,...discussions})),readFeedbackSubject,readConversationMembers:vi.fn().mockResolvedValue({ok:true,value:{review:{address:'conversation-a',metadata:{schema:'feedback-review'},content:''},members:{items:[{position:0,ref:'annotation-a',read:{state:'valid',record:member}}],coverage:{complete:true},relations:{validity:'valid'}},progress:{open:1,addressed:0,resolved:0}}})});
  const conversationLocation={...location,collection:'conversations' as const,conversationId:'conversation-a',feedbackId:''};
  await act(async()=>mount().render(<ProductFeedback admission={owner} location={conversationLocation}/>));
  expect(readFeedbackSubject).toHaveBeenCalledOnce();expect(readFeedbackSubject.mock.calls[0][0].feedbackId).toBe('annotation-a');expect(host.querySelector('[aria-label="会话内评论"]')).toBeNull();
  const subject=host.querySelector('[data-ui-block="feedback-subject"]')!;
  expect(subject.querySelector('.conversation-context strong')).toBeNull();
  expect(subject.querySelector('.conversation-context')?.textContent).toContain('待处理 1');
  expect(subject.querySelector('.subject-kicker')).toBeNull();
  expect(subject.textContent).not.toContain('annotation-a');
  await act(async()=>root!.render(<ProductFeedback admission={owner} location={{...conversationLocation,feedbackId:'annotation-a'}}/>));
  expect(readFeedbackSubject).toHaveBeenCalledOnce();
 });

 it('copies an exact feedback deep link and Agent context, changes status directly, and replies with only an attachment',async()=>{
  const owner=admission(vi.fn()),writeText=vi.fn().mockResolvedValue(undefined),setStatus=vi.fn().mockResolvedValue({state:'saved'}),reply=vi.fn().mockResolvedValue({state:'saved'});
  const uploadAttachment=vi.fn(async({requestId,name,mediaType,bytes})=>({state:'saved',serverId:'test-server',spaceId:'space-a',requestId,
    attachment:{resourceId:'uploaded/reply-only',name,mediaType,byteLength:bytes.byteLength}}));
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText}});
  Object.assign(owner,{endpoint:'https://example.com/dancingai/'});
  const source={...withContexts([attachment]),feedbackId:'annotation-actions'};
  const readFeedbackSubject=vi.fn().mockResolvedValue(source);
  Object.assign(owner.client,{discovery:{server:{id:'test-server'},actor:{id:'tester'},spaces:[{id:'space-a',capabilities:{create:false,reply:true,setStatus:true,attachmentUpload:true}}]},listFeedback:vi.fn().mockResolvedValue({items:[]}),readFeedbackDiscussion:vi.fn(async ({feedbackId})=>({feedbackId,...discussions})),readFeedbackSubject,setStatus,reply,uploadAttachment});
  const target={...location,feedbackId:'annotation-actions'};
  await act(async()=>mount().render(<ProductFeedback admission={owner} location={target}/>));
  expect(host.textContent).not.toContain('复制、下载与原文');expect(host.textContent).not.toContain('回复自身材料');expect(host.textContent).not.toContain('更多操作');expect(host.querySelector('.evidence-rail')).toBeNull();
  const button=(label:string)=>host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  await act(async()=>button('复制反馈链接').click());expect(document.querySelector('.feedback-toast')?.textContent).toContain('已复制反馈链接');expect(host.querySelector('.subject-actions [role="status"]')).toBeNull();const link=new URL(writeText.mock.calls[0][0]);expect(new URLSearchParams(link.hash.split('?')[1]).get('feedback')).toBe('annotation-actions');
  await act(async()=>button('复制反馈上下文').click());const context=writeText.mock.calls[1][0];expect(context).toContain('我正在反馈一个页面问题');expect(context).toContain('Feedback');expect(context).toContain('resourceId=resource-a');expect(context).toContain('context-b.yaml');expect(context).not.toContain('bytesBase64');
  const status=host.querySelector<HTMLSelectElement>('[aria-label="反馈状态"]')!;
  await act(async()=>{status.value='addressed';status.dispatchEvent(new Event('change',{bubbles:true}));});
  expect(setStatus).toHaveBeenCalledOnce();expect(setStatus.mock.calls[0][0]).toMatchObject({spaceId:'space-a',feedbackId:'annotation-actions',status:'addressed'});
  const input=host.querySelector<HTMLInputElement>('[aria-label="回复附件"]')!;expect(input.hidden).toBe(true);expect(button('添加附件')).not.toBeNull();
  await act(async()=>{const key=JSON.stringify([owner.namespace,'space-a','annotation-actions']);const current=feedbackEditors.get(key);feedbackEditors.set(key,{...current,body:'',attachments:[newAttachment({name:'only.txt',mediaType:'text/plain',bytes:Uint8Array.of(104)})]});});
  expect(uploadAttachment).not.toHaveBeenCalled();
  expect(button('发送回复').disabled).toBe(false);await act(async()=>button('发送回复').click());
  expect(uploadAttachment.mock.calls[0][0].bytes).toEqual(Uint8Array.of(104));
  expect(reply.mock.calls[0][0]).toMatchObject({body:'',attachmentRefs:[{resourceId:'uploaded/reply-only'}]});
  expect(reply.mock.calls[0][0]).not.toHaveProperty('attachments');
 });

 it('auto-dismisses successful toasts while preserving errors and their recovery action',async()=>{
  vi.useFakeTimers();const retry=vi.fn();
  function Trigger(){const notify=useNotify();return <button onClick={()=>{notify('Copied');notify('Failed',{tone:'error',action:{label:'Retry',run:retry}})}}>Trigger</button>}
  try{
   await act(async()=>mount().render(<NotificationProvider><Trigger/></NotificationProvider>));await act(async()=>host.querySelector('button')!.click());
   expect(document.querySelectorAll('.feedback-toast')).toHaveLength(2);
   await act(async()=>vi.advanceTimersByTime(4100));expect(document.querySelectorAll('.feedback-toast')).toHaveLength(1);
   expect(document.querySelector('.feedback-toast')?.getAttribute('role')).toBe('alert');
   await act(async()=>Array.from(document.querySelectorAll<HTMLButtonElement>('.feedback-toast button')).find(b=>b.textContent==='Retry')!.click());expect(retry).toHaveBeenCalledOnce();expect(document.querySelectorAll('.feedback-toast')).toHaveLength(0);
  }finally{vi.useRealTimers();}
 });
 it('cancels a replaced feedback read and ignores its late result',async()=>{
  let finish!:(v:string)=>void;const readA=vi.fn(()=>new Promise<string>(r=>{finish=r}));const readB=vi.fn(async()=>'second');
  function Reader({id}:{id:string}){const result=useServiceRead(id,id==='a'?readA:readB);return <span>{result.value}</span>}
  await act(async()=>mount().render(<Reader id="a"/>));await vi.waitFor(()=>expect(readA).toHaveBeenCalledOnce());const signal=readA.mock.calls[0][0] as AbortSignal;
  await act(async()=>root!.render(<Reader id="b"/>));await act(async()=>{finish('stale first');});expect(signal.aborted).toBe(true);expect(host.textContent).toBe('second');
 });
});

const discussions={responses:{items:[],coverage:{complete:true},relations:{validity:'valid'}}};
function feedbackOwner(capabilities:Partial<{create:boolean;reply:boolean;setStatus:boolean;handling:boolean;attachmentUpload:boolean}>={}) {
 const owner=admission(vi.fn());
 Object.assign(owner.client,{
  discovery:{server:{id:'test-server'},actor:{id:'tester'},spaces:[{id:'space-a',capabilities:{create:false,reply:false,setStatus:false,handling:false,...capabilities}}]},
  listFeedback:vi.fn().mockResolvedValue({items:[],complete:true}),
  listConversations:vi.fn().mockResolvedValue({items:[],coverage:{complete:true},relations:{validity:'valid'}}),
  listContexts:vi.fn().mockResolvedValue({items:[],complete:true}),
  readFeedbackDiscussion:vi.fn(async ({feedbackId})=>({feedbackId,...discussions})),
 });
 return owner;
}
const byText=(text:string)=>Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(button=>button.textContent===text)!;
const byLabel=(label:string)=>host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
function originalSubject(address:string,attachments:typeof attachment[]=[]) {
 return {...withContexts(attachments),feedbackId:address};
}

describe('admitted feedback workbench',()=>{
 it('opens the exact linked material, closes back to the original control, and keeps the same reply draft',async()=>{
  const owner=feedbackOwner({reply:true}),address='annotation-deep-link',resource='contexts/.icomments/resources/context-b.yaml';
  const readFeedbackSubject=vi.fn().mockResolvedValue(originalSubject(address,[attachment])),readContext=vi.fn().mockResolvedValue({state:'unavailable',resourceAddress:resource,lane:'summary',message:'not visible'});
  Object.assign(owner.client,{readFeedbackSubject,readContext});
  const target={...location,feedbackId:address};
  await act(async()=>mount().render(<ProductFeedback admission={owner} location={target}/>));
  const draftKey=JSON.stringify([owner.namespace,'space-a',address]);
  await act(async()=>feedbackEditors.set(draftKey,{...feedbackEditors.get(draftKey),body:'Keep my original draft'}));
  const opener=byLabel('现场与关联');await act(async()=>opener.focus());
  await act(async()=>root!.render(<ProductFeedback admission={owner} location={{...target,resource}} contextFallback={<p>Compatibility reader</p>}/>));
  expect(readFeedbackSubject).toHaveBeenCalledOnce();
  expect(readContext).toHaveBeenCalledOnce();
  expect(readContext.mock.calls[0][0]).toMatchObject({spaceId:'space-a',resourceAddress:resource});
  expect(owner.client.readAttachment).not.toHaveBeenCalled();
  expect(host.textContent).not.toContain('Compatibility reader');
  await act(async()=>byLabel('关闭证据检查器').click());
  expect(host.querySelector('.evidence-rail')).toBeNull();
  expect(document.activeElement).toBe(opener);
  expect(host.querySelector('textarea')?.value).toBe('Keep my original draft');

  await act(async()=>root!.render(<ProductFeedback admission={owner} location={{...target,resource:'raw-missing#address'}} contextFallback={<p>Compatibility reader: raw-missing#address</p>}/>));
  expect(host.textContent).toContain('Compatibility reader: raw-missing#address');
  expect(readContext).toHaveBeenCalledOnce();
  await act(async()=>root!.render(<ProductFeedback admission={owner} location={target}/>));
  expect(host.querySelector('textarea')?.value).toBe('Keep my original draft');
  expect(readFeedbackSubject).toHaveBeenCalledOnce();
 });

 it('distinguishes partial queue coverage and failure, and does not let read-only views write',async()=>{
  const owner=feedbackOwner();
  const address='annotation-read-only';
  const readFeedbackSubject=vi.fn().mockResolvedValue(originalSubject(address)),observeDecision=vi.fn().mockResolvedValue({ok:false,error:{message:'Cannot read this basis'}}),
    reply=vi.fn(),setStatus=vi.fn(),submitFeedback=vi.fn(),reportHandling=vi.fn();
  Object.assign(owner.client,{readFeedbackSubject,observeDecision,reply,setStatus,submitFeedback,reportHandling,
    listFeedback:vi.fn().mockResolvedValueOnce({items:[],complete:false}).mockRejectedValueOnce(Error('Queue offline'))});
  await act(async()=>mount().render(<ProductFeedback admission={owner} location={{...location,feedbackId:address}}/>));
  expect(host.textContent).toContain('覆盖不完整');
  expect(host.textContent).toContain('已载入范围内没有匹配项');
  expect(host.textContent).toContain('当前身份只读');
  expect(host.querySelector<HTMLSelectElement>('[aria-label="反馈状态"]')?.disabled).toBe(true);
  expect(byText('新建反馈').disabled).toBe(true);
  expect(byLabel('发送回复')).toBeNull();
  await act(async()=>byLabel('处理与复核').click());
  await act(async()=>byText('读取核对依据').click());
  expect(observeDecision).toHaveBeenCalledOnce();
  expect(host.textContent).toContain('Cannot read this basis');
  expect(byText('报告已处理')).toBeUndefined();
  await act(async()=>byLabel('刷新反馈').click());
  expect(host.querySelector('.queue-scroll [role=alert]')?.textContent).toContain('Queue offline');
  for(const mutation of [reply,setStatus,submitFeedback,reportHandling])expect(mutation).not.toHaveBeenCalled();
 });

 it('freezes an unknown reply across navigation, uses only lookup, and clears it after exact recovery',async()=>{
  const owner=feedbackOwner({reply:true,attachmentUpload:true}),address='annotation-unknown',target={...location,feedbackId:address};
  const reply=vi.fn().mockRejectedValue(Error('connection lost')),lookupRequest=vi.fn()
    .mockResolvedValueOnce({state:'not-found'})
    .mockResolvedValueOnce({state:'found',result:{state:'saved',serverId:'other-server',spaceId:'space-a',feedbackId:address}})
    .mockImplementationOnce(async()=>({state:'found',result:{state:'saved',serverId:'test-server',spaceId:'space-a',feedbackId:address,originalRequest:reply.mock.calls[0][0]}}));
  Object.assign(owner.client,{reply,lookupRequest,readFeedbackSubject:vi.fn(({feedbackId})=>Promise.resolve(originalSubject(feedbackId)))});
  await act(async()=>mount().render(<ProductFeedback admission={owner} location={target}/>));
  const key=JSON.stringify([owner.namespace,'space-a',address]),file={...newAttachment({name:'original.txt',mediaType:'text/plain',bytes:Uint8Array.of(0,255)}),upload:{state:'saved' as const,resourceId:'uploaded/original'}};
  await act(async()=>feedbackEditors.set(key,{...feedbackEditors.get(key),body:'Original text',attachments:[file]}));
  await act(async()=>byLabel('发送回复').click());
  const original=structuredClone(reply.mock.calls[0][0]);
  await act(async()=>root!.render(<ProductFeedback admission={owner} location={{...target,feedbackId:'another-subject'}}/>));
  await act(async()=>root!.render(<ProductFeedback admission={owner} location={target}/>));
  expect(host.querySelector('textarea')?.value).toBe('Original text');
  expect(byLabel('发送回复').disabled).toBe(true);
  await act(async()=>byText('核对结果').click());
  expect(host.textContent).toContain('未找到原回执');
  await act(async()=>byText('核对结果').click());
  expect(host.textContent).toContain('不匹配');
  expect(feedbackEditors.get(key).attempts.at(-1)?.request).toEqual(original);
  await act(async()=>byText('核对结果').click());
  expect(lookupRequest.mock.calls.map(([input])=>input)).toEqual(Array.from({length:3},()=>({spaceId:'space-a',requestId:original.requestId})));
  expect(reply).toHaveBeenCalledOnce();
  expect(host.querySelector('textarea')?.value).toBe('');
  expect(host.querySelector('.reply-attachment')).toBeNull();
  expect(host.querySelector('.feedback-original-request')).toBeNull();
 });

 it('reads only the selected attachment and binds response material to its original reply',async()=>{
  const owner=feedbackOwner(),address='annotation-with-reply',responseAddress='response-original';
  const second={...attachment,name:'second.png',resourceId:'second-resource'};
  const source=originalSubject(address,[attachment,second]), response=originalSubject(responseAddress,[second]);
  const discussion={responses:{...discussions.responses,items:[{address:responseAddress,read:{state:'valid',record:{address:responseAddress,content:'Original reply',metadata:{schema:'feedback-response'}}}}]}};
  const readFeedbackSubject=vi.fn(async({feedbackId})=>feedbackId===address?source:response);
  const readFeedbackDiscussion=vi.fn().mockResolvedValue({feedbackId:address,...discussion});
  const readAttachment=vi.fn(async()=>({name:'saved.png',mediaType:'image/png',bytesBase64:'aA=='}));
  Object.assign(owner.client,{readFeedbackSubject,readFeedbackDiscussion,readAttachment});
  await act(async()=>mount().render(<ProductFeedback admission={owner} location={{...location,feedbackId:address}}/>));
  expect(readAttachment).not.toHaveBeenCalled();
  await act(async()=>byLabel('现场与关联').click());
  expect(readAttachment.mock.calls.map(([input])=>input)).toEqual([{spaceId:'space-a',feedbackId:address,resourceId:'resource-a'}]);
  await act(async()=>byLabel('关闭证据检查器').click());
  const disclosure=host.querySelector<HTMLDetailsElement>('.comment details')!;
  await act(async()=>{disclosure.open=true;disclosure.dispatchEvent(new Event('toggle'));});
  expect(readFeedbackSubject.mock.calls.map(([input])=>input.feedbackId)).toEqual([address,responseAddress]);
  expect(readAttachment.mock.calls.at(-1)?.[0]).toEqual({spaceId:'space-a',feedbackId:responseAddress,resourceId:'second-resource'});
 });

 it('requires create and reply together for append and opens the exact saved comment from the returned receipt',async()=>{
  const owner=feedbackOwner({reply:true});
  const review='reviews/组 #1?.yaml',annotation='comments/意见 #2?.yaml';
  const target={...location,collection:'conversations' as const,conversationId:review,feedbackId:'prior'};
  const member={address:'prior',metadata:{schema:'feedback-annotation'},content:'Prior feedback'};
  const readConversationMembers=vi.fn().mockResolvedValue({ok:true,value:{review:{address:review,metadata:{schema:'feedback-review'},content:''},
    members:{items:[{position:0,ref:'prior',read:{state:'valid',record:member}}],coverage:{complete:true},relations:{validity:'valid'}},
    progress:{open:1,addressed:0,resolved:0}}});
  const submitFeedback=vi.fn(async(input)=>{
    const row=input.conversations[0];
    return {state:'returned',serverId:'test-server',spaceId:'space-a',originalRequest:input,result:{ok:true,value:{state:'complete',steps:[
      {kind:'annotation',effect:'saved',id:`${row.clientId}/${row.comments[0].clientId}`,address:annotation},
      {kind:'conversation',effect:'saved',id:row.clientId,address:review},
    ]}}};
  });
  Object.assign(owner.client,{readConversationMembers,readFeedbackSubject:vi.fn().mockResolvedValue(originalSubject('prior')),submitFeedback});
  await act(async()=>mount().render(<ProductFeedback admission={owner} location={target}/>));
  expect(byText('追加评论').disabled).toBe(true);
  owner.client.discovery.spaces[0].capabilities.create=true;
  await act(async()=>root!.render(<ProductFeedback admission={owner} location={target}/>));
  expect(byText('追加评论').disabled).toBe(false);
  await act(async()=>byText('追加评论').click());
  const {feedbackSubmissions}=await import('../../src/service-feedback/conversations/drafts');
  const key=JSON.stringify([owner.namespace,'space-a',review]),draft=structuredClone(feedbackSubmissions.get(key));
  draft.conversations[0].comments[0].body='Append this exact comment';
  await act(async()=>feedbackSubmissions.set(key,draft));
  await act(async()=>byText('追加全部评论').click());
  expect(submitFeedback).toHaveBeenCalledOnce();
  expect(submitFeedback.mock.calls[0][0].conversations[0].conversationId).toBe(review);
  expect(feedbackSubmissions.get(key).attempt).toBeUndefined();
  await act(async()=>byText('查看已保存反馈').click());
  expect(serviceLocation(window.location.hash)).toMatchObject({spaceId:'space-a',conversationId:review,feedbackId:annotation});
 });
});

describe('partial submission recovery',()=>{
 it('retains the complete original batch after partial save and only looks up the same request',async()=>{
  const {ProductSubmission}=await import('../../src/product/application/mutations');
  const {feedbackSubmissions,newSubmission}=await import('../../src/service-feedback/conversations/drafts');
  const owner=feedbackOwner({create:true}),key=JSON.stringify([owner.namespace,'space-a','']);
  const draft=newSubmission();draft.conversations[0].comments[0].body='Retain partial batch';
  feedbackSubmissions.set(key,draft);
  const submitFeedback=vi.fn(async input=>({state:'returned',serverId:'test-server',spaceId:'space-a',originalRequest:input,
    result:{ok:true,value:{requestId:input.requestId,address:'receipt.yaml',signature:'original',state:'partial',
      steps:[{kind:'annotation',id:'comment',address:'saved-comment.yaml',effect:'saved'},{kind:'conversation',id:'review',address:'unsaved-review.yaml',effect:'unknown'}]}}}));
  const lookupRequest=vi.fn().mockResolvedValue({state:'not-found'});
  Object.assign(owner.client,{submitFeedback,lookupRequest});
  await act(async()=>mount().render(<NotificationProvider><ProductSubmission admission={owner} location={location} open onOpenChange={()=>{}} changed={()=>{}}/></NotificationProvider>));
  await act(async()=>byText('提交全部会话').click());
  const original=structuredClone(feedbackSubmissions.get(key).attempt?.input);
  expect(host.querySelector<HTMLTextAreaElement>('[data-ui-block="feedback-create-dialog"] textarea')?.disabled).toBe(true);
  expect(byText('开始另一项提交')).toBeUndefined();
  expect(host.textContent).toContain('saved-comment.yaml');
  expect(host.textContent).toContain('结果未知');
  await act(async()=>byText('核对原提交回执').click());
  expect(feedbackSubmissions.get(key).attempt?.input).toEqual(original);
  expect(feedbackSubmissions.get(key).conversations).toEqual(draft.conversations);
  expect(submitFeedback).toHaveBeenCalledOnce();
  expect(lookupRequest).toHaveBeenCalledWith({spaceId:'space-a',requestId:original?.requestId});
 });
});

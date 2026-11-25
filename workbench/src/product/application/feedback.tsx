/** @aiPurpose Compose the admitted feedback queue, exact detail, scoped drafts and materials. */
import {useState,useEffect,useLayoutEffect,useRef,type ReactNode} from 'react';
import {ArrowLeft,Plus,RefreshCw,X} from 'lucide-react';
import {sourceBuildSchema} from '@dancingai/api/feedback';
import type {ServiceAdmission} from '../../service-feedback/admission';
import {serviceHref,type ServiceLocation} from '../../service-feedback/navigation';
import {useServiceRead} from '../../service-feedback/use-service-read';
import {readSelectedConversation,useFeedbackDetailController} from './feedback-controller';
import {feedbackQueueItem,newestFeedbackFirst,feedbackSubjectView,feedbackDiscussionView,conversationView,feedbackStatusView,linkedFeedbackContext} from '../model/feedback';
import * as UI from '../presentation';
import {ProductHandling,ProductSubmission} from './mutations';
import {FeedbackControls,AttachmentButton} from './feedback-controls';
import {filesToDrafts} from '../../service-feedback/conversations/attachment-drafts';
import {ProductEvidence,ResponseMaterials,type FeedbackAttachmentCache} from './feedback-evidence';
import {useNotify} from '../presentation/notifications';
import {FeedbackSourcePositionsBlock,useFeedbackSourcePositions} from './feedback-source-positions';
export {ProductEvidence} from './feedback-evidence';

type FeedbackPageProps = {admission:ServiceAdmission;location:ServiceLocation;contextFallback?:ReactNode};
/** @aiPurpose Keep the admitted feedback workspace mounted between selections and Context links. @aiUsage Map a compatibility Context URL to its explicit feedbackId and resource; supply the exact compatibility reader as contextFallback. */
export function ProductFeedback(props:FeedbackPageProps) {
  const {admission,location}=props;
  return <FeedbackWorkspace key={JSON.stringify([admission.namespace,admission.generation,location.spaceId])} {...props}/>;
}

function FeedbackWorkspace({admission,location,contextFallback}:FeedbackPageProps) {
  const [revision,setRevision]=useState(0),[detailRevision,setDetailRevision]=useState(0),[evidenceOpen,setEvidenceOpen]=useState(false),[draft,setDraft]=useState<{conversationId?:string;location:ServiceLocation}>();
  const [queueFor,setQueueFor]=useState(''), queueOrigin=useRef<HTMLElement|null>(null), restoreQueue=useRef(false), enterDetail=useRef(false), backControl=useRef<HTMLButtonElement>(null);
  const changed=()=>setRevision(v=>v+1);
  const go=(change:Partial<ServiceLocation>)=>{window.location.hash=serviceHref(location,{area:'feedback',resource:'',returnFeedbackId:'',...change});};
  const capabilities=admission.client.discovery.spaces.find(s=>s.id===location.spaceId)?.capabilities;
  const conversationId=location.conversationId;
  const versionFilter=location.collection==='annotations' && !!(location.sourceBuildId||location.sourceProjectId);
  const build=versionFilter ? sourceBuildSchema.safeParse({projectId:location.sourceProjectId,buildId:location.sourceBuildId}).data : undefined;
  const clearVersion=()=>go({sourceBuildId:'',sourceProjectId:'',feedbackId:'',conversationId:'',page:1});
  const list=useServiceRead<Awaited<ReturnType<ServiceAdmission['client']['listConversations']>>|Awaited<ReturnType<ServiceAdmission['client']['listFeedback']>>>(
    JSON.stringify([location.collection,location.sourceProjectId,location.sourceBuildId]), async signal=>{
      if(versionFilter&&!build)throw new Error('版本筛选缺少有效的项目或版本 ID');
      return location.collection==='conversations'
        ? admission.client.listConversations({spaceId:location.spaceId,limit:200},{signal})
        : admission.client.listFeedback({spaceId:location.spaceId,filter:{limit:200,...(build?{sourceBuild:build}:{})}},{signal});
    },true);
  const conversation=useServiceRead(conversationId, signal=>conversationId
    ? readSelectedConversation(admission.client,{spaceId:location.spaceId,conversationId},signal) : Promise.resolve(undefined),true);
  const observedRevision=useRef(revision);
  useEffect(()=>{
    if(observedRevision.current===revision)return;
    observedRevision.current=revision;list.refresh();if(conversationId)conversation.refresh();
  },[revision,conversationId]);

  const cv=conversation.value?.ok?conversationView(conversation.value.value,location.feedbackId):undefined;
  const selected=location.feedbackId||cv?.members.find(m=>m.selectable)?.address||'';
  const canRead=!!selected&&(!conversationId||!!cv?.members.some(m=>m.address===selected&&m.selectable));
  const selectionKey=JSON.stringify([conversationId,selected,location.resource]);
  const mobilePane=(selected||conversationId)&&queueFor!==selectionKey?'detail':'queue';
  useLayoutEffect(()=>{
    if(mobilePane==='queue'&&restoreQueue.current){
      restoreQueue.current=false;
      const origin=queueOrigin.current;
      (origin?.isConnected?origin:backControl.current?.closest('.feedback-columns')?.querySelector<HTMLInputElement>('[aria-label="搜索反馈"]'))?.focus({preventScroll:true});
    } else if(mobilePane==='detail'&&enterDetail.current&&backControl.current){
      enterDetail.current=false;
      if(backControl.current.getClientRects().length)backControl.current.focus({preventScroll:true});
    }
  },[mobilePane]);
  function select(item:string,event:HTMLElement|null) {
    queueOrigin.current=event;enterDetail.current=true;setQueueFor('');
    go(location.collection==='conversations'?{conversationId:item,feedbackId:''}:{conversationId:'',feedbackId:item});
  }
  function backToQueue() {restoreQueue.current=true;setQueueFor(selectionKey);}
  const context=location.collection==='conversations'&&cv&&<UI.ConversationContext title={selected?undefined:cv.title}
    progress={<small>待处理 {cv.progress.open} · 已处理 {cv.progress.addressed} · 已解决 {cv.progress.resolved}{cv.progress.closed>0?` · 已关闭 ${cv.progress.closed}`:null}{cv.progress.unclassified>0?` · 其他状态 ${cv.progress.unclassified}`:null}{cv.progress.unavailable>0?` · 不可读 ${cv.progress.unavailable}`:null}{cv.incomplete?' · 成员未完整读取':''}</small>}
    members={cv.members.length>1&&<select aria-label="会话内评论" value={selected} onChange={e=>go({feedbackId:e.target.value})}>{cv.members.map(m=><option key={m.position} value={m.address??m.ref} disabled={!m.selectable}>{m.position+1}. {m.title}{!m.selectable?' · 不可读取':''}</option>)}</select>}
    actions={<UI.Button disabled={!capabilities?.create||!capabilities.reply} onClick={()=>setDraft({conversationId,location})}>追加评论</UI.Button>}/>;
  const refresh=()=>{changed();setDetailRevision(v=>v+1);};
  const toolbar=<UI.FeedbackToolbar tabs={<>
    {(['conversations','annotations'] as const).map((collection,i)=><button key={collection} aria-pressed={location.collection===collection} className={location.collection===collection?'active':''} onClick={()=>go({collection,conversationId:'',feedbackId:'',...(collection==='conversations'?{sourceBuildId:'',sourceProjectId:''}:{})})}>{i?(versionFilter?'评论':'独立评论'):'会话'}</button>)}
    <select aria-label="反馈状态筛选" value={location.filter.queue} onChange={e=>go({filter:{...location.filter,queue:e.target.value as ServiceLocation['filter']['queue']}})}>
      {['all','open','addressed','resolved','closed','unclassified'].map(value=><option key={value} value={value}>{value==='all'?'全部状态':value==='unclassified'?'其他状态':feedbackStatusView(value).label}</option>)}
    </select></>} actions={<UI.IconButton label="刷新反馈" variant="quiet" onClick={refresh}><RefreshCw aria-hidden="true"/></UI.IconButton>}/>;
  const version=versionFilter&&<div className="feedback-build-filter">
    {build?<a className="source-build-link" href={serviceHref(location,{area:'source-builds'})} title={`${build.projectId} / ${build.buildId}`}>版本：{build.buildId}</a>:<span>版本筛选</span>}
    <UI.IconButton label="清除版本筛选" onClick={clearVersion}><X/></UI.IconButton>
  </div>;
  const queue=<FeedbackQueue read={list} location={location} version={version} selected={location.collection==='conversations'?conversationId:selected}
    onQuery={search=>go({filter:{...location.filter,search},page:1})} onSelect={select} onClear={()=>go({filter:{queue:'all',search:''}})} onRetry={changed}/>;
  const back=<div className="feedback-mobile-toolbar">
    <UI.Button ref={backControl} className="feedback-mobile-back" variant="quiet" onClick={backToQueue}><ArrowLeft aria-hidden="true"/>返回队列</UI.Button>
    <UI.IconButton label="刷新当前反馈" variant="quiet" onClick={refresh}><RefreshCw aria-hidden="true"/></UI.IconButton>
  </div>;
  const pending=!!conversationId&&conversation.refreshing&&!cv;
  const error=conversation.error??(conversation.value&&!conversation.value.ok?conversation.value.error.message:undefined);
  const empty=<UI.FeedbackEmptyState pending={pending} title={selected?'原评论不在已读会话成员中':conversationId?'此会话没有可读取的评论':'选择一条反馈'} error={error}/>;
  const detail=canRead?<SelectedFeedback key={selected} admission={admission} location={{...location,feedbackId:selected}}
    revision={detailRevision} changed={changed} conversation={context} back={back} setEvidenceOpen={setEvidenceOpen} contextFallback={contextFallback}/>
    :<article className="feedback-detail" aria-label="当前反馈">{(selected||conversationId)&&back}{context}<div className="discussion-scroll">{!pending&&location.resource&&contextFallback?contextFallback:empty}</div></article>;
  return <UI.FeedbackLayout toolbar={toolbar} queue={queue} detail={detail} mobilePane={mobilePane}
    evidenceOpen={canRead&&evidenceOpen}
    actions={<UI.Button variant="primary" title={!capabilities?.create?'当前身份没有新建权限':undefined} disabled={!capabilities?.create} onClick={()=>setDraft({location})}><Plus aria-hidden="true"/>新建反馈</UI.Button>}
    dialogs={draft&&<ProductSubmission key={draft.conversationId??'new'} admission={admission} location={draft.location} conversationId={draft.conversationId} open onOpenChange={open=>!open&&setDraft(undefined)} changed={changed}/>}/>;
}
function FeedbackQueue({read,location,version,selected,onQuery,onSelect,onClear,onRetry}:{
  read: {value?: Awaited<ReturnType<ServiceAdmission['client']['listConversations']>>|Awaited<ReturnType<ServiceAdmission['client']['listFeedback']>>;error?:string;refreshing:boolean};
  location:ServiceLocation;version:ReactNode;selected:string;onQuery(search:string):void;onSelect(address:string,event:HTMLElement|null):void;onClear():void;onRetry():void;
}) {
  const source=read.value&&'items'in read.value?read.value:undefined;
  const items=source?newestFeedbackFirst(source.items.map(item=>feedbackQueueItem(item))):[];
  const query=location.filter.search.trim().toLowerCase(),filter=location.filter.queue,ordinary=['open','addressed','resolved','closed'];
  const filtered=items.filter(i=>[i.title,i.preview,i.address,i.target].some(value=>value?.toLowerCase().includes(query))&&
    (filter==='all'||(filter==='unclassified'?!ordinary.includes(i.status.value??''):i.status.value===filter)));
  const partial=source&&('coverage'in source ? !source.coverage.complete||source.coverage.truncated||source.relations.validity!=='valid' : !source.complete);
  const error=read.error??(read.value&&'error'in read.value?read.value.error.message:undefined);
  const title=source&&partial?'已载入范围内没有匹配项':items.length?'没有匹配的反馈':version?'此版本暂无关联反馈':'暂无反馈';
  return <UI.FeedbackQueue filters={version} query={location.filter.search} onQueryChange={onQuery}
    summary={error?'读取失败':source?`${filtered.length} 项`:'读取中'}
    footer={<>{partial?'覆盖不完整 · ':''}{version?'每次最多读取 200 项':'每类最多读取 200 项'}</>}>
    {error?<div className="workbench-inline-state"><p role="alert">{error}</p><UI.Button onClick={onRetry}>重试读取</UI.Button></div>:!source?<div className="queue-loading" aria-hidden="true">{[0,1,2].map(line=><div className="queue-loading-row" key={line}><span className="loading-bar"/><span className="loading-bar"/></div>)}</div>
      :filtered.length?filtered.map(item=><UI.FeedbackQueueItem key={item.address} item={item} selected={selected===item.address} onSelect={event=>onSelect(item.address,event.currentTarget)}/>)
      :<div className="feedback-queue-empty"><UI.FeedbackEmptyState title={title} compact/>{(filter!=='all'||query)&&<UI.Button onClick={onClear}>清除筛选</UI.Button>}</div>}
  </UI.FeedbackQueue>;
}
type SelectedProps = {admission:ServiceAdmission;location:ServiceLocation;revision:number;changed():void;conversation:ReactNode;back:ReactNode;setEvidenceOpen(open:boolean):void;contextFallback?:ReactNode};
function SelectedFeedback({admission,location,revision,changed,conversation,back,setEvidenceOpen,contextFallback}:SelectedProps){
  const notify=useNotify(),c=useFeedbackDetailController({admission,location,onChanged:changed});
  const [handling,setHandling]=useState(false), uploading=!!c.editor.uploading;
  const [opened,setManual]=useState<{context?:string;origin:HTMLElement;resource:string}|null>(null);
  const manual=opened?.resource===location.resource?opened:null;
  const [closedLink,setClosedLink]=useState(''), openOrigin=useRef<HTMLElement|null>(null);
  const actionsRef=useRef<HTMLDivElement>(null), restoreEvidenceFocus=useRef(false), attachmentCache=useRef<FeedbackAttachmentCache>(new Map());
  useEffect(()=>{setClosedLink('');openOrigin.current=null;},[location.resource]);
  const v=c.value?.feedbackId===location.feedbackId?feedbackSubjectView(c.value):undefined, exact=linkedFeedbackContext(v,location.resource);
  const sourcePositions=useFeedbackSourcePositions(admission,v,revision);
  const linked=!!exact&&closedLink!==location.resource;
  const showFallback=!!location.resource&&!exact&&!c.refreshing;
  const evidence=!!v&&!showFallback&&(linked||!!manual);
  useLayoutEffect(()=>{setEvidenceOpen(evidence);return()=>setEvidenceOpen(false);},[evidence,setEvidenceOpen]);
  useLayoutEffect(()=>{
    if(evidence||!restoreEvidenceFocus.current)return;
    restoreEvidenceFocus.current=false;
    (openOrigin.current??actionsRef.current?.querySelector<HTMLButtonElement>('[aria-label="现场与关联"]'))?.focus({preventScroll:true});
    openOrigin.current=null;
  },[evidence]);
  const observedRevision=useRef(revision);
  useEffect(()=>{if(observedRevision.current!==revision){observedRevision.current=revision;c.refresh();}},[revision]);
  function openEvidence(origin:HTMLElement,context?:string){openOrigin.current=origin;setManual({origin,context,resource:location.resource});}
  function closeEvidence(){
    if(location.resource)setClosedLink(location.resource);
    restoreEvidenceFocus.current=true;setManual(null);
  }
  function replyFiles(files:FileList|null) {
    if(!files||uploading||c.blocked||!c.capabilities.reply||!c.capabilities.attachmentUpload)return;
    if(files.length+(c.editor.attachments?.length??0)>16){notify('每条回复最多包含 16 份附件',{tone:'error'});return;}
    try{const attachments=filesToDrafts(files);c.edit(current=>({...current,attachments:[...(current.attachments??[]),...attachments]}));}
    catch(error){notify(error instanceof Error ? error.message : '无法添加附件',{tone:'error'});}
  }
  const discussion=c.responses&&feedbackDiscussionView(c.responses);
  const discussionFailed=c.discussionError||!!(discussion&&'error'in discussion.source);
  const responseItems=c.responses&&!('error'in c.responses)?c.responses.items:[];
  if(showFallback&&contextFallback)return <article className="feedback-detail" aria-label="原 Context">{back}<div className="discussion-scroll">{contextFallback}</div></article>;

  const subject=v&&<UI.FeedbackSubjectBlock item={v} context={conversation} status={false} actions={<div className="feedback-action-controls" ref={actionsRef}>
    <FeedbackControls admission={admission} location={location} item={v} controller={c} sourcePositions={sourcePositions.value} onHandling={()=>setHandling(true)} evidenceOpen={evidence} onEvidence={origin=>evidence?closeEvidence():openEvidence(origin)}/>
  </div>}/>;
  const reading=v?<><UI.FeedbackBodyBlock item={v} unavailable={<pre>{JSON.stringify(v.read,null,2)}</pre>}
    materials={v.materials?.contexts.map((ref,i)=><UI.InlineMaterial key={i} title={ref.reference.summary.label} meta={ref.reference.resourceAddress}
      onClick={event=>openEvidence(event.currentTarget,ref.reference.resourceAddress)}/>)}/>
    <FeedbackSourcePositionsBlock read={sourcePositions} location={location}/>
    {!exact&&location.resource&&<p role="alert">原反馈未关联指定的 Context：{location.resource}</p>}
    <UI.FeedbackDiscussion count={discussion?.items.length} meta={discussion?.incomplete?'讨论未完整读取':''}>
      {c.discussionLoading&&!discussion&&<p role="status">正在读取回复…</p>}
      {discussionFailed&&<p role="status">{c.discussionError ? `回复读取失败：${c.discussionError}` : '回复暂不可读'} <UI.Button variant="quiet" disabled={c.discussionLoading}
        onClick={c.refreshDiscussion}>重试读取回复</UI.Button></p>}
      {discussion?.items.map(r=><UI.FeedbackComment key={r.address} author={r.author??'未提供作者'} time={r.createdAt}>
        <p>{r.body??JSON.stringify(r.read)}</p>
        {r.handling?.kind==='handling'&&<UI.HandlingFact title={r.handling.record.metadata.handling.kind==='processing'?'原处理声明':r.handling.record.metadata.handling.choice==='confirm'?'人工核对：确认解决':'人工核对：继续处理'}><pre>{JSON.stringify(r.handling.record.metadata.handling,null,2)}</pre></UI.HandlingFact>}
        {r.handling?.kind==='invalid'&&<p role="alert">原处理记录不可核对：{r.handling.reason}</p>}
        <ResponseMaterials admission={admission} location={location} address={r.address}/>
      </UI.FeedbackComment>)}
    </UI.FeedbackDiscussion></>:<><UI.FeedbackEmptyState pending={c.refreshing} error={c.error}/>{c.error&&<UI.Button onClick={c.refresh}>重试读取原反馈</UI.Button>}</>;
  const composer=v&&<UI.FeedbackComposer value={c.editor.body} onChange={body=>c.edit(current=>({...current,body}))} onSubmit={()=>void c.submit('reply')}
    disabled={c.blocked||uploading||!c.record} readonly={!c.capabilities.reply}
    canSubmit={!!c.record&&!c.blocked&&!c.uploadMessage&&(!c.editor.attachments?.length||c.capabilities.attachmentUpload)}
    actions={<AttachmentButton label="回复附件" disabled={c.blocked||uploading||!c.record||!c.capabilities.attachmentUpload} onFiles={replyFiles}/>}
    materials={<>{c.editor.attachments?.map(a=><span className="reply-attachment" key={a.requestId}>{a.name}<UI.IconButton variant="quiet" label={`移除附件 ${a.name}`} disabled={c.blocked||uploading} onClick={()=>c.edit(current=>({...current,attachments:current.attachments?.filter(file=>file.requestId!==a.requestId)}))}><X/></UI.IconButton></span>)}
      {uploading&&<span role="status">正在处理附件上传…</span>}{c.uploadMessage&&<span role="alert">{c.uploadMessage}</span>}
      {c.uploadUnknown&&!uploading&&<UI.Button onClick={()=>void c.lookupUploads()}>核对原上传</UI.Button>}</>}
    hasAttachments={!!c.editor.attachments?.length} result={<AttemptResults controller={c}/>}/>;
  return <><article className="feedback-detail" aria-label="当前反馈">{back}{subject}<div className="discussion-scroll" data-ui-block="feedback-reading">{reading}</div>{composer}</article>
    {evidence&&v&&<UI.FeedbackEvidence open onClose={closeEvidence} returnFocus={manual?.origin??actionsRef.current?.querySelector<HTMLButtonElement>('[aria-label="现场与关联"]')}>
      <ProductEvidence key={manual?.context??(linked?location.resource:'')} admission={admission} location={location} value={v.source} requestedContext={manual?.context??(linked?location.resource:undefined)}
        exact={linked&&!manual?.context} attachmentCache={attachmentCache.current}/>
    </UI.FeedbackEvidence>}
    {c.record&&<ProductHandling admission={admission} location={location} record={c.record} responses={responseItems} identity={c.identity}
      open={handling} onOpenChange={setHandling} changed={c.changed} writable={c.capabilities.handling}/>}
  </>;
}
function AttemptResults({controller:c}:{controller:ReturnType<typeof useFeedbackDetailController>}) {
  const notify=useNotify(), attempt=c.editor.attempts.at(-1), observed=useRef('');
  useEffect(()=>{
    if(!attempt||attempt.state==='pending')return;
    const key=`${attempt.request.requestId}:${attempt.state}`;
    if(observed.current===key)return;
    observed.current=key;
    notify(attempt.state==='saved'?(attempt.kind==='status'?'状态已更新':'回复已发送'):attempt.message??(attempt.state==='unknown'?'提交结果待核对':'保存失败'),{tone:attempt.state==='saved'?'success':'error'});
  },[attempt?.request.requestId,attempt?.state]);
  if(attempt?.state==='pending')return <span className="sr-only" role="status">保存中…</span>;
  if(attempt?.state==='refused')return <p role="alert">{attempt.message??'请求被拒绝'}</p>;
  if(attempt?.state!=='unknown')return null;
  return <section className="feedback-original-request" aria-label="原请求待核对">
    <p role="status">{attempt.kind==='status'?'状态更新':'回复'}结果待核对{attempt.message?`：${attempt.message}`:''}</p>
    <details><summary>查看原请求</summary><UI.CodeReading title="原请求内容" value={JSON.stringify(attempt.request,null,2)}/></details>
    <UI.Button disabled={c.checking} onClick={()=>void c.lookup(attempt)}>核对结果</UI.Button>
  </section>;
}

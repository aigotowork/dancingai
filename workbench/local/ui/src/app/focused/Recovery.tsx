/** @aiPurpose Present original Workbench plan/dispatch/outcome and separate receipt observations without replay actions. */
import {useEffect, useState,useRef,type ReactNode} from 'react';
import {localHref, useLocalLocation} from './local-navigation';
import {BrowserHistory} from './BrowserHistory';
import {Notice,Tabs,TabsList,TabsTrigger,TabsContent,ListDetail,Panel,PanelBody,CollectionRow,ObjectHeader,ReaderSurface,Fact,StatusIndicator,CodeBlock,Button,Empty,Disclosure} from '@dancingai/ui';
import {ProductPanel} from '../../../../../src/experience/ProductPage';
import type {ProductPlanHistory, IntentHistoryResult, IntentHistoryTarget, ReceiptObservation, ProductPlanOperation} from '@dancingai/feedback/intent-history';
type Sources = {instanceId: string; sources: {sourceId: string; target: IntentHistoryTarget; records: IntentHistoryResult<readonly {reference: string; operation: string; digest: string; dispatch: string}[]>}[]};
type Read = IntentHistoryResult<{record: ProductPlanHistory; provider: ReceiptObservation<ProductPlanOperation>}>;
async function read<T>(url: string): Promise<T> {const response = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(30000)}); if (!response.ok) throw new Error(`原操作读取被拒绝（${response.status}），保留原来源、reference与digest。`); const text = await response.text(); if (text.length > 16777216) throw new Error('原操作资料超过读取预算。'); return JSON.parse(text) as T;}
/** @aiPurpose Adapt same-origin source and pinned original reference routing. @aiUsage Failed/missing observations never become a replacement write; host owns original source authority. */
export function Recovery({hasJournal,currentSaves}:{hasJournal:boolean;currentSaves?:ReactNode}) {
  const {search}=useLocalLocation(), params=new URLSearchParams(search);
  const sourceId=params.get('source'), reference=params.get('reference'), digest=params.get('digest');
  const pinned=['source','reference','digest'].some(key=>params.has(key));
  const valid=!!sourceId&&!!reference&&!!digest&&['source','reference','digest'].every(key=>params.getAll(key).length===1);
  const identity=valid?JSON.stringify([sourceId,reference,digest]):'';
  const initialTab=!pinned&&params.get('tab')==='saves'&&currentSaves?'saves':'journal';
  const [tab,setTab]=useState(initialTab),[pane,setPane]=useState<'list'|'detail'>(pinned?'detail':'list'),heading=useRef<HTMLHeadingElement>(null),directory=useRef<HTMLDivElement>(null);
  const [sources,setSources]=useState<Sources>(),[sourceError,setSourceError]=useState('');
  const [observation,setObservation]=useState<{identity:string; value?:Read; error?:string}>(),[refresh,setRefresh]=useState(0);
  useEffect(()=>setTab(initialTab),[search,initialTab]);
  useEffect(()=>{
    let active=true;
    if(hasJournal)void read<Sources>('/api/feedback-recovery/sources').then(value=>{if(active)setSources(value);},error=>{if(active)setSourceError(String(error));});
    return()=>{active=false;};
  },[hasJournal]);
  useEffect(()=>{
    let active=true;
    if(sources&&valid)void read<Read>('/api/feedback-recovery/read?'+new URLSearchParams({instance:sources.instanceId,source:sourceId!,reference:reference!,digest:digest!}))
      .then(value=>{if(active)setObservation({identity,value});},error=>{if(active)setObservation(previous=>({identity,value:previous?.identity===identity?previous.value:undefined,error:String(error)}));});
    return()=>{active=false;};
  },[sources,identity,refresh]);
  useEffect(()=>{
    setPane(pinned?'detail':'list');
    if(pinned){const frame=requestAnimationFrame(()=>heading.current?.focus());return()=>cancelAnimationFrame(frame);}
  },[pinned,identity]);
  const selected=observation?.identity===identity?observation:undefined,result=selected?.value;
  const record=result?.status==='available'?result.value:undefined;
  const unknown=record?.provider.state==='unknown'&&!record.record.inspection.outcome;
  return <div className="product-recovery-task"><Tabs fit="container" value={tab} onValueChange={setTab}><TabsList aria-label="恢复资料来源"><TabsTrigger value="journal">原操作副本</TabsTrigger>{currentSaves&&<TabsTrigger value="saves">本窗口源文件保存</TabsTrigger>}<TabsTrigger value="browser">浏览器原输入</TabsTrigger></TabsList>
  <TabsContent value="journal"><ListDetail variant="panels" activePane={pane} listLabel="原操作目录" detailLabel="原请求与独立回执观察" list={<Panel fit="container" title="原操作副本" meta={sources?`${sources.sources.length}个来源`:undefined}><div className="product-collection-rows" ref={directory}>
    {sourceError&&<PanelBody><Notice title="原操作目录不可读" tone="warning">{sourceError}</Notice></PanelBody>}{hasJournal&&!sources&&!sourceError&&<PanelBody><p role="status">正在读取已配置原操作来源…</p></PanelBody>}{(!hasJournal||sources?.sources.length===0)&&<Empty title="尚未配置原操作来源"/>}
    {sources?.sources.map(source=><section key={source.sourceId}><div className="product-recovery-source"><strong>{source.sourceId}</strong><p>{source.target.projectId} · {source.target.actor.actorId}</p></div>{source.records.status==='unavailable'?<PanelBody><Notice title="原目录不可读" tone="warning">{source.records.message}</Notice></PanelBody>:source.records.value.map(item=><CollectionRow key={item.reference} onClick={()=>{setPane('detail');requestAnimationFrame(()=>heading.current?.focus());}} href={localHref('/recovery?'+new URLSearchParams({source:source.sourceId,reference:item.reference,digest:item.digest}))} title={item.operation} description={item.reference} selected={sourceId===source.sourceId&&reference===item.reference&&digest===item.digest} meta={<StatusIndicator label={item.dispatch}/>}/>)}</section>)}
  </div><div className="product-collection-footer">原source · target · reference · digest</div></Panel>}
  detail={<Panel fit="container" title="原操作核对" actions={<Button className="product-directory-button" variant="quiet" onClick={()=>{setPane('list');requestAnimationFrame(()=>directory.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus());}}>返回原操作目录</Button>}>
  <ObjectHeader variant="panel" headingRef={heading} title={record?.record.key.operation??'原请求与回执观察'} description={sourceId??'选择明确的原操作记录'} status={<StatusIndicator
    label={unknown?'效果未知':'只读副本'}
    tone={unknown?'warning':'neutral'}/>}/>
  <ReaderSurface label="原操作资料" footer="只读取原记录和独立观察，不重发原请求、不改变原记录。"><>{selected?.error&&<Notice title="原操作暂不可读" tone="warning">{selected.error}</Notice>}{pinned&&!valid&&<Notice title="原操作地址无效" tone="warning">需要明确的来源、原请求引用和摘要。</Notice>}{result?.status==='unavailable'&&<Notice title="原记录不可读" tone="warning">{result.message}</Notice>}{record?<OriginalJournal record={record} sourceId={sourceId??''} onRefresh={()=>setRefresh(value=>value+1)}/>:<Empty title={!hasJournal?'尚未配置原操作来源':valid&&!selected?.error&&!result&&!sourceError?'正在读取明确的原操作':pinned?'未读取原操作':'选择原操作记录'}>资料缺失或未发现回执时，原效果仍然未知。</Empty>}</></ReaderSurface></Panel>}/></TabsContent>
  {currentSaves&&<TabsContent value="saves"><Panel title="本窗口源文件保存"><PanelBody>{currentSaves}</PanelBody></Panel></TabsContent>}
  <TabsContent value="browser"><Panel title="本浏览器保留的输入"><PanelBody><BrowserHistory/></PanelBody></Panel></TabsContent>
  </Tabs></div>;
}

/** Only native request fields and independent native observations reach the primary reading layer. */
function OriginalJournal({record,sourceId,onRefresh}:{record:Extract<Read,{status:'available'}>['value'];sourceId:string;onRefresh():void}){
 const {plan,dispatch,outcome}=record.record.inspection,request=plan.request;
 return <article className="local-recovery-record" aria-label="原操作资料" data-ui-block="recovery-original-request"><ProductPanel title="原输入" meta={plan.operation}>{'review' in request&&<><strong>{request.review.title}</strong><p>{request.review.annotationIds.length}个原成员 · {request.review.status}</p></>}<dl><Fact label="原项目">{plan.scope.projectId}</Fact><Fact label="原发起人">{plan.scope.actor.actorId}</Fact></dl><Disclosure summary="完整原输入字段"><CodeBlock label="冻结原输入" value={JSON.stringify(request,null,2)}/></Disclosure></ProductPanel>
 <ProductPanel title="原结果与回执观察" actions={<Button variant="quiet" onClick={onRefresh}>刷新原副本观察</Button>}><dl><Fact label="原派发记录">{dispatch}</Fact><Fact label="原本地结果">{outcome?.status??'未记录结果，效果未知'}</Fact><Fact label="副本回执观察">{record.provider.state==='recorded'?'原副本记录了回执':record.provider.state}</Fact></dl>{record.provider.state!=='recorded'&&<Notice title={!outcome?'原效果仍未知':'副本未提供原回执'} tone="warning">{record.provider.reason}</Notice>}{record.provider.state==='recorded'&&<Disclosure summary="独立原回执"><CodeBlock label="原副本回执" value={JSON.stringify(record.provider,null,2)}/></Disclosure>}</ProductPanel>
 <Disclosure summary="完整原件与来源身份"><dl><Fact label="原来源">{sourceId}</Fact><Fact label="原reference">{record.record.key.clientMutationId}</Fact><Fact label="原digest">{record.record.source.digest}</Fact></dl><CodeBlock label="完整原请求与独立观察" value={JSON.stringify(record,null,2)}/></Disclosure></article>;
}

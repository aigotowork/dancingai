/** Compose canonical file-domain calls in the product workspace; the original provider owns every effect. */
import {useEffect,useState} from 'react';
import {useLocation,useNavigate} from 'react-router';
import {openLocalFeedbackClient,localFeedbackHandlingAddress,type LocalFeedbackClient,type LocalFeedbackRoot} from '@dancingai/api/local-feedback';
import {FileDiscussion,FeedbackDecisionPanel,FeedbackComposer,FeedbackSharingWorkspace,CurrentFilesProvider,selectFeedbackSummaries,feedbackTitle,feedbackStatusLabel,Coverage} from '@dancingai/inspection-page/feedback-ui';
import type {FeedbackCollectionFilter,FeedbackSharingLocation} from '@dancingai/inspection-page/feedback-ui';
import type {CurrentFilesButtonProps} from '@dancingai/inspection-page/feedback-ui';
import {WorkspaceLayout,SubjectLayout,QueueItem,StatusIndicator,SearchField,Button,Field,Input,Notice,Select,Empty,CollectionRow,StatusIndicator as ProfileStatus} from '@dancingai/ui';
import {ClipboardCheck, Layers, Ellipsis} from 'lucide-react';
import {ProductPanel} from '../../../../../src/experience/ProductPage';
import {WorkspaceDialog} from '../../../../../src/experience/WorkspaceDialog';
type Connection=Awaited<ReturnType<typeof openLocalFeedbackClient>>;
/** Consume the Page presentation slot without changing any operation semantics. */
function CurrentButton({variant,...props}:CurrentFilesButtonProps) {
  return <Button {...props} variant={variant==='outline'?'secondary':'primary'}/>;
}
export function CurrentFeedback(){
  const [connection,setConnection]=useState<Connection>(),[error,setError]=useState('');
  const location=useLocation(),navigate=useNavigate(),params=new URLSearchParams(location.search),path=location.pathname==='/feedback'?'/feedback':'/reviews';
  const workspace=params.get('workspace')??(connection?.session.roots.length===1?connection.session.roots[0]!.workspace:undefined),directory=params.get('directory')??'.',address=params.get('address')??undefined,target=params.get('target')??'';
  useEffect(()=>{let active=true;void openLocalFeedbackClient({origin:window.location.origin}).then(v=>{if(active)setConnection(v);},e=>{if(active)setError(String(e));});return()=>{active=false;};},[]);
  const root=connection?.session.roots.find(r=>r.workspace===workspace);
  let sharing:FeedbackSharingLocation|undefined;try{sharing=parseSharing(params.get('sharing'));}catch{return <Notice title="固定资料或评审地址无效" tone="warning"/>;}
  const href=(address?:string)=>path+'?'+new URLSearchParams({...(workspace?{workspace}:{}),directory,...(target?{target}:{}),...(params.get('source')?{source:params.get('source')!}:{}),...(address?{address}:{})});
  if(error)return <Notice title="当前反馈服务不可用" tone="warning">{error}</Notice>;
  if(!connection)return <p role="status">正在读取当前工作范围…</p>;
  if(!root)return <div className="local-root-selection"><ProductPanel title="选择当前反馈目录" meta={`${connection.session.roots.length}个已准入来源`}><p>明确选择原目录后，继续处理文件反馈、回复与独立人工复核。</p>{workspace&&<Notice title="原目录不在当前服务范围内" tone="warning"/>}{connection.session.roots.map(r=><CollectionRow key={r.rootId} href={path+'?'+new URLSearchParams({workspace:r.workspace})} title={r.label} description={r.workspace} trailing={<ProfileStatus label={r.writable?'允许写入':'只读'}/>}/>)}</ProductPanel></div>;
  return <Directory key={JSON.stringify([connection.session.instanceId,root.rootId,directory])} connection={connection} root={root} directory={directory} address={address} targetFile={target} href={href} select={a=>navigate(href(a))} sharing={sharing} onSharing={v=>navigate(href(address)+'&'+new URLSearchParams({sharing:JSON.stringify(v)}))} sourceId={params.get('source')??undefined}/>;
}
function Directory({connection,root,directory,address,targetFile,select,sharing,onSharing,sourceId}:{connection:Connection;root:LocalFeedbackRoot;directory:string;address?:string;targetFile:string;href(a?:string):string;select(a:string):void;sharing?:FeedbackSharingLocation;onSharing(v:FeedbackSharingLocation):void;sourceId?:string}){
  const [client,setClient]=useState<LocalFeedbackClient>(),[error,setError]=useState(''),[value,setValue]=useState<Awaited<ReturnType<LocalFeedbackClient['list']>>>(),[refresh,setRefresh]=useState(0);
  const [filter,setFilter]=useState<FeedbackCollectionFilter>({queue:'all',search:''}),[target,setTarget]=useState(targetFile),[compose,setCompose]=useState(false),[sharingOpen,setSharingOpen]=useState(!!sharing),[fixedAddress,setFixedAddress]=useState(''),[evidenceOpen,setEvidenceOpen]=useState(false),[queueActionsOpen,setQueueActionsOpen]=useState(false);
  useEffect(()=>{let active=true;let owned:LocalFeedbackClient|undefined;void connection.bind({rootId:root.rootId,directory}).then(v=>{owned=v;if(active)setClient(v);else void v.revoke({}).catch(()=>undefined);},e=>{if(active)setError(String(e));});return()=>{active=false;if(owned)void owned.revoke({}).catch(()=>undefined);};},[connection,root.rootId,directory]);
  useEffect(()=>{let active=true;setValue(undefined);setError('');if(client)void (targetFile?client.target({file:targetFile,includeAncestors:true,limit:200,refresh:'force'}):client.list({scope:'directory',limit:200,refresh:'force'})).then(v=>{if(active)setValue(v);},e=>{if(active)setError(String(e));});return()=>{active=false;};},[client,refresh,targetFile]);
  useEffect(()=>{if(sharing)setSharingOpen(true);},[sharing]);
  const changed=()=>setRefresh(v=>v+1),result=value&&!('error'in value)?selectFeedbackSummaries(value.items,filter):undefined;
  if(!client)return <p role={error?'alert':'status'}>{error||'正在核对原目录…'}</p>;
  const queueActions=<><Button variant="quiet" onClick={()=>{changed();setQueueActionsOpen(false);}}>刷新</Button>{root.writable&&<Button onClick={()=>{setCompose(true);setQueueActionsOpen(false);}}>新建反馈</Button>}<Button onClick={()=>{setSharingOpen(true);setQueueActionsOpen(false);}}>评审与固定交接</Button><a href="/reviews">选择目录</a></>;
  const toolbar=<div className="local-feedback-toolbar"><SearchField label="搜索已载入反馈" placeholder="搜索反馈…" value={filter.search} onValueChange={search=>setFilter({...filter,search})}/><Select aria-label="按当前状态筛选" value={filter.queue} onChange={e=>setFilter({...filter,queue:e.target.value as FeedbackCollectionFilter['queue']})}><option value="all">全部已载入</option><option value="open">需处理</option><option value="addressed">待核对</option><option value="resolved">已解决</option><option value="unclassified">未分类</option></Select><div className="local-feedback-tools">{queueActions}</div><Button className="local-queue-more" variant="quiet" aria-label="队列操作" aria-haspopup="dialog" onClick={()=>setQueueActionsOpen(true)}><Ellipsis size={17} aria-hidden="true"/></Button></div>;
  const queue=<>{error&&<p role="alert">{error}</p>}{value&&<details className="local-coverage"><summary>本次读取范围</summary><Coverage label="反馈" value={value}/></details>}{!value&&!error&&<p role="status">正在读取反馈…</p>}{result?.items.map(item=><QueueItem key={item.address} selected={address===item.address} title={feedbackTitle({address:item.address,title:item.title,description:item.description,content:item.preview?.text})} description={item.preview?.text??item.target?.ref} meta={item.created_at?.slice(0,10)} status={<StatusIndicator label={feedbackStatusLabel(item.status)}/>} onClick={()=>select(item.address)}/>)}{result&&!result.items.length&&<p>本次载入中没有匹配反馈。</p>}</>;
  const layout=(regions?:{header:React.ReactNode;notices:React.ReactNode;body:React.ReactNode;editor:React.ReactNode;materials:React.ReactNode;footer:React.ReactNode})=><WorkspaceLayout className="local-feedback-workspace" queue={queue} queueLabel="反馈队列" detailLabel="原反馈与讨论" toolbar={toolbar} evidence={regions?.materials} evidenceLabel="原文件与材料" evidenceOpen={evidenceOpen} onEvidenceOpenChange={setEvidenceOpen}>{regions?<SubjectLayout header={regions.header} editor={regions.editor}>{regions.notices}{regions.body}{regions.footer}</SubjectLayout>:<Empty title="选择反馈，继续工作">{root.label} · {directory}{!root.writable?' · 只读':''}</Empty>}</WorkspaceLayout>;
  return <CurrentFilesProvider button={CurrentButton}>{address?<LocalSubject key={address} client={client} root={root} address={address} refresh={refresh} changed={changed} renderLayout={layout} openMaterials={()=>setEvidenceOpen(true)} sourceId={sourceId} targetFile={targetFile}/>:layout()}
    <WorkspaceDialog open={queueActionsOpen} onOpenChange={setQueueActionsOpen} title="队列操作"><div className="product-actions">{queueActions}</div></WorkspaceDialog>
    <WorkspaceDialog open={compose} onOpenChange={setCompose} title="提出新的反馈"><Field label="相对于工作目录的目标文件">{p=><Input {...p} value={target} onChange={e=>setTarget(e.target.value)}/>}</Field>{target&&<FeedbackComposer key={target} client={client} root={root} target={{kind:'file',ref:target}} onChanged={a=>{changed();if(a){setCompose(false);select(a);}}}/>}</WorkspaceDialog>
    <WorkspaceDialog open={sharingOpen} onOpenChange={setSharingOpen} title="评审与固定交接"><Button onClick={()=>onSharing({kind:'review',draftKey:crypto.randomUUID()})}>组织一轮评审</Button><Field label="原评审或固定资料地址">{p=><Input {...p} value={fixedAddress} onChange={e=>setFixedAddress(e.target.value)}/>}</Field><div className="product-actions"><Button disabled={!fixedAddress} onClick={()=>onSharing({kind:'review',address:fixedAddress})}>打开评审</Button><Button disabled={!fixedAddress} onClick={()=>onSharing({kind:'fixed',address:fixedAddress})}>读取固定资料</Button></div>{sharing&&<FeedbackSharingWorkspace client={client} root={root} location={sharing} candidates={value} candidatesLoading={!value} candidatesError={error} refresh={refresh} allocateAddress={kind=>(directory==='.'?'':directory+'/')+kind+'-'+crypto.randomUUID()+(kind==='share'?'.json':'.yaml')} onNavigate={onSharing} onOpenFeedback={a=>{select(a);setSharingOpen(false);}} onChanged={changed}/>}</WorkspaceDialog>
  </CurrentFilesProvider>;
}
function LocalSubject({client,root,address,refresh,changed,renderLayout,openMaterials,sourceId,targetFile}:{client:LocalFeedbackClient;root:LocalFeedbackRoot;address:string;refresh:number;changed():void;renderLayout:NonNullable<React.ComponentProps<typeof FileDiscussion>['renderLayout']>;openMaterials():void;sourceId?:string;targetFile:string}){
  const [handlingOpen,setHandlingOpen]=useState(false);
  return <FileDiscussion client={client} root={root} address={address} refresh={refresh} onChanged={changed} layout="discussion" renderLayout={renderLayout} renderHeader={({record})=><div className="local-subject-heading"><div><h2>{record?feedbackTitle({address,title:typeof record.metadata.title==='string'?record.metadata.title:undefined,content:record.content}):'读取原反馈…'}</h2><StatusIndicator label={typeof record?.metadata.status==='string'?feedbackStatusLabel(record.metadata.status):'状态未读取'}/></div><div className="product-actions"><Button variant="primary" aria-label="处理与人工核对" onClick={()=>setHandlingOpen(true)}><ClipboardCheck size={15} aria-hidden="true"/>处理与复核</Button><Button aria-label="证据与材料" onClick={openMaterials}><Layers size={15} aria-hidden="true"/>证据材料</Button>{sourceId&&targetFile&&<a href={'/files?'+new URLSearchParams({source:sourceId,path:targetFile})}>返回原文件</a>}</div></div>} renderHandling={({record,responses,writable})=><WorkspaceDialog open={handlingOpen} onOpenChange={setHandlingOpen} title="处理声明与独立人工复核"><FeedbackDecisionPanel handling={{client,allocateAddress:()=>localFeedbackHandlingAddress(client.binding)}} root={root} record={record} responses={responses} writable={writable} onChanged={changed}/></WorkspaceDialog>}/>;
}

function parseSharing(input: string | null): FeedbackSharingLocation | undefined {
  if (input === null) return undefined;
  if (input.length > 8192) throw new TypeError('Sharing locator is too large.');
  const value = JSON.parse(input) as FeedbackSharingLocation;
  if (!value || !['review', 'compose', 'fixed'].includes(value.kind)) throw new TypeError('Unknown sharing locator.');
  if (value.kind === 'fixed' && (typeof value.address !== 'string' || !value.address)) throw new TypeError('Fixed original address is required.');
  if (value.kind === 'review' && value.address !== undefined && typeof value.address !== 'string') throw new TypeError('Review address is invalid.');
  if (value.kind === 'compose' && (typeof value.draftKey !== 'string' || !value.selection || !['review', 'addresses'].includes(value.selection.kind))) throw new TypeError('Original fixed selection is invalid.');
  return value;
}

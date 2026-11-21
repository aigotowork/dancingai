/** The local product profile composes explicit sources and the original independent readers. */
import {useEffect,useState,useRef} from 'react';
import {useLocation,useNavigate} from 'react-router';
import {Surface,Notice,TaskPage} from '@dancingai/ui';
import {WorkbenchFrame,type ProductArea,workbenchAreas} from '../../../../../src/experience/WorkbenchFrame';
import {CurrentFeedback} from './CurrentFeedback';
import {FilesWorkspace} from './FilesWorkspace';
import {SourceTextWorkspace,SourceSaveRecovery} from './SourceTextWorkspace';
import {History} from './History';
import {Recovery} from './Recovery';
import {LocalPages,type LocalSession} from './LocalPages';
import {ProductPage,CapabilityBoundary} from '../../../../../src/experience/ProductPage';
import type {HostConfiguration} from '../../files/composition/configuration';
import '@dancingai/ui/styles.css';
import '../../../../../src/workbench.css';
import './focused.css';
type Session=LocalSession;
export function FocusedWorkbench(){
  const location=useLocation(),navigate=useNavigate(),remembered=useRef<Partial<Record<ProductArea,string>>>({}),[session,setSession]=useState<Session>(),[configuration,setConfiguration]=useState<HostConfiguration>(),[error,setError]=useState('');
  useEffect(()=>{const controller=new AbortController();const read=async<T,>(url:string):Promise<T>=>{const r=await fetch(url,{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error(`工作台读取不可用（${r.status}）；请使用明确配置启动本地 profile。`);return r.json();};void Promise.all([read<Session>('/api/focused/session'),read<HostConfiguration>('/api/governance/config')]).then(([s,c])=>{setSession(s);setConfiguration(c);},e=>{if(!controller.signal.aborted)setError(String(e));});return()=>controller.abort();},[]);
  const original=location.pathname.startsWith('/projects/'),legacyFile=location.hash.startsWith('#workbench/v1/');
  const route=location.pathname==='/'?'overview':location.pathname.slice(1),area:ProductArea=original?'history':route==='current'||route==='reviews'?'files':workbenchAreas.some(([id])=>id===route)?route as ProductArea:'overview';
  remembered.current[area]=location.pathname+location.search+location.hash;
  const href=(a:ProductArea)=>remembered.current[a]??'/'+a;
  const unavailable=(title:string,detail:string)=><ProductPage title={title} description="按当前本地profile提供能力。"><CapabilityBoundary title={title} profile="本地工作台" description={detail} links={[{href:'/files',label:'打开已配置文件来源',description:'阅读文本、条件保存与文件评审'},{href:'/feedback',label:'继续处理本地反馈',description:'原要求、回复与独立人工复核'}]}/></ProductPage>;
  let content;
  if(error)content=<Notice title="工作台配置不可用" tone="warning">{error}<p>{location.pathname+location.search+location.hash}</p></Notice>;
  else if(!session||!configuration)content=<p role="status">正在连接本地工作台…</p>;
  else if(original||area==='history')content=session.history?<ProductPage className="product-catalogue-page" title="历史记录" description="选择原来源、关闭副本及明确版本，独立读取当时资料。"><History/></ProductPage>:unavailable('历史记录','尚未选择关闭的历史副本。请在启动配置 history 中明确设置来源；原历史深链继续保留。');
  else if(area==='feedback'||route==='reviews'||route==='current'&&new URLSearchParams(location.search).has('workspace'))content=session.current?<CurrentFeedback/>:unavailable('反馈处理','尚未配置当前 Feedback 目录。');
  else if(area==='files')content=legacyFile?<FilesWorkspace/>:session.sourceFiles?<SourceTextWorkspace configuration={configuration} instanceId={session.instanceId}/>:unavailable('文件评审','尚未配置文件 Source。');
  else if(area==='contexts')content=unavailable('现场材料','本地 profile 未配置服务 Context 目录；原文件反馈附件与固定材料可从反馈的“证据与材料”读取。');
  else if(area==='inspection')content=unavailable('在线检查','本地 profile 未配置 Inspection provider；在线检查需要服务工作台的独立 Native 项目准入。');
  else if(area==='recovery')content=<ProductPage className="local-recovery-page" title="操作恢复" description="按原来源核对输入与回执；未知效果保留原义。"><Recovery currentSaves={<SourceSaveRecovery instanceId={session.instanceId}/>}/></ProductPage>;
  else content=<LocalPages area={area} session={session} configuration={configuration}/>;
  if(!error&&session&&configuration&&!original&&(area==='files'||area==='feedback'))content=<TaskPage className="product-task local-workspace-task" heading={<h1>{area==='files'?'文件评审':'反馈处理'}</h1>}>{content}</TaskPage>;
  return <Surface variant="workbench" density="compact" theme="light" className="experience-workbench local-product" onClick={event=>{
    const anchor=(event.target as Element).closest<HTMLAnchorElement>('a[href]');
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!anchor||anchor.hasAttribute('download')||anchor.target)return;
    const url=new URL(anchor.href);if(url.origin!==window.location.origin)return;
    event.preventDefault();navigate(url.pathname+url.search+url.hash);
  }}><WorkbenchFrame area={area} href={href} profile="local" header={<><strong>本地工作台</strong><span className="local-header-meta">{configuration?.label??'本地来源'} · {session?'已连接':'未准入'}</span></>}>{content}</WorkbenchFrame></Surface>;
}

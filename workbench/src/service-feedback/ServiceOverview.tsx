/** @aiPurpose Summarize loaded records and retained requests without inventing global totals. */
import {Notice,RelationLink,StatusIndicator,Fact} from '@dancingai/ui';
import {MessageSquare,Layers,ShieldCheck,RotateCcw} from 'lucide-react';
import {feedbackTitle,feedbackStatusLabel} from '@dancingai/inspection-page/feedback-ui';
import {OverviewLayout,WorkPath} from '../experience/Overview';
import {feedbackCreates} from './FeedbackCreate';
import {submissionState} from './conversations/drafts';
import {ProductPanel} from '../experience/ProductPage';
import {useServiceRead} from './use-service-read';
import type {ServiceAdmission} from './admission';
import {serviceHref,type ServiceLocation} from './navigation';
import {feedbackEditors} from './FeedbackDetail';
import {handlingDrafts} from './handling/HandlingPanel';
/** @aiPurpose Expose current scoped work and original recovery. @aiUsage Supply admitted scope; summaries remain bounded by public reads. */
export function ServiceOverview(props:{admission:ServiceAdmission;location:ServiceLocation}){
 if(!props.location.spaceId)return <Notice title="选择工作范围以读取当前工作">顶部范围只包含当前身份已准入的Space。</Notice>;
 return <ScopedOverview {...props}/>;
}
function ScopedOverview({admission,location}:{admission:ServiceAdmission;location:ServiceLocation}){
 const {value,error}=useServiceRead(`${admission.generation}:${location.spaceId}`,async()=>{
  const [feedback,contexts]=await Promise.allSettled([admission.client.listFeedback({spaceId:location.spaceId,filter:{limit:200}}),admission.client.listContexts({spaceId:location.spaceId,limit:100})]);return {feedback,contexts};
 });

 const feedback=value?.feedback.status==='fulfilled'?value.feedback.value:undefined,contexts=value?.contexts.status==='fulfilled'?value.contexts.value:undefined;
 const original=(key:string)=>{try{return JSON.parse(key)[0]===admission.namespace;}catch{return false;}};
 const unknown=feedbackEditors.entries().filter(([key])=>original(key)).reduce((n,[,d])=>n+d.attempts.filter(a=>a.state==='unknown').length,0)+handlingDrafts.entries().filter(([key,d])=>original(key)&&d.attempt?.result?.state==='unknown').length+feedbackCreates.entries().filter(([key,d])=>original(key)&&d.attempt&&['unknown','partial'].includes(submissionState(d.attempt.result))).length;
 const stats=[{title:'载入的反馈',value:feedback?.items.length,Icon:MessageSquare,area:'feedback'},{title:'等待核对',value:feedback?.items.filter(i=>i.status==='addressed').length,Icon:ShieldCheck,area:'feedback'},{title:'保存的现场',value:contexts?.items.length,Icon:Layers,area:'contexts'},{title:'原结果待核对',value:unknown,Icon:RotateCcw,area:'recovery'}] as const;
 const metrics=stats.map(({title,value,Icon,area})=><ProductPanel key={title} title={title} actions={<Icon size={18}/>}><strong className="product-stat-value">{value??'—'}</strong><RelationLink href={serviceHref(location,{area})} title={area==='recovery'?'核对原请求':area==='contexts'?'阅读固定材料':'打开反馈队列'}/></ProductPanel>);
 const attention=<ProductPanel title="继续处理反馈" data-ui-block="overview-attention" meta={feedback?`${feedback.items.length}条已载入`:'正在读取'}>{value?.feedback.status==='rejected'?<Notice title="反馈摘要不可读" tone="warning">{String(value.feedback.reason)}</Notice>:feedback?.items.slice(0,6).map(item=><RelationLink key={item.address} href={serviceHref(location,{area:'feedback',feedbackId:item.address,conversationId:'',collection:'annotations'})} title={feedbackTitle({address:item.address,title:item.title,content:item.preview?.text})} description={feedbackStatusLabel(item.status)} icon={<MessageSquare size={16}/>}/>)}{feedback&&!feedback.items.length&&<p>本次范围中尚无反馈摘要。</p>}</ProductPanel>;
 const path=<WorkPath steps={[{title:'查找反馈',href:serviceHref(location,{area:'feedback'}),description:'选择原要求'},{title:'阅读现场',href:serviceHref(location,{area:'contexts'}),description:'固定材料与缺项'},{title:'报告处理',href:serviceHref(location,{area:'feedback'}),description:'原反馈内独立说明'},{title:'人工核对',href:serviceHref(location,{area:'feedback'}),description:'对照依据作决定'}]}/>;
 return <>{error&&<Notice title="概览读取失败" tone="warning">{error}</Notice>}<OverviewLayout metrics={metrics} coverage={<p className="product-overview-coverage">仅为本次载入摘要：反馈最多200条{feedback&&!feedback.complete?'（未完整）':''}，现场最多100份{contexts&&!contexts.complete?'（未完整）':''}。待核对操作仅来自本窗口，包含未知与部分保存的提交。</p>} attention={attention} path={path} connection={<ServiceOverviewConnection admission={admission} location={location}/>} retained={<ServiceOverviewRetained contexts={contexts} failed={value?.contexts.status==='rejected'} location={location}/>}/></>;
}
function ServiceOverviewConnection({admission,location}:{admission:ServiceAdmission;location:ServiceLocation}){
 const discovery=admission.client.discovery,space=discovery.spaces.find(item=>item.id===location.spaceId);
 return <ProductPanel title="连接状态" data-ui-block="overview-connection" meta={<StatusIndicator label="HTTP已准入" tone="success"/>}><dl className="product-overview-connection"><Fact label="反馈服务">{discovery.server.name}</Fact><Fact label="当前身份">{discovery.actor.displayName??discovery.actor.id}</Fact><Fact label="原范围">{space?.name??location.spaceId}</Fact><Fact label="Native项目">{discovery.inspection?'已配置 · 独立准入':'未配置'}</Fact><Fact label="项目源码">在文件页核对可用来源</Fact></dl><RelationLink href={serviceHref(location,{area:'connections'})} title="核对连接与权限"/></ProductPanel>;
}
type ContextCatalogue=Awaited<ReturnType<ServiceAdmission['client']['listContexts']>>;
function ServiceOverviewRetained({contexts,failed,location}:{contexts?:ContextCatalogue;failed:boolean;location:ServiceLocation}){
 const recent=contexts?[...contexts.items].sort((a,b)=>b.summary.capturedAt.localeCompare(a.summary.capturedAt)).slice(0,3):[];
 return <ProductPanel title="最近留存" data-ui-block="overview-retained" meta="本次载入的现场">{recent.map(item=><RelationLink key={item.resourceAddress} href={serviceHref(location,{area:'contexts',resource:item.resourceAddress})} title={item.summary.label} description={item.summary.capturedAt} icon={<Layers size={16}/>}/>)}{failed?<Notice title="现场目录不可读" tone="warning">未以样本或其他来源替代。</Notice>:contexts&&!recent.length?<p>本次范围未载入固定现场。</p>:!contexts?<p role="status">正在读取原现场目录…</p>:null}{contexts?.unavailable?<StatusIndicator label={`${contexts.unavailable}份材料不可用`} tone="warning"/>:null}<p className="product-overview-retained-note">仅按本次载入采集时间排列；不代表全局最新或Review历史。</p><RelationLink href={serviceHref(location,{area:'history'})} title="打开原历史入口" description="按实际Native模式与独立准入读取"/></ProductPanel>;
}

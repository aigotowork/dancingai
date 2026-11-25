/** @aiPurpose Compose admitted conversation, Annotation and resource readers into one continuous workspace. */
import {useState} from 'react';
import {Field, Select, Notice, TaskPage} from '@dancingai/ui';
import {useService, ServiceAccessNotice} from '../../../workbench/src/service-feedback/admission';
import {serviceLocation, serviceHref} from '../../../workbench/src/service-feedback/navigation';
import {FeedbackList, FeedbackFilters} from '../../../workbench/src/service-feedback/FeedbackList';
import {FeedbackDetail} from '../../../workbench/src/service-feedback/FeedbackDetail';
import {ConversationWorkspace} from '../../../workbench/src/service-feedback/conversations/ConversationWorkspace';
import {ContextBrowser} from '../../../workbench/src/service-feedback/ContextBrowser';
import {NativeInspection} from '../../../workbench/src/service-feedback/NativeInspection';
import {ResourceLayout} from '../../../workbench/src/service-feedback/layouts/ResourceLayout';
import {ServicePages} from '../../../workbench/src/service-feedback/ServicePages';
import '../../../workbench/src/service-feedback/service.css';
import '../../../workbench/src/service-feedback/product.css';

/** @aiPurpose Select a scope within admitted discovery. @aiUsage Mount in the shell; changing scope clears object selection. */
export function ServiceScope({hash}:{hash:string}) {
  const admission=useService();
  if(!admission)return <strong className="service-scope-empty">服务工作台</strong>;
  const location=serviceLocation(hash),spaces=admission.client.discovery.spaces;
  if(!location.spaceId&&spaces.length===1)location.spaceId=spaces[0].id;
  return <div className="service-scope"><Field label="工作范围">{props=><Select {...props} value={spaces.some(s=>s.id===location.spaceId)?location.spaceId:''} onChange={event=>{window.location.hash=serviceHref(location,{spaceId:event.target.value,feedbackId:'',conversationId:'',resource:'',returnFeedbackId:'',sessionId:'',page:1});}}><option value="">选择范围</option>{spaces.map(space=><option key={space.id} value={space.id}>{space.name}{!space.capabilities.reply&&!space.capabilities.setStatus&&!space.capabilities.handling?' · 只读':''}</option>)}</Select>}</Field></div>;
}

/** @aiPurpose Register complete service tasks and their real public readers. @aiUsage Supply the live hash; authority comes only from ServiceBoundary. */
export function ServiceWorkbench({hash}: {hash: string}) {
  const admission = useService(), [revision, setRevision] = useState(0);
  if (!admission) return <TaskPage className="product-task" heading={<h1>连接工作台</h1>}><ServiceAccessNotice/><p role="status">连接服务后选择工作范围。</p></TaskPage>;
  const location = serviceLocation(hash), spaces = admission.client.discovery.spaces;
  if (!location.spaceId && spaces.length === 1) location.spaceId = spaces[0].id;
  const space = spaces.find(value => value.id === location.spaceId);
  const changed = () => setRevision(value => value + 1);
  const collection = <FeedbackList admission={admission} location={location} revision={revision}/>;
  const auxiliary = !['feedback','contexts','history'].includes(location.area);
  if(auxiliary)return <ServicePages admission={admission} location={location}/>;
  return <TaskPage className="product-task service-workbench" heading={<h1>{location.area==='contexts'?'现场材料':location.area==='history'?'历史记录':'反馈处理'}</h1>}>
    {!space ? <Notice title={location.spaceId ? '原范围不在当前准入中' : '选择工作范围'}>服务只显示当前身份可访问的范围。</Notice> : location.area === 'contexts' ? <ContextBrowser key={`${admission.generation}:${space.id}`} admission={admission} location={location}/> : location.area === 'history' ? <div className="service-inspection-workspace"><NativeInspection key={`${admission.generation}:${space.id}`} admission={admission} location={location}/></div> : location.conversationId ? <ConversationWorkspace key={`${admission.generation}:${space.id}:${location.conversationId}`} admission={admission} location={location} revision={revision} collection={collection} onChanged={changed}/> : location.feedbackId ? <FeedbackDetail key={`${admission.generation}:${space.id}:${location.feedbackId}`} collection={collection} admission={admission} location={location} onChanged={changed}/> : <ResourceLayout toolbar={<FeedbackFilters location={location} onChanged={changed}/>} collection={collection}/>}
  </TaskPage>;
}

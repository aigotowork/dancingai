import {useRecoveryController} from '../product/application/recovery-controller';
/** @aiPurpose Reconcile original in-window requests through their public recovery contracts. */
import {useRef,useState} from 'react';
import {Panel,PanelBody,ListDetail,CollectionRow,ObjectHeader,ReaderSurface,CodeBlock,Fact,Empty,RelationLink,StatusIndicator,Notice,Button} from '@dancingai/ui';
import type {ServiceAdmission} from './admission';
import {serviceHref,type ServiceLocation} from './navigation';
import {feedbackEditors} from './FeedbackDetail';
import {handlingDrafts} from './handling/HandlingPanel';
import {feedbackCreates} from './FeedbackCreate';
import {submissionState} from './conversations/drafts';
import {requestReturnLocation} from './recovery/request-location';
import {recoverMutation,recoverHandling,recoverSubmission} from './recovery/results';
/** @aiPurpose Expose retained batch, reply and handling requests for lookup. @aiUsage Reads only matching admission memory; never dispatches or substitutes a new request. */
export function ServiceRecovery({admission,location}:{admission:ServiceAdmission;location:ServiceLocation}) {
  const {pane,heading,directory,busy,message,entries,item,lookup,choose,back}=useRecoveryController({admission,location});
  return <div className="product-recovery-task"><div className="product-boundary-note">只核对原请求回执。输入和原身份保持冻结，partial / unknown 保留原含义；不会重发。</div>{message&&<Notice title="原回执核对" tone="warning">{message}</Notice>}
  <ListDetail variant="panels" activePane={pane} listLabel="本窗口原请求" detailLabel="原输入与回执" list={<Panel fit="container" title="本窗口原请求" meta={`${entries.length}条`}><div className="product-collection-rows" ref={directory}>{entries.map(e=><CollectionRow key={e.id} title={e.title} description={e.id} selected={e.id===item?.id} onClick={()=>choose(e.id)} meta={<StatusIndicator label={e.state} tone={e.state==='unknown'||e.state==='partial'?'warning':'neutral'}/>}/>)}{!entries.length&&<Empty title="尚无保留的原请求">本窗口执行明确的反馈操作后，原输入与结果会在这里保留。</Empty>}</div></Panel>}
  detail={<Panel fit="container" title="原输入与回执" actions={<Button className="product-directory-button" variant="quiet" onClick={back}>返回原请求目录</Button>}>{item?<><ObjectHeader variant="panel" headingRef={heading} title={item.title} eyebrow="REQUEST / 原操作" description={item.id} status={<StatusIndicator label={item.state} tone={item.state==='unknown'||item.state==='partial'?'warning':'neutral'}/>} actions={<Button disabled={!!busy||item.disabled} onClick={()=>void lookup(item.id,item.apply,item.spaceId)}>{busy===item.id?'正在核对…':'核对原请求回执'}</Button>}/><ReaderSurface label="冻结的原输入与结果" footer={<RelationLink href={serviceHref(requestReturnLocation(admission.namespace,item.id)??location,{area:'feedback',spaceId:item.spaceId,feedbackId:item.feedbackId,conversationId:'conversationId' in item?item.conversationId:requestReturnLocation(admission.namespace,item.id)?.conversationId??''})} title={'conversationId' in item&&item.conversationId?"打开原会话":item.feedbackId?"返回原反馈与独立人工复核":"返回原反馈队列"} description={item.feedbackId}/>}><><dl><Fact label="原服务">{admission.client.discovery.server.id}</Fact><Fact label="原范围">{item.spaceId}</Fact><Fact label="原反馈">{item.feedbackId}</Fact></dl><CodeBlock label="冻结原输入" value={JSON.stringify(item.input,null,2)}/><CodeBlock label="原结果与分步状态" value={JSON.stringify(item.result??{state:'pending'},null,2)}/></></ReaderSurface></>:<PanelBody><Empty title="选择原请求">核对结果只更新匹配的原操作，不创建替代请求。</Empty><RelationLink href={serviceHref(location,{area:'feedback'})} title="打开反馈队列"/></PanelBody>}</Panel>}/></div>;
}

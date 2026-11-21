/** @aiPurpose Compose canonical handling decisions with literal UI recovery and independent human review. */
import {createCompactId} from '@dancingai/ui/dom';
import {useEffect, useRef, useState} from 'react';
import {Button, Field, Input, Textarea, Select, Notice, CodeBlock, StatusIndicator} from '@dancingai/ui';
import {currentDecisionActions, readCurrentHandling} from '@dancingai/feedback/model/decisions';
import type {CurrentRecord} from '@dancingai/feedback/model';
import type {ResponseMatch} from '@dancingai/feedback/service';
import type {FeedbackDecisionCompareResult, FeedbackHandlingInput, FeedbackHandlingResult, FeedbackDecisionInput} from '@dancingai/api/feedback';
import type {ServiceAdmission} from '../admission';
import type {ServiceLocation} from '../navigation';
import {createDraftMemory} from '../recovery/drafts';
import {recoverHandling} from '../recovery/results';
import {rememberRequestLocation} from '../recovery/request-location';

export {handlingDrafts,type HandlingActivity} from '../../product/application/handling-controller';
import {useHandlingController,type HandlingActivity} from '../../product/application/handling-controller';
const labels={report:'报告已处理',confirm:'确认解决',reopen:'继续处理'};
const effects={not_attempted:'尚未提交',none:'没有写入',saved:'已保存',unknown:'结果未知'};
/** @aiPurpose Preserve canonical basis/actions/results behind local disclosure. @aiUsage Closing the enclosing dialog must keep this component mounted. */
export function HandlingPanel({admission, location, record, responses, identity, onChanged, onActivityChange,writable=true}: {admission: ServiceAdmission; location: ServiceLocation; record: CurrentRecord; responses: ResponseMatch[]; identity: string; onChanged(): void; writable?:boolean; onActivityChange?(value:HandlingActivity):void}) {
  const {draft,basis,comparison,busy,confirmed,setConfirmed,error,actions,facts,processing,edit,observe,compare,submit,lookup,result,clearable,setBasis,setComparison}=useHandlingController({admission,location,record,responses,identity,onChanged,onActivityChange,writable});
  return <section className="service-handling" aria-label="处理声明与人的核对">
    {facts.map(item => item.value.kind === 'ordinary' ? null : item.value.kind === 'invalid' ? <p role="alert" key={item.address}>{item.value.reason}</p> : <article key={item.address}><strong>{item.value.record.metadata.handling.kind === 'processing' ? '处理声明' : item.value.record.metadata.handling.choice === 'confirm' ? '人的核对：确认解决' : '人的核对：继续处理'}</strong><p>{item.value.record.content}</p><details><summary>当时的依据</summary><pre>{JSON.stringify(item.value.record.metadata.handling.basis,null,2)}</pre></details></article>)}
    {error && <p role="alert">{error}</p>}
    {!draft.attempt ? <>
      {!writable&&<Notice title="当前范围只读">可独立读取和比较原依据；处理声明与人工决定没有写入权限。</Notice>}
      <Field label="处理说明依据">{props => <Select {...props} disabled={busy} value={draft.processing} onChange={event => {edit({processing:event.target.value}); setBasis(undefined); setComparison(undefined);}}><option value="">未选择处理声明</option>{processing.map(item => <option key={item.address} value={item.address}>{item.value.kind === 'handling' ? item.value.record.content : item.address}</option>)}</Select>}</Field>
      <Button disabled={busy} onClick={() => void observe()}>读取核对依据</Button>
      {basis && <section aria-label="本次核对依据"><h4>原反馈要求</h4><p>{basis.feedback.content}</p>{basis.processing && <><h4>所选处理说明</h4><p>{basis.processing.content}</p></>}<p>{basis.materials.length} 份材料描述；原字节未固定保存。</p>{basis.materials.map((material,index) => <p key={index}>{material.address ?? material.ref}：{material.content.state === 'verified' ? '已读取并核对摘要' : material.content.state === 'external' ? '外部地址未读取' : material.content.error.message}</p>)}<Button disabled={busy} onClick={() => void compare()}>核对依据变化</Button>{comparison && <BasisComparison result={comparison}/>}</section>}
      {writable&&<>
      <Field label="记录人">{props => <Input {...props} value={draft.author} disabled={busy} onChange={event => edit({author:event.target.value})}/>}</Field>
      <Field label="处理或核对说明">{props => <Textarea {...props} rows={3} value={draft.explanation} disabled={busy} onChange={event => edit({explanation:event.target.value})}/>}</Field>
      <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)}/>我已对照原要求、处理说明和材料作出核对决定</label>
      <div className="service-queues">{actions.map(action => <Button key={action} disabled={!writable || busy || !basis || !draft.author.trim() || !draft.explanation.trim() || action !== 'report' && !confirmed || action === 'confirm' && !basis.processing} onClick={() => void submit(action)}>{labels[action]}</Button>)}</div>
      {!actions.length && <p>当前自定义状态未定义处理动作，保留原值。</p>}
      </>}
    </> : <Notice title={!result && busy ? '正在保存处理操作' : !result || result.state === 'unknown' ? '原处理结果未知' : result.state === 'refused' ? '原处理未开始' : result.result.ok ? '处理记录与状态均已保存' : '处理操作部分完成或未完成'} tone={!result || result.state === 'unknown' ? 'warning' : 'info'}>
      {result?.state === 'refused' && <p>{result.message}</p>}{result?.state === 'returned' && <><ul>{result.result.steps.map((step,index) => <li key={index}>{step.kind === 'record' ? '说明记录' : '当前状态'}：{effects[step.effect]}{step.error && ` · ${step.error.message}`}</li>)}</ul>{!result.result.ok && <p role="alert">{result.result.error.message}</p>}</>}
      <details><summary>原输入与结果</summary><pre>{JSON.stringify(draft.attempt,null,2)}</pre></details>
      <Button disabled={busy} onClick={() => void lookup()}>核对原处理回执</Button>
      {clearable && <Button disabled={busy} onClick={() => {edit({attempt:undefined,explanation:''}); setBasis(undefined); setComparison(undefined);}}>开始新的处理操作</Button>}
    </Notice>}
  </section>;
}

/** Project only original comparison facts; unchanged gaps still remain unavailable evidence. */
function BasisComparison({result}:{result:FeedbackDecisionCompareResult}) {
  const states={unchanged:'未变化',changed:'有变化',unavailable:'不可核对'};
  return <section className="service-basis-comparison" aria-label="依据比较结果">
    <StatusIndicator label={!result.ok?'未能核对依据':result.value.unchanged?'比较结果未变化':'比较结果有变化'} tone={!result.ok?'warning':result.value.unchanged?'success':'warning'}/>
    {!result.ok?<p role="alert">{result.error.message}</p>:<ul>{result.value.sources.map((source,index)=><li key={'source-'+index}><div className="service-basis-fact"><strong>{source.kind==='feedback'?'原反馈':'处理声明'}</strong><StatusIndicator label={states[source.state]}/></div><p className="service-basis-address">{source.address}</p>{source.change&&<p>{source.change==='status-only'?'仅普通状态变化':'内容或元数据变化'}</p>}{source.currentStatus&&<p>当前普通状态：{source.currentStatus}</p>}{source.error&&<p>{source.error.message}</p>}</li>)}{result.value.materials.map((material,index)=><li key={'material-'+index}><div className="service-basis-fact"><strong>材料 {index+1}</strong><StatusIndicator label={material.unchanged?'未变化':'有变化'}/></div><p className="service-basis-address">{material.current.address??material.current.ref}</p><p>{material.current.content.state==='verified'?`已核对 ${material.current.content.byteLength} 字节 · ${material.current.content.digest}`:material.current.content.state==='external'?'外部地址未读取':`材料不可读取：${material.current.content.error.message}`}</p></li>)}</ul>}
    <details><summary>完整原比较结果</summary><CodeBlock label="完整原比较结果" value={JSON.stringify(result,null,2)}/></details>
  </section>;
}

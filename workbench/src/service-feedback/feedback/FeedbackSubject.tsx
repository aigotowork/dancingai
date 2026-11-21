/** @aiPurpose Render the current feedback's identity and discussion using canonical record and handling presentation. */
import {useState} from 'react';
import type {CurrentRecord} from '@dancingai/feedback/model';
import {readCurrentHandling} from '@dancingai/feedback/model/decisions';
import {RecordContent, Coverage, feedbackTitle, feedbackStatusLabel} from '@dancingai/inspection-page/feedback-ui';
import {Badge, Button, Notice} from '@dancingai/ui';
import {ArrowLeft, ClipboardCheck, Layers, Ellipsis, RefreshCw} from 'lucide-react';
import type {ServiceAdmission} from '../admission';
import {serviceHref, type ServiceLocation} from '../navigation';
import {FeedbackEvidence, feedbackReferences} from './FeedbackEvidence';
import {useServiceRead} from '../use-service-read';
import type {FeedbackSubjectViewProps,FeedbackReadingViewProps} from './feedback-view.contract';
import {useNarrowPane} from '../layouts/WorkspacePane';

type FeedbackRead = Awaited<ReturnType<ServiceAdmission['client']['readFeedback']>>;

/** @aiPurpose Show the actual body and discussion while a same-subject refresh retains its current observation. @aiUsage A replaced key must never supply old data here. */
export function FeedbackReading({value,error,refreshing,discussion}:FeedbackReadingViewProps) {
  return <div data-ui-block="feedback-reading" aria-busy={refreshing}>
    {error && <Notice title="原反馈读取失败" tone="warning" role="alert">{error}</Notice>}
    {!value && !error && <p role="status">正在读取原反馈…</p>}
    {value && <><section className="feedback-requirement" aria-label="原反馈要求"><h3>原反馈</h3><RecordContent value={value.record}/></section>{discussion}</>}
  </div>;
}

/** @aiPurpose Keep subject, target and actions visible together. @aiUsage The caller supplies actions already authorized by the current service capabilities. */
export function FeedbackSubject({record, location, heading, handling, handlingWritable=true,evidence, evidenceCount, incompleteEvidence, more, refreshing, refresh}:FeedbackSubjectViewProps) {
  const metadata = record?.metadata, status = typeof metadata?.status === 'string' ? metadata.status : undefined;
  const narrow = useNarrowPane('(max-width: 759px)'), [provenanceOpen, setProvenanceOpen] = useState(false);
  const title = record ? feedbackTitle({address:record.address,title:typeof metadata?.title === 'string' ? metadata.title : undefined,description:typeof metadata?.description === 'string' ? metadata.description : undefined,content:record.content}) : '阅读与处理';
  const target = record && feedbackReferences(record).target;
  return <header data-ui-block="feedback-subject" className="feedback-subject-header">
    <div className="feedback-subject-context"><a href={serviceHref(location,{feedbackId:'',conversationId:''})}><ArrowLeft size={14} aria-hidden="true"/>返回反馈列表</a>{record && <Badge tone={status === 'resolved' ? 'success' : status === 'addressed' ? 'warning' : 'neutral'}>{feedbackStatusLabel(status)}</Badge>}</div>
    <h2 ref={heading} tabIndex={-1}>{title}</h2>
    <details className="feedback-subject-provenance" open={!narrow || provenanceOpen} onToggle={event => {if (narrow) setProvenanceOpen(event.currentTarget.open);}}>
      <summary>目标与材料</summary><p className="feedback-subject-target">{target ?? '原目标未提供；完整记录可在正文元数据中查阅。'}</p>
      {evidenceCount && <div className="feedback-subject-materials"><span>{evidenceCount}</span></div>}
    </details>
    {incompleteEvidence && <Badge tone="warning">材料读取不完整</Badge>}
    <div className="feedback-subject-actions">{handling && <Button variant={handlingWritable?"primary":"secondary"} onClick={handling} aria-label={handlingWritable?"处理与人工核对":"读取与比较处理依据"} aria-haspopup="dialog"><ClipboardCheck size={15} aria-hidden="true"/>{handlingWritable?'处理与复核':'核对依据'}</Button>}<Button className="feedback-evidence-access" onClick={evidence} aria-label="证据与材料" aria-haspopup="dialog"><Layers size={15} aria-hidden="true"/>证据材料</Button><Button variant="quiet" onClick={more} aria-label="更多操作" title="更多操作" aria-haspopup="dialog"><Ellipsis size={17} aria-hidden="true"/></Button><Button className="feedback-refresh-access" variant="quiet" aria-label="刷新原反馈" title="刷新原反馈" pending={refreshing} onClick={refresh}><RefreshCw size={15} aria-hidden="true"/></Button></div>
  </header>;
}

/** @aiPurpose Keep unreadable or partial discussion distinct from an empty conversation. @aiUsage Records and coverage are consumed directly from the current public read. */
export function FeedbackDiscussion({admission, location, responses}: {admission:ServiceAdmission; location:ServiceLocation; responses: FeedbackRead['discussion']['responses']}) {
  const incomplete = 'error' in responses || !responses.coverage.complete || responses.coverage.truncated || responses.relations.validity !== 'valid' || responses.observations?.some(item => item.stale);
  return <section data-ui-component="feedback-discussion" className="feedback-discussion" aria-label="当前回复"><div className="service-section-heading"><h3>讨论与处理记录</h3>{!('error' in responses) && <span className="service-read-note">本次载入 {responses.items.length} 条</span>}</div>
    {incomplete && <div className="feedback-coverage-warning"><Coverage label="回复" value={responses}/></div>}
    {!incomplete && <details className="feedback-coverage"><summary>讨论读取范围</summary><Coverage label="回复" value={responses}/></details>}
    {!('error' in responses) && !responses.items.length && <p className="service-read-note">本次读取尚无讨论记录。</p>}
    {!('error' in responses) && responses.items.map(item => {
      const record = item.read.state === 'valid' ? item.read.record : undefined;
      const handling = record && readCurrentHandling(record);
      return <div className="feedback-discussion-entry" key={item.address}>
        <div className="feedback-discussion-attribution">{record && <span>{typeof record.metadata.author === 'string' ? record.metadata.author : '记录人未提供'}</span>}{handling?.kind === 'handling' && <Badge tone={handling.record.metadata.handling.kind === 'processing' ? 'warning' : 'info'}>{handling.record.metadata.handling.kind === 'processing' ? '处理声明' : handling.record.metadata.handling.choice === 'confirm' ? '人工确认解决' : '人工继续处理'}</Badge>}{handling?.kind === 'invalid' && <span role="alert">{handling.reason}</span>}</div>
        <RecordContent value={item.read}/>
        {record && <ResponseMaterials admission={admission} location={location} responseId={record.address}/>}
      </div>;
    })}
  </section>;
}

function ResponseMaterials({admission, location, responseId}: {admission:ServiceAdmission; location:ServiceLocation; responseId:string}) {
  const [open, setOpen] = useState(false);
  return <details className="feedback-response-materials" onToggle={event => setOpen(event.currentTarget.open)}><summary>此回复的原材料</summary>{open && <ResponseEvidence admission={admission} location={{...location,feedbackId:responseId,returnFeedbackId:location.feedbackId}}/>}</details>;
}

function ResponseEvidence({admission, location}: {admission:ServiceAdmission; location:ServiceLocation}) {
  const {value,error} = useServiceRead(`${admission.generation}:${location.spaceId}:${location.feedbackId}`, () => admission.client.readFeedback({spaceId:location.spaceId,feedbackId:location.feedbackId}));
  // Context links retain the selected Annotation as the return subject; resource reads use the Response owner.
  return value ? <FeedbackEvidence admission={admission} location={location} returnFeedbackId={location.returnFeedbackId || undefined} value={value}/> : <p role={error ? 'alert' : 'status'}>{error ?? '正在读取回复材料…'}</p>;
}

/** @aiPurpose Present API-authored Context relations and actual attachment bytes beside the current feedback. */
import {useEffect, useRef, useState} from 'react';
import {Button, Field, Select, Notice} from '@dancingai/ui';
import type {CurrentRecord} from '@dancingai/feedback/model';
import type {FeedbackAttachmentLink} from '@dancingai/api/feedback';
import type {ServiceAdmission} from '../admission';
import {serviceHref, type ServiceLocation} from '../navigation';
import {ContextReading} from '../contexts/ContextReading';
import {contextEvidenceViews,contextViewKey} from '../contexts/view-memory';

type FeedbackRead = Awaited<ReturnType<ServiceAdmission['client']['readFeedback']>>;
const object = (value: unknown): value is Record<string,unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

/** @aiPurpose Decode only explicit API-authored provenance as view data. @aiUsage These references still require independently authorized public reads. */
export function feedbackReferences(record: CurrentRecord) {
  const metadata = record.metadata.feedbackService;
  if (!object(metadata)) return {target: undefined, contexts: []};
  const target = object(metadata.target) && typeof metadata.target.ref === 'string' ? metadata.target.ref : undefined;
  const contexts = Array.isArray(metadata.contextRefs) ? metadata.contextRefs.flatMap((item, index) => {
    if (!object(item) || !object(item.reference) || typeof item.reference.resourceAddress !== 'string') return [];
    const summary=object(item.reference.summary)?item.reference.summary:undefined;
    return [{resource:item.reference.resourceAddress, label:typeof summary?.label==='string'?summary.label:`原上下文 #${typeof item.markerId === 'number' ? item.markerId : index + 1}`,visual:Array.isArray(summary?.lanes)&&summary.lanes.includes('visual')}];
  }) : [];
  return {target, contexts};
}

/** @aiPurpose Keep actual evidence reads local to the selected feedback. @aiUsage The enclosing persistent pane owns drawer visibility, not this component's state. */
export function FeedbackEvidence({admission, location, value, returnFeedbackId = location.feedbackId}: {admission: ServiceAdmission; location: ServiceLocation; value: FeedbackRead; returnFeedbackId?:string}) {
  const refs = value.record.state === 'valid' ? feedbackReferences(value.record.record).contexts : [];
  const viewKey=contextViewKey(admission,location.spaceId,'evidence',location.feedbackId);
  const {selected,view}=contextEvidenceViews.use(viewKey,()=>({selected:'',view:refs.length?'context':'attachments'}));
  const setSelected=(selected:string)=>contextEvidenceViews.set(viewKey,{...contextEvidenceViews.get(viewKey),selected});
  const setView=(view:'context'|'attachments')=>contextEvidenceViews.set(viewKey,{...contextEvidenceViews.get(viewKey),view});
  const resource = refs.some(item => item.resource === selected) ? selected : refs[0]?.resource;
  return <div data-ui-block="feedback-evidence" className="feedback-evidence">
    <div className="service-evidence-tabs" role="group" aria-label="证据类型"><Button variant="quiet" aria-pressed={view === 'context'} onClick={() => setView('context')}>Context · {refs.length}</Button><Button variant="quiet" aria-pressed={view === 'attachments'} onClick={() => setView('attachments')}>附件 · {value.attachments.items.length}</Button></div>
    {!value.attachments.complete && <Notice title="材料读取不完整" tone="warning">{value.attachments.message ?? '部分材料未载入；已知材料仍可读取。'}</Notice>}
    <section hidden={view !== 'context'} aria-label="关联 Context">
      {resource ? <>
        <Field label="反馈引用的 Context">{props => <Select {...props} value={resource} onChange={event => setSelected(event.target.value)}>{refs.map((item,index) => <option key={`${item.resource}:${index}`} value={item.resource}>{item.label}</option>)}</Select>}</Field>
        <a className="service-evidence-link" href={serviceHref(location,{area:'contexts',resource,returnFeedbackId})}>在材料页打开并保留返回</a>
        <ContextReading key={resource} admission={admission} spaceId={location.spaceId} resource={resource} initialLane={refs.find(item=>item.resource===resource)?.visual?'visual':'summary'}/>
        <details><summary>原材料地址</summary><code>{resource}</code></details>
      </> : <p className="service-read-note">这条反馈没有明确引用的 Context。可从材料目录独立查阅，不按名称猜测关联。</p>}
    </section>
    <section hidden={view !== 'attachments'} aria-label="附件材料"><h3>原反馈附件</h3>
      {!value.attachments.items.length && <p className="service-read-note">{value.attachments.complete ? '未提供附件。' : '当前未载入附件，不能据此断言没有材料。'}</p>}
      <ul className="service-attachment-list">{value.attachments.items.map((item,index) => <li key={`${item.resourceId ?? item.ref}:${index}`}><Attachment item={item} admission={admission} location={location}/></li>)}</ul>
    </section>
  </div>;
}

function Attachment({item, admission, location}: {item: FeedbackAttachmentLink; admission: ServiceAdmission; location: ServiceLocation}) {
  const [loaded, setLoaded] = useState<{url:string; mediaType:string}>(), [error, setError] = useState(''), [pending, setPending] = useState(false);
  const active = useRef(true), inFlight = useRef(false);
  useEffect(() => {active.current = true; return () => {active.current = false;};}, []);
  useEffect(() => () => {if (loaded) URL.revokeObjectURL(loaded.url);}, [loaded]);
  async function read() {
    if (!item.resourceId || inFlight.current || !admission.isCurrent()) return;
    inFlight.current = true; setPending(true); setError('');
    try {
      const value = await admission.client.readAttachment({spaceId:location.spaceId, feedbackId:location.feedbackId, resourceId:item.resourceId});
      if (!active.current || !admission.isCurrent()) return;
      const bytes = Uint8Array.from(atob(value.bytesBase64), character => character.charCodeAt(0));
      setLoaded({url:URL.createObjectURL(new Blob([bytes], {type:value.mediaType})),mediaType:value.mediaType});
    } catch(error) {if (active.current && admission.isCurrent()) setError(String(error));}
    finally {inFlight.current = false; if (active.current) setPending(false);}
  }
  return <article className="service-attachment"><strong>{item.name ?? item.ref}</strong><span className="service-read-note">{item.mediaType ?? '类型未提供'}</span>
    {item.error ? <p role="alert">{item.error}</p> : loaded ? <a href={loaded.url} download={item.name ?? 'attachment'}>下载原材料</a> : <Button pending={pending} disabled={!item.resourceId} onClick={() => void read()}>{pending ? '正在读取…' : '读取材料'}</Button>}
    {!item.resourceId && !item.error && <p className="service-read-note">没有可读取的服务资源标识；保留原引用。</p>}
    {error && <p role="alert">{error}</p>}{loaded && /^image\/(png|jpeg|webp)$/.test(loaded.mediaType) && <img className="service-attachment-image" src={loaded.url} alt={item.name ?? '原反馈材料'}/>}
  </article>;
}

/** @aiPurpose Preserve the approved feedback reading hierarchy against the native conversation model and the same owned source as the actual Workbench. */
import {useEffect, useRef, useState, type ReactNode} from 'react';
import {ArrowLeft, ClipboardCheck, Layers, Ellipsis, RefreshCw, MessageSquare, Code2} from 'lucide-react';
import {Badge, Button, Empty, Field, Notice, SearchField, Select, SubjectLayout, TaskPage, WorkspaceLayout} from '@dancingai/ui';
import {RecordContent, Coverage, feedbackTitle, feedbackStatusLabel, selectFeedbackSummaries, type FeedbackQueue} from '@dancingai/inspection-page/feedback-ui';
import {readCurrentHandling} from '@dancingai/feedback/model/decisions';
import type {CurrentRecord} from '@dancingai/feedback/model';
import {WorkspaceDialog} from '../src/experience/WorkspaceDialog';
import {useServiceRead} from '../src/service-feedback/use-service-read';
import {serviceLocation, type ServiceLocation} from '../src/service-feedback/navigation';
import {useFeedbackDetailController} from '../src/service-feedback/FeedbackDetail';
import {FeedbackCreate} from '../src/service-feedback/FeedbackCreate';
import {FeedbackComposer, FeedbackMoreActions} from '../src/service-feedback/feedback/FeedbackEditor';
import {FeedbackEvidence, feedbackReferences} from '../src/service-feedback/feedback/FeedbackEvidence';
import {HandlingPanel, type HandlingActivity} from '../src/service-feedback/handling/HandlingPanel';
import type {FeedbackMock} from '../src/service-feedback/feedback/feedback-mock';
import type {FeedbackSource} from '../src/service-feedback/feedback/feedback-view.contract';
import './reference.css';

type Props = {source: FeedbackMock; location: ServiceLocation; onNavigate(next: ServiceLocation): void};
type SourceProps = Omit<Props, 'source'> & {source: FeedbackSource};
type ConversationRead = Awaited<ReturnType<FeedbackSource['client']['readConversation']>>;
type Conversation = Extract<ConversationRead, {ok: true}>['value'];
type FeedbackRead = Awaited<ReturnType<FeedbackSource['client']['readFeedback']>>;
const initialDisclosure = () => new URLSearchParams(window.location.search).get('disclosure') ?? '';
const titleFor = (record: CurrentRecord) => feedbackTitle({address: record.address, title: typeof record.metadata.title === 'string' ? record.metadata.title : undefined, content: record.content});
const statusFor = (record: CurrentRecord) => typeof record.metadata.status === 'string' ? record.metadata.status : undefined;

/** @aiUsage Mount inside the same admitted source and WorkbenchFrame as candidate. This is an independent prototype-derived Block composition, sharing the accepted canonical Layout, Context reader and actual mutation controller. */
export function FeedbackReference(props: Props) {
  const [revision, setRevision] = useState(0);
  const changed = () => setRevision(value => value + 1);
  const queue = <ReferenceQueue {...props} revision={revision}/>;
  return <div className="feedback-reference" data-reference-baseline={props.source.fixture.baselineId} onClick={event => {
    const anchor = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (anchor?.hash.startsWith('#/')) {event.preventDefault(); props.onNavigate(serviceLocation(anchor.hash));}
  }}>
    <TaskPage className="product-task service-workbench" data-ui-layout="task-page" heading={<h1>反馈处理</h1>}>{props.location.conversationId ? <ReferenceConversation {...props} queue={queue} revision={revision} changed={changed}/> : props.location.feedbackId ? <ReferenceDetail key={`${props.source.generation}:${props.location.spaceId}:${props.location.feedbackId}`} {...props} queue={queue} changed={changed}/> : <ReferenceLayout {...props} queue={queue} changed={changed}><Empty title="从队列选择一项">搜索和筛选作用于本次载入摘要。</Empty></ReferenceLayout>}</TaskPage>
  </div>;
}

function ReferenceFilters({source, location, onNavigate, changed}: SourceProps & {changed(): void}) {
  const change = (patch: Partial<ServiceLocation>) => onNavigate({...location, ...patch});
  return <div className="feedback-reference-filters" data-ui-block="feedback-filters">
    <Select aria-label="反馈集合视图" value={location.collection} onChange={event => change({collection: event.target.value === 'annotations' ? 'annotations' : 'conversations', page: 1, filter: {...location.filter, queue: 'all'}})}><option value="conversations">会话</option><option value="annotations">全部独立评论</option></Select>
    <SearchField label="搜索已载入摘要" placeholder="搜索反馈…" value={location.filter.search} onValueChange={search => change({page: 1, filter: {...location.filter, search}})}/>
    {location.collection === 'annotations' && <Select aria-label="按当前状态筛选" value={location.filter.queue} onChange={event => change({page: 1, filter: {...location.filter, queue: event.target.value as FeedbackQueue}})}><option value="all">全部状态</option><option value="open">需处理</option><option value="addressed">待核对</option><option value="resolved">已解决</option><option value="unclassified">自定义状态</option></Select>}
    <FeedbackCreate location={location} onChanged={changed}/>
  </div>;
}

function ReferenceQueue(props: SourceProps & {revision: number}) {
  return props.location.collection === 'annotations' ? <ReferenceAnnotations {...props}/> : <ReferenceConversations {...props}/>;
}
function ReferenceAnnotations({source, location, onNavigate, revision}: SourceProps & {revision: number}) {
  const reading = useServiceRead(`${source.generation}:${location.spaceId}:${revision}`, () => source.client.listFeedback({spaceId: location.spaceId, filter: {limit: 200}}), true);
  const selected = reading.value && selectFeedbackSummaries(reading.value.items, location.filter);
  const pages = Math.max(1, Math.ceil((selected?.items.length ?? 0) / 25)), page = Math.min(pages, location.page);
  return <ReferenceQueueFrame {...{location, onNavigate, page, pages}} count={reading.value?.items.length} incomplete={reading.value && !reading.value.complete} refresh={reading.refresh} error={reading.error} pending={!reading.value} empty={Boolean(reading.value && !selected?.items.length)}>
    {selected?.items.slice((page - 1) * 25, page * 25).map(item => <button className="feedback-reference-row" key={item.address} data-selected={item.address === location.feedbackId} aria-current={item.address === location.feedbackId ? 'true' : undefined} onClick={() => onNavigate({...location, feedbackId: item.address, conversationId: ''})}>
      <span className="feedback-reference-row-meta"><span>{item.address}</span><time>{item.created_at?.slice(0, 10)}</time></span>
      <strong>{feedbackTitle({address: item.address, title: item.title, description: item.description, content: item.preview?.text})}</strong>
      <span className="feedback-reference-row-target"><Code2 size={13}/>{item.target?.ref ?? item.target?.address ?? '原目标未提供'}</span>
      <span className="feedback-reference-row-meta"><Badge tone={item.status === 'resolved' ? 'success' : item.status === 'addressed' ? 'warning' : 'neutral'}>{feedbackStatusLabel(item.status)}</Badge>{item.omittedFields.length > 0 && <span>摘要缺项</span>}</span>
    </button>)}
  </ReferenceQueueFrame>;
}
function ReferenceConversations({source, location, onNavigate, revision}: SourceProps & {revision: number}) {
  const reading = useServiceRead(`${source.generation}:${location.spaceId}:${revision}`, () => source.client.listConversations({spaceId: location.spaceId, limit: 200}), true);
  const value = reading.value && !('error' in reading.value) ? reading.value : undefined;
  const search = location.filter.search.trim().toLocaleLowerCase();
  const items = value?.items.filter(item => !search || [item.address, item.title, item.description, item.preview?.text].some(text => text?.toLocaleLowerCase().includes(search))) ?? [];
  const pages = Math.max(1, Math.ceil(items.length / 25)), page = Math.min(pages, location.page);
  return <ReferenceQueueFrame {...{location, onNavigate, page, pages}} count={value?.items.length} incomplete={value && !value.coverage.complete} refresh={reading.refresh} error={reading.error ?? (reading.value && 'error' in reading.value ? reading.value.error.message : undefined)} pending={!reading.value} empty={Boolean(value && !items.length)}>
    {items.slice((page - 1) * 25, page * 25).map(item => <button className="feedback-reference-row" key={item.address} data-selected={item.address === location.conversationId} aria-current={item.address === location.conversationId ? 'true' : undefined} onClick={() => onNavigate({...location, conversationId: item.address, feedbackId: ''})}>
      <span className="feedback-reference-row-meta"><span>{item.address}</span><time>{item.created_at?.slice(0, 10)}</time></span><strong>{feedbackTitle({address: item.address, title: item.title, content: item.preview?.text})}</strong><span className="feedback-reference-row-target">{item.preview?.text ?? item.address}</span>
    </button>)}
  </ReferenceQueueFrame>;
}
function ReferenceQueueFrame({location, onNavigate, count, incomplete, refresh, error, pending, empty, page, pages, children}: Pick<SourceProps, 'location' | 'onNavigate'> & {count?: number; incomplete?: boolean; refresh(): void; error?: string; pending: boolean; empty: boolean; page: number; pages: number; children: ReactNode}) {
  return <section className="feedback-reference-queue" data-ui-block="feedback-queue" aria-label="反馈队列">
    <header><span>{count === undefined ? '反馈队列' : `已载入 ${count} ${location.collection === 'conversations' ? '个会话' : '条'}`}</span><Button variant="quiet" aria-label="刷新反馈" onClick={refresh}><RefreshCw size={14}/></Button></header>
    <p className="feedback-reference-coverage">仅筛选本次摘要 · 最多200条{incomplete ? ' · 未完整载入' : ''}</p>
    <div className="feedback-reference-queue-scroll">{error ? <Notice title="队列读取失败" tone="warning">{error}</Notice> : pending ? <p role="status">正在读取反馈…</p> : children}
      {empty && <Empty title="本次读取中没有匹配的反馈" actions={<Button onClick={() => onNavigate({...location, page: 1, filter: {queue: 'all', search: ''}})}>清除筛选</Button>}/>}
    </div>
    {pages > 1 && <nav className="feedback-reference-pagination" aria-label="已载入反馈分页"><Button disabled={page <= 1} onClick={() => onNavigate({...location, page: page - 1})}>上一页</Button><span>{page} / {pages}</span><Button disabled={page >= pages} onClick={() => onNavigate({...location, page: page + 1})}>下一页</Button></nav>}
  </section>;
}

function ReferenceConversation(props: SourceProps & {queue: ReactNode; revision: number; changed(): void}) {
  const {source, location, revision} = props;
  const reading = useServiceRead(`${source.generation}:${location.spaceId}:${location.conversationId}:${revision}`, () => source.client.readConversation({spaceId: location.spaceId, conversationId: location.conversationId}), true);
  const value = reading.value?.ok ? reading.value.value : undefined;
  const members = value && !('error' in value.members) ? [...value.members.items].sort((a, b) => a.position - b.position) : [];
  const valid = members.filter(item => item.read.state === 'valid' && item.read.record.metadata.schema === 'feedback-annotation');
  const first = valid[0]?.read, selected = location.feedbackId || (first?.state === 'valid' ? first.record.address : '');
  const header = value && <ReferenceConversationHeader {...props} value={value} selected={selected} refresh={reading.refresh}/>;
  return value && valid.some(item => item.read.state === 'valid' && item.read.record.address === selected) ? <ReferenceDetail key={`${source.generation}:${location.spaceId}:${selected}`} {...props} location={{...location, feedbackId: selected}} conversation={header}/> : <ReferenceLayout {...props}><div className="feedback-reference-missing">{header}{reading.error || reading.value && !reading.value.ok ? <Notice title="会话读取失败" tone="warning">{reading.error ?? (reading.value && !reading.value.ok ? reading.value.error.message : '')}</Notice> : !value ? <p role="status">正在读取会话…</p> : <Notice title={location.feedbackId ? '所选评论未在本次成员读取中确认' : '暂无可读取的评论'}>保留原评论地址；可从成员中选择已确认的评论。</Notice>}</div></ReferenceLayout>;
}
function ReferenceConversationHeader({value, selected, location, onNavigate, refresh, changed}: Pick<SourceProps, 'location' | 'onNavigate'> & {value: Conversation; selected: string; refresh(): void; changed(): void}) {
  const members = !('error' in value.members) ? [...value.members.items].sort((a, b) => a.position - b.position) : [];
  return <section className="feedback-reference-conversation" data-ui-block="feedback-conversation" aria-label="当前会话">
    <div className="feedback-reference-conversation-heading"><strong>{titleFor(value.review)}</strong><FeedbackCreate location={location} conversationId={location.conversationId} onChanged={changed}/><Button variant="quiet" aria-label="刷新当前会话" onClick={refresh}><RefreshCw size={14}/></Button></div>
    <div className="feedback-reference-progress"><span>待处理 {value.progress.open}</span><span>待审查 {value.progress.addressed}</span><span>已关闭 {value.progress.resolved}</span>{value.progress.unclassified > 0 && <span>自定义 {value.progress.unclassified}</span>}{value.progress.unavailable > 0 && <span>不可用 {value.progress.unavailable}</span>}</div>
    <Field label="会话内评论">{field => <Select {...field} value={selected} onChange={event => onNavigate({...location, feedbackId: event.target.value})}>{members.map(item => {
      const record = item.read.state === 'valid' ? item.read.record : undefined, annotation = record?.metadata.schema === 'feedback-annotation';
      return <option key={`${item.position}:${item.ref}`} value={record?.address ?? item.ref} disabled={!annotation}>{item.position + 1}. {record ? titleFor(record) : item.ref} · {record ? feedbackStatusLabel(statusFor(record)) : item.read.state}</option>;
    })}</Select>}</Field>
    {'error' in value.members ? <p role="alert">{value.members.error.message}</p> : !value.members.coverage.complete && <p className="feedback-reference-coverage">会话成员未完整载入。</p>}
  </section>;
}

function ReferenceLayout({source, location, onNavigate, queue, changed, children, evidence, evidenceOpen = false, setEvidenceOpen}: SourceProps & {queue: ReactNode; changed(): void; children: ReactNode; evidence?: ReactNode; evidenceOpen?: boolean; setEvidenceOpen?(open: boolean): void}) {
  return <WorkspaceLayout data-ui-layout="feedback-workspace" className="feedback-reference-workspace" toolbar={<ReferenceFilters {...{source, location, onNavigate, changed}}/>} queue={queue} queueLabel="反馈队列" detailLabel="反馈正文与讨论" evidence={evidence} evidenceLabel="原现场与材料" evidenceTriggerLabel="材料" evidenceOpen={evidenceOpen} onEvidenceOpenChange={setEvidenceOpen}>{children}</WorkspaceLayout>;
}
function ReferenceDetail(props: SourceProps & {queue: ReactNode; changed(): void; conversation?: ReactNode}) {
  const {source, location, conversation} = props;
  const c = useFeedbackDetailController({admission: source, location, onChanged: props.changed});
  const [handling, setHandling] = useState(initialDisclosure() === 'handling'), [more, setMore] = useState(initialDisclosure() === 'more'), [evidence, setEvidence] = useState(initialDisclosure() === 'evidence');
  const [activity, setActivity] = useState<HandlingActivity>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {heading.current?.focus();}, []);
  const record = c.record, metadata = record?.metadata, refs = record ? feedbackReferences(record) : undefined;
  const status = record ? statusFor(record) : undefined;
  const discussion = c.value?.discussion.responses;
  return <ReferenceLayout {...props} evidence={<div>{c.value ? <FeedbackEvidence admission={source} location={location} value={c.value}/> : <p role="status">正在读取材料引用…</p>}</div>} evidenceOpen={evidence} setEvidenceOpen={setEvidence}>
    <SubjectLayout className="feedback-reference-subject" header={<>{conversation}<header className="feedback-reference-subject-heading" data-ui-block="feedback-subject">
      <div className="feedback-reference-subject-kicker"><Button variant="quiet" onClick={() => props.onNavigate({...location, feedbackId: '', conversationId: ''})}><ArrowLeft size={14}/>反馈列表</Button><span>{location.feedbackId}</span><Badge tone={status === 'resolved' ? 'success' : status === 'addressed' ? 'warning' : 'neutral'}>{feedbackStatusLabel(status)}</Badge><Button variant="quiet" aria-label="更多操作" onClick={() => setMore(true)}><Ellipsis size={17}/></Button></div>
      <h2 ref={heading} tabIndex={-1}>{record ? titleFor(record) : '阅读与处理'}</h2>
      <div className="feedback-reference-byline"><span>{typeof metadata?.author === 'string' ? metadata.author : '记录人未提供'}</span><span>{typeof metadata?.created_at === 'string' ? metadata.created_at : ''}</span><span>{refs?.target}</span></div>
      <div className="feedback-reference-subject-actions"><Button variant={c.capabilities.handling ? 'primary' : 'secondary'} disabled={!record} onClick={() => setHandling(true)}><ClipboardCheck size={15}/>{c.capabilities.handling ? '处理与复核' : '核对依据'}</Button><Button aria-label="证据与材料" onClick={() => setEvidence(true)}><Layers size={15}/>证据材料</Button><Button variant="quiet" aria-label="刷新原反馈" pending={c.refreshing} onClick={c.refresh}><RefreshCw size={15}/></Button></div>
      {activity && <Notice title={activity === 'saved' ? '处理记录与状态均已保存' : activity === 'pending' ? '处理操作提交中' : activity === 'unknown' ? '原处理结果未知' : activity === 'refused' ? '原处理未开始' : '处理操作部分完成或未完成'} tone={activity === 'unknown' || activity === 'partial' ? 'warning' : 'info'}><Button variant="quiet" onClick={() => setHandling(true)}>查看处理依据与原结果</Button></Notice>}
    </header></>} editor={<section className="feedback-reference-reply"><FeedbackComposer editor={c.editor} blocked={c.blocked} writable={c.capabilities.reply} available={Boolean(record)} checking={c.checking} update={c.update} submit={() => void c.submit('reply')} lookup={attempt => void c.lookup(attempt)}/></section>}>
      <div className="feedback-reference-reading" data-ui-block="feedback-reading" data-reference-ready={c.value ? 'true' : undefined}>
        {c.error && <Notice title="原反馈读取失败" tone="warning">{c.error}</Notice>}{!c.value && !c.error && <p role="status">正在读取原反馈…</p>}
        {c.value && <><section className="feedback-reference-body" aria-label="原反馈要求"><h3>问题描述</h3><ReferenceRecord value={c.value.record}/>{refs?.contexts.map(ref => <Button className="feedback-reference-context" key={ref.resource} onClick={() => props.onNavigate({...location, area: 'contexts', resource: ref.resource, returnFeedbackId: location.feedbackId})}><Layers size={18}/><span><strong>{ref.label} · 采集现场</strong><small>{ref.resource}</small></span></Button>)}</section>
          {discussion && <section className="feedback-reference-discussion" aria-label="当前回复"><header><h3><MessageSquare size={15}/>讨论与处理记录</h3><span>{!('error' in discussion) ? `本次载入 ${discussion.items.length} 条` : '未完整载入'}</span></header>
            <details><summary>讨论读取范围</summary><Coverage label="回复" value={discussion}/></details>
            {'error' in discussion || !discussion.coverage.complete ? <Notice title="讨论读取不完整" tone="warning">已知记录仍可阅读，未载入不表示没有回复。</Notice> : null}
            {!('error' in discussion) && discussion.items.map(item => {const response = item.read.state === 'valid' ? item.read.record : undefined, handling = response && readCurrentHandling(response); return <article className="feedback-reference-comment" key={item.address}><header><strong>{typeof response?.metadata.author === 'string' ? response.metadata.author : '记录人未提供'}</strong><span>{item.address}</span>{handling?.kind === 'handling' && <Badge>{handling.record.metadata.handling.kind === 'processing' ? '处理声明' : handling.record.metadata.handling.choice === 'confirm' ? '人工确认解决' : '人工继续处理'}</Badge>}</header><ReferenceRecord value={item.read}/>{response && <ReferenceResponseMaterials source={source} location={location} responseId={response.address}/>}</article>;})}
            {!('error' in discussion) && !discussion.items.length && <p>本次读取尚无讨论记录。</p>}
          </section>}
        </>}
      </div>
    </SubjectLayout>
    <WorkspaceDialog open={handling} onOpenChange={setHandling} title="处理声明与人的核对" description="报告处理保留处理说明；确认解决或继续处理需要人独立对照依据。" className="feedback-handling-dialog" data-ui-block="feedback-handling-dialog">{record && <HandlingPanel admission={source} location={location} record={record} responses={discussion && !('error' in discussion) ? discussion.items : []} identity={c.identity} onChanged={c.changed} writable={c.capabilities.handling} onActivityChange={setActivity}/>}</WorkspaceDialog>
    <WorkspaceDialog open={more} onOpenChange={setMore} title="当前反馈的更多操作" data-ui-block="feedback-more-dialog"><FeedbackMoreActions admission={source} location={location} editor={c.editor} blocked={c.blocked} writable={Boolean(record) && c.capabilities.setStatus} checking={c.checking} update={c.update} submit={() => void c.submit('status')} lookup={attempt => void c.lookup(attempt)} refreshing={c.refreshing} refresh={c.refresh}/></WorkspaceDialog>
  </ReferenceLayout>;
}
function ReferenceRecord({value}: {value: FeedbackRead['record']}) {
  return value.state === 'valid' && typeof value.record.content === 'string' ? <div className="feedback-reference-record">{value.record.content.split(/\n\n+/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div> : <RecordContent value={value}/>;
}
function ReferenceResponseMaterials({source, location, responseId}: {source: FeedbackSource; location: ServiceLocation; responseId: string}) {
  const [open, setOpen] = useState(false);
  return <details data-ui-block="feedback-response-materials" onToggle={event => setOpen(event.currentTarget.open)}><summary>此回复的原材料</summary>{open && <ReferenceResponseEvidence source={source} location={location} responseId={responseId}/>}</details>;
}
function ReferenceResponseEvidence({source, location, responseId}: {source: FeedbackSource; location: ServiceLocation; responseId: string}) {
  const responseLocation = {...location, feedbackId: responseId, returnFeedbackId: location.feedbackId};
  const reading = useServiceRead(`${source.generation}:${location.spaceId}:${responseId}`, () => source.client.readFeedback({spaceId: location.spaceId, feedbackId: responseId}));
  return reading.value ? <FeedbackEvidence admission={source} location={responseLocation} returnFeedbackId={location.feedbackId} value={reading.value}/> : <p role={reading.error ? 'alert' : 'status'}>{reading.error ?? '正在读取回复材料…'}</p>;
}

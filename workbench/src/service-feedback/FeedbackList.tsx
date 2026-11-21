/** @aiPurpose Present actual loaded feedback summaries without changing the selected subject during filtering. */
import {useEffect, useRef} from 'react';
import {Button, SearchField, QueueItem, StatusIndicator, Select} from '@dancingai/ui';
import {FeedbackCreate} from './FeedbackCreate';
import {RefreshCw, Search} from 'lucide-react';
import {selectFeedbackSummaries, feedbackTitle, feedbackStatusLabel, feedbackQueueLabels, type FeedbackQueue} from '@dancingai/inspection-page/feedback-ui';
import {serviceHref, type ServiceLocation} from './navigation';
import type {ServiceAdmission} from './admission';
import {useServiceRead} from './use-service-read';
import {ConversationList} from './conversations/ConversationList';

/** @aiPurpose Keep bounded search, paging and literal record links together. @aiUsage revision requests a fresh list after an observed mutation. */
export function FeedbackList({admission, location, revision}: {admission: ServiceAdmission; location: ServiceLocation; revision: number}) {
  return location.collection === 'conversations' ? <ConversationList admission={admission} location={location} revision={revision}/> : <AnnotationList admission={admission} location={location} revision={revision}/>;
}

function AnnotationList({admission, location, revision}: {admission: ServiceAdmission; location: ServiceLocation; revision: number}) {
  const key = JSON.stringify([admission.generation,location.spaceId]);
  const {value, error, refresh} = useServiceRead(key, () => admission.client.listFeedback({spaceId: location.spaceId, filter: {limit: 200}}), true);
  const previousRevision = useRef(revision);
  useEffect(() => {if (previousRevision.current !== revision) {previousRevision.current = revision; refresh();}}, [revision]);
  const result = value && selectFeedbackSummaries(location.filter.queue==='closed'?value.items.filter(item=>item.status==='closed'):value.items,
    {...location.filter,queue:location.filter.queue==='closed'?'all':location.filter.queue}), pages = Math.max(1, Math.ceil((result?.items.length ?? 0) / 25));
  const page = Math.min(pages, location.page), root = useRef<HTMLElement>(null), previous = useRef(location.feedbackId);
  useEffect(() => {if (previous.current && !location.feedbackId) root.current?.querySelector<HTMLElement>(`button[data-feedback-id="${CSS.escape(previous.current)}"]`)?.focus(); previous.current = location.feedbackId;}, [location.feedbackId]);
  const navigate = (change: Partial<ServiceLocation>) => {window.location.hash = serviceHref(location, change);};
  return <section data-ui-block="feedback-queue" ref={root} aria-label="反馈集合">
    <div className="service-section-heading product-queue-heading"><span>{value ? `已载入 ${value.items.length} 条` : '反馈队列'}</span><Button variant="quiet" aria-label="刷新反馈" title="刷新反馈" onClick={refresh}><RefreshCw size={14} aria-hidden="true"/></Button></div>
    <p className="service-read-note service-collection-coverage" data-incomplete={value && !value.complete}>仅筛选本次摘要 · 最多 200 条{value && !value.complete ? ' · 集合未完整载入' : ''}</p>
    {error ? <p role="alert">{error}</p> : !value ? <p role="status">正在读取反馈…</p> : <>
      <ul className="service-feedback-rows">{result?.items.slice((page - 1) * 25, page * 25).map(item => <li key={item.address}><QueueItem selected={location.feedbackId === item.address} onClick={() => navigate({feedbackId:item.address,conversationId:''})} data-feedback-id={item.address} title={feedbackTitle({address:item.address,title:item.title,description:item.description,content:item.preview?.text})} meta={<time>{item.created_at?.slice(0,10)}</time>} status={<StatusIndicator label={feedbackStatusLabel(item.status)} tone={item.status === 'resolved' ? 'success' : item.status === 'addressed' ? 'warning' : 'neutral'}/>} description={item.preview?.text ?? item.target?.ref ?? item.target?.address ?? '未提供目标摘要'}>{(item.model !== 'supported' || item.omittedFields.length > 0) && <small>摘要存在缺项 · {item.model}</small>}</QueueItem></li>)}</ul>

      {!result?.items.length && <div className="service-collection-empty"><p role="status">本次读取中没有匹配的反馈。</p>{(location.filter.search || location.filter.queue !== 'all') && <Button onClick={() => navigate({filter:{queue:'all',search:''},page:1})}>清除筛选</Button>}</div>}
      {pages > 1 && <nav className="service-queues product-queue-pagination" aria-label="已载入反馈分页"><Button disabled={page <= 1} onClick={() => navigate({page: page - 1})}>上一页</Button><span>{page} / {pages}</span><Button disabled={page >= pages} onClick={() => navigate({page: page + 1})}>下一页</Button></nav>}
    </>}
  </section>;
}

/** @aiPurpose Keep collection mode, search and creation reachable at every width. @aiUsage onChanged refreshes authoritative observations after a submission. */
export function FeedbackFilters({location,onChanged}:{location:ServiceLocation;onChanged?():void}) {
 const navigate=(change:Partial<ServiceLocation>)=>{window.location.hash=serviceHref(location,change);};
 return <div data-ui-block="feedback-filters" className="product-feedback-filters"><Select aria-label="反馈集合视图" value={location.collection} onChange={event=>navigate({collection:event.target.value as ServiceLocation['collection'],filter:{...location.filter,queue:'all'},page:1})}><option value="conversations">会话</option><option value="annotations">全部独立评论</option></Select><SearchField icon={<Search size={15}/>} label="搜索已载入摘要" placeholder="搜索反馈…" value={location.filter.search} onValueChange={search=>navigate({filter:{...location.filter,search},page:1})}/>{location.collection==='annotations'&&<Select aria-label="按当前状态筛选" value={location.filter.queue} onChange={e=>navigate({filter:{...location.filter,queue:e.target.value as FeedbackQueue},page:1})}>{(['all','open','addressed','resolved','closed','unclassified'] as FeedbackQueue[]).map(q=><option key={q} value={q}>{feedbackQueueLabels[q]}</option>)}</Select>}<FeedbackCreate location={location} onChanged={onChanged}/></div>;
}

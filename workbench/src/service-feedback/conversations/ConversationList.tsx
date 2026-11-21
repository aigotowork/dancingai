/** @aiPurpose Read authoritative conversation summaries independently of the individual Annotation index. */
import {useEffect, useRef} from 'react';
import {Button, QueueItem} from '@dancingai/ui';
import {RefreshCw} from 'lucide-react';
import {feedbackTitle} from '@dancingai/inspection-page/feedback-ui';
import type {ServiceAdmission} from '../admission';
import {serviceHref, type ServiceLocation} from '../navigation';
import {useServiceRead} from '../use-service-read';

/** @aiPurpose Keep source coverage, bounded search and selection visible without inferring group state. @aiUsage revision refreshes authoritative summaries after mutations. */
export function ConversationList({admission, location, revision}: {admission: ServiceAdmission; location: ServiceLocation; revision: number}) {
  const {value, error, refresh} = useServiceRead(`${admission.generation}:${location.spaceId}`, () => admission.client.listConversations({spaceId:location.spaceId, limit:200}), true);
  const previous = useRef(revision);
  useEffect(() => {if (previous.current !== revision) {previous.current = revision; refresh();}}, [revision]);
  const search = location.filter.search.trim().toLocaleLowerCase(), loaded = value && !('error' in value) ? value : undefined;
  const items = loaded?.items.filter(item => !search || [item.address,item.title,item.description,item.preview?.text].some(text => text?.toLocaleLowerCase().includes(search))) ?? [];
  const pages = Math.max(1, Math.ceil(items.length / 25)), page = Math.min(pages, location.page);
  function navigate(change: Partial<ServiceLocation>) {window.location.hash = serviceHref(location, change);}
  return <section data-ui-block="feedback-queue" aria-label="反馈会话集合">
    <div className="service-section-heading product-queue-heading"><span>{loaded ? `已载入 ${loaded.items.length} 个会话` : '反馈会话'}</span><Button variant="quiet" aria-label="刷新会话" title="刷新会话" onClick={refresh}><RefreshCw size={14} aria-hidden="true"/></Button></div>
    <p className="service-read-note service-collection-coverage" data-incomplete={loaded && !loaded.coverage.complete}>仅搜索已载入会话摘要 · 最多200个{loaded && !loaded.coverage.complete ? ' · 集合未完整载入' : ''}</p>
    {error || value && 'error' in value ? <p role="alert">{error ?? (value && 'error' in value ? value.error.message : '')}</p> : !loaded ? <p role="status">正在读取会话…</p> : <>
      <ul className="service-feedback-rows">{items.slice((page - 1) * 25, page * 25).map(item => <li key={item.address}><QueueItem selected={location.conversationId === item.address} data-conversation-id={item.address} onClick={() => navigate({conversationId:item.address,feedbackId:''})} title={feedbackTitle({address:item.address,title:item.title,description:item.description,content:item.preview?.text})} meta={<time>{item.created_at?.slice(0,10)}</time>} description={item.preview?.text ?? item.address}>{item.model !== 'supported' && <small>摘要存在缺项 · {item.model}</small>}</QueueItem></li>)}</ul>
      {!items.length && <div className="service-collection-empty"><p role="status">本次读取中没有匹配的会话。</p>{search && <Button onClick={() => navigate({filter:{...location.filter,search:''},page:1})}>清除筛选</Button>}</div>}
      {pages > 1 && <nav className="service-queues product-queue-pagination" aria-label="已载入会话分页"><Button disabled={page <= 1} onClick={() => navigate({page:page - 1})}>上一页</Button><span>{page} / {pages}</span><Button disabled={page >= pages} onClick={() => navigate({page:page + 1})}>下一页</Button></nav>}
    </>}
  </section>;
}

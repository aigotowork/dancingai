/** @aiPurpose Present a task-oriented feedback collection with honest local filtering and host-owned route continuity. */
import {Badge, Button, Field, Input} from '@dancingai/ui';
import type {CurrentRecordSummary} from '@dancingai/feedback/service';
import {FeedbackTime, FeedbackIdentity, feedbackStatusTone} from './experience-presentation.js';
import {Coverage} from './CurrentRead.js';
import {feedbackQueueLabels, feedbackStatusLabel, feedbackTitle, selectFeedbackSummaries} from './experience-model.js';
import type {FeedbackCollectionProps, FeedbackQueue} from './experience-contracts.js';
import './experience.css';

const queues: FeedbackQueue[] = ['open', 'addressed', 'resolved', 'closed', 'all', 'unclassified'];
/** @aiPurpose Let people find a feedback object by meaning, target and current state. @aiUsage Borrow canonical summaries; controlled filter and exact href preserve return navigation. Errors and partial coverage remain visible. */
export function FeedbackCollection({value, loading, error, filter, onFilterChange, selected, href, onSelect, pagination}: FeedbackCollectionProps) {
  const result = value && !('error' in value) ? selectFeedbackSummaries(value.items, filter) : undefined;
  const pageSize = pagination && Number.isSafeInteger(pagination.pageSize) && pagination.pageSize > 0 ? pagination.pageSize : Math.max(1, result?.items.length ?? 1);
  const pages = Math.max(1, Math.ceil((result?.items.length ?? 0) / pageSize));
  const page = pagination && Number.isSafeInteger(pagination.page) ? Math.max(1, Math.min(pages, pagination.page)) : 1;
  const visible = result?.items.slice((page - 1) * pageSize, page * pageSize) ?? [];
  const titles = new Map<string, number>();
  for (const item of result?.items ?? []) {const title = feedbackTitle({address: item.address, title: item.title, description: item.description, content: item.preview?.text}); titles.set(title, (titles.get(title) ?? 0) + 1);}
  const limited = value && !('error' in value) && (!value.coverage.complete || value.coverage.truncated || value.coverage.omissions.length > 0 || value.diagnostics.length > 0 || value.observations?.some(item => item.stale) || ['invalid', 'incomplete'].includes(value.relations.validity));
  function changeFilter(next: FeedbackCollectionProps['filter']) {pagination?.onPageChange(1); onFilterChange(next);}
  return <section className="current-files feedback-collection" aria-label="反馈集合" aria-busy={loading || undefined}>
    <header><h2>反馈</h2></header>
    <div className="feedback-filters"><Field label="搜索已载入摘要">{control => <Input {...control} type="search" value={filter.search} onChange={event => changeFilter({...filter, search: event.target.value})}/>}</Field>
      <div className="feedback-queues" role="group" aria-label="按当前状态筛选">{queues.map(queue => <Button key={queue} variant="quiet" aria-pressed={filter.queue === queue} onClick={() => changeFilter({...filter, queue})}>{feedbackQueueLabels[queue]}{result ? ` (${result.counts[queue]})` : ''}</Button>)}</div>
    </div>
    <div className="feedback-collection-coverage"><p className="feedback-reading-note">仅筛选已载入摘要，不搜索未读取的正文或回复。</p>
      {value && (('error' in value || limited) ? <Coverage label="反馈" value={value}/> : <details><summary>读取范围</summary><Coverage label="反馈" value={value}/></details>)}
    </div>
    {loading && <p role="status">正在读取反馈…</p>}{error && <p role="alert">反馈读取失败：{error}</p>}
    {result && <>{!result.items.length ? <p role="status">{result.counts.all ? '已载入反馈中没有匹配项，请调整筛选。' : '本次读取范围内暂无反馈。'}</p> : <>
      <div className="feedback-column-head" aria-hidden="true"><div><span>意见摘要</span><span>针对的对象</span><span>当前状态</span><span>创建时间</span></div><span>详情</span></div>
      <ul className="feedback-items">{visible.map(item => {
        const title = feedbackTitle({address: item.address, title: item.title, description: item.description, content: item.preview?.text});
        return <li key={item.address} data-selected={selected === item.address || undefined}>
          <a className="feedback-item-link" href={href(item.address)} aria-current={selected === item.address ? 'page' : undefined} onClick={event => {if (onSelect && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {event.preventDefault(); onSelect(item.address);}}}>
            <span className="feedback-item-summary"><strong>{title}</strong>
              {item.preview?.text && item.description && <span className="feedback-item-preview">{item.preview.text}{item.preview.truncated ? '…' : ''}</span>}
              {(titles.get(title) ?? 0) > 1 && <span className="feedback-item-location">{item.address}</span>}
              <SummaryGaps item={item}/>
            </span>
            <span className="feedback-item-target">{item.target?.address ?? item.target?.ref ?? '目标摘要未提供'}</span>
            <span className="feedback-item-status"><Badge tone={feedbackStatusTone(item.status)}>{feedbackStatusLabel(item.status)}</Badge></span>
            <span className="feedback-item-time"><FeedbackTime value={item.created_at}/></span>
          </a>
          <details className="feedback-row-details"><summary aria-label={`${title}：来源与完整摘要`}>资料</summary><div>
            <p>{item.description || title}</p>{item.preview?.text && <p>{item.preview.text}{item.preview.truncated ? '…' : ''}</p>}
            <FeedbackIdentity address={item.address} author={item.author} createdAt={item.created_at}/>
            {item.resourceCount !== undefined && <p>引用 {item.resourceCount} 份材料</p>}
            {item.target && <p>目标：{item.target.address ?? item.target.ref ?? '未提供'} · 目标读取：{item.target.resolution === 'unchecked' ? '尚未核对' : item.target.resolution}</p>}
          </div></details>
        </li>;
      })}</ul></>}</>}
    {result && pagination && <nav aria-label="已载入反馈分页" className="feedback-queues"><Button disabled={page === 1} onClick={() => pagination.onPageChange(page - 1)}>上一页</Button><span role="status">第 {page} / {pages} 页 · {result.items.length} 条匹配</span><Button disabled={page === pages} onClick={() => pagination.onPageChange(page + 1)}>下一页</Button></nav>}
  </section>;
}

const fieldLabels: Record<string, string> = {description: '标题', status: '状态', author: '作者', role: '角色', created_at: '创建时间', preview: '正文摘要', 'target.ref': '目标引用', 'target.address': '目标地址'};
function SummaryGaps({item}: {item: CurrentRecordSummary}) {
  const targetIssue = item.target && !['resolved', 'unchecked'].includes(item.target.resolution);
  return <>{targetIssue && <span className="feedback-summary-gap">目标读取：{item.target!.resolution}</span>}
    {item.model !== 'supported' && <span className="feedback-summary-gap">记录模型需核对：{item.model}</span>}
    {!!item.omittedFields.length && <span className="feedback-summary-gap">摘要缺项：{item.omittedFields.map(field => fieldLabels[field] ?? field).join('、')}</span>}</>;
}

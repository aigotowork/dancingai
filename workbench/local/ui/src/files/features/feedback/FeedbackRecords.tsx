/** @aiPurpose Render bounded original Feedback summaries as compact object rows with exact native links. */
import type {CurrentQueryResponse, CurrentRecordSummary} from '@dancingai/feedback/service';
import {Coverage} from '@dancingai/inspection-page/feedback-ui';
import {Disclosure, PathText} from '../../design-system/index.js';
import {FeedbackStatus, feedbackSummary} from './presentation.js';

/** @aiPurpose Keep list presentation local while queries and full discussion stay with their owners. @aiUsage Filtering covers only supplied summaries; href/onSelect always receive the complete original address. */
export function FeedbackRecords({value, title, selected, query, href, onSelect}: {
  value: CurrentQueryResponse<CurrentRecordSummary>; title: string; selected?: string; query: string;
  href(address: string): string; onSelect(address: string): void;
}) {
  const term = query.trim().toLocaleLowerCase();
  const items = 'error' in value ? [] : value.items.filter(item => [item.description, item.preview?.text, item.address, item.author].some(text => text?.toLocaleLowerCase().includes(term)));
  return <section className="gw-feedback-records" aria-label={title}>
    <div className="gw-feedback-list-heading"><h2>{title}</h2>{!('error' in value) && <span>{term ? `${items.length} / ` : ''}{value.items.length}</span>}</div>
    <Disclosure label={'error' in value ? '读取失败' : !value.coverage.complete || value.coverage.truncated ? '部分读取 · 查看范围' : '查看读取范围'}><Coverage label={title} value={value}/></Disclosure>
    {!('error' in value) && (!items.length ? <p className="gw-feedback-empty">{value.items.length ? '已加载的意见中没有匹配项。可调整筛选或读取范围。' : '本次读取范围内没有意见。'}</p> : <ul>{items.map((item, index) => {
      const summary = feedbackSummary(item);
      return <li key={`${item.address}/${index}`} data-address={item.address} data-selected={selected === item.address || undefined}>
        <a className="gw-feedback-record-link" href={href(item.address)} aria-label={summary.text || summary.title} aria-current={selected === item.address ? 'page' : undefined} onClick={event => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault(); onSelect(item.address);
        }}>
          <span className="gw-feedback-record-title" title={summary.text || summary.title}>{summary.title}</span>
          <span className="gw-feedback-record-meta"><FeedbackStatus value={item.status}/>{item.author && <span>{item.author}</span>}{item.resourceCount !== undefined && <span>{item.resourceCount} 份资源引用</span>}</span>
          {summary.preview && <span className="gw-feedback-record-preview">{summary.preview}</span>}
        </a>
        {item.model !== 'supported' && <p className="gw-feedback-model" role="status">文件格式需核对（{item.model}），打开查看可读正文。</p>}
        <Disclosure label="原位置与摘要详情">
          <p>保存位置：<PathText>{item.address}</PathText></p>
          {item.status && <p>原状态：{item.status}</p>}
          {item.target && <p>针对：{item.target.address ?? item.target.ref ?? '未提供目标地址'}（{item.target.kind ?? '类型未提供'} · {item.target.resolution === 'resolved' ? '目标已核对' : item.target.resolution === 'unchecked' ? '目标尚未核对' : item.target.resolution}）</p>}
          {summary.text && <p>{summary.text}{item.preview?.truncated && !item.description ? '…（摘要已截断）' : ''}</p>}
          {item.resourceCount !== undefined && <p>资源引用可读性需在正文中核对。</p>}
          {!!item.omittedFields.length && <p>未提供的摘要字段：{item.omittedFields.join('、')}</p>}
        </Disclosure>
      </li>;
    })}</ul>)}
  </section>;
}

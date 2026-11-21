/** @aiPurpose Present original current-file summaries with host-controlled navigation. */
import type {CurrentRecordSummary, CurrentQueryResponse} from '@dancingai/feedback/service';
import {currentRecordLocation} from '@dancingai/feedback/model';
import {Coverage} from './CurrentRead.js';

/** @aiPurpose Name an original record while keeping its full carrier visible. @aiUsage Equal short keys are not equal addresses. */
export function fileRecordLabel(address: string): string {
  try {const location = currentRecordLocation(address); return location.field.at(-1) ?? location.file.split('/').pop() ?? address;}
  catch {return address;}
}
/** @aiPurpose Render observed summaries without taking ownership of route or query state. @aiUsage href and select receive the exact address; full records are read only after explicit selection. */
export function CurrentFileRecords({value, title, selected, href, onSelect}: {value: CurrentQueryResponse<CurrentRecordSummary>; title: string; selected?: string; href(address: string): string; onSelect?(address: string): void}) {
  return <section className="file-record-list" aria-label={title}>
    <h2>{title}</h2><Coverage label={title} value={value}/>
    {!('error' in value) && (!value.items.length ? <p>本次读取范围内没有意见。</p> : <ul>{value.items.map((summary, index) => <li key={`${summary.address}/${index}`} data-address={summary.address}>
      <a href={href(summary.address)} aria-current={selected === summary.address ? 'page' : undefined} onClick={event => {if (onSelect && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {event.preventDefault(); onSelect(summary.address);}}}>
        <strong>{summary.title || fileRecordLabel(summary.address)}</strong><span>{summary.preview?.text || summary.description || summary.address}{summary.preview?.truncated && '…'}</span>
      </a>
      <p className="file-location">保存位置：{summary.address}</p>
      {summary.target && <p>针对：{summary.target.address ?? summary.target.ref ?? '未提供目标地址'}（{summary.target.kind ?? '类型未提供'} · {summary.target.resolution === 'resolved' ? '目标已核对' : summary.target.resolution === 'unchecked' ? '目标尚未核对' : summary.target.resolution}）</p>}
      {summary.status && <p>状态：{summary.status}</p>}{summary.author && <p>作者：{summary.author}</p>}
      {summary.resourceCount !== undefined && <p>声明资源：{summary.resourceCount} 份（可读性待核对）</p>}
      {summary.model !== 'supported' && <p role="status">文件模型：{summary.model}；打开原地址查看正文与诊断。</p>}
      {summary.omittedFields.length > 0 && <details><summary>未提供的摘要字段</summary><p>{summary.omittedFields.join('、')}</p></details>}
    </li>)}</ul>)}
  </section>;
}

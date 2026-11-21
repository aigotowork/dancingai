/** @aiPurpose Open an explicit summary address without treating an absent preview as empty content. */
import type {CurrentRecordSummary} from '@dancingai/feedback/service';

export function FileSummary({summary, open}: {summary: CurrentRecordSummary; open(): void}) {
  return <button className="dv-history-item" onClick={open}><span>
    <strong>{summary.address.split('/').at(-1)}</strong>{summary.status && <small>{summary.status}</small>}
    <p>{summary.preview?.text || summary.description || summary.address}{summary.preview?.truncated && '…'}</p>
    {summary.resourceCount !== undefined && <small>声明资源：{summary.resourceCount} 份（可读性待核对）</small>}
    {summary.model !== 'supported' && <small>文件模型：{summary.model}；打开原地址查看正文与诊断。</small>}
    {summary.omittedFields.length > 0 && <small>摘要未提供：{summary.omittedFields.join('、')}</small>}
    <small>{summary.address}</small>
  </span></button>;
}

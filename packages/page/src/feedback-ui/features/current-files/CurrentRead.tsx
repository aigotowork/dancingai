/** @aiPurpose Present canonical current-file bodies and coverage for both directory and retained discussion entries. */
import type {CurrentQueryResponse, CurrentRead} from '@dancingai/feedback/service';

/** @aiPurpose Show readable invalid bodies without granting them valid record identity. @aiUsage Render provider reads directly; metadata never implies saved bitmap bytes. */
export function RecordContent({value}: {value: CurrentRead}) {
  if (value.state === 'unavailable') return <p role="alert">原记录不可用：{value.reason}</p>;
  const document = value.state === 'valid' ? value.record : value.document;
  return <article className="current-record">{value.state === 'invalid' && <p role="alert">记录格式无效，以下保留可读正文，不具备有效讨论目标身份。</p>}{document.content ? <p className="current-record-body">{document.content}</p> : value.state === 'valid' ? <p>此消息没有文字正文；内容见关联资源。</p> : <p>没有可读正文。</p>}<details><summary>记录身份与元数据</summary><p>{document.address}</p><pre>{JSON.stringify(document.metadata, null, 2)}</pre></details></article>;
}

/** @aiPurpose Keep discovery coverage distinct from relation validity. @aiUsage A finite loaded result must not be labelled a complete filesystem inventory. */
export function Coverage({label, value}: {label: string; value: CurrentQueryResponse<unknown>}) {
  if ('error' in value) return <p role="alert">{label}不可读：{value.error.code} · {value.error.message}</p>;
  const stale = value.observations?.some(observation => observation.stale);
  return <div className="current-coverage"><p>{label}范围：{value.direct ? (value.coverage.complete ? '指定文件或目录已读取' : '指定文件或目录部分读取') : value.coverage.complete ? '查询范围已读取' : '部分查询'}{value.direct && ' · 不代表外部回复完整'}{stale && ' · 索引观察已过期，请刷新索引核对'}{value.coverage.truncated ? ' · 已截断' : ''} · 关联{value.relations.validity === 'valid' ? '有效' : value.relations.validity === 'invalid' ? '无效' : value.relations.validity === 'incomplete' ? '不完整' : '尚未核对'}</p>{(value.diagnostics.length > 0 || value.coverage.omissions.length > 0 || stale) && <details><summary>读取缺口与诊断</summary><pre>{JSON.stringify({omissions: value.coverage.omissions, diagnostics: value.diagnostics, observations: value.observations}, null, 2)}</pre></details>}</div>;
}

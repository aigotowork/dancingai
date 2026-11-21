/** @aiPurpose Read and mutate one canonical file discussion with separate reply and status outcomes. */
import {createCompactId} from '@dancingai/ui/dom';
import type {CurrentFilesClient} from './client-contract.js';
import {useEffect, useRef, useState} from 'react';
import type {LocalFeedbackRoot, LocalFeedbackSavedPage} from '@dancingai/api/local-feedback';
import type {CurrentRecord} from '@dancingai/feedback/model';
import {useFileDiscussion} from './useFileDiscussion.js';
import {Button, useCurrentFilesRecovery, type CurrentFilesRecovery} from './presentation.js';
import {Coverage, RecordContent} from './CurrentRead.js';
import {fileRecordLabel} from './FileRecords.js';
import {fileAttemptKey, readFileAttempt, retainFileAttempt, type FileAttempt} from './attempts.js';
import type {ReactNode} from 'react';
import {SavedMaterials} from './SavedMaterials.js';
import {ResourceMessageComposer} from './attachments/ResourceMessageComposer.js';
import {MessageResources} from './attachments/MessageResources.js';
import type {CurrentQueryResponse, ResponseMatch} from '@dancingai/feedback/service';

function restored(workspace: string, address: string, storage: CurrentFilesRecovery) {
  try {
    const reply = readFileAttempt(fileAttemptKey(workspace, address, 'reply'), storage), status = readFileAttempt(fileAttemptKey(workspace, address, 'status'), storage);
    const draft = storage.getItem(`${fileAttemptKey(workspace, address, 'reply')}/draft`) ?? '';
    return {reply, status, draft: typeof reply?.input.content === 'string' ? reply.input.content : draft, error: ''};
  } catch {return {reply: undefined, status: undefined, draft: '', error: '无法读取原操作恢复状态。为避免重复写入，请先恢复浏览器存储并核对原文件。'};}
}

/** @aiPurpose Compose exact current reading, durable browser attempt knowledge and explicit actions. @aiUsage Key by binding and address; no observed content can clear an unknown attempt or prove a historical receipt. */
export function FileDiscussion({client, root, address, refresh, onChanged, footer, renderHeader, renderOriginalScene, renderObservation, renderHandling, renderLayout, layout = 'expanded'}: {client: CurrentFilesClient; root: LocalFeedbackRoot; address: string; refresh: number; onChanged: () => void; footer?: ReactNode; renderHeader?(value: {address: string; record?: CurrentRecord}): ReactNode; renderOriginalScene?(value: {address: string; record: CurrentRecord}): ReactNode; renderObservation?(saved: LocalFeedbackSavedPage): ReactNode; renderHandling?(value: {record: CurrentRecord; responses: ResponseMatch[]; writable: boolean}): ReactNode; renderLayout?(regions: {header: ReactNode; notices: ReactNode; body: ReactNode; editor: ReactNode; materials: ReactNode; footer: ReactNode}): ReactNode; layout?: 'expanded' | 'discussion' | 'workspace'}) {
  const storage = useCurrentFilesRecovery();
  const [initial] = useState(() => restored(root.workspace, address, storage));
  const discussion = useFileDiscussion(client, address, refresh);
  const [error, setError] = useState(''), [storageError, setStorageError] = useState(initial.error);
  const [body, setBody] = useState(initial.draft), [replyAttempt, setReplyAttempt] = useState(initial.reply), [statusAttempt, setStatusAttempt] = useState(initial.status);
  const [busy, setBusy] = useState(false), [status, setStatus] = useState('addressed'), [confirmed, setConfirmed] = useState(false);
  const active = useRef(true), writing = useRef(false), firstFingerprint = useRef<string | undefined>(undefined);
  const read = discussion.record && !('error' in discussion.record) ? discussion.record.items.find(item => item.state === 'unavailable' ? item.address === address : (item.state === 'valid' ? item.record.address : item.document.address) === address) : undefined;
  const record = read?.state === 'valid' ? read.record : undefined;
  const changed = read && read.state !== 'unavailable' && firstFingerprint.current && read.fingerprint !== firstFingerprint.current;
  const writable = client.binding.writable && root.writable && !!record && !storageError;
  useEffect(() => {active.current = true; return () => {active.current = false;};}, []);
  useEffect(() => {
    if (!firstFingerprint.current && read && read.state !== 'unavailable') firstFingerprint.current = read.fingerprint;
  }, [read]);
  function retain(attempt: FileAttempt) {
    retainFileAttempt(fileAttemptKey(root.workspace, address, attempt.kind), attempt, storage);
    if (active.current) (attempt.kind === 'reply' ? setReplyAttempt : setStatusAttempt)(attempt);
  }
  function editBody(value: string) {
    setBody(value);
    try {storage.setItem(`${fileAttemptKey(root.workspace, address, 'reply')}/draft`, value); if (!initial.error) setStorageError('');}
    catch {setStorageError('无法保留未发送正文。请恢复浏览器存储后再保存。');}
  }
  async function mutate(kind: FileAttempt['kind']) {
    if (!active.current || writing.current || !writable || (kind === 'reply' ? replyAttempt || !body.trim() : statusAttempt || (status === 'resolved' && !confirmed))) return;
    const requestId = createCompactId();
    const input = kind === 'reply' ? {requestId, address, content: body} : {requestId, address, status};
    const attempt: FileAttempt = {kind, input, phase: 'unknown'};
    writing.current = true; setBusy(true); setError('');
    try {
      retain(attempt);
      const result = kind === 'reply' ? await client.reply({requestId, address, content: body}) : await client.setStatus({requestId, address, status});
      const known: FileAttempt = {...attempt, phase: result.state, ...('address' in result && result.address ? {address: result.address} : {}), ...(result.state === 'refused' ? {message: result.message} : {})};
      retain(known);
      if (active.current && result.state === 'saved') onChanged();
    } catch {
      if (active.current) setError('无法完整保留操作结果。请核对当前文件；不会自动重发。');
    } finally {writing.current = false; if (active.current) setBusy(false);}
  }
  function clear(kind: FileAttempt['kind']) {
    const attempt = kind === 'reply' ? replyAttempt : statusAttempt;
    if (!attempt || attempt.phase === 'unknown' || busy) return;
    try {
      storage.removeItem(fileAttemptKey(root.workspace, address, kind));
      (kind === 'reply' ? setReplyAttempt : setStatusAttempt)(undefined);
      if (kind === 'reply' && attempt.phase === 'saved') editBody('');
      if (kind === 'status') setConfirmed(false);
    } catch {setStorageError('无法保留新的操作状态，请先核对原文件。');}
  }
  const question = <section className="feedback-question" aria-label="反馈正文"><h3>原问题</h3>
{!discussion.record && !discussion.error ? <p role="status">正在读取原意见…</p> : discussion.record && <>
      <DiscussionCoverage label="意见" value={discussion.record} compact={layout !== 'expanded'}/>{!('error' in discussion.record) && discussion.record.items.map((value, index) => <RecordContent key={index} value={value}/>)}
    </>}</section>;
  const responsesArea = <div className="feedback-responses">
    <section aria-label="当前回复"><h3>当前回复</h3><Button variant="outline" onClick={discussion.refreshResponses}>刷新回复索引</Button>
      {discussion.responseError ? <p role="alert">外部回复查询失败：{discussion.responseError}；回复尚未完整读取。</p> : !discussion.responses ? <p role="status">正在查询外部回复；当前文件内回复先显示，尚未完整读取…</p> : <DiscussionCoverage label="回复" value={discussion.responses} compact={layout !== 'expanded'}/>}
      {discussion.items.map(value => <div key={value.address}><RecordContent value={value.read}/>{value.read.state === 'valid' && <Supplement compact={layout !== 'expanded'} label="回复附件" open={!value.read.record.content.trim()}><MessageResources client={client} root={root} address={value.address} refresh={refresh} onChanged={onChanged} resourceOnly={!value.read.record.content.trim()}/></Supplement>}</div>)}
      {discussion.responses && !('error' in discussion.responses) && !discussion.items.length && <p>本次查询范围内暂无回复。</p>}
    </section>
</div>;
  const materialArea = <section className="feedback-materials" aria-label="材料与原现场"><h3>材料与原现场</h3>
    {record && renderOriginalScene?.({address, record})}
    {record && <Supplement compact={layout === 'discussion'} label="附件与留存资料" open={!record.content.trim()}><MessageResources client={client} root={root} address={address} refresh={refresh} onChanged={onChanged} resourceOnly={!record.content.trim()}/><SavedMaterials key={`${address}/${refresh}`} client={client} address={address} refresh={refresh} renderObservation={renderObservation}/></Supplement>}
</section>;
  const actions = <div className="feedback-actions">
    <form onSubmit={event => {event.preventDefault(); void mutate('reply');}}><label>回复原意见<textarea rows={5} value={body} disabled={busy || !!replyAttempt} onChange={event => editBody(event.target.value)}/></label><div className="file-actions"><Button disabled={busy || !!replyAttempt || !body.trim() || !writable} type="submit">保存回复</Button></div><p>只保存回复，不改变意见状态。</p></form>
    {replyAttempt && <AttemptResult attempt={replyAttempt} busy={busy} inspect={onChanged} clear={() => clear('reply')}/>}
    {record && <details><summary>附资源回复（可以没有文字）</summary><ResourceMessageComposer client={client} root={root} replyTo={address} onChanged={() => onChanged()}/></details>}
    {!renderHandling && record?.metadata.schema === 'feedback-annotation' && <form onSubmit={event => {event.preventDefault(); void mutate('status');}}><h3>处理与核对</h3><label>新状态<select value={status} disabled={busy || !!statusAttempt} onChange={event => {setStatus(event.target.value); setConfirmed(false);}}><option value="addressed">addressed · 已处理，待核对</option><option value="resolved">resolved · 核对后确认解决</option><option value="open">open · 重新打开</option></select></label><p>处理声明与人的核对是不同动作。这里只修改当前状态；需要说明或依据时请先单独保存回复与材料。当前状态本身不证明核对人、当时依据或历史决定。</p>{status === 'resolved' && <label><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/>我已人工核对这条意见的处理结果</label>}<div className="file-actions"><Button variant="outline" type="submit" disabled={busy || !!statusAttempt || !writable || (status === 'resolved' && !confirmed)}>保存状态</Button></div></form>}
    {record && renderHandling?.({record, responses: discussion.items, writable: writable && !statusAttempt})}
    {statusAttempt && <AttemptResult attempt={statusAttempt} busy={busy} inspect={onChanged} clear={() => clear('status')}/>}
</div>;
  if (renderLayout) return renderLayout({
    header: renderHeader?.({address, record}),
    notices: <>{changed && <p role="status">文件已被修改；下方显示当前内容。</p>}{error && <p role="alert">{error}</p>}{storageError && <p role="alert">{storageError}</p>}{discussion.error && <p role="alert">{discussion.error}</p>}</>,
    body: <>{question}{responsesArea}</>, editor: actions, materials: materialArea, footer,
  });
  return <section className="file-discussion" aria-label="文件讨论">
    {renderHeader ? renderHeader({address, record}) : <><h2>{fileRecordLabel(address)}</h2><p className="file-location">保存位置：{address}</p>
      {record?.metadata.schema === 'feedback-annotation' && <><p>针对：{record.metadata.target.ref}（{record.metadata.target.kind}，{record.metadata.target.ref.startsWith('./') || record.metadata.target.ref.startsWith('../') ? '相对保存文件' : '相对路径基准'}）</p><p>当前状态：<strong>{record.metadata.status}</strong></p></>}</>}
    {changed && <p role="status">文件已被修改；下方显示当前内容。</p>}{error && <p role="alert">{error}</p>}{storageError && <p role="alert">{storageError}</p>}
    {discussion.error && <p role="alert">{discussion.error}</p>}
    {layout === 'workspace' ? <div className="feedback-workspace-grid">{question}{materialArea}{responsesArea}{actions}</div> : <>{question}{responsesArea}{materialArea}{actions}</>}
    {!root.writable && <p>此目录只允许读取。</p>}
    {footer}
  </section>;
}

function Supplement({compact, label, open, children}: {compact: boolean; label: string; open: boolean; children: ReactNode}) {
  return compact ? <details className="file-supplement" open={open || undefined}><summary>{label}</summary>{children}</details> : <>{children}</>;
}

function DiscussionCoverage({label, value, compact}: {label: string; value: CurrentQueryResponse<unknown>; compact: boolean}) {
  if (!compact || 'error' in value) return <Coverage label={label} value={value}/>;
  const limited = !value.coverage.complete || value.coverage.truncated || value.observations?.some(item => item.stale);
  const relation = {valid: '关联已核对', invalid: '关联需核对', incomplete: '关联不完整', unchecked: '关联待核对'}[value.relations.validity] ?? '关联待核对';
  return <details className="file-reading-meta" data-limited={limited || value.relations.validity === 'invalid' || undefined}><summary>{label}读取范围 · {limited ? '部分或过期资料' : '所选范围已读取'} · {relation}</summary><Coverage label={label} value={value}/></details>;
}

function AttemptResult({attempt, busy, inspect, clear}: {attempt: FileAttempt; busy: boolean; inspect: () => void; clear: () => void}) {
  const noun = attempt.kind === 'reply' ? '回复' : '状态';
  return <section className="file-attempt" aria-label={`${noun}结果`}><h3>{noun}{busy ? '正在保存' : attempt.phase === 'saved' ? '已保存' : attempt.phase === 'refused' ? '未写入' : '结果未知'}</h3>
    <p>{attempt.message ?? (attempt.phase === 'unknown' ? '保留原输入，不会重发。刷新只能核对当前内容，不能补造原操作回执。' : '这是本次文件操作的结果。')}</p>
    <details><summary>原操作与输入</summary><pre>{JSON.stringify(attempt, null, 2)}</pre></details>
    <div className="file-actions"><Button variant="outline" disabled={busy} onClick={inspect}>核对当前文件</Button>{attempt.phase !== 'unknown' && <Button variant="outline" disabled={busy} onClick={clear}>{attempt.phase === 'refused' ? '返回修改' : attempt.kind === 'reply' ? '编写另一条回复' : '继续修改状态'}</Button>}</div>
  </section>;
}

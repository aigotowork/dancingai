/** @aiPurpose Record an explicit processing statement or human decision against an observed basis while preserving independent and unknown file effects. */
import {createCompactId} from '@dancingai/ui/dom';
import {useEffect, useRef, useState} from 'react';
import {Button, Field, Input, Notice, Select, Textarea} from '@dancingai/ui';
import {currentDecisionActions, isCurrentDecisionBasis, readCurrentHandling} from '@dancingai/feedback/model/decisions';
import type {CurrentRecord} from '@dancingai/feedback/model';
import type {ResponseMatch} from '@dancingai/feedback/service';
import type {LocalFeedbackHandlingInput, LocalFeedbackDecisionInput, LocalFeedbackRoot} from '@dancingai/api/local-feedback';
import type {FeedbackHandlingOptions} from './handling-contract.js';
import {useCurrentFilesRecovery} from './presentation.js';

type Action = 'report' | 'confirm' | 'reopen';
type Result = Awaited<ReturnType<FeedbackHandlingOptions['client']['reportHandling']>>;
type Attempt = {action: Action; input: LocalFeedbackHandlingInput | LocalFeedbackDecisionInput; result?: Result};
type Draft = {author: string; explanation: string; processing: string};
const empty: Draft = {author: '', explanation: '', processing: ''};
const labels = {report: '报告已处理', confirm: '确认解决', reopen: '继续处理'};
const effectLabels = {not_attempted: '尚未提交', none: '没有写入', saved: '已保存', unknown: '结果未知'};

function restoreAttempt(value: string | null, address: string): Attempt | undefined {
  if (!value) return undefined;
  const attempt = JSON.parse(value) as Attempt, input = attempt?.input;
  if (!attempt || !['report', 'confirm', 'reopen'].includes(attempt.action) || !input || !isCurrentDecisionBasis(input.basis) || input.basis.feedback.address !== address
    || [input.requestId, input.address, input.author, input.explanation].some(value => typeof value !== 'string' || !value.trim())
    || attempt.action !== 'report' && (!('choice' in input) || input.choice !== attempt.action)) throw new Error('Invalid original handling attempt.');
  const result = attempt.result;
  if (result && (!['returned', 'refused', 'unknown'].includes(result.state) || result.originalRequest?.requestId !== input.requestId || result.originalRequest?.address !== input.address
    || JSON.stringify(result.originalRequest.basis) !== JSON.stringify(input.basis) || typeof result.scope?.bindingId !== 'string')) throw new Error('Invalid original handling result.');
  if (result?.state === 'returned' && (!result.result || typeof result.result.ok !== 'boolean' || !Array.isArray(result.result.steps)
    || result.result.steps.some(step => !step || !['record', 'status'].includes(step.kind) || !['not_attempted', 'none', 'saved', 'unknown'].includes(step.effect) || typeof step.address !== 'string')
    || !result.result.ok && typeof result.result.error?.message !== 'string')) throw new Error('Invalid original handling steps.');
  return attempt;
}

/** @aiPurpose Present selected original requirements, processing and material observations before a separate human action. @aiUsage Mount per binding/address under CurrentFilesProvider; basis refresh is explicit, dispatch is never replayed, and the result survives unmount. */
export function FeedbackDecisionPanel({handling, root, record, responses, writable, onChanged}: {handling: FeedbackHandlingOptions; root: LocalFeedbackRoot; record: CurrentRecord; responses: ResponseMatch[]; writable: boolean; onChanged(): void}) {
  const storage = useCurrentFilesRecovery(), key = `feedback-handling/1/${JSON.stringify([root.workspace, record.address])}`;
  const [initial] = useState(() => {
    try {
      const draft = JSON.parse(storage.getItem(key + '/draft') ?? JSON.stringify(empty));
      if (!draft || ['author', 'explanation', 'processing'].some(field => typeof draft[field] !== 'string')) throw new Error('invalid draft');
      const attempt = restoreAttempt(storage.getItem(key + '/attempt'), record.address);
      return {draft: draft as Draft, attempt, error: ''};
    } catch {return {draft: empty, attempt: undefined, error: '无法读取原处理操作，请恢复存储后再继续。'};}
  });
  const [draft, setDraft] = useState(initial.draft), [attempt, setAttempt] = useState(initial.attempt), [error, setError] = useState(initial.error);
  const [basis, setBasis] = useState<LocalFeedbackHandlingInput['basis']>(), [busy, setBusy] = useState(false), [confirmed, setConfirmed] = useState(false);
  const alive = useRef(true), working = useRef(false), reading = useRef(0);
  useEffect(() => {alive.current = true; return () => {alive.current = false; reading.current++;};}, []);
  const available = record.metadata.schema === 'feedback-annotation' ? currentDecisionActions(record.metadata.status) : [];
  const facts = responses.flatMap(item => item.read.state === 'valid' ? [{address: item.address, value: readCurrentHandling(item.read.record)}] : []);
  const processing = facts.filter(item => item.value.kind === 'handling' && item.value.record.metadata.handling.kind === 'processing');
  function edit(next: Draft) {
    setDraft(next); setConfirmed(false);
    try {storage.setItem(key + '/draft', JSON.stringify(next)); if (!initial.error) setError('');}
    catch {setError('无法保留处理草稿，已停止新的提交。');}
  }
  async function observe() {
    if (working.current || attempt || !alive.current) return;
    const ticket = ++reading.current; setBusy(true); setBasis(undefined); setConfirmed(false);
    try {
      const value = await handling.client.observeDecision({feedback: record.address, ...(draft.processing ? {processing: draft.processing} : {})});
      if (!alive.current || ticket !== reading.current) return;
      if (value.ok) {setBasis(value.value); if (!initial.error) setError('');} else setError(value.error.message);
    } catch (cause) {if (alive.current && ticket === reading.current) setError(String(cause));}
    finally {if (alive.current && ticket === reading.current) setBusy(false);}
  }
  function retain(value: Attempt) {storage.setItem(key + '/attempt', JSON.stringify(value)); if (alive.current) setAttempt(value);}
  async function submit(action: Action) {
    if (!alive.current || working.current || busy || attempt || !basis || !writable || error || !draft.author.trim() || !draft.explanation.trim() || !available.includes(action) || action !== 'report' && !confirmed || action === 'confirm' && !basis?.processing) return;
    working.current = true; setBusy(true);
    try {
      const input = {requestId: createCompactId(), address: handling.allocateAddress(), basis, author: draft.author, explanation: draft.explanation, ...(action !== 'report' ? {choice: action} : {})};
      const original: Attempt = {action, input}; retain(original);
      const result = action === 'report' ? await handling.client.reportHandling(input) : await handling.client.decideHandling({...input, choice: action});
      retain({...original, result});
      if (alive.current) onChanged();
    } catch {if (alive.current) setError('操作或结果保留未完成；保留原输入，核对文件，不会重发。');}
    finally {working.current = false; if (alive.current) setBusy(false);}
  }
  const result = attempt?.result;
  const clearable = result?.state === 'refused' || result?.state === 'returned' && result.result.steps.every(step => step.effect === 'none' || step.effect === 'not_attempted') || result?.state === 'returned' && result.result.ok;
  function next() {
    if (!clearable || busy) return;
    try {storage.removeItem(key + '/attempt'); setAttempt(undefined); setBasis(undefined); setConfirmed(false); setError(''); if (result?.state === 'returned' && result.result.ok) edit({...draft, explanation: ''});}
    catch {setError('无法保留新的操作状态，请先核对原记录。');}
  }
  return <section className="feedback-decision" aria-label="处理声明与人的核对"><h3>处理声明与人的核对</h3>
    <p>保存说明、所据内容和决定；当前状态是另一个独立写入结果。</p>
    {facts.map(item => item.value.kind === 'ordinary' ? null : item.value.kind === 'invalid' ? <Notice key={item.address} tone="warning" title="处理记录格式需核对">{item.value.reason}</Notice> : <article key={item.address}><strong>{item.value.record.metadata.handling.kind === 'processing' ? '处理声明' : item.value.record.metadata.handling.choice === 'confirm' ? '人的核对：确认解决' : '人的核对：继续处理'}</strong><p>{item.value.record.content}</p><p>{item.value.record.metadata.author} · {item.value.record.metadata.created_at}</p><details><summary>当时的依据</summary><p>{item.value.record.metadata.handling.basis.feedback.content}</p><p>材料字节未固定保存，当前可读性需重新核对。</p></details></article>)}
    {error && <Notice tone="danger" title="暂时不能提交" role="alert">{error}</Notice>}
    {!attempt && <><Field label="处理说明依据">{control => <Select {...control} value={draft.processing} disabled={busy} onChange={event => {edit({...draft, processing: event.target.value}); setBasis(undefined);}}><option value="">未选择处理声明</option>{processing.map(item => <option key={item.address} value={item.address}>{item.value.kind === 'handling' ? item.value.record.content : item.address}</option>)}</Select>}</Field>
      <Button disabled={busy} onClick={() => void observe()}>读取核对依据</Button>
      {basis && <section aria-label="本次核对依据"><h4>原反馈要求</h4><p>{basis.feedback.content}</p>{basis.processing && <><h4>所选处理说明</h4><p>{basis.processing.content}</p></>}<p>{basis.materials.length} 份材料描述 · 字节没有作为固定资料保存</p>{basis.materials.map((material, index) => <p key={index}>{material.address ?? material.ref}：{material.content.state === 'verified' ? '已读取并核对摘要' : material.content.state === 'external' ? '外部地址未读取' : `不可用：${material.content.error.message}`}</p>)}</section>}
      <Field label="记录人">{control => <Input {...control} value={draft.author} disabled={busy} onChange={event => edit({...draft, author: event.target.value})}/>}</Field>
      <Field label="处理或核对说明">{control => <Textarea {...control} rows={4} value={draft.explanation} disabled={busy} onChange={event => edit({...draft, explanation: event.target.value})}/>}</Field>
      <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)}/>我已对照原要求、处理说明和材料作出核对决定</label>
      <div className="file-actions">{available.map(action => <Button key={action} disabled={busy || !writable || !basis || !!error || !draft.author.trim() || !draft.explanation.trim() || action !== 'report' && !confirmed || action === 'confirm' && !basis?.processing} onClick={() => void submit(action)}>{labels[action]}</Button>)}</div>{!available.length && <p>当前自定义状态未定义处理动作，保留原值。</p>}</>}
    {attempt && <Notice title={busy ? '正在保存原操作' : !result || result.state === 'unknown' ? '原操作结果未知' : result.state === 'refused' ? '原操作未开始' : result.result.ok ? '处理记录与状态均已保存' : '处理操作部分完成或未完成'} tone={!result || result.state === 'unknown' ? 'warning' : 'info'}>
      {result?.state === 'refused' && <p>{result.message}</p>}{result?.state === 'returned' && <ul>{result.result.steps.map((step, index) => <li key={index}>{step.kind === 'record' ? '说明记录' : '当前状态'}：{effectLabels[step.effect]}{step.error && ` · ${step.error.message}`}</li>)}</ul>}
      {result?.state === 'returned' && !result.result.ok && <p role="alert">{result.result.error.message}</p>}
      <p>{clearable ? '保存结果已保留；新的处理操作需要重新核对依据。' : '请核对已保存的内容。本次输入已保留，不会重复提交。'}</p><details><summary>原输入与结果</summary><pre>{JSON.stringify(attempt, null, 2)}</pre></details><div className="file-actions"><Button onClick={onChanged}>核对当前文件</Button>{clearable && <Button disabled={busy} onClick={next}>开始新的处理操作</Button>}</div>
    </Notice>}
  </section>;
}

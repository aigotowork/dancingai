/** @aiPurpose Present literal reply/status drafts and original receipts without dispatching domain operations. */
import {Button, Field, ReplyComposer, Select, Notice} from '@dancingai/ui';
import type {MutationAttempt} from '../recovery/results';
import type {ServiceAdmission} from '../admission';
import type {ServiceLocation} from '../navigation';
import type {FeedbackComposerViewProps} from './feedback-view.contract';
import type {AttachmentDraft} from '../conversations/attachment-drafts';

export type FeedbackAttempt = MutationAttempt & {state:'pending'|'saved'|'refused'|'unknown'; message?:string; result?:import('@dancingai/api/feedback').FeedbackMutationResult};
export type FeedbackEditorValue = {body:string; status:string; attempts:FeedbackAttempt[]; attachments?:AttachmentDraft[]; uploading?:boolean};
type Operations = {checking:boolean; lookup(attempt:FeedbackAttempt):void};
const resultLabel = (attempt:FeedbackAttempt) => `${attempt.kind === 'reply' ? '回复' : '状态'}${attempt.state === 'saved' ? '已保存' : attempt.state === 'pending' ? '提交中' : attempt.state === 'refused' ? '被拒绝' : '结果未知'}`;

function OriginalResult({attempt, checking, lookup}: Operations & {attempt:FeedbackAttempt}) {
  return <Notice title={resultLabel(attempt)} tone={attempt.state === 'unknown' ? 'warning' : attempt.state === 'saved' ? 'success' : attempt.state === 'refused' ? 'danger' : 'neutral'}>
    {attempt.message && <p>{attempt.message}</p>}{attempt.state === 'unknown' && <Button pending={checking} onClick={() => lookup(attempt)}>核对原请求回执</Button>}
    <details><summary>本次原请求</summary><pre>{JSON.stringify(attempt,null,2)}</pre></details>
  </Notice>;
}

/** @aiPurpose Keep unresolved effects visible beside the original editor. @aiUsage Older saved attempts remain available in the more-actions history. */
export function FeedbackComposer({editor, blocked, writable, available, checking, update, submit, lookup}:FeedbackComposerViewProps) {
  return <>
    <section data-ui-component="feedback-operation-results" className="feedback-operation-results" aria-label="原操作结果" aria-live="polite">
      {editor.attempts.map((attempt,index) => <div key={attempt.request.requestId} hidden={index < editor.attempts.length - 1 && attempt.state === 'saved'}><OriginalResult attempt={attempt} checking={checking} lookup={lookup}/></div>)}
    </section>
    {available && <section data-ui-block="feedback-reply"><ReplyComposer label="回复原意见" value={editor.body} onValueChange={body=>update({...editor,body})} onSubmit={submit} submitLabel="保存回复" readOnly={!writable || blocked} pending={editor.attempts.some(attempt=>attempt.state==='pending')} hint={!writable ? '当前范围只读' : blocked ? '原操作尚未确定，原输入冻结；请核对原回执。' : '草稿保留在本窗口 · 处理与人工复核独立记录'}/></section>}

  </>;
}

/** @aiPurpose Disclose explicit status-only mutation separately from human handling. @aiUsage submit and lookup stay with the exact original editor owner. */
export function FeedbackMoreActions({admission, location, editor, blocked, writable, checking, update, submit, lookup, refreshing, refresh}: Operations & {
  admission:ServiceAdmission; location:ServiceLocation; editor:FeedbackEditorValue; blocked:boolean; writable:boolean; update(value:FeedbackEditorValue):void; submit():void; refreshing:boolean; refresh():void;
}) {
  const latest = editor.attempts[editor.attempts.length - 1];
  return <>
    <Button pending={refreshing} onClick={refresh}>{refreshing ? '正在刷新…' : '刷新原反馈'}</Button>
    <section className="feedback-status-operation"><h3>直接变更状态</h3><p className="service-read-note">仅改变当前状态字段，不生成处理说明或独立人工核对记录。</p>
      {writable ? <form className="service-status-form" onSubmit={event => {event.preventDefault(); submit();}}><Field label="反馈处理状态">{props => <Select {...props} value={editor.status} disabled={blocked} onChange={event => update({...editor,status:event.target.value})}><option value="">选择状态</option><option value="open">需处理</option><option value="addressed">待核对</option><option value="resolved">已解决</option></Select>}</Field><Button type="submit" disabled={blocked || !editor.status}>保存状态</Button></form> : <p>当前没有可用的状态写入能力。</p>}
      {latest && <OriginalResult attempt={latest} checking={checking} lookup={lookup}/>}
    </section>
    <details><summary>范围、记录身份与原操作历史</summary><dl className="feedback-identity"><dt>服务</dt><dd>{admission.endpoint}</dd><dt>实例 / 身份</dt><dd>{admission.client.discovery.server.id} / {admission.client.discovery.actor.id}</dd><dt>范围</dt><dd>{location.spaceId}</dd><dt>反馈原地址</dt><dd>{location.feedbackId}</dd></dl><pre>{JSON.stringify(editor.attempts,null,2)}</pre></details>
  </>;
}

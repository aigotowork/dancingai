/** @aiPurpose Present original batch effects and independently addressable saved objects without replay controls. */
import type {FeedbackSubmissionResult} from '@dancingai/api/feedback';
import {Button, Notice, RelationLink} from '@dancingai/ui';
import {serviceHref, type ServiceLocation} from '../navigation';
import {submissionState, type SubmissionDraft} from './drafts';

const labels: Record<string, string> = {pending:'正在提交', complete:'全部保存', partial:'部分保存', unknown:'结果未知', rejected:'提交未完成', refused:'提交被拒绝'};
type Props = {attempt: NonNullable<SubmissionDraft['attempt']>; location: ServiceLocation; checking: boolean; message: string; lookup(): void; opened?(): void};

/** @aiPurpose Expose every native step and frozen input with exact identity links. @aiUsage The caller owns lookup and keeps the attempt immutable while unknown or partial. */
export function SubmissionResult({attempt, location, checking, message, lookup, opened}: Props) {
  const result = attempt.result, state = submissionState(result), steps = submissionSteps(result);
  const uncertain = ['unknown', 'partial', 'pending'].includes(state);
  function savedHref(step: (typeof steps)[number]) {
    if (step.kind === 'conversation') return serviceHref(location, {conversationId:step.address,feedbackId:'',collection:'conversations'});
    const owner = attempt.input.conversations.find((item, index) => step.id.startsWith(`${item.clientId ?? String(index)}/`));
    const ownerKey = owner && (owner.clientId ?? String(attempt.input.conversations.indexOf(owner)));
    const conversation = steps.find(item => item.kind === 'conversation' && item.id === ownerKey && item.effect === 'saved');
    const conversationId = conversation?.address ?? owner?.conversationId ?? '';
    return serviceHref(location, {conversationId,feedbackId:step.address,collection:conversationId ? 'conversations' : 'annotations'});
  }
  return <Notice title={labels[state] ?? state} tone={uncertain ? 'warning' : state === 'complete' ? 'success' : 'neutral'}>
    {result?.state === 'refused' && <p>{result.message}</p>}
    {result?.state === 'returned' && !result.result.ok && <p>{result.result.error.message}</p>}
    {message && <p role="alert">{message}</p>}
    {steps.length > 0 && <ul className="conversation-result-steps">{steps.map((step, index) => <li key={`${step.kind}:${step.id}:${index}`}>
      <span>{step.kind} · {step.effect}</span><code>{step.id}</code>
      {step.effect === 'saved' && (step.kind === 'conversation' || step.kind === 'annotation') ? <RelationLink onClick={opened} title={step.kind === 'conversation' ? '打开会话' : '打开独立评论'} description={step.address} href={savedHref(step)}/> : <code>{step.address}</code>}
      {step.error && <span>{step.error.message}</span>}
    </li>)}</ul>}
    {result && <Button disabled={checking} onClick={lookup}>核对原提交回执</Button>}
    <details><summary>冻结原提交请求与逐项结果</summary><pre>{JSON.stringify(attempt, null, 2)}</pre></details>
  </Notice>;
}

function submissionSteps(result?: FeedbackSubmissionResult) {
  return result?.state === 'returned' && result.result.ok ? result.result.value.steps : [];
}

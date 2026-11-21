/** @aiPurpose Retain each review/share input before dispatch and keep unresolved original effects across unmounts. */
import {useEffect, useRef, useState} from 'react';
import type {LocalFeedbackBinding, LocalFeedbackReviewInput, LocalFeedbackReviewMembersInput, LocalFeedbackShareInput} from '@dancingai/api/local-feedback';
import type {CurrentFeedbackSharePreview} from '@dancingai/feedback/sharing';
import type {FeedbackSharingClient} from './contracts.js';
import {useCurrentFilesRecovery} from '../presentation.js';
export type SharingResult = Awaited<ReturnType<FeedbackSharingClient['submitShare']>> | Awaited<ReturnType<FeedbackSharingClient['createReview']>> | Awaited<ReturnType<FeedbackSharingClient['setReviewMembers']>>;
export type SharingAttempt = {kind: 'create-review' | 'members' | 'share'; scope: LocalFeedbackBinding; input: LocalFeedbackReviewInput | LocalFeedbackReviewMembersInput | LocalFeedbackShareInput; preview?: CurrentFeedbackSharePreview; result?: SharingResult};
export type SharingDraft = {title: string; content: string; author: string; members: string[]};
export type SharingJournal = {format: 1; draft: SharingDraft; attempt?: SharingAttempt; destination?: string};
/** @aiPurpose Determine whether the canonical transport/domain result proves no file effect. @aiUsage Partial or unknown can never unlock dispatch. */
export function noEffect(result?: SharingResult) {return result?.state === 'refused' || result?.state === 'returned' && !result.result.ok && result.result.effect === 'none' && (!('steps' in result.result) || result.result.steps.every(s => s.effect === 'none'));}
/** @aiPurpose Detect only confirmed canonical business success. @aiUsage A returned HTTP envelope alone is insufficient. */
export function saved(result?: SharingResult) {return result?.state === 'returned' && result.result.ok;}
function restore(raw: string | null, initial: SharingDraft): SharingJournal {
  if (!raw) return {format:1,draft:initial};
  const value = JSON.parse(raw) as SharingJournal, draft = value?.draft, a = value?.attempt;
  if (value?.format !== 1 || !draft || [draft.title,draft.content,draft.author].some(v => typeof v !== 'string') || !Array.isArray(draft.members) || draft.members.some(v => typeof v !== 'string') || value.destination !== undefined && typeof value.destination !== 'string') throw new Error('invalid draft');
  if (a && (!['create-review','members','share'].includes(a.kind) || !a.scope || typeof a.scope.bindingId !== 'string' || !a.input || typeof a.input.requestId !== 'string' || !('address' in a.input ? typeof a.input.address === 'string' : 'destination' in a.input && typeof a.input.destination === 'string'))) throw new Error('invalid attempt');
  if (a?.preview && (!Array.isArray(a.preview.content?.members)||!Array.isArray(a.preview.content?.discussions)||!Array.isArray(a.preview.content?.resources)||!Array.isArray(a.preview.content?.coverage?.gaps)||typeof a.preview.version!=='string')) throw new Error('invalid retained preview');
  if (a?.result && (!['returned','refused','unknown'].includes(a.result.state) || a.result.originalRequest.requestId !== a.input.requestId || a.result.scope.bindingId !== a.scope.bindingId)) throw new Error('invalid original result');
  if (a?.result?.state === 'returned' && (typeof a.result.result?.ok !== 'boolean' || !a.result.result.ok && !['none','partial','unknown'].includes(a.result.result.effect) || 'steps' in a.result.result && (!Array.isArray(a.result.result.steps) || a.result.result.steps.some(s => !['asset','manifest'].includes(s.kind) || !['none','saved','unknown'].includes(s.effect))))) throw new Error('invalid result effects');
  return value;
}
/** @aiPurpose Keep one stable original-intent journal. @aiUsage The caller must remount on key/scope changes; writes finish against their original storage key without navigating a withdrawn view. */
export function useSharingJournal(key: string, initial: SharingDraft) {
  const storage = useCurrentFilesRecovery();
  const [restored] = useState(() => {try {return {value:restore(storage.getItem(key),initial),error:''};} catch {return {value:{format:1,draft:initial} as SharingJournal,error:'无法读取原操作恢复记录。已停止新写入，请恢复原存储后再继续。'};}});
  const [value,setValue] = useState(restored.value), [error,setError] = useState(restored.error), [busy,setBusy] = useState(false);
  const current = useRef(value), alive = useRef(true), working = useRef(false);
  useEffect(() => {alive.current=true;return()=>{alive.current=false;};},[]);
  function retain(next: SharingJournal) {
    try {storage.setItem(key,JSON.stringify(next));current.current=next;if(alive.current)setValue(next);return true;}
    catch {if(alive.current)setError('无法保留草稿或原操作结果；停止新的提交。原结果未知时不可重发。');return false;}
  }
  function edit(draft: SharingDraft) {if (!working.current && !restored.error) retain({...current.current,draft});}
  async function dispatch(attempt: SharingAttempt, invoke: () => Promise<SharingResult>, after?: (result: SharingResult) => void) {
    if (working.current || current.current.attempt || error || !alive.current) return;
    if (!retain({...current.current,attempt})) return;
    working.current=true;setBusy(true);
    let result: SharingResult;
    try {result=await invoke();} catch {result={state:'unknown',scope:attempt.scope,originalRequest:attempt.input} as SharingResult;}
    const kept=retain({...current.current,attempt:{...attempt,result}});
    working.current=false;if(alive.current){setBusy(false);if(kept)after?.(result);}
  }
  function clearKnown() {if (!working.current && (noEffect(current.current.attempt?.result) || saved(current.current.attempt?.result))) return retain({...current.current,attempt:undefined});return false;}
  function beginNext() {if (!working.current && saved(current.current.attempt?.result)) return retain({...current.current,attempt:undefined,destination:undefined});return false;}
  return {value,error,busy,alive,working,retain,edit,dispatch,clearKnown,beginNext};
}

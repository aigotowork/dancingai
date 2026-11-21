/** @aiPurpose Interpret native results for product disclosures without treating returned, ordinary status or a missing receipt as completed work. */
import type {FeedbackMutationResult, FeedbackHandlingResult, FeedbackSubmissionResult, FeedbackRequestLookup} from '@dancingai/api/feedback';
import type {SourceFileSaveResult} from '@dancingai/api/local-source';
import type {ViewTone} from './workspace';

export type OperationView = {
  state: string; label: string; tone: ViewTone; frozen: boolean; canLookup: boolean;
};
/** @aiPurpose Present only the known effect of the original portable reply/status result. @aiUsage pending and unknown freeze the original draft; lookup uses its retained requestId and existing recovery validators. No result dispatches an operation. */
export function feedbackMutationView(result?: FeedbackMutationResult): OperationView {
  if (!result) return {state: 'pending', label: '正在提交原请求', tone: 'info', frozen: true, canLookup: false};
  if (result.state === 'unknown') return {state: 'unknown', label: '原请求结果未知', tone: 'warning', frozen: true, canLookup: true};
  if (result.state === 'refused') return {state: 'refused', label: '原请求未开始', tone: 'warning', frozen: false, canLookup: true};
  return {state: 'saved', label: '原操作已保存', tone: 'success', frozen: false, canLookup: true};
}
/** @aiPurpose Preserve distinct record/status effects and native refusal semantics. @aiUsage A returned result is not itself success; callers keep all native steps visible and use recoverHandling for a matching lookup. */
export function feedbackHandlingView(result?: FeedbackHandlingResult): OperationView {
  if (!result) return {state: 'pending', label: '正在提交原处理', tone: 'info', frozen: true, canLookup: false};
  if (result.state === 'unknown') return {state: 'unknown', label: '原处理结果未知', tone: 'warning', frozen: true, canLookup: true};
  if (result.state === 'refused') return {state: 'refused', label: '原处理未开始', tone: 'warning', frozen: false, canLookup: true};
  if (result.result.ok) return {state: 'saved', label: '说明与状态均已保存', tone: 'success', frozen: false, canLookup: true};
  const effect = result.result.effect;
  return {state: effect, label: effect === 'partial' ? '处理部分完成' : effect === 'unknown' ? '处理结果未知' : '处理未写入', tone: 'warning', frozen: effect !== 'none', canLookup: true};
}
/** @aiPurpose Keep every batch state and its per-effect knowledge. @aiUsage pending/partial/unknown cannot be re-dispatched; failed native result is retained as unknown for the original attempt, not permission to reuse its ID. */
export function feedbackSubmissionView(result?: FeedbackSubmissionResult): OperationView {
  if (!result) return {state: 'pending', label: '正在提交原批次', tone: 'info', frozen: true, canLookup: false};
  if (result.state === 'refused') return {state: 'refused', label: '原批次未开始', tone: 'warning', frozen: false, canLookup: true};
  if (result.state === 'unknown' || !result.result.ok) return {state: 'unknown', label: '原批次结果未知', tone: 'warning', frozen: true, canLookup: true};
  const state = result.result.value.state;
  return {state, label: state === 'complete' ? '原批次全部保存' : state === 'partial' ? '原批次部分保存' : state === 'rejected' ? '原批次明确拒绝' : state === 'pending' ? '原批次仍在观察' : '原批次结果未知',
    tone: state === 'complete' ? 'success' : 'warning', frozen: state === 'pending' || state === 'partial' || state === 'unknown', canLookup: true};
}
/** @aiPurpose Show lookup observation separately from the retained operation result. @aiUsage found still needs the existing full original-input/scope validator; not-found never unfreezes or starts a replacement request. */
export function requestLookupView(result: FeedbackRequestLookup): {state: FeedbackRequestLookup['state']; label: string; requiresMatch: boolean} {
  return {state: result.state, label: result.state === 'found' ? '已读取原回执，核对原输入' : result.state === 'not-found' ? '未找到原回执，结果仍未知' : result.message, requiresMatch: result.state === 'found'};
}
/** @aiPurpose Present a conditional Source save without clearing drafts on conflict or uncertainty. @aiUsage Original version/path/instance/content remain frozen in result.originalRequest; saved result only updates its matching draft after native receipt comparison. */
export function sourceSaveView(result?: SourceFileSaveResult): OperationView {
  if (!result) return {state: 'pending', label: '正在保存原文件', tone: 'info', frozen: true, canLookup: false};
  return {state: result.state, label: result.state === 'saved' ? '文件已保存' : result.state === 'conflict' ? '源文件版本已变化' : result.state === 'refused' ? '原保存已拒绝' : '原保存结果未知',
    tone: result.state === 'saved' ? 'success' : 'warning', frozen: result.state === 'unknown', canLookup: true};
}

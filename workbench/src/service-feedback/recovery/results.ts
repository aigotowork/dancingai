/** @aiPurpose Accept recovery only against the frozen operation, authority and original input. */
import {feedbackServiceContract, type FeedbackReplyInput, type FeedbackStatusInput, type FeedbackHandlingInput, type FeedbackDecisionInput, type FeedbackSubmitInput, type CloseSourceBuildFeedbackInput} from '@dancingai/api/feedback';

/** Keep the operation attached to its frozen request; lookup never authorizes dispatch. */
export type MutationAttempt = {kind: 'reply'; request: FeedbackReplyInput} | {kind: 'status'; request: FeedbackStatusInput};

function sameInput(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((item, index) => sameInput(item, right[index]));
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  const entries: [string, unknown][] = Object.entries(left), other = new Map<string, unknown>(Object.entries(right));
  return entries.length === other.size && entries.every(([key, value]) => other.has(key) && sameInput(value, other.get(key)));
}

/** Validate the original operation and scope before recovering a normal reply/status receipt. */
export function recoverMutation(attempt: MutationAttempt, value: unknown, serverId: string) {
  const operation = attempt.kind === 'reply' ? feedbackServiceContract.reply : feedbackServiceContract.setStatus;
  const parsed = operation['~orpc'].outputSchema!.safeParse(value);
  if (!parsed.success) return;
  const result = parsed.data;
  if (result.state === 'saved' && (result.serverId !== serverId || result.spaceId !== attempt.request.spaceId || result.feedbackId !== attempt.request.feedbackId)) return;
  const original = operation['~orpc'].inputSchema!.safeParse(result.originalRequest);
  return original.success && sameInput(original.data, attempt.request) ? result : undefined;
}

/** Handling receipts additionally retain server identity and the exact observed basis/choice. */
export function recoverHandling(input: FeedbackHandlingInput | FeedbackDecisionInput, value: unknown, serverId: string) {
  const operation = 'choice' in input ? feedbackServiceContract.decideHandling : feedbackServiceContract.reportHandling;
  const parsed = operation['~orpc'].outputSchema!.safeParse(value);
  if (!parsed.success || parsed.data.serverId !== serverId || parsed.data.spaceId !== input.spaceId) return;
  const original = operation['~orpc'].inputSchema!.safeParse(parsed.data.originalRequest);
  return original.success && sameInput(original.data, input) ? parsed.data : undefined;
}

/** Creation has no pre-existing feedback address; retain the original request and match native receipt scope. */
export function recoverCreation(input:import('@dancingai/api/feedback').FeedbackCreateInput,value:unknown,serverId:string){
 const operation=feedbackServiceContract.createFeedback,parsed=operation['~orpc'].outputSchema!.safeParse(value);
 if(!parsed.success)return;
 const result=parsed.data;
 if(result.state==='saved'&&(result.serverId!==serverId||result.spaceId!==input.spaceId))return;
 const original=operation['~orpc'].inputSchema!.safeParse(result.originalRequest);
 return original.success&&sameInput(original.data,input)?result:undefined;
}

/** Match the whole batch, including comment order, material and append identities; lookup never dispatches. */
export function recoverSubmission(input: FeedbackSubmitInput, value: unknown, serverId: string) {
  const parsed = feedbackServiceContract.submitFeedback['~orpc'].outputSchema!.safeParse(value);
  if (!parsed.success || parsed.data.serverId !== serverId || parsed.data.spaceId !== input.spaceId) return;
  return sameInput(parsed.data.originalRequest, input) ? parsed.data : undefined;
}

/** @aiPurpose Recover the exact build closure receipt. @aiUsage Lookup never submits the closure again. */
export function recoverBuildClosure(input: CloseSourceBuildFeedbackInput, value: unknown, serverId: string) {
  const parsed = feedbackServiceContract.closeSourceBuildFeedback['~orpc'].outputSchema!.safeParse(value);
  return parsed.success && parsed.data.serverId === serverId && parsed.data.spaceId === input.spaceId &&
    sameInput(parsed.data.originalRequest, input) ? parsed.data : undefined;
}

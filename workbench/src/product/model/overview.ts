/** @aiPurpose Present bounded overview observations without claiming population totals or deriving human review from ordinary status. */
import type {FeedbackListResult, FeedbackContextList} from '@dancingai/api/feedback';
import {feedbackQueueItem} from './feedback';
import {contextItemView} from './contexts';

/** @aiPurpose Count only the original summaries actually loaded. @aiUsage These are ordinary status counts, not counts of independent human verification or global workflow tasks. */
export function feedbackQueueCounts(value: FeedbackListResult) {
  return {loaded: value.items.length, complete: value.complete,
    open: value.items.filter(item => item.status === 'open').length,
    addressed: value.items.filter(item => item.status === 'addressed').length,
    resolved: value.items.filter(item => item.status === 'resolved').length,
    unclassified: value.items.filter(item => item.status !== undefined && !['open', 'addressed', 'resolved'].includes(item.status)).length,
    absentStatus: value.items.filter(item => item.status === undefined).length};
}
/** @aiPurpose Supply the same prototype overview regions from independent real observations. @aiUsage Undefined counts stay unobserved; retained operations come only from caller-owned memory in the admitted namespace, not a fabricated server catalogue. Context order remains the native catalogue order. */
export function overviewView(input: {feedback?: FeedbackListResult; contexts?: FeedbackContextList; retainedUnknown: number; feedbackError?: string; contextsError?: string}) {
  return {feedback: input.feedback, contexts: input.contexts, feedbackError: input.feedbackError, contextsError: input.contextsError,
    counts: input.feedback ? feedbackQueueCounts(input.feedback) : undefined,
    contextCount: input.contexts?.items.length, contextsComplete: input.contexts?.complete, contextsUnavailable: input.contexts?.unavailable,
    retainedUnknown: input.retainedUnknown, attention: input.feedback?.items.slice(0, 6).map(item=>feedbackQueueItem(item)) ?? [],
    retained: input.contexts?.items.slice(0, 3).map(contextItemView) ?? []};
}

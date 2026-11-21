/** @aiPurpose Project maintained current Annotation pages without hydrating bodies or bypassing source policy. */
import type {FeedbackObservationRead} from '../../../../services/observation/contracts.js';
import type {CurrentViewObserver, CurrentFileQueryInput} from '../facade.js';
import {summaryRow} from '../summary.js';

/** @aiPurpose Borrow the owner's exact maintained-view seam for a bounded page. @aiUsage The observer retains source coverage/diagnostics; a partial page is never an empty-population proof. */
export function readFileCurrentWork(input: CurrentFileQueryInput, observe: CurrentViewObserver): FeedbackObservationRead {
  return async request => {
    if (request.signal.aborted) return {error: 'Current observation was cancelled before source admission.'};
    const response = await observe('current-work', {after: request.after, prefix: request.prefix,
      statuses: JSON.stringify(request.statuses), limit: request.limit}, input.selection, request.signal);
    if ('error' in response) return {error: response.error.message};
    const diagnostics = [...response.diagnostics];
    const rows = response.items.flatMap(item => 'values' in item ? [item.values] : []);
    return {candidates: rows.map(row => ({summary: summaryRow(row, false, diagnostics), matches: row.status_matches === 1})),
      // A truncated maintained view can omit the entire selected range. An empty
      // partial result therefore cannot close the traversal round.
      exhausted: rows.length < request.limit && !response.coverage.truncated,
      coverage: structuredClone(response.coverage), diagnostics,
      ...(response.observation ? {observations: [response.observation]} : {})};
  };
}

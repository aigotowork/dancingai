/** @aiPurpose Bound hydrated query envelopes without repeatedly serializing retained bodies or indexed evidence. */
import type {QueryError} from '@icomment/xschema';
import type {CurrentQueryResult} from '../../../services/contracts.js';

const bytes = (value: unknown): number => Buffer.byteLength(JSON.stringify(value), 'utf8');
const message = 'Hydrated query items or diagnostics exceeded max_result_bytes; narrow the query or increase the budget.';

/** @aiPurpose Reserve indexed evidence once and admit incremental items and diagnostic deltas. @aiUsage Create before hydrating rows, call append after every candidate or skipped-row diagnostic, and stop when it returns false; indexed evidence is never replaced. */
export function queryResultBudget<T>(answer: CurrentQueryResult<T>, maximum = 8 * 1024 * 1024): QueryError | {append(item?: T): boolean} {
  if (!Number.isSafeInteger(maximum) || maximum <= 0) return {error: {code: 'invalid_request', message: 'max_result_bytes must be a positive safe integer.'}};
  const diagnostic = {code: 'result_limit', message};
  const omission = {reason: 'result_limit', detail: message};
  // Reserve the refusal markers and the longest final relation/coverage state before
  // any body read. Later accounting visits each item and each added detail only once.
  let used = bytes({...answer, diagnostics: [...answer.diagnostics, diagnostic],
    coverage: {...answer.coverage, complete: false, truncated: false, omissions: [...answer.coverage.omissions, omission]},
    relations: {validity: 'incomplete'}});
  if (used > maximum) return {error: {code: 'result_limit', message: 'Indexed query evidence exceeds max_result_bytes before body hydration.'}};
  let diagnostics = answer.diagnostics.length, omissions = answer.coverage.omissions.length, stopped = false;
  return {append(item) {
    if (stopped) return false;
    let added = item === undefined ? 0 : bytes(item) + 1;
    for (let i = diagnostics; i < answer.diagnostics.length; i++) added += bytes(answer.diagnostics[i]) + 1;
    for (let i = omissions; i < answer.coverage.omissions.length; i++) added += bytes(answer.coverage.omissions[i]) + 1;
    if (used + added > maximum) {
      answer.diagnostics.length = diagnostics; answer.coverage.omissions.length = omissions;
      answer.diagnostics.push(diagnostic); answer.coverage.omissions.push(omission);
      answer.coverage.complete = false; answer.coverage.truncated = true;
      stopped = true; return false;
    }
    used += added; diagnostics = answer.diagnostics.length; omissions = answer.coverage.omissions.length;
    if (item !== undefined) answer.items.push(item);
    return true;
  }};
}

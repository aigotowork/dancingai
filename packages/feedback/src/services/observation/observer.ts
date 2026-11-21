/** @aiPurpose Coordinate current Annotation traversal, authority-bound continuation and finite response accounting. */
import {feedbackObservationInputSchema, currentQueryObservationSchema} from '../../contract/schemas/index.js';
import type {FeedbackCurrentObserver, FeedbackObservationRead, FeedbackObservationResult} from './contracts.js';

const encoder = new TextEncoder();
const bytes = (value: unknown) => encoder.encode(JSON.stringify(value)).byteLength;
const failure = (code: Extract<FeedbackObservationResult, {state: 'error'}>['code'], message: string): FeedbackObservationResult => ({state: 'error', code, message});

/** @aiPurpose Own cancellation/drain for one source epoch without persisting consumer state. @aiUsage The owner supplies its opaque epoch and a genuinely bounded read; close aborts candidate admission and awaits actual source calls. */
export function createFeedbackCurrentObserver(epoch: string, read: FeedbackObservationRead) {
  const stopping = new AbortController(), active = new Set<Promise<FeedbackObservationResult>>();
  const observe: FeedbackCurrentObserver = (supplied = {}, options = {}) => {
    if (stopping.signal.aborted) return Promise.resolve(failure('closed', 'Current observation owner is closed.'));
    // Snapshot wire inputs before admission; a borrowed AbortSignal must never be structured-cloned.
    const parsed = feedbackObservationInputSchema.safeParse(supplied);
    if (!parsed.success) return Promise.resolve(failure('invalid_request', 'Invalid current observation input.'));
    const input = parsed.data, scope = options.scope ?? 'owner';
    if (typeof scope !== 'string' || !scope.trim() || encoder.encode(scope).byteLength > 1024) return Promise.resolve(failure('invalid_request', 'Observation scope must be a non-secret identity of at most 1024 UTF-8 bytes.'));
    const statuses = [...new Set(input.selection?.statuses ?? ['open'])].sort(), prefix = input.selection?.prefix ?? '';
    if (statuses.some(value => !value.trim()) || prefix.includes('\0') || prefix.endsWith('/')) return Promise.resolve(failure('invalid_request', 'Use nonblank exact statuses and a canonical literal prefix without a trailing slash.'));
    const selection = JSON.stringify([statuses, prefix]), binding = {epoch, scope};
    let after = '';
    if (input.continuation !== undefined) {
      try {
        const token: unknown = JSON.parse(input.continuation);
        if (!Array.isArray(token) || token.length !== 5 || token[0] !== 'feedback-current/1' || typeof token[4] !== 'string' || !token[4] || encoder.encode(token[4]).byteLength > 16384) return Promise.resolve({state: 'reset', reason: 'invalid_continuation', binding});
        if (token[1] !== epoch || token[2] !== scope || token[3] !== selection) return Promise.resolve({state: 'reset', reason: 'binding_changed', binding});
        after = token[4];
      } catch {return Promise.resolve({state: 'reset', reason: 'invalid_continuation', binding});}
    }
    const limits = {maxItems: input.limits?.maxItems ?? 50, maxScanned: input.limits?.maxScanned ?? 200, maxBytes: input.limits?.maxBytes ?? 262144};
    const signal = options.signal ? AbortSignal.any([stopping.signal, options.signal]) : stopping.signal;
    const cancelled = () => failure(stopping.signal.aborted ? 'closed' : 'cancelled', 'Current observation ended; admitted source work has drained.');
    const token = (position: string) => JSON.stringify(['feedback-current/1', epoch, scope, selection, position]);
    const operation = (async (): Promise<FeedbackObservationResult> => {
      if (signal.aborted) return cancelled();
      const source = await read({after, prefix, statuses, limit: limits.maxScanned + 1, signal});
      if (signal.aborted) return cancelled();
      if ('error' in source) return failure('source_unavailable', source.error);
      // Native receipts/evidence remain immutable. This operation returns JSON
      // values, using the same omission semantics as the contract binding.
      const observations = source.observations?.map(observation => {
        const value: unknown = JSON.parse(JSON.stringify(observation));
        return currentQueryObservationSchema.parse(value);
      });
      const answer: Extract<FeedbackObservationResult, {state: 'page'}> = {state: 'page', items: [], roundEnd: false, scanned: 0,
        observedAt: new Date().toISOString(), binding, coverage: source.coverage, diagnostics: source.diagnostics,
        ...(observations ? {observations} : {})};
      if (bytes(answer) > limits.maxBytes) return failure('budget_exceeded', 'Source coverage/diagnostics exceed maxBytes; narrow the source or increase the response budget.');
      let position = after, processed = 0;
      for (const candidate of source.candidates) {
        if (signal.aborted) return cancelled();
        if (processed === limits.maxScanned) break;
        if (candidate.matches && answer.items.length === limits.maxItems) break;
        if (!candidate.summary.address || encoder.encode(candidate.summary.address).byteLength > 16384) {
          return failure('source_unavailable', 'A candidate address exceeds the continuation position bound; narrow or repair the selected source.');
        }
        const admitted = candidate.matches && (!options.admit || await options.admit(candidate.summary.address));
        if (signal.aborted) return cancelled();
        const previous = answer.continuation;
        answer.continuation = token(candidate.summary.address);
        if (admitted) answer.items.push(candidate.summary);
        answer.scanned++;
        if (bytes(answer) > limits.maxBytes) {
          if (admitted) answer.items.pop();
          answer.scanned--;
          if (previous === undefined) delete answer.continuation; else answer.continuation = previous;
          if (!processed) return failure('budget_exceeded', 'The next candidate and continuation exceed maxBytes; increase the response budget.');
          break;
        }
        position = candidate.summary.address; processed++;
      }
      answer.roundEnd = source.exhausted && processed === source.candidates.length;
      if (answer.roundEnd) delete answer.continuation;
      else if (processed && position) answer.continuation = token(position);
      else return failure('source_unavailable', 'Source returned neither traversal progress nor an exhausted page.');
      return answer;
    })().catch((cause: unknown) => signal.aborted ? cancelled() : failure('source_unavailable', cause instanceof Error ? cause.message : 'Current observation failed.'));
    active.add(operation); void operation.then(() => active.delete(operation));
    return operation;
  };
  return {observe, close() {stopping.abort(); return Promise.allSettled([...active]).then(() => undefined);}};
}

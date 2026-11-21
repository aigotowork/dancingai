/** Repeat finite current-work rounds; callers own persistence, dispatch and the borrowed Client. */
import type {PortableObservationInput, PortableObservationResult} from '../feedback-service/observation-contract.js';
import type {ApiClient} from './contract.js';

export type CurrentFeedbackPage = Extract<PortableObservationResult, {state: 'page'}>;
export type WatchDiagnostic = {kind: 'reset' | 'source-error'; result: PortableObservationResult} | {kind: 'transport-error'; error: unknown};
export type WatchCurrentFeedbackOptions = {
  client: Pick<ApiClient, 'portable'>;
  input: PortableObservationInput;
  /** Awaited before advancing continuation or issuing another read. A rejection stops this watch. */
  onPage(page: CurrentFeedbackPage, signal: AbortSignal): void | Promise<void>;
  onDiagnostic?(diagnostic: WatchDiagnostic): void | Promise<void>;
  signal?: AbortSignal;
  idleMs?: number;
  retryMaxMs?: number;
  jitter?: number;
  retry?: boolean;
};
export class FeedbackWatchError extends Error {
  constructor(readonly result: PortableObservationResult) {super(result.state === 'error' ? result.message : 'Invalid current observation progress'); this.name = 'FeedbackWatchError';}
}
function delay(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise(resolve => {
    const finish = () => {clearTimeout(timer); signal.removeEventListener('abort', finish); resolve();};
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, {once: true});
    if (signal.aborted) finish();
  });
}
function terminal(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const value = error as {status?: number; code?: string; name?: string};
  return [400, 401, 403, 404, 405, 409, 422].includes(value.status ?? 0) ||
    ['UNAUTHORIZED', 'FORBIDDEN', 'BAD_REQUEST', 'NOT_FOUND', 'NOT_IMPLEMENTED', 'SERVICE_IDENTITY_CHANGED', 'ACTOR_IDENTITY_CHANGED'].includes(value.code ?? '') || value.name === 'TypeError';
}

/** Defaults to exact status open in the native contract. No deduplication, disk state or Agent selection is implied. */
export function watchCurrentFeedback(options: WatchCurrentFeedbackOptions): {done: Promise<void>; close(): Promise<void>} {
  const idleMs = options.idleMs ?? 2000, retryMaxMs = options.retryMaxMs ?? 30000, jitter = options.jitter ?? 0.2;
  if (!Number.isSafeInteger(idleMs) || idleMs < 1 || idleMs > 2147483647 || !Number.isSafeInteger(retryMaxMs) || retryMaxMs < idleMs || retryMaxMs > 2147483647 || !Number.isFinite(jitter) || jitter < 0 || jitter > 1) throw new TypeError('Watch requires 1 <= idleMs <= retryMaxMs <= 2147483647 and jitter in [0,1]');
  const input = structuredClone(options.input), stopping = new AbortController();
  const signal = options.signal ? AbortSignal.any([options.signal, stopping.signal]) : stopping.signal;
  let continuation = input.continuation, failures = 0, serverId: string | undefined;
  const backoff = () => Math.min(retryMaxMs, Math.max(1, Math.round(Math.min(retryMaxMs, idleMs * 2 ** Math.min(failures++, 20)) * (1 - jitter + Math.random() * 2 * jitter))));
  const done = Promise.resolve().then(async () => {
    while (!signal.aborted) {
      let result: PortableObservationResult;
      try {
        const request = {...input};
        if (continuation === undefined) delete request.continuation; else request.continuation = continuation;
        result = await options.client.portable.feedback.observeCurrent(request, {signal});
      } catch (error) {
        if (signal.aborted) return;
        await options.onDiagnostic?.({kind: 'transport-error', error});
        if (options.retry === false || terminal(error)) throw error;
        await delay(backoff(), signal); continue;
      }
      if (signal.aborted) return;
      if (result.spaceId !== input.spaceId || serverId !== undefined && result.serverId !== serverId) throw new FeedbackWatchError(result);
      serverId ??= result.serverId;
      if (result.state === 'reset') {
        await options.onDiagnostic?.({kind: 'reset', result});
        continuation = undefined;
        await delay(backoff(), signal); continue;
      }
      if (result.state === 'error') {
        await options.onDiagnostic?.({kind: 'source-error', result});
        if (result.code !== 'source_unavailable' || options.retry === false) throw new FeedbackWatchError(result);
        await delay(backoff(), signal); continue;
      }
      if (!result.roundEnd && (!result.continuation || result.continuation === continuation)) throw new FeedbackWatchError(result);
      failures = 0;
      await options.onPage(result, signal);
      if (signal.aborted) return;
      continuation = result.roundEnd ? undefined : result.continuation;
      if (result.roundEnd) await delay(idleMs, signal);
    }
  });
  // A handle may be held before the owner awaits done; retain the original rejected promise for callers.
  void done.catch(() => {});
  return {done, close() {stopping.abort(); return done;}};
}

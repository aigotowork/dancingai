/** @aiPurpose Mount independent historical readers in an owning loopback host without opening any storage. */
import type {FeedbackHistoryReader} from '@dancingai/feedback/history-reading';
import type {HostBinding} from '../host.js';
import {FEEDBACK_HISTORY_PREFIX} from './contract.js';
import {historyHandler} from './handler.js';
/** @aiPurpose Borrow explicitly selected readers and preserve source/snapshot admission for each read. @aiUsage Default disposal only drains; set closeReaders when this binding owns those readers. Listener must apply its own general admission first. No extension access is granted. */
export function createFeedbackHistoryBinding(options: {readers: readonly FeedbackHistoryReader[]; instanceId: string; origin(): string | undefined; closeReaders?: boolean}): HostBinding {
  if (!options.instanceId || options.readers.length > 16 || new Set(options.readers.map(reader => reader.selection.sourceId)).size !== options.readers.length) throw new TypeError('History binding requires an instance and at most sixteen distinct sources.');
  const readers = [...options.readers], handle = historyHandler(readers, options.instanceId), running = new Set<Promise<boolean>>();
  let stopped = false, closing: Promise<void> | undefined;
  const drained = async () => {await Promise.allSettled([...running]);};
  return {routes: [{path: FEEDBACK_HISTORY_PREFIX, match: 'prefix'}],
    handle(request, response) {
      if (!request.url?.split('?', 1)[0]?.startsWith(FEEDBACK_HISTORY_PREFIX)) return Promise.resolve(false);
      const origin = options.origin();
      if (stopped || running.size >= 32) {response.statusCode = 503; response.end(); request.resume(); return Promise.resolve(true);}
      if (!origin || request.headers.host !== new URL(origin).host || request.headers.origin !== undefined && request.headers.origin !== origin || request.headers['sec-fetch-site'] === 'cross-site') {response.statusCode = 403; response.end(); request.resume(); return Promise.resolve(true);}
      const operation = handle(request, response); running.add(operation); void operation.then(() => running.delete(operation), () => running.delete(operation)); return operation;
    },
    stopAdmission() {stopped = true;}, whenDrained: drained,
    dispose() {stopped = true; return closing ??= drained().then(async () => {if (options.closeReaders) await Promise.all(readers.map(reader => reader.close()));});},
  };
}

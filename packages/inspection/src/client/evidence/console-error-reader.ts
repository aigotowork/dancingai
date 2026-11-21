/** Read copied error facts from the installation's existing timeline; never installs a collector. */
import type {ComponentDebugBus, IssueScopeSource} from '../../runtime/core/index.js';
import type {ErrorRecord, TimelineRecord} from '@dancingai/inspection-contracts/values';

export const DEFAULT_CONSOLE_ERROR_LIMIT = 20;
export const MAX_CONSOLE_ERROR_LIMIT = 50;
/** A local fallback must release its owned hooks before the original Client collectors activate. */
export const CLIENT_CONSOLE_ERROR_OWNER_EVENT = 'dancingai:console-error-owner';
export type ClientConsoleErrorRead =
  | {readonly status: 'read'; readonly capturedAt: number; readonly startedAt?: number;
      /** Page at acquisition; individual historical error routes are not retained. */
      readonly page: {readonly url: string; readonly title: string};
      readonly records: readonly Readonly<ErrorRecord>[];
      readonly partial: boolean; readonly truncated: boolean; readonly evicted: number;
      readonly limitations: readonly string[]}
  | {readonly status: 'unavailable'; readonly reason: string};

export function createClientConsoleErrorReader(options: {
  readonly bus: ComponentDebugBus;
  readonly document?: Document;
  readonly captureScope?: IssueScopeSource;
  readonly isCurrent: () => boolean;
  readonly getStartedAt: () => number | undefined;
}): (document: Document, limit?: number) => ClientConsoleErrorRead {
  return (document, limit = DEFAULT_CONSOLE_ERROR_LIMIT) => {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_CONSOLE_ERROR_LIMIT)
      throw new RangeError(`Console error limit must be between 1 and ${MAX_CONSOLE_ERROR_LIMIT}`);
    try {
      if (document !== options.document || document !== globalThis.document || !options.isCurrent())
        return {status: 'unavailable', reason: 'Original Document or Runtime session is unavailable'};
      const scope = options.captureScope?.();
      if (scope !== undefined && !scope.isCurrent()) return {status: 'unavailable', reason: 'Original Document scope is unavailable'};
      const url = document.location.href;
      const query = options.bus.getRecentTimeline({type: 'error', limit});
      const records = query.records.flatMap(record => {
        const projected = projectError(record);
        return projected ? [projected] : [];
      });
      const malformed = records.length !== query.records.length;
      const startedAt = options.getStartedAt();
      const result: ClientConsoleErrorRead = {
        status: 'read', capturedAt: Date.now(), page: {url, title: document.title.slice(0, 512)},
        ...(startedAt === undefined ? {} : {startedAt}), records,
        partial: query.partial || query.truncated || malformed,
        truncated: query.truncated, evicted: query.evicted,
        limitations: ['producer-redacted-and-bounded', 'page-url-is-acquisition-page',
          ...(query.partial ? ['timeline-evicted'] : []), ...(query.truncated ? ['record-limit'] : []),
          ...(malformed ? ['error-payload-unavailable'] : [])],
      };
      if (query.disposed || !options.isCurrent() || (scope !== undefined && !scope.isCurrent()) || document !== globalThis.document || document.location.href !== url)
        return {status: 'unavailable', reason: 'Original Document or Runtime session changed'};
      return result;
    } catch {
      return {status: 'unavailable', reason: 'Original error timeline is unavailable'};
    }
  };
}

/** Copy only bounded error facts; details are not part of this text-context read. */
function projectError(record: TimelineRecord): Readonly<ErrorRecord> | undefined {
  const value = record.payload;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const candidate = value as Record<string, unknown>;
  if (record.type !== 'error' || candidate.id !== record.id || candidate.timestamp !== record.timestamp ||
      !['window-error', 'unhandled-rejection', 'console-error'].includes(String(candidate.source)) ||
      typeof candidate.message !== 'string' || candidate.message.length > 512 ||
      (candidate.stack !== undefined && (typeof candidate.stack !== 'string' || candidate.stack.length > 4096)) ||
      (candidate.name !== undefined && (typeof candidate.name !== 'string' || candidate.name.length > 128)) ||
      (candidate.componentId !== undefined && candidate.componentId !== record.componentId)) return;
  return {id: record.id, timestamp: record.timestamp, source: candidate.source as ErrorRecord['source'], message: candidate.message,
    ...(typeof candidate.name === 'string' ? {name: candidate.name} : {}),
    ...(typeof candidate.stack === 'string' ? {stack: candidate.stack} : {}),
    ...(record.componentId === undefined ? {} : {componentId: record.componentId})};
}

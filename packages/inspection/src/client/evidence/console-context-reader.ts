/** Exact-Document console observations shared by explicit native Browser and Page hosts. */
import {ComponentDebugBus} from '../../runtime/core/index.js';
import {createErrorCollector, createNavigationCollector, createBrowserRealm} from '../../runtime/browser/index.js';
import {getActiveDebugTools} from '../install-debug-tools.js';
import {CLIENT_CONSOLE_ERROR_OWNER_EVENT, createClientConsoleErrorReader, type ClientConsoleErrorRead} from './console-error-reader.js';

export interface ClientConsoleContextReader {
  read(limit?: number): ClientConsoleErrorRead;
  dispose(): void;
}
interface DocumentObservation extends ClientConsoleContextReader {
  readonly url: string;
  borrowers: number;
}
const OWNERS = Symbol.for('@dancingai/client/console-context-owners');

/**
 * Reuse this realm's original Client evidence or one focused ordinary-page observation.
 * This never installs a Client, connects or retrieves pre-observation console history.
 * Repeated borrowers share one collector and Core store; each disposes only its lease.
 */
export function createConsoleContextReader(document: Document, isCurrent: () => boolean): ClientConsoleContextReader {
  let owners = Reflect.get(globalThis, OWNERS) as WeakMap<Document, DocumentObservation> | undefined;
  if (!owners) {owners = new WeakMap(); Reflect.set(globalThis, OWNERS, owners);}
  const url = document.location.href;
  let owner = owners.get(document);
  if (owner?.url !== url) {
    owner?.dispose();
    owner = observe(document, url);
    owners.set(document, owner);
  }
  const original = owner;
  original.borrowers++;
  let disposed = false;
  return {
    read(limit) {
      if (disposed || !isCurrent() || globalThis.document !== document || document.location.href !== url)
        return {status: 'unavailable', reason: 'Original console Document changed'};
      const result = original.read(limit);
      return !disposed && isCurrent() && globalThis.document === document && document.location.href === url
        ? result : {status: 'unavailable', reason: 'Original console Document changed'};
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (--original.borrowers === 0) {
        original.dispose();
        if (owners.get(document) === original) owners.delete(document);
      }
    },
  };
}

function observe(document: Document, url: string): DocumentObservation {
  const window = document.defaultView;
  let disposed = false, takenOver = getActiveDebugTools() !== undefined;
  let fallback: {bus: ComponentDebugBus; errors: ReturnType<typeof createErrorCollector>; navigation: ReturnType<typeof createNavigationCollector>; read: ReturnType<typeof createClientConsoleErrorReader>} | undefined;
  const current = () => !disposed && globalThis.document === document && document.defaultView === window && document.location.href === url;
  function stopFallback() {
    takenOver = true;
    const original = fallback; fallback = undefined;
    try {original?.errors.dispose();} finally {try {original?.navigation.dispose();} finally {original?.bus.dispose();}}
  }
  function dispose() {
    if (disposed) return;
    disposed = true; stopFallback();
    window?.removeEventListener('pagehide', dispose);
    window?.removeEventListener(CLIENT_CONSOLE_ERROR_OWNER_EVENT, stopFallback);
  }
  window?.addEventListener('pagehide', dispose, {once: true});
  window?.addEventListener(CLIENT_CONSOLE_ERROR_OWNER_EVENT, stopFallback);
  if (!takenOver && window && current()) {
    const bus = new ComponentDebugBus({appName: 'HTML page context', timeline: {limit: 100}});
    const startedAt = Date.now(), realm = createBrowserRealm(window);
    const errors = createErrorCollector({realm, timelineSink: {emit(record) {
      if (!current() || getActiveDebugTools()) {stopFallback(); return;}
      bus.appendTimelineRecord(record);
    }}});
    const navigation = createNavigationCollector({realm, navigationSink: {emit: dispose}});
    const read = createClientConsoleErrorReader({bus, document, isCurrent: current, getStartedAt: () => startedAt});
    fallback = {bus, errors, navigation, read};
    try {errors.install(); navigation.install();} catch {dispose();}
  }
  return {url, borrowers: 0, dispose,
    read(limit) {
      if (!current()) return {status: 'unavailable', reason: 'Original console Document changed; reopen the tool'};
      const client = getActiveDebugTools();
      if (client) {
        stopFallback();
        return typeof client.readConsoleErrors === 'function' ? client.readConsoleErrors(document, limit) : {status: 'unavailable', reason: 'This Client has no public console-error reader'};
      }
      if (takenOver || !fallback) return {status: 'unavailable', reason: 'Console observation ended; reopen the tool'};
      const result = fallback.read(document, limit);
      return result.status === 'unavailable' ? result : {...result, limitations: [...result.limitations, 'html-observation-after-activation', 'earlier-console-history-unavailable']};
    },
  };
}

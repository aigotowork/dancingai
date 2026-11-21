/** @aiPurpose Shares the existing actual document-checked screenshot broker between standalone and project workers. */
import type { ScreenshotHost } from '../screenshots.js';
declare const chrome: {
  action: {
    onClicked: { addListener(listener: (tab: { id?: number; url?: string }) => void): void; removeListener(listener: (tab: { id?: number; url?: string }) => void): void };
    setBadgeText(details: { tabId: number; text: string }): Promise<void>;
    setTitle(details: { tabId: number; title: string }): Promise<void>;
  };
  scripting: { executeScript(details: { target: { tabId: number; frameIds?: number[]; documentIds?: string[] }; files?: string[]; func?: () => unknown }): Promise<Array<{ documentId: string; result: unknown }>> };
  runtime: { id: string; onMessage: { addListener(listener: (message: unknown, sender: { id?: string; frameId?: number; documentId?: string; url?: string; tab?: { id?: number; windowId: number } }, respond: (result: Awaited<ReturnType<ScreenshotHost['capture']>>) => void) => boolean | undefined): void; removeListener(listener: (message: unknown, sender: { id?: string; frameId?: number; documentId?: string; url?: string; tab?: { id?: number; windowId: number } }, respond: (result: Awaited<ReturnType<ScreenshotHost['capture']>>) => void) => boolean | undefined): void } };
  tabs: {
    query(query: { active: boolean; windowId: number }): Promise<Array<{ id: number; url?: string }>>;
    captureVisibleTab(windowId: number, options: { format: 'png' }): Promise<string>;
    getZoom(tabId: number): Promise<number>;
    onActivated: { addListener(listener: (info: { windowId: number }) => void): void; removeListener(listener: (info: { windowId: number }) => void): void };
    onUpdated: { addListener(listener: (tabId: number, info: { status?: string; url?: string }) => void): void; removeListener(listener: (tabId: number, info: { status?: string; url?: string }) => void): void };
    onRemoved: { addListener(listener: (tabId: number) => void): void; removeListener(listener: (tabId: number) => void): void };
  };
};
/** @aiPurpose Let a host share its native screenshot quota across features. @aiUsage Wait finitely, honor signal, await assert immediately before capture, and call capture at most once; never retry a failure. The broker retains Document/grant checks and rejects late or repeated effects. */
export type BrowserScreenshotSchedule = (request: {
  readonly signal: AbortSignal;
  readonly assert: () => Promise<void>;
  readonly capture: () => Promise<string>;
}) => Promise<string>;
/** @aiPurpose Borrow original authority and optionally the host's shared quota. @aiUsage authorize consumes one grant and returns its live validity check; scheduling does not authorize or save feedback. */
export type BrowserScreenshotBrokerOptions = {
  readonly authorize: (input: {readonly tabId: number; readonly documentId: string; readonly url: string}) => (() => boolean) | undefined;
  readonly schedule?: BrowserScreenshotSchedule;
};
let installed: (() => void) | undefined;
/** @aiPurpose Install one finite native screenshot broker. @aiUsage Only a granted top Document may request pixels. Without host scheduling, retain standalone rapid-request refusal; disposal withdraws pending calls. */
export function installBrowserScreenshotBroker(readiness?: Promise<unknown>, options?: BrowserScreenshotBrokerOptions): () => void {
  if (installed) return installed;
  let disposed = false, busy = false, lastCapture = -Infinity, activationEpoch = 0;
  const requests = new Set<AbortController>(), tabEpoch = new Map<number, number>();
  const activated = () => {activationEpoch++;};
  const updated = (id: number, info: {status?: string; url?: string}) => {
    if (info.status === 'loading' || info.url) tabEpoch.set(id, (tabEpoch.get(id) ?? 0) + 1);
  };
  const removed = (id: number) => {tabEpoch.set(id, (tabEpoch.get(id) ?? 0) + 1);};
  chrome.tabs.onActivated.addListener(activated);
  chrome.tabs.onUpdated.addListener(updated);
  chrome.tabs.onRemoved.addListener(removed);
  const listener: Parameters<typeof chrome.runtime.onMessage.addListener>[0] = (message, sender, respond) => {
    if (disposed || !message || (message as {type?: string}).type !== 'icomment:capture-visible') return;
    const run = async (): ReturnType<ScreenshotHost['capture']> => {
      const tab = sender.tab;
      if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.documentId || tab?.id === undefined || !sender.url || !/^https?:\/\//.test(sender.url))
        return {ok: false, error: {code: 'unavailable', message: 'Only the permitted requesting top-document may capture.'}};
      if (busy || (!options?.schedule && performance.now() - lastCapture < 600))
        return {ok: false, error: {code: 'unavailable', message: 'Screenshot rate limit: wait at least 600 ms before an explicit retry.'}};
      busy = true;
      const lifetime = new AbortController(), deadline = performance.now() + 5_000;
      requests.add(lifetime);
      const timer = setTimeout(() => lifetime.abort(), 5_000);
      const active = activationEpoch, generation = tabEpoch.get(tab.id) ?? 0;
      const live = () => !disposed && !lifetime.signal.aborted && performance.now() < deadline;
      const sameEpoch = () => live() && active === activationEpoch && generation === (tabEpoch.get(tab.id!) ?? 0);
      const work = async (): ReturnType<ScreenshotHost['capture']> => {
        if (readiness) await readiness;
        const observe = async () => {
          if (!sameEpoch()) return undefined;
          const selected = await chrome.tabs.query({active: true, windowId: tab.windowId});
          if (selected.length !== 1 || selected[0]?.id !== tab.id || !sameEpoch()) return undefined;
          const check = await chrome.scripting.executeScript({target: {tabId: tab.id!, documentIds: [sender.documentId!]},
            func: () => ({url: location.href, timeOrigin: performance.timeOrigin,
              viewport: [innerWidth, innerHeight, devicePixelRatio, scrollX, scrollY,
                visualViewport?.width, visualViewport?.height, visualViewport?.offsetLeft, visualViewport?.offsetTop, visualViewport?.scale]})});
          const value = check[0]?.result as {url?: string; timeOrigin?: number; viewport?: unknown} | undefined;
          if (!sameEpoch() || check.length !== 1 || check[0]?.documentId !== sender.documentId || typeof value?.url !== 'string' ||
              !/^https?:\/\//.test(value.url) || typeof value.timeOrigin !== 'number' || !Number.isFinite(value.timeOrigin) ||
              !Array.isArray(value.viewport) || value.viewport.length !== 10 || !value.viewport.slice(0, 5).every(Number.isFinite)) return undefined;
          return {url: value.url, scene: JSON.stringify([value.timeOrigin, value.viewport])};
        };
        const original = await observe();
        if (!original) throw new Error('capture-context-changed');
        // sender.url may retain the initial URL after pushState; use this exact Document's actual observation.
        const authorized = options?.authorize({tabId: tab.id!, documentId: sender.documentId!, url: original.url});
        if (options && !authorized) throw new Error('capture-not-authorized');
        const permitted = () => {try {return live() && (!options || authorized?.() === true);} catch {return false;}};
        const zoom = await chrome.tabs.getZoom(tab.id!);
        const assert = async () => {
          if (!permitted()) throw new Error('capture-context-changed');
          const current = await observe(), currentZoom = await chrome.tabs.getZoom(tab.id!);
          if (!permitted() || !sameEpoch() || current?.url !== original.url || current.scene !== original.scene || currentZoom !== zoom)
            throw new Error('capture-context-changed');
        };
        let dispatched = false, capturedAt = '';
        const capture = () => {
          if (dispatched || !permitted() || !sameEpoch()) throw new Error('capture-context-changed');
          dispatched = true;
          lastCapture = performance.now();
          capturedAt = new Date().toISOString();
          return chrome.tabs.captureVisibleTab(tab.windowId, {format: 'png'});
        };
        const dataUrl = options?.schedule
          ? await options.schedule({signal: lifetime.signal, assert, capture})
          : await (async () => {await assert(); return capture();})();
        await assert();
        if (!dispatched) throw new Error('capture-not-dispatched');
        return {ok: true, value: {dataUrl, capturedAt, zoom}};
      };
      let abort: () => void = () => {};
      const cancelled = new Promise<never>((_, reject) => {
        abort = () => reject(new Error('capture-context-changed'));
        lifetime.signal.addEventListener('abort', abort, {once: true});
      });
      try {return await Promise.race([work(), cancelled]);}
      catch (error) {
        return {ok: false, error: error instanceof Error && error.message === 'capture-context-changed'
          ? {code: 'context-changed', message: 'Original document, viewport, active tab or permission changed; late pixels discarded.'}
          : {code: 'unavailable', message: 'Chrome denied or could not capture this permitted document.'}};
      } finally {
        lifetime.abort(); // A late host callback cannot create a native effect after this response.
        clearTimeout(timer);
        lifetime.signal.removeEventListener('abort', abort);
        requests.delete(lifetime);
        busy = false;
      }
    };
    void run().then(respond);
    return true;
  };
  chrome.runtime.onMessage.addListener(listener);
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const request of requests) request.abort();
    chrome.tabs.onActivated.removeListener(activated);
    chrome.tabs.onUpdated.removeListener(updated);
    chrome.tabs.onRemoved.removeListener(removed);
    chrome.runtime.onMessage.removeListener(listener);
    tabEpoch.clear();
    installed = undefined;
  };
  installed = dispose;
  return dispose;
}

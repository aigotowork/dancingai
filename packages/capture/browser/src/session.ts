/** @aiPurpose Owns top-document handles, synchronous sampling and invalidation across asynchronous captures. */
import type { ContextGap, Redaction, Selector, Viewport } from '@dancingai/feedback/history-model';
import type { SourceFailure, SourceResult } from '../../src/index.js';

/** @aiPurpose Identifies an explicit local selection without serializing DOM handles. @aiUsage Obtain a Range or Element from the same permitted top document. */
export type BrowserSelection = { readonly kind: 'text'; readonly range: Range } | { readonly kind: 'element'; readonly element: Element };

/** @aiPurpose Limits acquisition to an explicitly permitted document. @aiUsage Recheck permission on every capture; the extension's activeTab injection establishes its initial grant. */
export type BrowserSessionOptions = {
  readonly document: Document;
  readonly isPagePermitted: () => boolean;
  readonly identity?: 'origin-path' | 'full-url';
};

/** @aiPurpose Contains frozen, serializable observations only. @aiUsage Capture converts this sample to public facts without reading the DOM again. */
export type BrowserSample = {
  readonly kind: 'text' | 'element';
  readonly quote: string;
  readonly url: string;
  readonly title: string;
  readonly loadedAt: string;
  readonly capturedAt: string;
  readonly selectors: ReadonlyArray<Selector>;
  readonly viewport: Viewport;
  readonly redactions: ReadonlyArray<Redaction>;
  readonly gaps: ReadonlyArray<ContextGap>;
};

/** @aiPurpose Keeps sampling and validity in one local acquisition ticket. @aiUsage The closure remains host-only and must never enter CaptureFacts. */
export type BrowserCaptureTicket = { readonly sample: BrowserSample; readonly validate: () => SourceFailure | undefined };

/** @aiPurpose Exposes the lifetime of one permitted top-document session. @aiUsage Dispose on page/session close; cancel invalidates outstanding captures. */
export type BrowserSession = {
  readonly begin: (selection: BrowserSelection, maxBytes: number, signal?: AbortSignal) => SourceResult<BrowserCaptureTicket>;
  readonly cancel: () => void;
  readonly dispose: () => void;
};

const failure = (code: SourceFailure['code'], message: string): SourceFailure => ({ code, message });
const excluded = 'script,style,noscript,input,textarea,select,[contenteditable]:not([contenteditable="false"])';

function cssPath(element: Element): string {
  const parts: string[] = [];
  for (let node: Element | null = element; node; node = node.parentElement) {
    let index = 1;
    for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
      if (sibling.localName === node.localName) index++;
    }
    parts.unshift(`${node.localName}:nth-of-type(${index})`);
  }
  return parts.join(' > ');
}

/** @aiPurpose Creates one local session with monotonic navigation and operation generations. @aiUsage Calls freeze before yielding and reject detached, changed, cancelled or old-generation work. */
export function createBrowserSession(options: BrowserSessionOptions): BrowserSession {
  const doc = options.document;
  const win = doc.defaultView;
  let epoch = 0, navigationGeneration = 0, disposed = false;
  const observers = new Set<MutationObserver>();
  const clearObservers = () => { for (const observer of observers) observer.disconnect(); observers.clear(); };
  const loadedAt = new Date(win?.performance.timeOrigin ?? Date.now()).toISOString();
  const navigation = (win as unknown as { navigation?: EventTarget } | null)?.navigation;
  const navigate = () => { navigationGeneration++; };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    epoch++;
    clearObservers();
    win?.removeEventListener('pagehide', dispose);
    win?.removeEventListener('popstate', navigate);
    win?.removeEventListener('hashchange', navigate);
    navigation?.removeEventListener('currententrychange', navigate);
  };
  win?.addEventListener('pagehide', dispose);
  win?.addEventListener('popstate', navigate);
  win?.addEventListener('hashchange', navigate);
  navigation?.addEventListener('currententrychange', navigate);

  function permitted(): boolean {
    try { return options.isPagePermitted(); } catch { return false; }
  }
  return {
    cancel: () => { epoch++; clearObservers(); },
    dispose,
    begin(selection, maxBytes, signal) {
      const operation = ++epoch;
      clearObservers();
      if (signal?.aborted) return { ok: false, error: failure('cancelled', 'Capture was cancelled.') };
      if (disposed || !win || win.document !== doc) return { ok: false, error: failure('context-changed', 'The document session has ended.') };
      if (win !== win.top || !/^https?:$/.test(win.location.protocol)) return { ok: false, error: failure('unsupported', 'Only ordinary top-level HTTP(S) documents are supported.') };
      if (!permitted()) return { ok: false, error: failure('unavailable', 'Page access is not permitted.') };
      if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) return { ok: false, error: failure('invalid-input', 'A finite positive byte budget is required.') };
      if (!selection || !['text', 'element'].includes(selection.kind)) return { ok: false, error: failure('invalid-input', 'Select text or one element explicitly.') };
      const range = selection.kind === 'text' ? selection.range : undefined;
      const root = range?.commonAncestorContainer;
      const element = selection.kind === 'element' ? selection.element : root?.nodeType === 1 ? root as Element : root?.parentElement;
      if (!element || element.ownerDocument !== doc || !element.isConnected || element.getRootNode() !== doc ||
          (range && (range.startContainer.getRootNode() !== doc || range.endContainer.getRootNode() !== doc))) {
        return { ok: false, error: failure('unsupported', 'Detached, shadow-root and foreign-frame selections are outside this capture scope.') };
      }
      if (element.closest(excluded) || (selection.kind === 'element' && ['iframe', 'frame'].includes(element.localName))) {
        return { ok: false, error: failure('unsupported', 'Form/editor values, executable content and frame interiors are not captured.') };
      }
      if (range?.collapsed) return { ok: false, error: failure('invalid-input', 'Select nonempty text.') };
      const rawUrl = win.location.href;
      const rawTitle = doc.title;
      const generation = navigationGeneration;
      let quote = '';
      if (range) {
        for (const unsafe of Array.from(element.querySelectorAll(excluded))) {
          if (range.intersectsNode(unsafe)) return { ok: false, error: failure('unsupported', 'The selection crosses excluded form/editor or executable content.') };
        }
        quote = range.toString();
      } else {
        const walker = doc.createTreeWalker(element, 4);
        let node: Node | null;
        while ((node = walker.nextNode())) {
          if (!node.parentElement?.closest(excluded)) quote += node.textContent ?? '';
          if (quote.length > maxBytes) return { ok: false, error: failure('invalid-input', 'Selected element exceeds the capture byte budget; select a smaller target.') };
        }
      }
      if (quote.length > maxBytes || new TextEncoder().encode(quote).byteLength > maxBytes) {
        return { ok: false, error: failure('invalid-input', 'Selected text exceeds the capture byte budget; the original selection is unchanged.') };
      }
      if (!quote && selection.kind === 'text') return { ok: false, error: failure('invalid-input', 'Select nonempty text.') };
      if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(quote)) {
        return { ok: false, error: failure('invalid-input', 'The selection splits a Unicode surrogate pair.') };
      }
      const capturedAt = new Date().toISOString();
      const url = new URL(rawUrl);
      const redactions: Redaction[] = [];
      if (options.identity !== 'full-url' && (url.search || url.hash || url.username || url.password)) {
        redactions.push({ rule: 'browser-origin-path', appliedAt: capturedAt as Redaction['appliedAt'], summary: 'Credentials, query and fragment omitted; resource identity may be incomplete.' });
        url.username = ''; url.password = ''; url.search = ''; url.hash = '';
      } else if (url.username || url.password) {
        redactions.push({ rule: 'browser-url-credentials', appliedAt: capturedAt as Redaction['appliedAt'], summary: 'URL credentials omitted.' });
        url.username = ''; url.password = '';
      }
      const selector = cssPath(element);
      const rect = (range ?? element).getBoundingClientRect();
      const selectors: Selector[] = [{ type: 'dom', css: selector }];
      if (quote) selectors.push({ type: 'text-quote', exact: quote });
      const viewport = { width: win.innerWidth, height: win.innerHeight, devicePixelRatio: win.devicePixelRatio, scrollX: win.scrollX, scrollY: win.scrollY };
      const gaps: ContextGap[] = [{
        code: 'full-revision-unavailable', severity: 'warning', canContinue: true,
        description: 'Only the selected top-document DOM text was frozen; page history, styles, shadow/frame interiors and screenshots were not acquired.',
      }];
      if (!win.visualViewport || (win.visualViewport.scale === 1 && win.visualViewport.offsetLeft === 0 && win.visualViewport.offsetTop === 0)) {
        if ([rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)) {
          selectors.push({ type: 'rect', x: rect.x, y: rect.y, width: rect.width, height: rect.height, coordinate: 'viewport-css-px' });
        }
      } else gaps.push({ code: 'selector-missing', severity: 'warning', canContinue: true, description: 'Geometry omitted: visual viewport transform is outside the supported baseline.' });
      if (redactions.length) gaps.push({ code: 'redacted', severity: 'info', canContinue: true, description: redactions.map((item) => item.summary).join(' ') });
      const start = range ? [range.startContainer, range.startOffset, range.endContainer, range.endOffset] : undefined;
      const nativeSelection = doc.getSelection();
      const nativeRange = nativeSelection?.rangeCount === 1 ? nativeSelection.getRangeAt(0) : undefined;
      const followsNative = !!range && nativeRange?.startContainer === range.startContainer && nativeRange.startOffset === range.startOffset &&
        nativeRange.endContainer === range.endContainer && nativeRange.endOffset === range.endOffset;
      let changed = false;
      const observer = new MutationObserver(() => { changed = true; });
      observer.observe(element, { subtree: true, childList: true, characterData: true, attributes: true });
      observers.add(observer);
      const sample: BrowserSample = {
        kind: selection.kind, quote, url: url.href, title: rawTitle, loadedAt, capturedAt,
        selectors, viewport, redactions, gaps,
      };
      return { ok: true, value: {
        sample,
        validate() {
          changed ||= observer.takeRecords().length > 0;
          observer.disconnect();
          observers.delete(observer);
          if (signal?.aborted) return failure('cancelled', 'Capture was cancelled.');
          if (disposed) return failure('context-changed', 'The document session has ended.');
          if (operation !== epoch) return failure('cancelled', 'Capture was superseded.');
          const currentRect = (range ?? element).getBoundingClientRect();
          if (disposed || navigationGeneration !== generation || win.document !== doc || win.location.href !== rawUrl ||
              doc.title !== rawTitle || !element.isConnected || element.getRootNode() !== doc || changed ||
              cssPath(element) !== selector || win.innerWidth !== viewport.width || win.innerHeight !== viewport.height ||
              win.scrollX !== viewport.scrollX || win.scrollY !== viewport.scrollY || win.devicePixelRatio !== viewport.devicePixelRatio ||
              [currentRect.x !== rect.x, currentRect.y !== rect.y, currentRect.width !== rect.width, currentRect.height !== rect.height].some(Boolean) ||
              (followsNative && (doc.getSelection()?.rangeCount !== 1 ||
                doc.getSelection()?.getRangeAt(0).startContainer !== start?.[0] || doc.getSelection()?.getRangeAt(0).startOffset !== start?.[1] ||
                doc.getSelection()?.getRangeAt(0).endContainer !== start?.[2] || doc.getSelection()?.getRangeAt(0).endOffset !== start?.[3])) ||
              (range && (range.toString() !== quote || range.startContainer !== start?.[0] || range.startOffset !== start?.[1] ||
                range.endContainer !== start?.[2] || range.endOffset !== start?.[3]))) {
            return failure('context-changed', 'Document, route, selected content or viewport changed during capture.');
          }
          if (!permitted()) return failure('unavailable', 'Page access was revoked during capture.');
          return undefined;
        },
      } };
    },
  };
}

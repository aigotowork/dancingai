/** @aiPurpose Owns bounded complete current-page candidate discovery and retained Browser observation lifetimes. */
import { canonicalJson, parseContract } from '@dancingai/feedback/history-model';
import type { IsoDateTime, JsonValue, ResourceId, Selector, SourceId } from '@dancingai/feedback/history-model';
import type { SourceOpenRequest, SourceOpenOutcome, SourceResolution, SourceResolveRequest, SourceResult } from '../../src/index.js';
import type { WebDescriptorPolicy } from '../../web-sdk/src/index.js';
import { freezeBrowserValue, presentBrowserHistory, type BrowserHistory } from './history.js';
import { openBrowserRequest, type BrowserRetainedObservation } from './open.js';
import { BROWSER_IDENTITY_POLICY, browserIdentitySelector, readBrowserWebIdentity, type BrowserIdentityRead } from './web-identity.js';

/** @aiPurpose Associates an explicit application-selected resource with one review session. @aiUsage Supply existing IDs; neither a URL nor page SDK JSON creates this association. */
export type BrowserAssociation = { readonly sourceId: SourceId; readonly resourceId: ResourceId; readonly sessionId: string; readonly projectId?: string };

/** @aiPurpose Defines the bounded Browser-owned navigation inputs. @aiUsage Keep permission live and update association explicitly on source/project/session switches. */
export type BrowserNavigationOptions = {
  readonly document: Document;
  readonly isPagePermitted: () => boolean;
  readonly association?: BrowserAssociation;
  readonly history?: BrowserHistory;
  readonly identityPolicy?: WebDescriptorPolicy;
};

/** @aiPurpose Exposes navigation and explicit lifetime release independently of screenshot acquisition. @aiUsage Preserve the returned observation, reorder only a separate UI list and release observations when leaving review. */
export type BrowserNavigation = {
  readonly resolve: (request: SourceResolveRequest) => Promise<SourceResult<SourceResolution>>;
  readonly open: (request: SourceOpenRequest) => Promise<SourceResult<SourceOpenOutcome>>;
  readonly setAssociation: (association: BrowserAssociation | undefined) => void;
  readonly releaseObservation: (id: string) => void;
  readonly cancel: () => void;
  readonly dispose: () => void;
  readonly diagnostics: () => { readonly liveObservations: number; readonly liveLandings: number; readonly listeners: number; readonly highlighted: boolean };
};

const excluded = 'script,style,noscript,input,textarea,select,[contenteditable]:not([contenteditable="false"]),iframe,frame,#icomment-temporary-review';
const failure = (code: 'invalid-input' | 'cancelled' | 'context-changed' | 'unavailable' | 'unsupported', message: string) => ({ ok: false as const, error: { code, message } });
const inactive = () => false;
const released = () => {};
type Landing = { element: Element; range: Range; locators: Selector[]; reasons: SourceResolution['candidateFacts'][number]['reasons'][number][] };

function path(element: Element): string {
  const parts: string[] = [];
  for (let current: Element | null = element; current; current = current.parentElement) {
    let position = 1;
    for (let previous = current.previousElementSibling; previous; previous = previous.previousElementSibling) if (previous.localName === current.localName) position++;
    parts.unshift(`${current.localName}:nth-of-type(${position})`);
  }
  return parts.join(' > ');
}

function discover(doc: Document, request: SourceResolveRequest, identity: BrowserIdentityRead): Landing[] {
  const elements: Element[] = [], texts: Text[] = [];
  const walker = doc.createTreeWalker(doc.body ?? doc.documentElement, 5);
  let node: Node | null, count = 0, bytes = 0;
  while ((node = walker.nextNode())) {
    if (++count > 10000) throw new Error('Document exceeds the 10000-node complete-observation budget.');
    const element = node.nodeType === 1 ? node as Element : node.parentElement;
    if (!element || element.closest(excluded)) continue;
    if (node.nodeType === 1) elements.push(element);
    else { bytes += node.textContent?.length ?? 0; if (bytes > 131072) throw new Error('Document text exceeds the bounded complete-observation budget.'); texts.push(node as Text); }
  }
  const landings: Landing[] = [];
  const add = (element: Element, selector: Selector, range?: Range) => {
    if (!element.isConnected || element.getRootNode() !== doc || element.closest(excluded)) return;
    let item = landings.find(landing => landing.element === element && (!range || landing.range.compareBoundaryPoints(0, range) === 0 && landing.range.compareBoundaryPoints(2, range) === 0));
    if (!item) {
      if (landings.length === 128) throw new Error('More than 128 landing candidates; no incomplete unique result is published.');
      const selected = range ?? doc.createRange(); if (!range) selected.selectNodeContents(element);
      item = { element, range: selected, locators: [{ type: 'dom', css: path(element) }], reasons: [{ selectorType: 'dom', reason: 'Observed distinct top-document landing.' }] };
      if (range) {
        const boundary = (node: Node, offset: number) => ({ path: path(node.parentElement!), child: Array.from(node.parentNode!.childNodes).indexOf(node as ChildNode), offset });
        item.locators.push({ type: 'custom', provider: 'icomment.browser.text-range', value: { start: boundary(range.startContainer, range.startOffset), end: boundary(range.endContainer, range.endOffset) } });
        item.reasons.push({ selectorType: 'custom', reason: 'Distinct retained DOM text boundaries; no global text-position corpus is asserted.' });
      }
      landings.push(item);
    }
    if (!item.locators.some(existing => canonicalJson(existing as unknown as JsonValue) === canonicalJson(selector as unknown as JsonValue))) {
      item.locators.push(selector); item.reasons.push({ selectorType: selector.type, reason: 'Complementary selector supports this same landing.' });
    }
  };
  const selectors = request.target.kind === 'text' ? [...request.target.selectors].sort((a, b) => Number(b.type === 'text-quote') - Number(a.type === 'text-quote')) : request.target.selectors;
  const support = (element: Element, selector: Selector) => {
    if (request.target.kind !== 'text') { add(element, selector); return; }
    for (const landing of landings.filter(item => element === item.element || element.contains(item.element))) add(landing.element, selector, landing.range);
  };
  for (const selector of selectors) {
    if (selector.type === 'dom') {
      for (const element of elements) {
        const matches = selector.css ? element.matches(selector.css) : selector.testId ? element.getAttribute('data-testid') === selector.testId : selector.role ? element.getAttribute('role') === selector.role : false;
        if (matches && (!selector.textQuote || element.textContent === selector.textQuote)) support(element, selector);
      }
    } else if (selector.type === 'text-quote' && selector.exact) {
      if (request.target.kind === 'element') {
        for (const element of elements) if (element.textContent === selector.exact && !Array.from(element.children).some(child => child.textContent === selector.exact) && !element.querySelector(excluded)) add(element, selector);
      } else {
        const corpus = texts.map(text => text.data).join('');
        let offset = corpus.indexOf(selector.exact);
        while (offset !== -1) {
          if ((!selector.prefix || corpus.slice(0, offset).endsWith(selector.prefix)) && (!selector.suffix || corpus.slice(offset + selector.exact.length).startsWith(selector.suffix))) {
            const locate = (position: number, end: boolean): [Text, number] => {
              for (const text of texts) { if (position < text.length || end && position === text.length) return [text, position]; position -= text.length; }
              throw new Error('Text boundary exceeds the bounded ordinary DOM representation.');
            };
            const [start, startOffset] = locate(offset, false), [end, endOffset] = locate(offset + selector.exact.length, true);
            const range = doc.createRange(); range.setStart(start, startOffset); range.setEnd(end, endOffset);
            // Excluded content between nodes must not enter a selected live range.
            if (range.toString() === selector.exact) {
              const container = range.commonAncestorContainer;
              add(container.nodeType === 1 ? container as Element : container.parentElement!, selector, range);
            }
          }
          offset = corpus.indexOf(selector.exact, offset + selector.exact.length);
        }
      }
    } else if (selector.type === 'custom' && selector.provider === 'icomment.web-identity' && identity.result.status === 'available') {
      if (identity.result.completeness !== 'complete') throw new Error('SDK descriptors are incomplete; reobserve with a sufficient explicit budget.');
      const hint = selector.value as { stableId?: string; component?: string };
      for (const entry of identity.entries) if (entry.identity.stableId === hint.stableId && (!hint.component || entry.identity.component === hint.component)) support(entry.element, browserIdentitySelector(identity, entry.element)!);
    }
  }
  for (const landing of landings) {
    const sdk = browserIdentitySelector(identity, landing.element);
    if (sdk) add(landing.element, sdk, landing.range);
  }
  return landings;
}

/** @aiPurpose Creates one explicitly associated observation owner with no project acquisition or business writes. @aiUsage Dispose with the containing Browser session; cancel and association changes expire all prior selections. */
export function createBrowserNavigation(options: BrowserNavigationOptions): BrowserNavigation {
  const doc = options.document, win = doc.defaultView, documentKey = crypto.randomUUID();
  let association = options.association ? structuredClone(options.association) : undefined;
  let generation = 0, attempt = 0, disposed = false, highlighted = false, clearHighlight = () => {}, releaseHistory = () => {};
  const records = new Map<string, BrowserRetainedObservation>();
  const live = new Map<string, Map<string, Landing>>();
  const navigation = (win as unknown as { navigation?: EventTarget } | null)?.navigation;
  const current = () => {
    try { return !disposed && !!win && win === win.top && win.document === doc && /^https?:$/.test(win.location.protocol) && options.isPagePermitted(); } catch { return false; }
  };
  const associated = (target: SourceResolveRequest['target'], revision: SourceResolveRequest['originalRevision']) => !!association?.sessionId.trim() && association.sourceId === revision.sourceId && association.resourceId === target.resourceId && revision.resourceId === target.resourceId;
  const invalidate = () => { generation++; attempt++; for (const record of records.values()) record.release(); clearHighlight(); };
  const onNavigate = () => invalidate();
  const dispose = () => {
    if (disposed) return;
    disposed = true; invalidate(); releaseHistory();
    win?.removeEventListener('pagehide', dispose); win?.removeEventListener('popstate', onNavigate); win?.removeEventListener('hashchange', onNavigate);
    navigation?.removeEventListener('currententrychange', onNavigate);
  };
  win?.addEventListener('pagehide', dispose); win?.addEventListener('popstate', onNavigate); win?.addEventListener('hashchange', onNavigate);
  navigation?.addEventListener('currententrychange', onNavigate);
  return {
    dispose, cancel: invalidate,
    setAssociation(next) { invalidate(); association = next ? structuredClone(next) : undefined; },
    releaseObservation(id) { records.get(id)?.release(); },
    diagnostics: () => ({ liveObservations: live.size, liveLandings: [...live.values()].reduce((sum, nodes) => sum + nodes.size, 0), listeners: disposed || !win ? 0 : 3 + Number(!!navigation), highlighted }),
    open: async request => openBrowserRequest(request, {
      get: id => records.get(id), associated, sourceId: () => association?.sourceId, current, history: options.history,
      presentHistory: () => {
        if (disposed || !win || win.document !== doc || !options.history) return { status: 'unavailable', representation: 'historical', targetLocated: false, description: 'The historical presentation session has ended.' };
        releaseHistory(); const view = presentBrowserHistory(doc, options.history); releaseHistory = view.dispose; return view.outcome;
      },
    }),
    async resolve(request) {
      const ownAttempt = ++attempt;
      try {
        if (request.signal?.aborted) return failure('cancelled', 'Resolution was cancelled.');
        if (!current()) return failure('unavailable', 'A permitted ordinary top-document Browser session is required.');
        if (!parseContract('target', request.target).ok || !parseContract('revision', request.originalRevision).ok || request.target.revisionId !== request.originalRevision.revisionId || !associated(request.target, request.originalRevision)) return failure('invalid-input', 'Explicit source/resource/session and original target/revision must match.');
        if (request.representation.kind !== 'current' || !['element', 'text'].includes(request.target.kind)) return failure('unsupported', 'Only bounded current DOM text/element observations are resolved; historical presentation is separate.');
        const target = structuredClone(request.target), originalRevision = structuredClone(request.originalRevision);
        const ownGeneration = generation, ownAssociation = canonicalJson(association as unknown as JsonValue), url = win!.location.href, root = doc.documentElement;
        const sdk = readBrowserWebIdentity(doc, { policy: options.identityPolicy ?? BROWSER_IDENTITY_POLICY, isCurrent: current });
        const found = discover(doc, request, sdk), observationId = crypto.randomUUID();
        const nodes = new Map(found.map((landing, index) => [`landing-${index + 1}`, landing]));
        const capturedAt = new Date().toISOString() as IsoDateTime;
        const permittedUrl = new URL(url); permittedUrl.username = ''; permittedUrl.password = ''; permittedUrl.search = ''; permittedUrl.hash = '';
        const observation = freezeBrowserValue<SourceResolution>({
          observationId, targetId: target.targetId, status: found.length > 1 ? 'ambiguous' : found.length === 1 ? 'candidate' : 'not-found', observedAt: capturedAt,
          revisionFacts: [{ revisionKey: 'current-page', capturedAt, availability: 'partial', gaps: [{ code: 'full-revision-unavailable', severity: 'warning', canContinue: true, description: 'Bounded ordinary DOM observation only; no persisted or full-page revision was acquired.' }], identity: { kind: 'web', url: permittedUrl.href, loadedAt: new Date(win!.performance.timeOrigin).toISOString() as IsoDateTime, ...(sdk.result.status === 'available' ? { buildId: sdk.result.root.buildId } : {}) } }],
          candidateFacts: [...nodes].map(([candidateKey, landing], index) => ({ candidateKey, revisionKey: 'current-page', label: `${index + 1}. ${landing.element.localName}: ${landing.range.toString().slice(0, 100) || 'element'}`, locators: landing.locators, reasons: landing.reasons })),
          validity: { provider: 'icomment.browser', version: '1', context: { ...association!, documentKey, frame: 'top', navigationGeneration: ownGeneration, sdk: sdk.result.status === 'available' ? { registrationKey: sdk.result.root.registrationKey, generation: sdk.result.root.generation, publicationRevision: sdk.result.root.publicationRevision } : { unavailable: sdk.result.reason } } },
        });
        let expired = false;
        const release = () => {
          if (expired) return;
          expired = true; observer.disconnect(); request.signal?.removeEventListener('abort', release); nodes.clear(); live.delete(observationId); clearHighlight();
          records.set(observationId, { observation, target, originalRevision, isCurrent: inactive, land: inactive, release: released });
        };
        const observer = new MutationObserver(changes => { if (changes.some(change => !(change.target instanceof Element && change.target.closest('#icomment-temporary-review')))) release(); });
        observer.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
        const valid = () => {
          if (observer.takeRecords().some(change => !(change.target instanceof Element && change.target.closest('#icomment-temporary-review')))) release();
          if (expired || !current() || request.signal?.aborted || generation !== ownGeneration || doc.documentElement !== root || win!.location.href !== url || canonicalJson(association as unknown as JsonValue) !== ownAssociation || sdk.result.status === 'available' && !sdk.isCurrent() || [...nodes.values()].some(landing => !landing.element.isConnected || landing.element.ownerDocument !== doc || landing.element.getRootNode() !== doc)) { release(); return false; }
          return true;
        };
        const record: BrowserRetainedObservation = {
          observation, target: freezeBrowserValue(target), originalRevision: freezeBrowserValue(originalRevision), isCurrent: valid, release,
          land(key) {
            const landing = nodes.get(key); if (!landing || !valid()) return false;
            clearHighlight(); landing.element.scrollIntoView({ block: 'center', inline: 'nearest' });
            (landing.element as HTMLElement).focus?.({ preventScroll: true });
            if (!valid()) return false;
            const api = win as unknown as { Highlight?: new (...ranges: Range[]) => unknown; CSS?: { highlights?: { set(key: string, value: unknown): void; delete(key: string): void } } };
            if (api.Highlight && api.CSS?.highlights) {
              const name = `icomment-${documentKey}`, sheet = new CSSStyleSheet();
              sheet.replaceSync(`::highlight(${name}) { background-color: #f9d65c; color: #17202a; }`);
              doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet]; api.CSS.highlights.set(name, new api.Highlight(landing.range)); highlighted = true;
              clearHighlight = () => { api.CSS!.highlights!.delete(name); doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter(item => item !== sheet); highlighted = false; clearHighlight = () => {}; };
            } else {
              const selection = doc.getSelection(), previous = selection ? Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index).cloneRange()) : [];
              selection?.removeAllRanges(); selection?.addRange(landing.range); highlighted = true;
              clearHighlight = () => { if (selection?.rangeCount === 1 && selection.getRangeAt(0) === landing.range) { selection.removeAllRanges(); for (const range of previous) if (range.startContainer.isConnected) selection.addRange(range); } highlighted = false; clearHighlight = () => {}; };
            }
            return true;
          },
        };
        records.set(observationId, record); live.set(observationId, nodes); request.signal?.addEventListener('abort', release, { once: true });
        while (records.size > 32) { const oldest = records.keys().next().value!; records.get(oldest)!.release(); records.delete(oldest); }
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        if (ownAttempt !== attempt || request.signal?.aborted) { release(); return failure('cancelled', 'Resolution was cancelled or superseded by a newer attempt.'); }
        if (!valid()) return failure('context-changed', 'The observed Browser context changed before publication.');
        return { ok: true, value: observation };
      } catch (error) { return failure('invalid-input', error instanceof Error ? error.message : 'The bounded current observation could not be resolved safely.'); }
    },
  };
}

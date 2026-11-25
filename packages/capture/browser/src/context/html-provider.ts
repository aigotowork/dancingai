import {captureStructure, CONTEXT_MAX_NODES, type ContextCapture, type ContextVisual, type InspectionProvider, type InspectionStructure} from '@dancingai/inspection-contracts/context';
import {readElementContext, readInspectionPage} from './index.js';
import {observeHtmlStructure} from './html-structure.js';

export interface HtmlInspectionProviderOptions {
  readonly document: Document;
  /** An admitted Document lifetime identity supplied by the host, never a URL. */
  readonly scopeId: string;
  readonly isPagePermitted: () => boolean;
  readonly isToolUiTarget?: (element: Element) => boolean;
  readonly maxNodes?: number;
  readonly captureVisual?: (input: {element: Element; parent?: Element; signal?: AbortSignal}) => Promise<{visual: readonly ContextVisual[]; gaps: readonly string[]}>;
}
export interface HtmlInspectionProvider extends InspectionProvider {
  /** Whether an enumerated element is selectable; registration still checks scope lifetime. */
  canRegisterElement?(element: Element): boolean;
  registerElement(element: Element): string;
  resolveElement(nodeId: string): Element | undefined;
  dispose(): void;
}
// Reusable panel/Composer markers can belong to the inspected subject. Only
// actual observer roots establish tool ownership; hosts may add their own roots.
const tools = '[data-dancingai-component-overview],[data-dancingai-extension-overlay],[data-dancingai-issue-markers],[data-dancingai-review-control-host],[data-dai-react-page-control-host],[data-dancingai-page-tools],[data-dancingai-overlay-root],[data-dancingai-screenshot-sandbox]';
const omitted = 'script,style,noscript,template,head';

/** A bounded HTML observation adapter; no listener, persistence or Runtime identity. */
export function createHtmlInspectionProvider(options: HtmlInspectionProviderOptions): HtmlInspectionProvider {
  const doc = options.document, win = doc.defaultView;
  const originalUrl = win?.location.href;
  readInspectionPage(doc);
  if (!options.scopeId.trim() || options.scopeId.length > 400) throw new Error('HTML inspection requires an admitted scopeId.');
  const maxNodes = Math.min(2000, Math.max(1, Math.floor(options.maxNodes ?? 1000)));
  if (!Number.isFinite(maxNodes)) throw new Error('Invalid HTML node budget.');
  let disposed = false, serial = 0;
  let ids = new WeakMap<Element, string>();
  const elements = new Map<string, WeakRef<Element>>();
  function isCurrent() {
    return !disposed && !!win && win.document === doc && win.location.href === originalUrl && options.isPagePermitted();
  }
  function assertCurrent(signal?: AbortSignal) {
    if (signal?.aborted) throw new DOMException('HTML inspection aborted.', 'AbortError');
    if (!isCurrent()) throw new Error('HTML inspection scope is no longer current.');
  }
  function isTool(element: Element) {
    for (let current: Element | null = element; current; current = current.parentElement) {
      if (current.matches(tools) || options.isToolUiTarget?.(current)) return true;
    }
    return false;
  }
  function admitted(element: Element) {
    return element.ownerDocument === doc && element.isConnected && element.getRootNode() === doc &&
      !element.closest(omitted) && !isTool(element);
  }
  function registerElement(element: Element) {
    assertCurrent();
    if (!admitted(element)) throw new Error('Select a connected, non-tool element in the admitted Document.');
    let id = ids.get(element);
    if (!id) { id = `${options.scopeId}:html:${++serial}`; ids.set(element, id); elements.set(id, new WeakRef(element)); }
    return id;
  }
  function resolveElement(nodeId: string) {
    if (!isCurrent()) return undefined;
    const element = elements.get(nodeId)?.deref();
    if (!element || !admitted(element)) { elements.delete(nodeId); return undefined; }
    return element;
  }
  function observe(input: {rootId?: string; depth?: number; technical?: boolean; selectedId?: string}, capturedAt: string, captureLabels = false): InspectionStructure {
    assertCurrent();
    const selected = input.selectedId !== undefined ? resolveElement(input.selectedId) : undefined;
    if (input.selectedId !== undefined && !selected) throw new Error('Selected HTML target is unavailable in this scope.');
    let root = input.rootId ? resolveElement(input.rootId) : doc.body ?? doc.documentElement;
    if (!root || !admitted(root)) throw new Error('HTML structure root is unavailable in this scope.');
    if (selected && !root.contains(selected)) {
      if (input.rootId) throw new Error('Selected HTML target is outside the requested root.');
      root = doc.documentElement;
    }
    const depth = input.depth ?? 1;
    if (!Number.isInteger(depth) || depth < 1) throw new Error('Depth must be a positive integer.');
    const result = observeHtmlStructure({root, ...(selected ? {selected} : {}), depth, technical: input.technical ?? false, maxNodes, capturedAt,
      isExcluded: element => isTool(element) || !!element.closest(omitted), register: registerElement,
      ...(captureLabels ? {labelBoundary: (inventory: InspectionStructure) => {
        const retained = captureStructure(inventory, input.selectedId);
        return new Set(retained.nodes.filter(node => node.semantic !== false || node.id === retained.selectedId).map(node => node.id));
      }} : {})});
    assertCurrent();
    return result;
  }
  return {
    kind: 'html', scopeId: options.scopeId, isCurrent, canRegisterElement: admitted, registerElement, resolveElement,
    async readStructure(input) {
      const result = observe(input, new Date().toISOString());
      await Promise.resolve(); assertCurrent();
      if (input.selectedId !== undefined && !resolveElement(input.selectedId)) throw new Error('Selected HTML target changed during observation.');
      return result;
    },
    async capture(nodeId, signal): Promise<ContextCapture> {
      assertCurrent(signal);
      const element = resolveElement(nodeId);
      if (!element) throw new Error('HTML capture target is unavailable in this scope.');
      // Both samples are synchronous in one task; no await permits a different live turn between them.
      let snapshot = readElementContext(element, {document: doc, isPagePermitted: isCurrent, isToolUiTarget: isTool});
      const structure = captureStructure(observe({depth: CONTEXT_MAX_NODES, technical: true, selectedId: nodeId}, snapshot.capturedAt, true), nodeId);
      await Promise.resolve(); assertCurrent(signal);
      if (resolveElement(nodeId) !== element) throw new Error('HTML capture target changed during observation.');
      let visual: readonly ContextVisual[] = [];
      if (options.captureVisual) {
        try {
          const parent = element.parentElement;
          const result = await options.captureVisual({element, ...(parent && admitted(parent) ? {parent} : {}), ...(signal ? {signal} : {})});
          assertCurrent(signal);
          visual = result.visual; snapshot = {...snapshot, gaps: [...snapshot.gaps, ...result.gaps]};
        } catch (error) {
          assertCurrent(signal);
          snapshot = {...snapshot, gaps: [...snapshot.gaps, `Visual capture unavailable: ${error instanceof Error ? error.message : 'capture failed'}`]};
        }
      } else snapshot = {...snapshot, gaps: [...snapshot.gaps, 'Selected, parent and page images unavailable: no screenshot host supplied.']};
      assertCurrent(signal);
      if (resolveElement(nodeId) !== element) throw new Error('HTML capture target changed during visual observation.');
      return {snapshot, structure, ...(visual.length ? {visual} : {})};
    },
    dispose() { disposed = true; elements.clear(); ids = new WeakMap(); },
  };
}

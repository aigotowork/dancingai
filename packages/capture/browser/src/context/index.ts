import {feedbackPageAnchorSchema} from '@dancingai/inspection-contracts/context';
import type {ElementContext, ElementSummary} from '@dancingai/inspection-contracts/context';
import {projectAccessibility} from './accessibility.js';
export type {ElementContext, ElementSummary, ElementAccessibility, ComponentContext, ContextJson, ContextSnapshot} from '@dancingai/inspection-contracts/context';

export interface ElementContextOptions { readonly document: Document; readonly isPagePermitted: () => boolean; readonly isToolUiTarget?: (element: Element) => boolean; readonly omitFeedbackAnchor?: boolean }

const excluded = 'script,style,noscript,template,input,textarea,select,[contenteditable]:not([contenteditable="false"])';
const limit = 4000;
const compact = (text: string, size = 256) => text.replace(/\s+/g, ' ').trim().slice(0, size);
const quote = (value: string) => '"' + value.replace(/["\\\n\r\f\0]/g, char => `\\${char.codePointAt(0)!.toString(16)} `) + '"';

function isExcludedTool(element: Element, options: ElementContextOptions): boolean {
  for (let current: Element | null = element; current; current = current.parentElement) {
    if (options.isToolUiTarget?.(current)) return true;
  }
  return false;
}

function readText(element: Element, gaps: Set<string>, options: ElementContextOptions): string {
  if (element.closest(excluded) || isExcludedTool(element, options)) return '';
  const walker = element.ownerDocument.createTreeWalker(element, 1 | 4, {
    acceptNode(node) {
      if (node.nodeType === 1 && ((node as Element).matches(excluded) || isExcludedTool(node as Element, options))) return 2;
      return 1;
    },
  });
  let text = '', count = 0, node: Node | null;
  while ((node = walker.nextNode())) {
    if (++count > 1000) { gaps.add('DOM traversal truncated at 1000 nodes.'); break; }
    if (node.nodeType === 3) text += (node.nodeValue ?? '').slice(0, limit - text.length);
    if (text.length >= limit) { gaps.add('Text truncated at 4000 characters.'); break; }
  }
  return compact(text, limit);
}

/** Actual document identity is distinct from the HTTP(S) address hosting blank/srcdoc/blob content. */
export function readInspectionPage(document: Document) {
  const view = document.defaultView;
  if (!view || view.document !== document) throw Error('The original Document is no longer current.');
  const actual = view.location.href;
  let url = new URL(actual);
  if (!['http:', 'https:'].includes(url.protocol)) {
    if (view.parent === view || !/^(about:blank|about:srcdoc|blob:)/.test(actual)) throw Error('Only HTTP(S) and embedded blank/srcdoc/blob Documents are supported.');
    url = new URL(document.baseURI);
    if (!['http:', 'https:'].includes(url.protocol) && actual.startsWith('blob:')) url = new URL(actual.slice(5));
    if (!['http:', 'https:'].includes(url.protocol)) throw Error('The embedded Document has no HTTP(S) hosting address.');
  }
  url.username = ''; url.password = ''; url.search = ''; url.hash = '';
  return {url: url.href, title: compact(document.title, 512), ...(actual !== view.location.origin + view.location.pathname && !/^https?:/.test(actual) ? {documentUrl: actual.slice(0, 4096)} : {})};
}

export function readElementFeedbackAnchor(element: Element, document: Document) {
  const window = document.defaultView, domId = element.getAttribute('id');
  if (!window || window.document !== document || window.top !== window || !domId || !element.isConnected || element.getRootNode() !== document) return;
  const parsed = feedbackPageAnchorSchema.safeParse({pageUrl: window.location.href, domId});
  if (!parsed.success || document.querySelectorAll(`[id=${quote(domId)}]`).length !== 1) return;
  return parsed.data;
}

/** Call synchronously in a host-authorized Document; returned data has no live DOM handles. */
export function readElementContext(element: Element, options: ElementContextOptions): ElementContext {
  const doc = options.document, win = doc.defaultView;
  if (!options.isPagePermitted()) throw new Error('Page access is not permitted.');
  if (!win || win.document !== doc) throw new Error('Only the current admitted Document is supported.');
  const page = readInspectionPage(doc);
  if (element.ownerDocument !== doc || !element.isConnected || element.getRootNode() !== doc) throw new Error('Select a connected element in the original document; other documents and shadow interiors need their own admitted scope.');
  if (isExcludedTool(element, options)) throw new Error('Tool UI cannot be captured as page context.');
  const gaps = new Set<string>([
    'DOM-derived semantics are partial, not the browser accessibility tree or a source-code mapping.',
    'Text omits form/editor values and executable content; it does not prove rendered visibility.',
    'Locators and viewport coordinates describe this observation, not identity across navigation. Recheck matches before reuse.',
    'Frame and shadow interiors are not traversed.',
  ]);
  const url = new URL(win.location.href);
  if (url.username || url.password || url.search || url.hash) gaps.add('URL credentials, query and fragment omitted.');
  url.username = ''; url.password = ''; url.search = ''; url.hash = '';
  const locators: {kind: 'css'; value: string; matches: number}[] = [];
  for (const attribute of ['data-testid', 'id']) {
    const value = element.getAttribute(attribute);
    if (value && value.length <= 256) {
      const css = `[${attribute}=${quote(value)}]`;
      locators.push({kind: 'css', value: css, matches: doc.querySelectorAll(css).length});
    }
  }
  if (!locators.some(locator => locator.matches === 1)) {
    const parts: string[] = [];
    let node: Element | null = element;
    while (node && parts.length < 32) {
      let index = 1;
      for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) if (sibling.localName === node.localName) index++;
      // Attribute-based tag matching avoids unsafe selector interpolation, including unusual XML names.
      const tag = win.CSS?.escape ? win.CSS.escape(node.localName) : node.localName.replace(/[^a-zA-Z0-9_-]/g, char => `\\${char.codePointAt(0)!.toString(16)} `);
      parts.unshift(`${tag}:nth-of-type(${index})`); node = node.parentElement;
    }
    if (node) gaps.add('CSS ancestor path omitted beyond 32 levels.');
    else { const value = parts.join(' > '); locators.push({kind: 'css', value, matches: doc.querySelectorAll(value).length}); }
  }
  const feedbackAnchor = options.omitFeedbackAnchor ? undefined : readElementFeedbackAnchor(element, doc);
  const semantics = projectAccessibility(element, gaps, target => options.isToolUiTarget?.(target) ?? false);
  const summary = semantics.summary(element), accessibility = semantics.accessibility(element), text = readText(element, gaps, options);
  const children: ElementSummary[] = [];
  let visitedChildren = 0;
  for (let child = element.firstElementChild; child; child = child.nextElementSibling) {
    if (++visitedChildren > 100 || children.length === 20) { gaps.add('Direct children truncated at 20; this is not a complete page tree.'); break; }
    if (!child.matches('script,style,noscript,template') && !isExcludedTool(child, options)) {
      const content = semantics.content(child);
      children.push({...semantics.summary(child), ...(content ? {text: content} : {})});
    }
  }
  const box = element.getBoundingClientRect();
  const rect = {x: box.x, y: box.y, width: box.width, height: box.height};
  const geometrySupported = Object.values(rect).every(Number.isFinite) && (!win.visualViewport || (win.visualViewport.scale === 1 && win.visualViewport.offsetLeft === 0 && win.visualViewport.offsetTop === 0));
  if (!geometrySupported) gaps.add('Geometry omitted: unsupported viewport transform or invalid bounds.');
  if (!options.isPagePermitted() || win.document !== doc || element.ownerDocument !== doc || !element.isConnected || element.getRootNode() !== doc || isExcludedTool(element, options)) throw new Error('Page access or selection changed during observation.');
  return {kind: 'element', basis: 'dom-derived', page, ...(feedbackAnchor ? {feedbackAnchor} : {}), capturedAt: new Date().toISOString(), element: {...summary, text}, ...(accessibility ? {accessibility} : {}), children, ...(geometrySupported ? {rect} : {}), viewport: {width: win.innerWidth, height: win.innerHeight, scrollX: win.scrollX, scrollY: win.scrollY}, locators, gaps: [...gaps]};
}


export {createHtmlInspectionProvider} from './html-provider.js';
export type {HtmlInspectionProvider, HtmlInspectionProviderOptions} from './html-provider.js';

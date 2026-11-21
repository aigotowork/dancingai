import type {BrowserCssOptions} from './contracts.js';

const toolRoots = '[data-hui-styles],[data-dancingai-component-overview],[data-dancingai-extension-overlay],[data-dancingai-issue-markers],[data-dancingai-review-control-host],[data-dai-react-page-control-host],[data-dancingai-page-tools],[data-dancingai-overlay-root],[data-dancingai-screenshot-sandbox]';

export function isCssTool(element: Element, options: BrowserCssOptions): boolean {
  let node: Element | null = element;
  for (let depth = 0; node && depth < 128; depth++) {
    if (node.matches(toolRoots) || options.isToolUiTarget?.(node)) return true;
    const root = node.getRootNode();
    node = node.parentElement ?? (root.nodeType === 11 && 'host' in root ? (root as ShadowRoot).host : null);
  }
  // An unproved ancestry must not admit a possible tool interior.
  return node !== null;
}

export function assertCssScope(options: BrowserCssOptions, element?: Element) {
  const doc = options.document, win = doc.defaultView;
  if (!win || win.document !== doc || !options.isPagePermitted()) throw new Error('CSS Document access is no longer current.');
  if (element && (element.ownerDocument !== doc || !element.isConnected || isCssTool(element, options))) throw new Error('CSS requires a connected, non-tool Element in the admitted Document.');
  return win;
}

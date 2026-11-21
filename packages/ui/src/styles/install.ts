import { uiStyles } from './generated.js';
export { uiStyles, studioTokens } from './generated.js';

export interface StyleLease { /** Idempotent; final lease releases only the element created here. */ release(): void; }
const leases = new WeakMap<Document | ShadowRoot, { element: HTMLStyleElement; count: number; nonce?: string }>();

/** Explicit installation; import has no DOM side effect. Styles stay scoped to Surface.
 * Supply the actual closed ShadowRoot handle, never rediscover it from a host.
 * Unmount React/portals before releasing. First nonce applies to all leases on that root.
 */
export function installStyles(root: Document | ShadowRoot, options: { nonce?: string } = {}): StyleLease {
  let entry = leases.get(root);
  if (entry && entry.nonce !== options.nonce) throw new Error('UI styles already installed with a different nonce');
  if (!entry) {
    const document = root.nodeType === 9 ? root as Document : (root as ShadowRoot).ownerDocument;
    const element = document.createElement('style');
    element.dataset.huiStyles = '';
    if (options.nonce) element.nonce = options.nonce;
    element.textContent = uiStyles;
    const parent = root.nodeType === 9 ? document.head : root;
    parent.appendChild(element);
    entry = { element, count: 0, nonce: options.nonce };
    leases.set(root, entry);
  }
  const owned = entry;
  owned.count++;
  let released = false;
  return { release() {
    if (released) return;
    released = true;
    if (--owned.count === 0) { owned.element.remove(); leases.delete(root); }
  } };
}

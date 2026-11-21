export interface PanelShortcutOptions {
  /** Current presentation availability only; the host still admits the requested action. */
  isActive(): boolean;
  onTrigger(): void;
}
export interface PanelShortcut {refresh(): void; dispose(): void}

const activeAttribute = 'data-hui-panel-shortcut-active';
const orderAttribute = 'data-hui-panel-shortcut-order';
const editable = 'input,textarea,select,[role="textbox"],[role="combobox"],[contenteditable]:not([contenteditable="false"])';

/** One Alt+Shift+C binding per exposed host; reflect only presentation recency across closed roots/worlds. */
export function bindPanelShortcut(surface: HTMLElement, options: PanelShortcutOptions): PanelShortcut {
  const document = surface.ownerDocument, view = document.defaultView;
  if (!view) throw new TypeError('Panel shortcut requires a live Document');
  const root = surface.getRootNode() as Document | ShadowRoot;
  let exposed = surface;
  while (exposed.getRootNode() instanceof view.ShadowRoot) exposed = (exposed.getRootNode() as ShadowRoot).host as HTMLElement;
  if (exposed.hasAttribute(activeAttribute)) throw new TypeError('Only one panel shortcut may bind an exposed host');
  const borrowedOrder = exposed.getAttribute(orderAttribute);
  let disposed = false, listening = false;
  function visible(node: HTMLElement) {
    if (!node.isConnected || node.closest('[hidden],[inert]') || !node.getClientRects().length) return false;
    const style = view!.getComputedStyle(node);
    return style.display !== 'none' && style.visibility !== 'hidden' && style.visibility !== 'collapse';
  }
  function active() {return !disposed && options.isActive() && visible(surface) && visible(exposed);}
  function refresh() {
    if (disposed) return;
    const enabled = active();
    exposed.setAttribute(activeAttribute, String(enabled));
    if (enabled) exposed.setAttribute(orderAttribute, String(view!.performance.timeOrigin + view!.performance.now()));
    if (enabled && !listening) {view!.addEventListener('keydown', keys, true); listening = true;}
    else if (!enabled && listening) {view!.removeEventListener('keydown', keys, true); listening = false;}
  }
  function keys(event: KeyboardEvent) {
    if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229 || !event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || event.code !== 'KeyC') return;
    if (!active()) {refresh(); return;}
    if (event.composedPath().some(node => node instanceof view!.Element && node.matches(editable))) return;
    let focused = root.activeElement;
    while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
    if (focused?.matches(editable)) return;
    const candidates = Array.from(document.querySelectorAll<HTMLElement>(`[${activeAttribute}="true"]`)).filter(visible);
    let foremost: HTMLElement | undefined;
    for (const candidate of candidates) {
      if (!foremost || Number(candidate.getAttribute(orderAttribute) ?? 0) >= Number(foremost.getAttribute(orderAttribute) ?? 0)) foremost = candidate;
    }
    if (foremost !== exposed) return;
    event.preventDefault(); event.stopImmediatePropagation(); options.onTrigger();
  }
  surface.addEventListener('pointerdown', refresh, true);
  surface.addEventListener('focusin', refresh, true);
  refresh();
  return {refresh, dispose() {
    if (disposed) return;
    disposed = true;
    surface.removeEventListener('pointerdown', refresh, true);
    surface.removeEventListener('focusin', refresh, true);
    view!.removeEventListener('keydown', keys, true);
    exposed.removeAttribute(activeAttribute);
    if (borrowedOrder === null) exposed.removeAttribute(orderAttribute); else exposed.setAttribute(orderAttribute, borrowedOrder);
  }};
}

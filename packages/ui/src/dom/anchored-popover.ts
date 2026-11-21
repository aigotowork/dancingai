import {watchAnchoredPosition, type AnchoredPopoverPlacement} from './anchored-position.js';
export type {AnchoredPopoverPlacement} from './anchored-position.js';

export interface AnchoredPopoverOptions {
  placement?: AnchoredPopoverPlacement;
  offset?: number;
  onOpenChange?: (open: boolean) => void;
}
export interface AnchoredPopover {open(): void; close(): void; refresh(): void; dispose(): void}
let nextPopoverId = 0;

/** Bind borrowed controls to a native top-layer popover; content and actions stay with the host. */
export function bindAnchoredPopover(trigger: HTMLElement, panel: HTMLElement, options: AnchoredPopoverOptions = {}): AnchoredPopover {
  const document = trigger.ownerDocument, view = document.defaultView;
  if (!view || panel.ownerDocument !== document || trigger.getRootNode() !== panel.getRootNode()) throw new TypeError('Popover trigger and panel require one Document and root');
  if (typeof panel.showPopover !== 'function') throw new TypeError('Native Popover API is required');
  if (options.offset !== undefined && (!Number.isFinite(options.offset) || options.offset < 0)) throw new TypeError('Popover offset must be finite and nonnegative');
  const root = trigger.getRootNode() as Document | ShadowRoot;
  const borrowed = [[trigger, 'aria-expanded'], [trigger, 'aria-controls'], [trigger, 'aria-haspopup'], [panel, 'id'], [panel, 'popover'], [panel, 'role'], [panel, 'tabindex'], [panel, 'hidden']] as const;
  const attributes = borrowed.map(([node, name]) => [node, name, node.getAttribute(name)] as const);
  const hadClass = panel.classList.contains('hui-popover');
  if (!panel.id) {do {panel.id = `hui-popover-${++nextPopoverId}`;} while (root.querySelectorAll(`#${panel.id}`).length > 1);}
  panel.classList.add('hui-popover'); panel.setAttribute('popover', 'auto'); panel.hidden = false;
  if (!panel.hasAttribute('role')) panel.setAttribute('role', 'dialog');
  if (!panel.hasAttribute('tabindex')) panel.tabIndex = -1;
  trigger.setAttribute('aria-controls', panel.id); trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-haspopup', panel.getAttribute('role') === 'menu' ? 'menu' : 'dialog');
  let disposed = false, shown = false, positioning: ReturnType<typeof watchAnchoredPosition> | undefined;
  const blocked = () => trigger.matches(':disabled,[aria-disabled="true"],[aria-busy="true"]');
  const focusable = () => Array.from(panel.querySelectorAll<HTMLElement>('button,a[href],input,select,textarea,[tabindex],[role="menuitem"]')).filter(node => !node.matches(':disabled,[aria-disabled="true"]') && (!node.matches('[tabindex="-1"]') || node.getAttribute('role') === 'menuitem') && node.getClientRects().length > 0);
  function state(open: boolean) {
    if (shown === open) return;
    shown = open; trigger.setAttribute('aria-expanded', String(open));
    if (open) {
      positioning = watchAnchoredPosition(trigger, panel, options, () => close(false));
      positioning.refresh();
      if (!shown) return;
    }
    else {positioning?.dispose(); positioning = undefined;}
    options.onOpenChange?.(open);
  }
  function open(last = false) {
    if (disposed || shown || blocked() || !trigger.isConnected || !panel.isConnected) return;
    if (trigger.getRootNode() !== panel.getRootNode()) return;
    panel.showPopover(); state(true);
    if (!shown) return;
    const targets = focusable();
    (last ? targets.at(-1) ?? panel : panel.querySelector<HTMLElement>('[autofocus]') ?? targets[0] ?? panel).focus({preventScroll: true});
  }
  function close(returnFocus = true) {
    if (!shown) return;
    const active = root.activeElement, restore = returnFocus && !!active && panel.contains(active);
    if (panel.matches(':popover-open')) panel.hidePopover();
    state(false);
    if (restore && trigger.isConnected) trigger.focus({preventScroll: true});
  }
  const click = (event: MouseEvent) => {event.preventDefault(); if (!blocked()) {if (shown) close(); else open();}};
  const nativeToggle = () => {if (!disposed) state(panel.matches(':popover-open'));};
  const keys = (event: KeyboardEvent) => {
    const path = event.composedPath();
    if (path.includes(trigger) && ['ArrowDown', 'ArrowUp'].includes(event.key)) {event.preventDefault(); open(event.key === 'ArrowUp'); return;}
    if (!shown || !path.includes(panel) && !path.includes(trigger)) return;
    if (event.key === 'Escape') {event.preventDefault(); event.stopPropagation(); close(); return;}
    if (panel.getAttribute('role') !== 'menu' || !path.includes(panel) || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const targets = focusable(); if (!targets.length) return;
    const current = targets.indexOf(root.activeElement as HTMLElement);
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? targets.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + targets.length) % targets.length;
    event.preventDefault(); event.stopPropagation(); targets[index]!.focus({preventScroll: true});
  };
  const chosen = (event: MouseEvent) => {
    if (panel.getAttribute('role') !== 'menu') return;
    const target = event.composedPath().find(node => node instanceof view.HTMLElement && node.matches('button,a[href],[role="menuitem"]')) as HTMLElement | undefined;
    if (target && !target.matches(':disabled,[aria-disabled="true"],[aria-busy="true"]')) close();
  };
  const focusOut = (event: FocusEvent) => {
    const next = event.relatedTarget;
    // Native pointer focus can flush microtasks while activeElement is temporarily the body.
    if (next instanceof view.Node && (next === trigger || panel.contains(next))) return;
    queueMicrotask(() => {const active = root.activeElement; if (!disposed && shown && active !== trigger && (!active || !panel.contains(active))) close(false);});
  };
  trigger.addEventListener('click', click);
  root.addEventListener('keydown', keys as EventListener, true);
  trigger.addEventListener('focusout', focusOut); panel.addEventListener('focusout', focusOut);
  panel.addEventListener('click', chosen); panel.addEventListener('toggle', nativeToggle);
  return {open: () => open(), close: () => {if (!disposed) close();}, refresh: () => {if (!disposed && shown) positioning?.refresh();}, dispose() {
    if (disposed) return;
    disposed = true; close(); positioning?.dispose();
    trigger.removeEventListener('click', click);
    root.removeEventListener('keydown', keys as EventListener, true);
    trigger.removeEventListener('focusout', focusOut); panel.removeEventListener('focusout', focusOut);
    panel.removeEventListener('click', chosen); panel.removeEventListener('toggle', nativeToggle);
    if (!hadClass) panel.classList.remove('hui-popover');
    for (const [node, name, value] of attributes) {if (value === null) node.removeAttribute(name); else node.setAttribute(name, value);}
  }};
}

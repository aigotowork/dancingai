export {bindSurfaceTheme} from './surface-theme.js';
export {bindFloatingPanelResize, type PanelResizeOptions} from './panel-resize.js';
/** Imperative presentation adapter. Same semantic classes/styles as the React controls; no React import. */
export {createBrowserId, createCompactId} from './identity.js';
export {bindFloatingPanelDrag, type FloatingPanelDrag, type FloatingPanelPosition, type FloatingPanelDragOptions} from './floating-panel.js';
export {createPanelPreferences, type PanelPreference, type PanelPreferences} from './panel-preferences.js';
export {bindModalSurface} from './modal-surface.js';
export {bindSelectionGesture, blockSelectionEvent, drainSelectionGesture, selectionActivationEvents} from './selection-gesture.js';
export {bindAnchoredPopover, type AnchoredPopover, type AnchoredPopoverOptions, type AnchoredPopoverPlacement} from './anchored-popover.js';
export {createTransientNotice, type TransientNotice, type TransientNoticeOptions} from './transient-notice.js';
export {bindPanelShortcut, type PanelShortcut, type PanelShortcutOptions} from './panel-shortcut.js';
export type Theme = 'light' | 'dark' | 'system';
export type Palette = 'default' | 'sage';
export type Density = 'standard' | 'compact';
export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
export interface ButtonState {disabled?: boolean; pending?: boolean}
export interface DomButtonOptions extends ButtonState {label: string; variant?: 'primary' | 'secondary' | 'quiet' | 'danger'; onClick?: (event: MouseEvent) => void}
export function createSurface(document: Document, options: {theme?: Theme; density?: Density; palette?: Palette; variant?: 'default' | 'workbench' | 'studio'; className?: string} = {}): HTMLDivElement {
  const node = document.createElement('div'); node.className = ['hui-root', options.className].filter(Boolean).join(' ');
  node.dataset.huiVariant = options.variant ?? 'default'; node.dataset.huiTheme = options.theme ?? 'light'; node.dataset.huiDensity = options.density ?? 'standard'; node.dataset.huiPalette = options.palette ?? 'default'; return node;
}
export function setButtonState(node: HTMLButtonElement, state: ButtonState): void {
  if (state.disabled !== undefined) node.disabled = state.disabled;
  if (state.pending !== undefined) {if (state.pending) node.setAttribute('aria-busy', 'true'); else node.removeAttribute('aria-busy');}
  if (node.getAttribute('aria-busy') === 'true') node.setAttribute('aria-disabled', 'true'); else node.removeAttribute('aria-disabled');
}
export function createButton(document: Document, options: DomButtonOptions): HTMLButtonElement {
  const node = document.createElement('button'); node.type = 'button'; node.className = 'hui-button'; node.dataset.variant = options.variant ?? 'secondary'; node.textContent = options.label;
  setButtonState(node, options);
  node.addEventListener('click', event => {if (node.disabled || node.getAttribute('aria-busy') === 'true' || node.getAttribute('aria-disabled') === 'true') {event.preventDefault(); event.stopImmediatePropagation();} else options.onClick?.(event);});
  return node;
}
export function createIconButton(document: Document, options: DomButtonOptions & {icon: Node}): HTMLButtonElement {
  const node = createButton(document, options); node.classList.add('hui-icon-button'); node.setAttribute('aria-label', options.label); node.title = options.label;
  const icon = document.createElement('span'); icon.setAttribute('aria-hidden', 'true'); icon.append(options.icon); node.replaceChildren(icon); return node;
}
export function createTextarea(document: Document, options: {label: string; placeholder?: string; readOnly?: boolean}): HTMLTextAreaElement {
  const node = document.createElement('textarea'); node.className = 'hui-input hui-textarea'; node.setAttribute('aria-label', options.label);
  node.placeholder = options.placeholder ?? ''; node.readOnly = options.readOnly ?? false; return node;
}
export function createDisclosure(document: Document, options: {summary: string | Node; open?: boolean; variant?: 'default' | 'plain'}): {element: HTMLDetailsElement; summary: HTMLElement; content: HTMLDivElement} {
  const element = document.createElement('details'); element.className = 'hui-disclosure'; element.dataset.variant = options.variant ?? 'default'; element.open = options.open ?? false;
  const summary = document.createElement('summary'); summary.append(options.summary);
  const content = document.createElement('div'); element.append(summary, content); return {element, summary, content};
}
export function createBadge(document: Document, options: {text: string; tone?: Tone}): HTMLSpanElement {
  const node = document.createElement('span'); node.className = 'hui-badge'; node.dataset.tone = options.tone ?? 'neutral'; node.textContent = options.text; return node;
}

let nextTabId = 0;

/** Native manual-activation tabs sharing the React Tabs visual contract; panels remain mounted. */
export function createTabs(document: Document, options: {label: string; value: string; items: readonly {value: string; label: string; content: Node; disabled?: boolean}[]; onValueChange?: (value: string) => void; identify?: (element: Element, part: 'tab' | 'panel', value: string) => void}): {element: HTMLDivElement; list: HTMLDivElement; setValue(value: string): void} {
  const element = document.createElement('div'); element.className = 'hui-tabs';
  const list = document.createElement('div'); list.className = 'hui-tabs-list'; list.setAttribute('role', 'tablist'); list.setAttribute('aria-label', options.label);
  const prefix = `hui-tabs-${++nextTabId}`;
  if (!options.items.length || new Set(options.items.map(item => item.value)).size !== options.items.length) throw Error('Tabs require unique items.');
  const entries = options.items.map((item, index) => {
    const trigger = document.createElement('button'); trigger.type = 'button'; trigger.className = 'hui-tabs-trigger'; trigger.textContent = item.label; trigger.disabled = item.disabled ?? false;
    trigger.id = `${prefix}-tab-${index}`; trigger.setAttribute('role', 'tab');
    const panel = document.createElement('div'); panel.className = 'hui-tabs-content'; panel.id = `${prefix}-panel-${index}`; panel.setAttribute('role', 'tabpanel'); panel.tabIndex = 0; panel.append(item.content);
    options.identify?.(trigger, 'tab', item.value);
    options.identify?.(panel, 'panel', item.value);
    trigger.setAttribute('aria-controls', panel.id);
    panel.setAttribute('aria-labelledby', trigger.id);
    trigger.onclick = () => {setValue(item.value); options.onValueChange?.(item.value);};
    list.append(trigger); return {item, trigger, panel};
  });
  function setValue(value: string) {
    if (!entries.some(entry => entry.item.value === value && !entry.trigger.disabled)) throw Error('Invalid active tab.');
    for (const {item, trigger, panel} of entries) {
      const active = item.value === value; trigger.setAttribute('aria-selected', String(active)); trigger.dataset.state = panel.dataset.state = active ? 'active' : 'inactive'; trigger.tabIndex = active ? 0 : -1; panel.hidden = !active;
    }
  }
  list.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const enabled = entries.filter(entry => !entry.trigger.disabled); const current = enabled.findIndex(entry => entry.trigger === event.target); if (current < 0) return;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + enabled.length) % enabled.length;
    event.preventDefault(); for (const entry of entries) entry.trigger.tabIndex = -1; enabled[next]!.trigger.tabIndex = 0; enabled[next]!.trigger.focus();
  });
  element.append(list, ...entries.map(entry => entry.panel)); setValue(options.value); return {element, list, setValue};
}

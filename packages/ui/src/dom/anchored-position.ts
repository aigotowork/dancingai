export type AnchoredPopoverPlacement = 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end';
export interface AnchoredPositionOptions {placement?: AnchoredPopoverPlacement; offset?: number}

/** Position a visible top-layer element without moving it out of its original CSS scope. */
export function watchAnchoredPosition(anchor: HTMLElement, panel: HTMLElement, options: AnchoredPositionOptions, invalid: () => void): {refresh(): void; dispose(): void} {
  const document = anchor.ownerDocument, view = document.defaultView!;
  const root = anchor.getRootNode();
  const properties = ['left', 'top', '--hui-anchor-width', '--hui-anchor-height'] as const;
  const previous = properties.map(name => [name, panel.style.getPropertyValue(name), panel.style.getPropertyPriority(name)] as const);
  const previousPlacement = panel.getAttribute('data-hui-placement');
  let disposed = false;
  function place() {
    if (disposed) return;
    const target = anchor.getBoundingClientRect();
    if (!anchor.isConnected || !panel.isConnected || !target.width || !target.height || anchor.getRootNode() !== panel.getRootNode()) {invalid(); return;}
    const viewport = view.visualViewport;
    const left = (viewport?.offsetLeft ?? 0) + 8, top = (viewport?.offsetTop ?? 0) + 8;
    const right = left + (viewport?.width ?? view.innerWidth) - 16, bottom = top + (viewport?.height ?? view.innerHeight) - 16;
    panel.style.setProperty('--hui-anchor-width', `${Math.max(0, right - left)}px`);
    panel.style.setProperty('--hui-anchor-height', `${Math.max(0, bottom - top)}px`);
    const size = panel.getBoundingClientRect();
    const offset = options.offset ?? 6, placement = options.placement ?? 'bottom-end';
    const above = target.top - offset - top, below = bottom - target.bottom - offset;
    let upper = placement.startsWith('top');
    if ((upper ? above : below) < size.height && (upper ? below : above) > (upper ? above : below)) upper = !upper;
    const x = placement.endsWith('end') ? target.right - size.width : target.left;
    const y = upper ? target.top - size.height - offset : target.bottom + offset;
    panel.style.left = `${Math.max(left, Math.min(x, right - size.width))}px`;
    panel.style.top = `${Math.max(top, Math.min(y, bottom - size.height))}px`;
    panel.dataset.huiPlacement = `${upper ? 'top' : 'bottom'}-${placement.endsWith('end') ? 'end' : 'start'}`;
  }
  const observer = typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(place) : undefined;
  observer?.observe(anchor); observer?.observe(panel);
  root.addEventListener('scroll', place, true);
  view.addEventListener('scroll', place, true);
  view.addEventListener('resize', place);
  view.visualViewport?.addEventListener('resize', place);
  view.visualViewport?.addEventListener('scroll', place);
  return {refresh: place, dispose() {
    if (disposed) return;
    disposed = true; observer?.disconnect();
    root.removeEventListener('scroll', place, true);
    view.removeEventListener('scroll', place, true);
    view.removeEventListener('resize', place);
    view.visualViewport?.removeEventListener('resize', place);
    view.visualViewport?.removeEventListener('scroll', place);
    for (const [name, value, priority] of previous) {if (value) panel.style.setProperty(name, value, priority); else panel.style.removeProperty(name);}
    if (previousPlacement === null) panel.removeAttribute('data-hui-placement'); else panel.setAttribute('data-hui-placement', previousPlacement);
  }};
}

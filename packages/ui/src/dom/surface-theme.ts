/** @aiPurpose Keep embedded independent Surface roots aligned with their enclosing brightness boundary. */
function enclosingSurface(anchor: Element): Element | undefined {
  let node: Element | null = anchor;
  while (node) {
    if (node.classList.contains('hui-root')) return node;
    const root = node.getRootNode();
    node = node.parentElement ?? (root.nodeType === 11 ? (root as ShadowRoot).host : null);
  }
  return undefined;
}

/** @aiPurpose Inherit theme across an embedded DOM/ShadowRoot boundary without changing its style or density. @aiUsage Bind after placing the host in its enclosing Surface; dispose with that host. Standalone consumers retain their explicit default. */
export function bindSurfaceTheme(surface: HTMLElement, anchor: Element) {
  const parent = enclosingSurface(anchor);
  if (!parent || parent === surface) return {dispose() {}};
  const sync = () => {const theme = parent.getAttribute('data-hui-theme') ?? 'light'; if (surface.dataset.huiTheme !== theme) surface.dataset.huiTheme = theme;};
  sync();
  const observer = new surface.ownerDocument.defaultView!.MutationObserver(sync);
  observer.observe(parent, {attributes: true, attributeFilter: ['data-hui-theme']});
  return {dispose() {observer.disconnect();}};
}

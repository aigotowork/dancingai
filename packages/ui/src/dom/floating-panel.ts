/** @aiPurpose Keep floating surfaces reachable while preserving caller-owned state and lifetime. */
export interface FloatingPanelDrag {
  /** Reconcile the retained viewport position after host visibility/layout changes. */
  refresh(): void;
  dispose(): void;
}
export interface FloatingPanelPosition {readonly x: number; readonly y: number}
export interface FloatingPanelDragOptions {
  /** Delegate dragging to matching headings inside the handle, excluding controls. */
  readonly handleSelector?: string;
  readonly position?: FloatingPanelPosition | undefined;
  /** Keep all controls in a toolbar visible; ordinary panels only require their heading. */
  readonly keepFullyVisible?: boolean;
  /** Called at the end of a user drag; layout refreshes never write preferences. */
  onPositionChange?(position: FloatingPanelPosition): void;
}

/** @aiPurpose Move presentation only, retaining caller-owned content and lifetime. @aiUsage Use keepFullyVisible for toolbars; panels keep their heading reachable by default. */
export function bindFloatingPanelDrag(panel: HTMLElement, handle: HTMLElement, options: FloatingPanelDragOptions = {}): FloatingPanelDrag {
  const view = panel.ownerDocument.defaultView;
  if (!view || handle.ownerDocument !== panel.ownerDocument) throw new TypeError('Panel and drag handle require one live Document');
  const previousTranslate = panel.style.translate;
  const hadClass = handle.classList.contains('hui-panel-drag-handle');
  let position: FloatingPanelPosition | undefined = options.position && Number.isFinite(options.position.x) && Number.isFinite(options.position.y) ? {...options.position} : undefined;
  let offsetX = 0, offsetY = 0, disposed = false;
  let endDrag: (() => void) | undefined;
  const interactive = 'button,input,textarea,select,option,a,summary,[role="button"],[role="link"],[role="textbox"],[contenteditable]:not([contenteditable="false"]),[data-no-drag]';
  const clamp = (value: number, maximum: number) => Math.max(0, Math.min(Math.max(0, maximum), value));

  function place(x?: number, y?: number) {
    if (disposed) return;
    const rect = panel.getBoundingClientRect(), heading = (options.handleSelector ? [...handle.querySelectorAll<HTMLElement>(options.handleSelector)].find(node => node.getClientRects().length) ?? handle : handle).getBoundingClientRect();
    if (!rect.width || !rect.height || !heading.width || !heading.height) {endDrag?.(); return;}
    const candidate = x === undefined || y === undefined ? position ?? {x: rect.left, y: rect.top} : {x, y};
    const next = {x: clamp(candidate.x, view!.innerWidth - rect.width),
      y: clamp(candidate.y, view!.innerHeight - (options.keepFullyVisible ? rect.height : heading.height + heading.top - rect.top))};
    const dx = next.x - rect.left, dy = next.y - rect.top;
    if (position || x !== undefined || Math.abs(dx) >= 0.01 || Math.abs(dy) >= 0.01) position = next;
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;
    offsetX += dx; offsetY += dy;
    panel.style.translate = `${offsetX}px ${offsetY}px`;
  }
  const refresh = () => place();
  function start(event: PointerEvent) {
    if (disposed || event.button !== 0 || event.isPrimary === false || event.defaultPrevented) return;
    if (options.handleSelector && !event.composedPath().some(target => target instanceof view!.Element && target.matches(options.handleSelector!))) return;
    for (const target of event.composedPath()) {
      if (target === handle) break;
      if (target instanceof view!.Element && target.matches(interactive)) return;
    }
    endDrag?.(); refresh();
    const rect = panel.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    position ??= {x: rect.left, y: rect.top};
    const initial = {...position}, pointerX = event.clientX, pointerY = event.clientY, id = event.pointerId;
    event.preventDefault();
    handle.dataset.huiDragging = '';
    function move(next: PointerEvent) {
      if (next.pointerId === id) place(initial.x + next.clientX - pointerX, initial.y + next.clientY - pointerY);
    }
    function end(next?: PointerEvent) {
      if (next && next.pointerId !== id) return;
      view!.removeEventListener('pointermove', move);
      view!.removeEventListener('pointerup', end);
      view!.removeEventListener('pointercancel', end);
      view!.removeEventListener('blur', cancel);
      handle.removeEventListener('lostpointercapture', end);
      delete handle.dataset.huiDragging;
      endDrag = undefined;
      if (handle.hasPointerCapture?.(id)) handle.releasePointerCapture(id);
      if (position && (position.x !== initial.x || position.y !== initial.y)) options.onPositionChange?.({...position});
    }
    const cancel = () => end();
    endDrag = cancel;
    view!.addEventListener('pointermove', move);
    view!.addEventListener('pointerup', end);
    view!.addEventListener('pointercancel', end);
    view!.addEventListener('blur', cancel);
    handle.addEventListener('lostpointercapture', end);
    handle.setPointerCapture?.(id);
  }
  const resized = () => {endDrag?.(); refresh();};
  handle.classList.add('hui-panel-drag-handle');
  handle.addEventListener('pointerdown', start);
  view.addEventListener('resize', resized);
  const observer = typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(refresh) : undefined;
  observer?.observe(panel); observer?.observe(handle);
  refresh();
  return {refresh, dispose() {
    if (disposed) return;
    disposed = true; endDrag?.(); observer?.disconnect();
    handle.removeEventListener('pointerdown', start);
    view.removeEventListener('resize', resized);
    if (!hadClass) handle.classList.remove('hui-panel-drag-handle');
    panel.style.translate = previousTranslate;
  }};
}

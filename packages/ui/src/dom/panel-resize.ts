/** @aiPurpose Resize floating surfaces from one corner without moving their top-left anchor. */
export interface PanelResizeOptions {minWidth?: number; minHeight?: number; onResize?(): void}
/** @aiPurpose Bind a bounded two-axis corner gesture. @aiUsage Dispose with the owning surface; dimensions remain caller-owned presentation state. */
export function bindFloatingPanelResize(panel: HTMLElement, corner: HTMLElement, options: PanelResizeOptions = {}) {
  const view = panel.ownerDocument.defaultView!;
  let stop: (() => void) | undefined;
  function apply(width: number, height: number) {
    const rect = panel.getBoundingClientRect();
    panel.style.boxSizing = 'border-box';
    panel.style.width = `${Math.max(Math.min(options.minWidth ?? 280, view.innerWidth - rect.left), Math.min(width, view.innerWidth - rect.left))}px`;
    panel.style.height = `${Math.max(Math.min(options.minHeight ?? 180, view.innerHeight - rect.top), Math.min(height, view.innerHeight - rect.top))}px`;
    options.onResize?.();
  }
  function anchor() {
    // Freeze the resolved position: centered and bottom-anchored surfaces grow right/down.
    const translate = panel.style.translate;
    panel.style.translate = 'none';
    const base = panel.getBoundingClientRect(); panel.style.translate = translate;
    panel.style.position = 'fixed'; panel.style.margin = '0'; panel.style.inset = 'auto';
    panel.style.left = `${base.left}px`; panel.style.top = `${base.top}px`;
  }
  function start(event: PointerEvent) {
    if (event.button !== 0 || event.isPrimary === false) return;
    event.preventDefault(); event.stopPropagation(); stop?.();
    const rect = panel.getBoundingClientRect();
    anchor();
    const x = event.clientX, y = event.clientY, id = event.pointerId;
    function move(next: PointerEvent) {if (next.pointerId === id) apply(rect.width + next.clientX - x, rect.height + next.clientY - y);}
    function end(next?: PointerEvent) {
      if (next && next.pointerId !== id) return;
      view.removeEventListener('pointermove', move); view.removeEventListener('pointerup', end); view.removeEventListener('pointercancel', end); view.removeEventListener('blur', cancel); corner.removeEventListener('lostpointercapture', end);
      stop = undefined; if (corner.hasPointerCapture?.(id)) corner.releasePointerCapture(id);
    }
    const cancel = () => end(); stop = cancel;
    view.addEventListener('pointermove', move); view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end); view.addEventListener('blur', cancel); corner.addEventListener('lostpointercapture', end); corner.setPointerCapture?.(id);
  }
  function key(event: KeyboardEvent) {
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const rect = panel.getBoundingClientRect(), delta = event.shiftKey ? 40 : 10;
    anchor();
    apply(rect.width + (event.key === 'ArrowRight' ? delta : event.key === 'ArrowLeft' ? -delta : 0), rect.height + (event.key === 'ArrowDown' ? delta : event.key === 'ArrowUp' ? -delta : 0));
  }
  corner.addEventListener('pointerdown', start); corner.addEventListener('keydown', key);
  return {dispose() {stop?.(); corner.removeEventListener('pointerdown', start); corner.removeEventListener('keydown', key);}};
}

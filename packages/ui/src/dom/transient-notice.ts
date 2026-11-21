import {watchAnchoredPosition, type AnchoredPopoverPlacement} from './anchored-position.js';

export interface TransientNoticeOptions {durationMs?: number; placement?: AnchoredPopoverPlacement; offset?: number}
export interface TransientNotice {show(message: string): void; clear(): void; dispose(): void}

/** Short success feedback only; hosts retain actionable errors and unknown results. */
export function createTransientNotice(anchor: HTMLElement, options: TransientNoticeOptions = {}): TransientNotice {
  const document = anchor.ownerDocument, view = document.defaultView;
  const duration = options.durationMs ?? 2_000;
  if (!view || typeof anchor.showPopover !== 'function') throw new TypeError('A live Document with native Popover API is required');
  if (!Number.isFinite(duration) || duration <= 0) throw new TypeError('Notice duration must be finite and positive');
  if (options.offset !== undefined && (!Number.isFinite(options.offset) || options.offset < 0)) throw new TypeError('Notice offset must be finite and nonnegative');
  let disposed = false, bubble: HTMLElement | undefined, positioning: ReturnType<typeof watchAnchoredPosition> | undefined, timer: number | undefined;
  function clear() {
    if (timer !== undefined) view!.clearTimeout(timer);
    timer = undefined; positioning?.dispose(); positioning = undefined;
    if (bubble?.matches(':popover-open')) bubble.hidePopover();
    bubble?.remove(); bubble = undefined;
  }
  return {show(message) {
    clear(); if (disposed || !message || !anchor.isConnected) return;
    const surface = anchor.closest('.hui-root');
    if (!surface) throw new TypeError('Transient notice requires an anchor within a Surface');
    bubble = document.createElement('div'); bubble.className = 'hui-transient-notice';
    bubble.setAttribute('popover', 'manual'); bubble.setAttribute('role', 'status'); bubble.setAttribute('aria-live', 'polite'); bubble.setAttribute('aria-atomic', 'true');
    surface.append(bubble); bubble.textContent = message; bubble.showPopover();
    positioning = watchAnchoredPosition(anchor, bubble, {...options, placement: options.placement ?? 'top-end'}, clear);
    positioning.refresh();
    if (bubble) timer = view!.setTimeout(clear, duration);
  }, clear, dispose() {if (disposed) return; clear(); disposed = true;}};
}

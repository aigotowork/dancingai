/** @aiPurpose Collects explicit top-viewport rectangle intent using a temporary input layer. */
import type { ViewportRect } from './coordinates.js';

/** @aiPurpose Starts one pointer drag without reading frame/shadow DOM. @aiUsage Dispose on cancel, pagehide or completion; the rectangle is user intent, not an element locator. */
export function selectViewportRegion(doc: Document, choose: (rect: ViewportRect) => void, cancel: () => void): () => void {
  const layer = doc.createElement('div'); layer.dataset.icommentRegion = 'true';
  Object.assign(layer.style, { position: 'fixed', inset: '0', zIndex: '2147483647', cursor: 'crosshair', touchAction: 'none' });
  const box = doc.createElement('div');
  Object.assign(box.style, { position: 'absolute', border: '2px solid #0759c7', background: '#0759c722', pointerEvents: 'none' });
  layer.append(box); doc.documentElement.append(layer);
  let start: { x: number; y: number } | undefined, done = false;
  const dispose = () => { if (done) return; done = true; layer.remove(); doc.removeEventListener('keydown', key, true); doc.defaultView?.removeEventListener('pagehide', abort); };
  const abort = () => { dispose(); cancel(); };
  const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); abort(); } };
  const rect = (event: PointerEvent): ViewportRect => ({ x: Math.min(start!.x, event.clientX), y: Math.min(start!.y, event.clientY), width: Math.abs(event.clientX - start!.x), height: Math.abs(event.clientY - start!.y) });
  layer.onpointerdown = (event) => { if (event.button !== 0) return; event.preventDefault(); start = { x: event.clientX, y: event.clientY }; layer.setPointerCapture(event.pointerId); };
  layer.onpointermove = (event) => { if (!start) return; const value = rect(event); Object.assign(box.style, { left: `${value.x}px`, top: `${value.y}px`, width: `${value.width}px`, height: `${value.height}px` }); };
  layer.onpointerup = (event) => { if (!start) return; event.preventDefault(); const value = rect(event); dispose(); if (value.width > 0 && value.height > 0) choose(value); else cancel(); };
  layer.onpointercancel = abort;
  doc.addEventListener('keydown', key, true); doc.defaultView?.addEventListener('pagehide', abort);
  return dispose;
}

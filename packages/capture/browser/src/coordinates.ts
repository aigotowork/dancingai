/** @aiPurpose Maps measured top-viewport CSS coordinates to actual encoded image pixels. */
import type { SourceResult } from '../../src/index.js';

/** @aiPurpose Names an explicit top-level viewport rectangle. @aiUsage Values are CSS pixels; frame-local and document coordinates must not be passed here. */
export type ViewportRect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
/** @aiPurpose Records the observed layout and visual viewport separately. @aiUsage Image scales derive from decoded dimensions, not DPR alone. */
export type ScreenshotGeometry = { readonly width: number; readonly height: number; readonly dpr: number; readonly scrollX: number; readonly scrollY: number; readonly visual: { readonly width: number; readonly height: number; readonly scale: number; readonly offsetLeft: number; readonly offsetTop: number } };
/** @aiPurpose Makes the crop/root transform auditable. @aiUsage Overlay coordinates subtract pixelCrop origin after scaling viewport CSS coordinates. */
export type ScreenshotTransform = { readonly root: 'viewport-css-px'; readonly imageWidth: number; readonly imageHeight: number; readonly scaleX: number; readonly scaleY: number; readonly cssCrop: ViewportRect; readonly pixelCrop: ViewportRect; readonly geometry: ScreenshotGeometry };

/** @aiPurpose Freezes current top-window geometry. @aiUsage Read both before and after asynchronous image acquisition. */
export function readScreenshotGeometry(win: Window): ScreenshotGeometry {
  const v = win.visualViewport;
  return { width: win.innerWidth, height: win.innerHeight, dpr: win.devicePixelRatio, scrollX: win.scrollX, scrollY: win.scrollY,
    visual: { width: v?.width ?? win.innerWidth, height: v?.height ?? win.innerHeight, scale: v?.scale ?? 1, offsetLeft: v?.offsetLeft ?? 0, offsetTop: v?.offsetTop ?? 0 } };
}
/** @aiPurpose Validates exact visible rectangles without silently clamping user intent. @aiUsage Reject empty, fractional-overflow, nonfinite and offscreen selections. */
export function isViewportRect(rect: ViewportRect, width: number, height: number): boolean {
  return !!rect && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) && rect.x >= 0 && rect.y >= 0 && rect.width > 0 && rect.height > 0 && rect.x + rect.width <= width && rect.y + rect.height <= height;
}
/** @aiPurpose Constructs a measured transform for the supported desktop zoom baseline. @aiUsage Pinch zoom and visual panning are unsupported; outward pixel rounding preserves requested coverage. */
export function screenshotTransform(geometry: ScreenshotGeometry, imageWidth: number, imageHeight: number, crop?: ViewportRect): SourceResult<ScreenshotTransform> {
  const bad = (message: string): SourceResult<ScreenshotTransform> => ({ ok: false, error: { code: 'unsupported', message } });
  if (![geometry.width, geometry.height, geometry.dpr, imageWidth, imageHeight].every((n) => Number.isFinite(n) && n > 0) || !Number.isSafeInteger(imageWidth) || !Number.isSafeInteger(imageHeight)) return bad('Invalid viewport or decoded image dimensions.');
  if (geometry.visual.scale !== 1 || geometry.visual.offsetLeft !== 0 || geometry.visual.offsetTop !== 0) return bad('Pinch zoom or panned visual viewport is unsupported; reset pinch zoom and retry explicitly.');
  const measuredX = imageWidth / geometry.width, measuredY = imageHeight / geometry.height;
  // Layout innerWidth/innerHeight round fractional CSS sizes at desktop zoom. Verify DPR
  // against BOTH decoded dimensions before using it to recover the uniform pixel scale.
  const verifiedDpr = Math.abs(imageWidth - Math.round(geometry.width * geometry.dpr)) <= 1 && Math.abs(imageHeight - Math.round(geometry.height * geometry.dpr)) <= 1;
  if (!verifiedDpr && Math.abs(measuredX - measuredY) > 1e-9) return bad('The decoded image does not have a provable uniform viewport transform.');
  const scaleX = verifiedDpr ? geometry.dpr : measuredX, scaleY = scaleX;
  const cssCrop = crop ? { ...crop } : { x: 0, y: 0, width: geometry.width, height: geometry.height };
  if (!isViewportRect(cssCrop, geometry.width, geometry.height)) return { ok: false, error: { code: 'invalid-input', message: 'Select a nonempty region wholly inside the current viewport.' } };
  const x = Math.floor(cssCrop.x * scaleX), y = Math.floor(cssCrop.y * scaleY);
  const pixelCrop = { x, y, width: Math.min(imageWidth, Math.ceil((cssCrop.x + cssCrop.width) * scaleX)) - x, height: Math.min(imageHeight, Math.ceil((cssCrop.y + cssCrop.height) * scaleY)) - y };
  return { ok: true, value: { root: 'viewport-css-px', imageWidth, imageHeight, scaleX, scaleY, cssCrop, pixelCrop, geometry } };
}
/** @aiPurpose Maps an annotation overlay independently from image pixels. @aiUsage Render these coordinates in the cropped image coordinate system; never burn the overlay into evidence. */
export function imageOverlay(rect: ViewportRect, transform: ScreenshotTransform): ViewportRect {
  return { x: rect.x * transform.scaleX - transform.pixelCrop.x, y: rect.y * transform.scaleY - transform.pixelCrop.y, width: rect.width * transform.scaleX, height: rect.height * transform.scaleY };
}

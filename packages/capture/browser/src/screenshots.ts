/** @aiPurpose Acquires bounded, redacted screenshot evidence while rejecting observed host races. */
import type { ByteDigest, ContextGap, IsoDateTime, Redaction } from '@dancingai/feedback/history-model';
import type { CaptureFacts, CapturePolicy, SourceDescriptor, SourceFailure, SourceResult } from '../../src/index.js';
import type { BrowserSessionOptions } from './session.js';
import { isViewportRect, readScreenshotGeometry, screenshotTransform, type ScreenshotTransform, type ViewportRect } from './coordinates.js';

/** @aiPurpose Requests explicit visible pixels and optional opaque privacy masks. @aiUsage Regions and redactions use top-viewport CSS coordinates, never frame-local coordinates. */
export type ScreenshotSelection = ({ readonly kind: 'viewport' } | { readonly kind: 'region'; readonly rect: ViewportRect }) & { readonly redactions?: ReadonlyArray<ViewportRect> };
/** @aiPurpose Supplies actual permitted host pixels. @aiUsage The host must validate requesting tab/window/document before and after capture and return precise failures. */
export type ScreenshotHost = { readonly capture: () => Promise<SourceResult<{ readonly dataUrl: string; readonly capturedAt: string; readonly zoom: number }>> };
/** @aiPurpose Returns screenshot geometry beside the shared immutable capture graph. @aiUsage Geometry is local metadata; only approved attachments pass to later explicit Client staging. */
export type ScreenshotFacts = CaptureFacts & { readonly visual: { readonly transform: ScreenshotTransform; readonly zoom: number; readonly redactions: ReadonlyArray<ViewportRect>; readonly atomic: false } };

const fail = (code: SourceFailure['code'], message: string): SourceResult<never> => ({ ok: false, error: { code, message } });
function freeze(value: unknown): void {
  if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || Object.isFrozen(value)) return;
  Object.values(value).forEach(freeze); Object.freeze(value);
}

/** @aiPurpose Captures one new visual observation with bounded buffers and no persistent reference. @aiUsage Cancellation/context failure discards bytes; callers retain prior text and explicitly choose any downgrade. */
export async function captureBrowserScreenshot(options: BrowserSessionOptions, descriptor: SourceDescriptor, host: ScreenshotHost | undefined, selection: ScreenshotSelection, policy: CapturePolicy, signal: AbortSignal): Promise<SourceResult<ScreenshotFacts>> {
  policy = { ...policy };
  const identityMode = options.identity;
  const doc = options.document, win = doc.defaultView;
  const permitted = () => { try { return options.isPagePermitted(); } catch { return false; } };
  if (signal.aborted) return fail('cancelled', 'Screenshot cancelled.');
  if (!win || win !== win.top || !/^https?:$/.test(win.location.protocol)) return fail('unsupported', 'Only explicit top-level HTTP(S) viewport screenshots are supported.');
  if (!host || !permitted()) return fail('unavailable', 'A currently permitted screenshot host is required.');
  if (![policy.maxInlineBytes, policy.maxCaptureBytes].every((n) => Number.isSafeInteger(n) && n > 0) || policy.maxInlineBytes > policy.maxCaptureBytes || !['selection', 'full'].includes(policy.context)) return fail('invalid-input', 'Specify finite positive screenshot budgets.');
  const geometry = readScreenshotGeometry(win), rawUrl = win.location.href, title = doc.title;
  const rect = selection.kind === 'region' ? { ...selection.rect } : undefined;
  const masks = (selection.redactions ?? []).map((mask) => ({ ...mask }));
  if (masks.length > 64 || masks.some((mask) => !isViewportRect(mask, geometry.width, geometry.height))) return fail('invalid-input', 'Privacy masks must be nonempty viewport rectangles (maximum 64).');
  const checked = screenshotTransform(geometry, geometry.width, geometry.height, rect);
  if (!checked.ok) return checked;
  let changed = false, ended = false;
  const change = () => { changed = true; }, end = () => { ended = true; };
  const navigation = (win as unknown as { navigation?: EventTarget }).navigation;
  const observer = new MutationObserver(change);
  observer.observe(doc.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
  win.addEventListener('pagehide', end); win.addEventListener('hashchange', change); win.addEventListener('popstate', change);
  navigation?.addEventListener('currententrychange', change); doc.addEventListener('load', change, true);
  const stale = (): SourceFailure | undefined => {
    if (signal.aborted) return { code: 'cancelled', message: 'Screenshot cancelled or superseded; pixels discarded.' };
    if (ended || changed || observer.takeRecords().length || doc !== win.document || rawUrl !== win.location.href || title !== doc.title || JSON.stringify(readScreenshotGeometry(win)) !== JSON.stringify(geometry)) return { code: 'context-changed', message: 'Document, frame, content or viewport changed while acquiring pixels; retry creates a new observation.' };
    if (!permitted()) return { code: 'unavailable', message: 'Page permission was revoked.' };
    return undefined;
  };
  let raw: Uint8Array | undefined, bitmap: ImageBitmap | undefined, canvas: HTMLCanvasElement | undefined, bytes: Uint8Array | undefined;
  let released = false;
  try {
    const captured = await new Promise<Awaited<ReturnType<ScreenshotHost['capture']>>>((resolve) => {
      let settled = false;
      const complete = (result: Awaited<ReturnType<ScreenshotHost['capture']>>) => {
        if (settled) return; settled = true; clearTimeout(timer); signal.removeEventListener('abort', abort); resolve(result);
      };
      const abort = () => complete(fail('cancelled', 'Screenshot cancelled; late native results will be discarded.'));
      const timer = setTimeout(() => complete(fail('unavailable', 'Screenshot host timed out after 10 seconds. Retry explicitly.')), 10_000);
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) { abort(); return; }
      Promise.resolve().then(() => host.capture()).then(complete, () => complete(fail('unavailable', 'Native screenshot acquisition failed.')));
    });
    const invalid = stale(); if (invalid) return { ok: false, error: invalid };
    if (!captured.ok) return captured;
    if (!Number.isFinite(Date.parse(captured.value.capturedAt)) || !(captured.value.zoom > 0)) return fail('unavailable', 'The host returned invalid observation metadata.');
    const prefix = 'data:image/png;base64,';
    if (!captured.value.dataUrl.startsWith(prefix) || captured.value.dataUrl.length > 44_739_264) return fail('unavailable', 'Screenshot encoding is invalid or exceeds the 32 MiB raw buffer limit.');
    const binary = atob(captured.value.dataUrl.slice(prefix.length));
    raw = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    if (raw.length < 24 || ![137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => raw![index] === byte)) return fail('unavailable', 'The host did not return a PNG image.');
    const header = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const width = header.getUint32(16), height = header.getUint32(20);
    if (!width || !height || width * height > 40_000_000) return fail('unavailable', 'Screenshot exceeds the 40 megapixel processing limit.');
    bitmap = await createImageBitmap(new Blob([raw as Uint8Array<ArrayBuffer>], { type: 'image/png' }));
    if (bitmap.width * bitmap.height > 40_000_000) return fail('unavailable', 'Screenshot exceeds the 40 megapixel processing limit.');
    const mapped = screenshotTransform(geometry, bitmap.width, bitmap.height, rect);
    if (!mapped.ok) return mapped;
    const transform = mapped.value, crop = transform.pixelCrop;
    canvas = doc.createElement('canvas'); canvas.width = crop.width; canvas.height = crop.height;
    const context = canvas.getContext('2d');
    if (!context) return fail('unavailable', 'Redaction renderer is unavailable; no unredacted fallback is permitted.');
    context.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
    context.fillStyle = '#000000';
    for (const mask of masks) {
      const x = Math.floor(mask.x * transform.scaleX) - crop.x, y = Math.floor(mask.y * transform.scaleY) - crop.y;
      context.fillRect(x, y, Math.ceil((mask.x + mask.width) * transform.scaleX) - crop.x - x, Math.ceil((mask.y + mask.height) * transform.scaleY) - crop.y - y);
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas!.toBlob(resolve, 'image/png'));
    if (!blob) return fail('unavailable', 'Redaction encoding failed; no unredacted pixels were retained.');
    if (blob.size > policy.maxCaptureBytes) return fail('invalid-input', 'Final permitted screenshot exceeds the capture byte budget. Select a smaller region.');
    bytes = new Uint8Array(await blob.arrayBuffer());
    const digest = `sha256:${Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>)), (n) => n.toString(16).padStart(2, '0')).join('')}` as ByteDigest;
    const finalInvalid = stale(); if (finalInvalid) return { ok: false, error: finalInvalid };
    const capturedAt = captured.value.capturedAt as IsoDateTime, url = new URL(rawUrl);
    const redactions: Redaction[] = [];
    if (url.username || url.password || (identityMode !== 'full-url' && (url.search || url.hash))) redactions.push({ rule: 'browser-url-privacy', appliedAt: capturedAt, summary: 'URL credentials and, unless explicitly enabled, query/fragment omitted.' });
    url.username = ''; url.password = ''; if (identityMode !== 'full-url') { url.search = ''; url.hash = ''; }
    const pixelRedactions: Redaction[] = masks.map((mask, index) => ({ rule: 'opaque-viewport-mask', appliedAt: capturedAt, summary: `Mask ${index + 1}: ${JSON.stringify(mask)} viewport-css-px; opaque black before PNG encoding and hashing.` }));
    const gaps: ContextGap[] = [{ code: 'full-revision-unavailable', severity: 'warning', canContinue: true, description: 'One visible viewport observation only; no full-page history or atomic DOM/pixel guarantee. Frame pixels do not establish frame DOM access.' }];
    if (pixelRedactions.length || redactions.length) gaps.push({ code: 'redacted', severity: 'info', canContinue: true, description: 'Explicit privacy treatment is recorded on the relevant evidence/address.' });
    const manifest = { digest, byteLength: bytes.byteLength, mediaType: 'image/png', representation: { kind: 'binary' as const } };
    const value: ScreenshotFacts = {
      captureId: crypto.randomUUID(), capturedAt, source: { sourceType: 'browser', sourceVersion: descriptor.sourceVersion, capabilities: ['region', 'rect', 'screenshot'] },
      resourceHint: { kind: 'web-page', label: title, addresses: [{ kind: 'url', value: url.href, redactions }] },
      revisionFacts: [{ revisionKey: 'page', capturedAt, availability: 'partial', gaps, identity: { kind: 'web', url: url.href, title, loadedAt: new Date(win.performance.timeOrigin).toISOString() as IsoDateTime, viewport: { width: geometry.width, height: geometry.height, devicePixelRatio: geometry.dpr, scrollX: geometry.scrollX, scrollY: geometry.scrollY } } }],
      targetFact: { revisionKey: 'page', kind: 'region', selectors: [{ type: 'rect', ...transform.cssCrop, coordinate: 'viewport-css-px' }], sourceCapabilities: ['region', 'rect', 'screenshot'] },
      evidenceFacts: [{ evidenceKey: 'visual', revisionKey: 'page', role: 'visual', mediaType: 'image/png', state: 'acquired', completeness: 'bounded', capturedAt, redactions: pixelRedactions, bytes: { byteLength: bytes.byteLength, representation: { kind: 'binary' }, digest: { algorithm: 'sha256', value: digest.slice(7) }, normalization: { kind: 'none' }, redactions: pixelRedactions } }],
      attachments: [{ evidenceKey: 'visual', bytes, manifest }], gaps, visual: { transform, zoom: captured.value.zoom, redactions: masks, atomic: false },
    };
    if (bytes.byteLength + new TextEncoder().encode(JSON.stringify({ ...value, attachments: [] })).byteLength > policy.maxCaptureBytes) return fail('invalid-input', 'Image plus frozen metadata exceed the capture byte budget.');
    freeze(value); released = true; return { ok: true, value };
  } catch { return fail('unavailable', 'Screenshot decode, redaction or encoding failed. No fake or unredacted visual evidence was published.'); }
  finally {
    observer.disconnect(); win.removeEventListener('pagehide', end); win.removeEventListener('hashchange', change); win.removeEventListener('popstate', change);
    navigation?.removeEventListener('currententrychange', change); doc.removeEventListener('load', change, true);
    bitmap?.close(); if (canvas) { canvas.width = 0; canvas.height = 0; } raw?.fill(0); if (!released) bytes?.fill(0);
  }
}

/** @aiPurpose Verifies the actual public Browser local-wave API and typed screenshot receipt. */
import type { CaptureFacts, SourceAdapter, SourceCaptureRequest, SourceResult } from '@icomment/sources';
import {
  createBrowserSource, createBrowserNavigation, createBrowserHistory, readBrowserWebIdentity,
  type BrowserSource, type BrowserSelection, type ScreenshotSelection, type ScreenshotFacts,
} from '@icomment/sources/browser';

/** @aiPurpose Checks public screenshot geometry without casts while preserving the generic adapter.
 * @aiUsage Compile with strict DOM types and actual published package resolution; do not execute. */
export async function consumeBrowser(
  source: BrowserSource,
  visual: SourceCaptureRequest<ScreenshotSelection>,
  generic: SourceCaptureRequest<BrowserSelection>,
  dom: SourceCaptureRequest<Extract<BrowserSelection, { kind: 'text' | 'element' }>>,
) {
  const screenshot: SourceResult<ScreenshotFacts> = await source.captureScreenshot(visual);
  const coordinateRoot: 'viewport-css-px' | undefined = screenshot.ok ? screenshot.value.visual.transform.root : undefined;
  const adapter: SourceAdapter<BrowserSelection> = source;
  const captured: SourceResult<CaptureFacts> = await adapter.capture(generic);
  // @ts-expect-error The typed screenshot entry must reject ordinary DOM selections.
  source.captureScreenshot(dom);
  // @ts-expect-error An explicit region requires a rectangle.
  const missingRegion: ScreenshotSelection = { kind: 'region' };
  return { screenshot, coordinateRoot, captured, adapter, missingRegion };
}

/** @aiPurpose Verifies that the selected Browser runtime callables are publicly declared.
 * @aiUsage Resolve only the published Browser package; no source aliases are permitted. */
export const publicBrowserCallables = { createBrowserSource, createBrowserNavigation, createBrowserHistory, readBrowserWebIdentity };

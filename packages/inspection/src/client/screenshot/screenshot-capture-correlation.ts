import type { ScreenshotCaptureCorrelationV1 } from "../../runtime/visual/index.js";
import type { ClientScreenshotHostAuthoritySnapshotV1 } from "./screenshot-host-contract.js";
import type { ClientScreenshotProviderSnapshot } from "./screenshot-provider-authority.js";

export type ReadyClientScreenshotHostSnapshot = Extract<
  ClientScreenshotHostAuthoritySnapshotV1,
  { readonly status: "ready" }
>;

/** Builds the exact copied Runtime Visual correlation from one atomic Client sample. */
export function createScreenshotCaptureCorrelation(
  providerSnapshot: ClientScreenshotProviderSnapshot,
  hostSnapshot: ReadyClientScreenshotHostSnapshot,
  sessionId: string,
  sessionEpoch: number,
  visualRevision: number,
): ScreenshotCaptureCorrelationV1 {
  const binding = hostSnapshot.binding;
  const correlation: ScreenshotCaptureCorrelationV1 = {
    schemaVersion: 1,
    manifestId: hostSnapshot.manifestId,
    providerGeneration: providerSnapshot.generation,
    hostGeneration: hostSnapshot.generation,
    sessionId,
    sessionEpoch,
    browserInstanceId: binding.browserInstanceId,
    browserProduct: binding.browserProduct,
    browserVersion: binding.browserVersion,
    pageId: binding.pageId,
    tabId: binding.tabId,
    documentId: binding.documentId,
    viewportEpoch: binding.viewportEpoch,
    viewport: Object.freeze({
      width: binding.viewport.width,
      height: binding.viewport.height,
      deviceScaleFactor: binding.viewport.deviceScaleFactor,
      pageX: binding.viewport.pageX,
      pageY: binding.viewport.pageY,
      zoom: binding.viewport.zoom,
    }),
    visualRevision,
  };
  return Object.freeze(correlation);
}

export function sameScreenshotCaptureCorrelation(
  left: ScreenshotCaptureCorrelationV1 | undefined,
  right: ScreenshotCaptureCorrelationV1,
): boolean {
  return (
    left !== undefined &&
    left.schemaVersion === right.schemaVersion &&
    left.manifestId === right.manifestId &&
    left.providerGeneration === right.providerGeneration &&
    left.hostGeneration === right.hostGeneration &&
    left.sessionId === right.sessionId &&
    left.sessionEpoch === right.sessionEpoch &&
    left.browserInstanceId === right.browserInstanceId &&
    left.browserProduct === right.browserProduct &&
    left.browserVersion === right.browserVersion &&
    left.pageId === right.pageId &&
    left.tabId === right.tabId &&
    left.documentId === right.documentId &&
    left.viewportEpoch === right.viewportEpoch &&
    left.viewport.width === right.viewport.width &&
    left.viewport.height === right.viewport.height &&
    left.viewport.deviceScaleFactor === right.viewport.deviceScaleFactor &&
    left.viewport.pageX === right.viewport.pageX &&
    left.viewport.pageY === right.viewport.pageY &&
    left.viewport.zoom === right.viewport.zoom &&
    left.visualRevision === right.visualRevision
  );
}

export function screenshotCorrelationKey(correlation: ScreenshotCaptureCorrelationV1): string {
  return JSON.stringify([
    correlation.manifestId,
    correlation.providerGeneration,
    correlation.hostGeneration,
    correlation.sessionId,
    correlation.sessionEpoch,
    correlation.browserInstanceId,
    correlation.browserProduct,
    correlation.browserVersion,
    correlation.pageId,
    correlation.tabId,
    correlation.documentId,
    correlation.viewportEpoch,
    correlation.viewport.width,
    correlation.viewport.height,
    correlation.viewport.deviceScaleFactor,
    correlation.viewport.pageX,
    correlation.viewport.pageY,
    correlation.viewport.zoom,
    correlation.visualRevision,
  ]);
}

import type { VisualTarget } from "@dancingai/inspection-contracts/values";
import type {
  CapturedVisualContext,
  CaptureVisualContextOptions,
  LayoutRelationAnalyzer,
  VisualAnomalyDetector,
} from "../contracts.js";
import { VisualCaptureError } from "../contracts.js";
import {
  captureScreenshot,
  type ScreenshotCaptureAnchor,
  type ScreenshotProvider,
  type ScreenshotTargetScopeV1,
} from "../screenshot/ScreenshotBoundary.js";

export interface VisualContextExtensionPorts {
  readonly relationAnalyzer: LayoutRelationAnalyzer;
  readonly anomalyDetector: VisualAnomalyDetector;
  readonly screenshotProvider?: ScreenshotProvider;
  readonly now: () => number;
}

/** Copied-context extension seam; it has no DOM access or request ownership. */
export async function finishVisualContextCapture(
  target: VisualTarget,
  context: CapturedVisualContext,
  options: CaptureVisualContextOptions,
  ports: VisualContextExtensionPorts,
  screenshotScope?: ScreenshotTargetScopeV1,
): Promise<CapturedVisualContext> {
  let result = context;
  ensureNotAborted(options.signal, target);
  if (options.includeRelations === true) {
    const analysis = ports.relationAnalyzer.analyzeEvidence;
    if (analysis !== undefined) {
      const value = await analysis.call(ports.relationAnalyzer, result, {
        ...(options.maxRelations === undefined ? {} : { maxRelations: options.maxRelations }),
      });
      const limitations = mergeLimitations(result.limitations, value.limitations);
      result = {
        ...result,
        relations: [...value.relations],
        ...(limitations === undefined ? {} : { limitations }),
      };
    } else {
      result = {
        ...result,
        relations: [
          ...(await ports.relationAnalyzer.analyze(result, {
            ...(options.maxRelations === undefined ? {} : { maxRelations: options.maxRelations }),
          })),
        ],
      };
    }
  }
  if (options.includeAnomalies === true) {
    const detection = ports.anomalyDetector.detectEvidence;
    if (detection !== undefined) {
      const value = await detection.call(ports.anomalyDetector, result, {
        ...(options.detectors === undefined ? {} : { detectors: options.detectors }),
        ...(options.maxAnomalies === undefined ? {} : { maxAnomalies: options.maxAnomalies }),
      });
      const limitations = mergeLimitations(result.limitations, value.limitations);
      result = {
        ...result,
        anomalies: [...value.anomalies],
        ...(limitations === undefined ? {} : { limitations }),
      };
    } else {
      result = {
        ...result,
        anomalies: [
          ...(await ports.anomalyDetector.detect(result, {
            ...(options.detectors === undefined ? {} : { detectors: options.detectors }),
            ...(options.maxAnomalies === undefined ? {} : { maxAnomalies: options.maxAnomalies }),
          })),
        ],
      };
    }
  }
  if (options.includeScreenshot === true) {
    const anchor = createScreenshotAnchor(
      target,
      result,
      options.screenshotCapture?.visualRevision ?? 0,
      screenshotScope,
      options.screenshotCapture?.correlation,
    );
    const outcome = await captureScreenshot(anchor, ports.screenshotProvider, {
      ...(options.signal === undefined ? {} : { signal: options.signal }),
      ...(options.screenshotCapture?.deadlineMs === undefined
        ? {}
        : { deadlineMs: options.screenshotCapture.deadlineMs }),
      ...(options.screenshotCapture?.isCurrent === undefined
        ? {}
        : { isCurrent: options.screenshotCapture.isCurrent }),
      now: ports.now,
    });
    if (outcome.status === "aborted") throw new VisualCaptureError("aborted", target);
    result =
      outcome.status === "captured"
        ? { ...result, screenshot: outcome.artifact.base64, screenshotOutcome: outcome }
        : { ...result, screenshotOutcome: outcome };
  }
  return result;
}

function createScreenshotAnchor(
  target: VisualTarget,
  context: CapturedVisualContext,
  visualRevision: number,
  screenshotScope: ScreenshotTargetScopeV1 | undefined,
  correlation: ScreenshotCaptureAnchor["correlation"],
): ScreenshotCaptureAnchor {
  const rect =
    target.type === "region"
      ? target.rect
      : (context.componentBox ?? { x: 0, y: 0, width: 0, height: 0 });
  return {
    target,
    viewport: context.viewport,
    rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    visualRevision,
    capturedAt: context.capturedAt,
    ...(screenshotScope === undefined ? {} : { scope: screenshotScope }),
    ...(correlation === undefined ? {} : { correlation }),
  };
}

function ensureNotAborted(signal: AbortSignal | undefined, target?: VisualTarget): void {
  if (signal?.aborted === true) {
    throw new VisualCaptureError("aborted", target);
  }
}

function mergeLimitations(
  existing: readonly string[] | undefined,
  additions: readonly string[],
): readonly string[] | undefined {
  if (additions.length === 0) return existing;
  return [...new Set([...(existing ?? []), ...additions])].sort();
}

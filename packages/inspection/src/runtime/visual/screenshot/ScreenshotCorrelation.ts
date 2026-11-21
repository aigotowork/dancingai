/** @aiPurpose Validate and freeze copied screenshot target and host correlation without retaining browser handles. */
import { isScreenshotComponentBasis, type Rect, type ScreenshotSampling, type ScreenshotComponentBasis, type VisualTarget } from "@dancingai/inspection-contracts/values";

export const SCREENSHOT_CORRELATION_LIMITS = {
  maxTokenLength: 128,
} as const;

export interface ScreenshotHostViewportV1 {
  readonly width: number;
  readonly height: number;
  readonly deviceScaleFactor: number;
  readonly pageX: number;
  readonly pageY: number;
  readonly zoom: number;
}

export interface ScreenshotCaptureCorrelationV1 {
  readonly schemaVersion: 1;
  readonly manifestId: string;
  readonly providerGeneration: number;
  readonly hostGeneration: number;
  readonly sessionId: string;
  readonly sessionEpoch: number;
  readonly browserInstanceId: string;
  readonly browserProduct: string;
  readonly browserVersion: string;
  readonly pageId: string;
  readonly tabId: string;
  readonly documentId: string;
  readonly viewportEpoch: number;
  readonly viewport: ScreenshotHostViewportV1;
  readonly visualRevision: number;
}

export type ScreenshotTargetScopeV1 =
  | { readonly kind: "explicit-region" }
  | { readonly kind: "single-render-root" }
  | ScreenshotComponentBasis;

export interface ScreenshotCaptureAnchor {
  readonly target: VisualTarget;
  readonly viewport: {
    readonly width: number;
    readonly height: number;
    readonly deviceScaleFactor: number;
  };
  /** Actual sampled viewport CSS rectangle, which may be only part of the component. */
  readonly rect: Rect;
  readonly sampling?: ScreenshotSampling;
  readonly visualRevision: number;
  readonly capturedAt: number;
  readonly scope?: ScreenshotTargetScopeV1;
  readonly correlation?: ScreenshotCaptureCorrelationV1;
}

export type ScreenshotHostValidationErrorCode =
  | "invalid-target-scope"
  | "malformed-correlation"
  | "correlation-mismatch"
  | "correlation-limit-exceeded";

export type ScreenshotHostAnchorValidation =
  | { readonly status: "unavailable"; readonly code: "target-unavailable" }
  | { readonly status: "error"; readonly code: ScreenshotHostValidationErrorCode };

export function validateHostAuthoritativeAnchor(
  anchor: ScreenshotCaptureAnchor,
): ScreenshotHostAnchorValidation | undefined {
  if (anchor.correlation === undefined) return undefined;
  const scopeValidation = validateTargetScope(anchor.target, anchor.scope);
  if (scopeValidation === "malformed") {
    return { status: "error", code: "invalid-target-scope" };
  }
  if (scopeValidation === "unproven") {
    return { status: "unavailable", code: "target-unavailable" };
  }
  const correlationValidation = validateCorrelation(anchor.correlation);
  if (correlationValidation !== undefined) {
    return { status: "error", code: correlationValidation };
  }
  if (
    anchor.correlation.visualRevision !== anchor.visualRevision ||
    anchor.correlation.viewport.width !== anchor.viewport.width ||
    anchor.correlation.viewport.height !== anchor.viewport.height ||
    anchor.correlation.viewport.deviceScaleFactor !== anchor.viewport.deviceScaleFactor
  ) {
    return { status: "error", code: "correlation-mismatch" };
  }
  if (!isRectWithinViewport(anchor.rect, anchor.viewport)) {
    return { status: "unavailable", code: "target-unavailable" };
  }
  if (anchor.target.type === "region" && !rectsEqual(anchor.target.rect, anchor.rect)) {
    return { status: "error", code: "correlation-mismatch" };
  }
  return undefined;
}

export function copyAndFreezeScreenshotAnchor(
  anchor: ScreenshotCaptureAnchor,
): ScreenshotCaptureAnchor {
  const copied: ScreenshotCaptureAnchor = {
    target: cloneTarget(anchor.target),
    viewport: {
      width: anchor.viewport.width,
      height: anchor.viewport.height,
      deviceScaleFactor: anchor.viewport.deviceScaleFactor,
    },
    rect: {
      x: anchor.rect.x,
      y: anchor.rect.y,
      width: anchor.rect.width,
      height: anchor.rect.height,
    },
    ...(anchor.sampling === undefined ? {} : { sampling: {
      kind: anchor.sampling.kind,
      componentRect: Object.freeze({ ...anchor.sampling.componentRect }),
      rect: Object.freeze({ ...anchor.sampling.rect }),
      viewport: Object.freeze({ ...anchor.sampling.viewport }),
      ...(anchor.sampling.basis === undefined ? {} : {
        basis: Object.freeze({ ...anchor.sampling.basis }),
      }),
    } }),
    visualRevision: anchor.visualRevision,
    capturedAt: anchor.capturedAt,
    ...(anchor.scope === undefined
      ? {}
      : { scope: { ...anchor.scope } }),
    ...(anchor.correlation === undefined
      ? {}
      : { correlation: copyCorrelation(anchor.correlation) }),
  };
  Object.freeze(copied.target.type === "region" ? copied.target.rect : copied.target);
  Object.freeze(copied.target);
  Object.freeze(copied.viewport);
  Object.freeze(copied.rect);
  if (copied.sampling !== undefined) Object.freeze(copied.sampling);
  if (copied.scope !== undefined) Object.freeze(copied.scope);
  if (copied.correlation !== undefined) {
    Object.freeze(copied.correlation.viewport);
    Object.freeze(copied.correlation);
  }
  return Object.freeze(copied);
}

function validateCorrelation(
  correlation: ScreenshotCaptureCorrelationV1,
): ScreenshotHostValidationErrorCode | undefined {
  if (!isExactRecord(correlation, CORRELATION_KEYS) || correlation.schemaVersion !== 1) {
    return "malformed-correlation";
  }
  for (const key of CORRELATION_TOKEN_KEYS) {
    const value = correlation[key];
    if (typeof value !== "string") return "malformed-correlation";
    if (value.length > SCREENSHOT_CORRELATION_LIMITS.maxTokenLength) {
      return "correlation-limit-exceeded";
    }
    if (!isSafeCorrelationToken(value, key)) return "malformed-correlation";
  }
  for (const key of CORRELATION_EPOCH_KEYS) {
    if (!isNonNegativeSafeInteger(correlation[key])) return "malformed-correlation";
  }
  if (
    !isExactRecord(correlation.viewport, HOST_VIEWPORT_KEYS) ||
    !isFinitePositive(correlation.viewport.width) ||
    !isFinitePositive(correlation.viewport.height) ||
    !isFinitePositive(correlation.viewport.deviceScaleFactor) ||
    !isFiniteNumber(correlation.viewport.pageX) ||
    !isFiniteNumber(correlation.viewport.pageY) ||
    !isFinitePositive(correlation.viewport.zoom)
  ) {
    return "malformed-correlation";
  }
  return undefined;
}

const CORRELATION_KEYS = [
  "schemaVersion",
  "manifestId",
  "providerGeneration",
  "hostGeneration",
  "sessionId",
  "sessionEpoch",
  "browserInstanceId",
  "browserProduct",
  "browserVersion",
  "pageId",
  "tabId",
  "documentId",
  "viewportEpoch",
  "viewport",
  "visualRevision",
] as const;

const CORRELATION_TOKEN_KEYS = [
  "manifestId",
  "sessionId",
  "browserInstanceId",
  "browserProduct",
  "browserVersion",
  "pageId",
  "tabId",
  "documentId",
] as const;

const CORRELATION_EPOCH_KEYS = [
  "providerGeneration",
  "hostGeneration",
  "sessionEpoch",
  "viewportEpoch",
  "visualRevision",
] as const;

const HOST_VIEWPORT_KEYS = [
  "width",
  "height",
  "deviceScaleFactor",
  "pageX",
  "pageY",
  "zoom",
] as const;

function validateTargetScope(
  target: VisualTarget,
  scope: ScreenshotTargetScopeV1 | undefined,
): "valid" | "unproven" | "malformed" {
  if (scope === undefined) return "unproven";
  if (
    !isScreenshotComponentBasis(scope) &&
    (!isExactRecord(scope, ["kind"]) ||
      (scope.kind !== "explicit-region" && scope.kind !== "single-render-root"))
  ) {
    return "malformed";
  }
  if (target.type === "component") {
    if (
      !isExactRecord(target, ["type", "componentId"]) ||
      typeof target.componentId !== "string" ||
      target.componentId.length === 0 ||
      target.componentId.length > 256
    ) {
      return "malformed";
    }
    return scope.kind === "single-render-root" || scope.kind === "rendered-descendant-dom" ? "valid" : "unproven";
  }
  if (target.type === "region") {
    if (
      !isExactRecord(target, ["type", "rect"]) ||
      !isExactRecord(target.rect, ["x", "y", "width", "height"])
    ) {
      return "malformed";
    }
    return scope.kind === "explicit-region" ? "valid" : "unproven";
  }
  return "unproven";
}

function isExactRecord(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

function isSafeCorrelationToken(
  value: string,
  key: (typeof CORRELATION_TOKEN_KEYS)[number],
): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127) return false;
  }
  if (
    value.length === 0 ||
    value.trim() !== value ||
    /(?:[a-z][a-z0-9+.-]*:\/\/|data:|file:|wss?:)/i.test(value)
  ) {
    return false;
  }
  if (key === "browserProduct" || key === "browserVersion") {
    return /^[A-Za-z0-9][A-Za-z0-9 ._()+-]*$/.test(value);
  }
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
}

function isNonNegativeSafeInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function isRectWithinViewport(rect: Rect, viewport: ScreenshotCaptureAnchor["viewport"]): boolean {
  return (
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.x + rect.width <= viewport.width &&
    rect.y + rect.height <= viewport.height
  );
}

function rectsEqual(left: Rect, right: Rect): boolean {
  return (
    left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height
  );
}

function copyCorrelation(
  correlation: ScreenshotCaptureCorrelationV1,
): ScreenshotCaptureCorrelationV1 {
  return {
    schemaVersion: 1,
    manifestId: correlation.manifestId,
    providerGeneration: correlation.providerGeneration,
    hostGeneration: correlation.hostGeneration,
    sessionId: correlation.sessionId,
    sessionEpoch: correlation.sessionEpoch,
    browserInstanceId: correlation.browserInstanceId,
    browserProduct: correlation.browserProduct,
    browserVersion: correlation.browserVersion,
    pageId: correlation.pageId,
    tabId: correlation.tabId,
    documentId: correlation.documentId,
    viewportEpoch: correlation.viewportEpoch,
    viewport: {
      width: correlation.viewport.width,
      height: correlation.viewport.height,
      deviceScaleFactor: correlation.viewport.deviceScaleFactor,
      pageX: correlation.viewport.pageX,
      pageY: correlation.viewport.pageY,
      zoom: correlation.viewport.zoom,
    },
    visualRevision: correlation.visualRevision,
  };
}

function cloneTarget(target: VisualTarget): VisualTarget {
  if (target.type === "component") {
    return { type: "component", componentId: target.componentId };
  }
  if (target.type === "element") return { type: "element", elementId: target.elementId };
  return {
    type: "region",
    rect: {
      x: target.rect.x,
      y: target.rect.y,
      width: target.rect.width,
      height: target.rect.height,
    },
  };
}

function isFiniteNumber(value: number): boolean {
  return Number.isFinite(value);
}

function isFinitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

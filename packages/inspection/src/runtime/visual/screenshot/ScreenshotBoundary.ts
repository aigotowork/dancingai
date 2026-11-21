/** @aiPurpose Admit one bounded image of the actual visible target and reject stale or malformed provider results. */
import { isScreenshotComponentBasis, isScreenshotSampling } from "@dancingai/inspection-contracts/values";
import {
  copyAndFreezeScreenshotAnchor,
  type ScreenshotCaptureAnchor,
  type ScreenshotCaptureCorrelationV1,
  type ScreenshotHostValidationErrorCode,
  validateHostAuthoritativeAnchor,
} from "./ScreenshotCorrelation.js";

export type {
  ScreenshotCaptureAnchor,
  ScreenshotCaptureCorrelationV1,
  ScreenshotHostViewportV1,
  ScreenshotTargetScopeV1,
} from "./ScreenshotCorrelation.js";

import { SCREENSHOT_CORRELATION_LIMITS } from "./ScreenshotCorrelation.js";

export const SCREENSHOT_LIMITS = {
  deadlineMs: 5_000,
  maxDimension: 4_096,
  maxPixels: 4_194_304,
  maxBase64Length: 262_144,
  maxErrorCodeLength: 96,
  maxErrorMessageLength: 512,
  maxCorrelationTokenLength: SCREENSHOT_CORRELATION_LIMITS.maxTokenLength,
} as const;

export type ScreenshotMimeType = "image/png" | "image/webp";

export interface ScreenshotCaptureRequest {
  readonly anchor: ScreenshotCaptureAnchor;
  readonly signal: AbortSignal;
  readonly deadlineAt: number;
}

export interface ScreenshotArtifactDraft {
  readonly mimeType: ScreenshotMimeType;
  readonly width: number;
  readonly height: number;
  readonly base64: string;
}

export type ScreenshotProviderOutcome =
  | { readonly status: "captured"; readonly artifact: ScreenshotArtifactDraft }
  | {
      readonly status: "unavailable";
      readonly code: "target-unavailable" | "permission-denied" | "capture-unsupported";
    }
  | { readonly status: "error"; readonly code: string; readonly message: string };

export interface ScreenshotProvider {
  (request: ScreenshotCaptureRequest): Promise<ScreenshotProviderOutcome>;
  /** DOM renderers may capture complete component bounds outside the viewport.
   * Host-authoritative screen capture always retains viewport sampling. */
  readonly componentCapture?: "full";
}

export type ScreenshotCaptureErrorCode =
  | "provider-failure"
  | "provider-error"
  | "invalid-provider-result"
  | "invalid-anchor"
  | "invalid-target-scope"
  | "malformed-correlation"
  | "correlation-mismatch"
  | "correlation-limit-exceeded"
  | "unsupported-mime-type"
  | "invalid-dimensions"
  | "pixel-limit-exceeded"
  | "payload-limit-exceeded"
  | "malformed-base64"
  | "mime-payload-mismatch"
  | "dimension-mismatch"
  | "incomplete-payload";

export type ScreenshotCaptureOutcome =
  | {
      readonly status: "captured";
      readonly anchor: ScreenshotCaptureAnchor;
      readonly artifact: ScreenshotArtifactDraft;
    }
  | {
      readonly status: "unavailable";
      readonly code:
        | "provider-not-registered"
        | "target-unavailable"
        | "permission-denied"
        | "capture-unsupported";
    }
  | {
      readonly status: "error";
      readonly code: ScreenshotCaptureErrorCode;
      readonly message: string;
    }
  | { readonly status: "timeout"; readonly code: "screenshot-timeout" }
  | { readonly status: "aborted"; readonly code: "capture-aborted" }
  | { readonly status: "stale"; readonly code: "stale-capture" };

export type ScreenshotAnchorFreshnessCheck = (
  anchor: ScreenshotCaptureAnchor,
) => boolean | Promise<boolean>;

export interface ScreenshotCaptureSelection {
  readonly visualRevision: number;
  /** Optional host-authoritative stamp; omission preserves legacy provider behavior. */
  readonly correlation?: ScreenshotCaptureCorrelationV1;
  readonly deadlineMs?: number;
  readonly isCurrent?: ScreenshotAnchorFreshnessCheck;
}

export interface ScreenshotBoundaryOptions {
  readonly signal?: AbortSignal;
  readonly deadlineMs?: number;
  readonly now?: () => number;
  readonly isCurrent?: ScreenshotAnchorFreshnessCheck;
}

type ArtifactValidation =
  | { readonly status: "captured"; readonly artifact: ScreenshotArtifactDraft }
  | {
      readonly status: "error";
      readonly code: ScreenshotCaptureErrorCode;
      readonly message: string;
    };

/** Runs one request-scoped provider call and validates the complete copied artifact. */
export async function captureScreenshot(
  anchor: ScreenshotCaptureAnchor,
  provider: ScreenshotProvider | undefined,
  options: ScreenshotBoundaryOptions = {},
): Promise<ScreenshotCaptureOutcome> {
  if (options.signal?.aborted === true) return abortedOutcome();
  if (anchor.target.type === "component" &&
      (anchor.rect.width === 0 || anchor.rect.height === 0)) {
    return { status: "unavailable", code: "target-unavailable" };
  }
  if (!isValidAnchor(anchor)) return screenshotError("invalid-anchor", "Invalid capture anchor");
  if (anchor.scope?.kind === "rendered-descendant-dom" &&
      (anchor.target.type !== "component" || !isScreenshotComponentBasis(anchor.scope) ||
       (anchor.sampling !== undefined &&
        (anchor.sampling.basis?.kind !== anchor.scope.kind ||
         anchor.sampling.basis.rootCount !== anchor.scope.rootCount)))) {
    return screenshotError("invalid-target-scope", "Invalid rendered component scope");
  }
  if (anchor.sampling !== undefined && (!isScreenshotSampling(anchor.sampling) ||
      anchor.target.type !== "component" ||
      !sameRect(anchor.rect, anchor.sampling.rect) ||
      anchor.viewport.width !== anchor.sampling.viewport.width ||
      anchor.viewport.height !== anchor.sampling.viewport.height ||
      anchor.viewport.deviceScaleFactor !== anchor.sampling.viewport.deviceScaleFactor)) {
    return screenshotError("invalid-anchor", "Invalid screenshot sampling geometry");
  }
  if (anchor.target.type === "component" && anchor.sampling === undefined) {
    const x = Math.max(0, anchor.rect.x), y = Math.max(0, anchor.rect.y);
    const full = provider?.componentCapture === "full" && anchor.correlation === undefined;
    const rect = full ? anchor.rect : { x, y,
      width: Math.min(anchor.viewport.width, anchor.rect.x + anchor.rect.width) - x,
      height: Math.min(anchor.viewport.height, anchor.rect.y + anchor.rect.height) - y,
    };
    if (rect.width <= 0 || rect.height <= 0) {
      return { status: "unavailable", code: "target-unavailable" };
    }
    anchor = { ...anchor, rect, sampling: {
      kind: full ? "component-full" : "component-viewport-intersection",
      componentRect: anchor.rect, rect, viewport: anchor.viewport,
      ...(anchor.scope?.kind === "rendered-descendant-dom" ? { basis: anchor.scope } : {}),
    } };
  }
  const hostValidation = validateHostAuthoritativeAnchor(anchor);
  if (hostValidation?.status === "unavailable") return hostValidation;
  if (hostValidation?.status === "error") {
    return screenshotError(hostValidation.code, hostValidationMessage(hostValidation.code));
  }
  if (provider === undefined) {
    return { status: "unavailable", code: "provider-not-registered" };
  }

  const copiedAnchor = copyAndFreezeScreenshotAnchor(anchor);

  const deadlineMs = normalizeDeadline(options.deadlineMs);
  if (deadlineMs === 0) return timeoutOutcome();
  const controller = new AbortController();
  const now = options.now ?? Date.now;
  const deadlineAt = safeNow(now) + deadlineMs;
  let timedOut = false;
  let callerAborted = false;
  let finishInterrupt: ((outcome: ScreenshotCaptureOutcome) => void) | undefined;
  const interrupt = new Promise<ScreenshotCaptureOutcome>((resolve) => {
    finishInterrupt = resolve;
  });
  const abortListener = (): void => {
    callerAborted = true;
    controller.abort();
    finishInterrupt?.(abortedOutcome());
  };
  options.signal?.addEventListener("abort", abortListener, { once: true });
  if (options.signal?.aborted) abortListener();
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
    finishInterrupt?.(timeoutOutcome());
  }, deadlineMs);

  const operation = runProviderCapture(
    copiedAnchor,
    provider,
    { anchor: copiedAnchor, signal: controller.signal, deadlineAt },
    options.isCurrent,
  );
  try {
    const outcome = await Promise.race([operation, interrupt]);
    if (callerAborted) return abortedOutcome();
    if (timedOut) return timeoutOutcome();
    return outcome;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", abortListener);
  }
}

async function runProviderCapture(
  anchor: ScreenshotCaptureAnchor,
  provider: ScreenshotProvider,
  request: ScreenshotCaptureRequest,
  isCurrent: ScreenshotAnchorFreshnessCheck | undefined,
): Promise<ScreenshotCaptureOutcome> {
  let providerOutcome: ScreenshotProviderOutcome;
  try {
    providerOutcome = await provider(request);
  } catch (error) {
    return screenshotError("provider-failure", errorMessage(error));
  }
  if (request.signal.aborted) return abortedOutcome();
  if (!isProviderOutcome(providerOutcome)) {
    return screenshotError("invalid-provider-result", "Provider returned an invalid outcome");
  }
  if (providerOutcome.status === "unavailable") return { ...providerOutcome };
  if (providerOutcome.status === "error") {
    const code = truncateText(providerOutcome.code, SCREENSHOT_LIMITS.maxErrorCodeLength);
    const message = truncateText(providerOutcome.message, SCREENSHOT_LIMITS.maxErrorMessageLength);
    return screenshotError("provider-error", `${code}: ${message}`);
  }
  const artifactOutcome = validateArtifact(providerOutcome.artifact);
  if (artifactOutcome.status !== "captured") return artifactOutcome;
  const hostValidation = validateHostAuthoritativeAnchor(anchor);
  if (hostValidation !== undefined) return staleOutcome();
  if (isCurrent !== undefined) {
    try {
      if (!(await isCurrent(anchor))) return staleOutcome();
    } catch {
      return staleOutcome();
    }
  }
  if (request.signal.aborted) return abortedOutcome();
  return {
    status: "captured",
    anchor: copyAndFreezeScreenshotAnchor(anchor),
    artifact: artifactOutcome.artifact,
  };
}

function validateArtifact(artifact: unknown): ArtifactValidation {
  if (!isArtifactShape(artifact)) {
    return screenshotError("invalid-provider-result", "Provider returned an invalid artifact");
  }
  if (artifact.mimeType !== "image/png" && artifact.mimeType !== "image/webp") {
    return screenshotError("unsupported-mime-type", "Screenshot MIME type is unsupported");
  }
  const { width, height } = artifact;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > SCREENSHOT_LIMITS.maxDimension ||
    height > SCREENSHOT_LIMITS.maxDimension
  ) {
    return screenshotError("invalid-dimensions", "Screenshot dimensions are out of bounds");
  }
  if (width * height > SCREENSHOT_LIMITS.maxPixels) {
    return screenshotError("pixel-limit-exceeded", "Screenshot pixel count exceeds the limit");
  }
  if (artifact.base64.length > SCREENSHOT_LIMITS.maxBase64Length) {
    return screenshotError("payload-limit-exceeded", "Screenshot payload exceeds the limit");
  }
  const bytes = decodeBase64(artifact.base64);
  if (bytes === undefined) {
    return screenshotError("malformed-base64", "Screenshot payload is not canonical base64");
  }
  const image = inspectImage(bytes, artifact.mimeType);
  if (image.status === "error") return screenshotError(image.code, image.message);
  if (image.width !== width || image.height !== height) {
    return screenshotError("dimension-mismatch", "Screenshot metadata does not match payload");
  }
  return {
    status: "captured",
    artifact: {
      mimeType: artifact.mimeType,
      width,
      height,
      base64: artifact.base64,
    },
  };
}

function inspectImage(
  bytes: Uint8Array,
  mimeType: ScreenshotMimeType,
):
  | { readonly status: "ok"; readonly width: number; readonly height: number }
  | {
      readonly status: "error";
      readonly code: "mime-payload-mismatch" | "incomplete-payload";
      readonly message: string;
    } {
  return mimeType === "image/png" ? inspectPng(bytes) : inspectWebp(bytes);
}

function inspectPng(bytes: Uint8Array): ReturnType<typeof inspectImage> {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 33 || !signature.every((value, index) => bytes[index] === value)) {
    return {
      status: "error",
      code: "mime-payload-mismatch",
      message: "PNG signature is missing",
    };
  }
  let offset = 8;
  let width: number | undefined;
  let height: number | undefined;
  let firstChunk = true;
  while (offset + 12 <= bytes.length) {
    const length = readUint32(bytes, offset);
    const type = ascii(bytes, offset + 4, 4);
    const dataStart = offset + 8;
    const chunkEnd = dataStart + length + 4;
    if (chunkEnd > bytes.length) {
      return { status: "error", code: "incomplete-payload", message: "PNG chunk is incomplete" };
    }
    if (firstChunk) {
      if (type !== "IHDR" || length !== 13) {
        return {
          status: "error",
          code: "mime-payload-mismatch",
          message: "PNG IHDR chunk is missing",
        };
      }
      width = readUint32(bytes, dataStart);
      height = readUint32(bytes, dataStart + 4);
      firstChunk = false;
    }
    if (type === "IEND") {
      if (
        length !== 0 ||
        chunkEnd !== bytes.length ||
        width === undefined ||
        height === undefined
      ) {
        return {
          status: "error",
          code: "incomplete-payload",
          message: "PNG payload does not end at IEND",
        };
      }
      return { status: "ok", width, height };
    }
    offset = chunkEnd;
  }
  return { status: "error", code: "incomplete-payload", message: "PNG IEND is missing" };
}

function inspectWebp(bytes: Uint8Array): ReturnType<typeof inspectImage> {
  if (bytes.length < 30 || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP") {
    return {
      status: "error",
      code: "mime-payload-mismatch",
      message: "WebP RIFF signature is missing",
    };
  }
  if (readUint32LittleEndian(bytes, 4) + 8 !== bytes.length) {
    return { status: "error", code: "incomplete-payload", message: "WebP RIFF size is invalid" };
  }
  let offset = 12;
  let dimensions: { readonly width: number; readonly height: number } | undefined;
  while (offset + 8 <= bytes.length) {
    const type = ascii(bytes, offset, 4);
    const length = readUint32LittleEndian(bytes, offset + 4);
    const dataStart = offset + 8;
    const chunkEnd = dataStart + length;
    const paddedEnd = chunkEnd + (length % 2);
    if (paddedEnd > bytes.length) {
      return { status: "error", code: "incomplete-payload", message: "WebP chunk is incomplete" };
    }
    dimensions ??= readWebpDimensions(bytes, type, dataStart, length);
    offset = paddedEnd;
  }
  if (offset !== bytes.length || dimensions === undefined) {
    return {
      status: "error",
      code: "incomplete-payload",
      message: "WebP dimensions or final chunk are missing",
    };
  }
  return { status: "ok", ...dimensions };
}

function readWebpDimensions(
  bytes: Uint8Array,
  type: string,
  start: number,
  length: number,
): { readonly width: number; readonly height: number } | undefined {
  if (type === "VP8X" && length >= 10) {
    return {
      width: 1 + readUint24LittleEndian(bytes, start + 4),
      height: 1 + readUint24LittleEndian(bytes, start + 7),
    };
  }
  if (type === "VP8L" && length >= 5 && bytes[start] === 47) {
    const b1 = bytes[start + 1] ?? 0;
    const b2 = bytes[start + 2] ?? 0;
    const b3 = bytes[start + 3] ?? 0;
    const b4 = bytes[start + 4] ?? 0;
    return {
      width: 1 + ((b1 | (b2 << 8)) & 0x3fff),
      height: 1 + (((b2 >> 6) | (b3 << 2) | (b4 << 10)) & 0x3fff),
    };
  }
  if (
    type === "VP8 " &&
    length >= 10 &&
    bytes[start + 3] === 157 &&
    bytes[start + 4] === 1 &&
    bytes[start + 5] === 42
  ) {
    return {
      width: ((bytes[start + 6] ?? 0) | ((bytes[start + 7] ?? 0) << 8)) & 0x3fff,
      height: ((bytes[start + 8] ?? 0) | ((bytes[start + 9] ?? 0) << 8)) & 0x3fff,
    };
  }
  return undefined;
}

function decodeBase64(value: string): Uint8Array | undefined {
  if (
    value.length === 0 ||
    value.length % 4 !== 0 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)
  ) {
    return undefined;
  }
  try {
    const decoded = atob(value);
    const bytes = new Uint8Array(decoded.length);
    for (let index = 0; index < decoded.length; index += 1)
      bytes[index] = decoded.charCodeAt(index);
    return btoa(decoded) === value ? bytes : undefined;
  } catch {
    return undefined;
  }
}

function isValidAnchor(anchor: ScreenshotCaptureAnchor): boolean {
  return (
    isFinitePositive(anchor.viewport.width) &&
    isFinitePositive(anchor.viewport.height) &&
    isFinitePositive(anchor.viewport.deviceScaleFactor) &&
    isFiniteNumber(anchor.rect.x) &&
    isFiniteNumber(anchor.rect.y) &&
    isFinitePositive(anchor.rect.width) &&
    isFinitePositive(anchor.rect.height) &&
    Number.isSafeInteger(anchor.visualRevision) &&
    anchor.visualRevision >= 0 &&
    isFiniteNumber(anchor.capturedAt)
  );
}

function isProviderOutcome(value: unknown): value is ScreenshotProviderOutcome {
  if (typeof value !== "object" || value === null || !("status" in value)) return false;
  const outcome = value as Record<string, unknown>;
  if (outcome.status === "captured") return typeof outcome.artifact === "object";
  if (outcome.status === "unavailable") {
    return (
      outcome.code === "target-unavailable" ||
      outcome.code === "permission-denied" ||
      outcome.code === "capture-unsupported"
    );
  }
  return (
    outcome.status === "error" &&
    typeof outcome.code === "string" &&
    typeof outcome.message === "string"
  );
}

function isArtifactShape(value: unknown): value is {
  readonly mimeType: unknown;
  readonly width: number;
  readonly height: number;
  readonly base64: string;
} {
  if (typeof value !== "object" || value === null) return false;
  const artifact = value as Record<string, unknown>;
  return (
    typeof artifact.width === "number" &&
    typeof artifact.height === "number" &&
    typeof artifact.base64 === "string"
  );
}

function screenshotError(
  code: ScreenshotCaptureErrorCode,
  message: string,
): Extract<ScreenshotCaptureOutcome, { readonly status: "error" }> {
  return {
    status: "error",
    code,
    message: truncateText(message, SCREENSHOT_LIMITS.maxErrorMessageLength),
  };
}

function hostValidationMessage(code: ScreenshotHostValidationErrorCode): string {
  switch (code) {
    case "invalid-target-scope":
      return "Invalid Screenshot target scope";
    case "correlation-mismatch":
      return "Screenshot host correlation does not match";
    case "correlation-limit-exceeded":
      return "Screenshot host correlation exceeds the limit";
    case "malformed-correlation":
      return "Invalid Screenshot host correlation";
  }
}

function timeoutOutcome(): ScreenshotCaptureOutcome {
  return { status: "timeout", code: "screenshot-timeout" };
}

function abortedOutcome(): ScreenshotCaptureOutcome {
  return { status: "aborted", code: "capture-aborted" };
}

function staleOutcome(): ScreenshotCaptureOutcome {
  return { status: "stale", code: "stale-capture" };
}

function normalizeDeadline(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return SCREENSHOT_LIMITS.deadlineMs;
  return Math.min(SCREENSHOT_LIMITS.deadlineMs, Math.max(0, Math.floor(value)));
}

function safeNow(now: () => number): number {
  try {
    const value = now();
    return Number.isFinite(value) ? value : Date.now();
  } catch {
    return Date.now();
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message.length > 0
    ? error.message
    : "Screenshot provider failed";
}

function truncateText(value: string, limit: number): string {
  return value.length <= limit ? value : value.slice(0, limit);
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  let result = "";
  for (let index = 0; index < length; index += 1)
    result += String.fromCharCode(bytes[start + index] ?? 0);
  return result;
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] ?? 0) * 0x1000000 +
      ((bytes[offset + 1] ?? 0) << 16) +
      ((bytes[offset + 2] ?? 0) << 8) +
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

function readUint32LittleEndian(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] ?? 0) +
      ((bytes[offset + 1] ?? 0) << 8) +
      ((bytes[offset + 2] ?? 0) << 16) +
      (bytes[offset + 3] ?? 0) * 0x1000000) >>>
    0
  );
}

function readUint24LittleEndian(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) + ((bytes[offset + 1] ?? 0) << 8) + ((bytes[offset + 2] ?? 0) << 16);
}

function isFiniteNumber(value: number): boolean {
  return Number.isFinite(value);
}

function isFinitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function sameRect(left: ScreenshotCaptureAnchor["rect"], right: ScreenshotCaptureAnchor["rect"]): boolean {
  return left.x === right.x && left.y === right.y && left.width === right.width && left.height === right.height;
}

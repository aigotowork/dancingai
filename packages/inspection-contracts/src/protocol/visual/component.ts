import {GetComponentBoxParamsSchema, VisualBoxSchema, CaptureVisualContextParamsSchema, VisualViewportSchema, VisualStyleSourceSchema, GetComputedStyleParamsSchema, GetStyleSourcesParamsSchema} from "../schema/visual.js";
import {
  hasOnlyKeys,
  hasOptionalBoolean,
  hasOptionalLimit,
  isBoundedNonEmptyString,
  isCanonicalBoundedString,
  isComponentIdInput,
  isExactComponentParams,
  isFiniteNumber,
  isNonNegativeFiniteNumber,
  isNonNegativeSafeInteger,
  isPlainRecord,
  isPositiveFiniteNumber,
  MAX_IDENTIFIER_LENGTH,
  normalizeComponentIdParams,
  normalizedComponentId,
} from "../internal/validation.js";
import { RPC_ERROR_CODES, RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import { isJsonValue } from "../transport/json.js";
import {
  hasOnlyRequestedCssProperties,
  isCanonicalCssProperty,
  isCanonicalCssPropertyCollection,
} from "./css.js";

export interface VisualRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type VisualViewport = import("zod").infer<typeof import("../schema/visual.js").VisualViewportSchema>;

export type VisualBox = import("zod").infer<typeof import("../schema/visual.js").VisualBoxSchema>;

export type VisualComputedStyle = import("zod").infer<typeof import("../schema/visual.js").VisualComputedStyleSchema>;

export type VisualStyleSourceReason = import("zod").infer<typeof import("../schema/visual.js").VisualStyleSourceReasonSchema>;

export type VisualStyleSource = import("zod").infer<typeof import("../schema/visual.js").VisualStyleSourceSchema>;

export type GetComponentBoxParams = import("zod").infer<typeof import("../schema/visual.js").GetComponentBoxParamsSchema>;

export type GetComponentBoxResult = import("zod").infer<typeof import("../schema/visual.js").GetComponentBoxResultSchema>;

export type CaptureVisualContextParams = import("zod").infer<typeof import("../schema/visual.js").CaptureVisualContextParamsSchema>;

export type CaptureVisualContextResult = import("zod").infer<typeof import("../schema/visual.js").CaptureVisualContextResultSchema>;

export type GetComputedStyleParams = import("zod").infer<typeof import("../schema/visual.js").GetComputedStyleParamsSchema>;

export type GetComputedStyleResult = import("zod").infer<typeof import("../schema/visual.js").GetComputedStyleResultSchema>;

export type GetStyleSourcesParams = import("zod").infer<typeof import("../schema/visual.js").GetStyleSourcesParamsSchema>;

export type GetStyleSourcesResult = import("zod").infer<typeof import("../schema/visual.js").GetStyleSourcesResultSchema>;

export type VisualMethod =
  | "get_component_box"
  | "capture_visual_context"
  | "get_computed_style"
  | "get_style_sources";

export const MAX_VISUAL_BOXES = 64;
export const MAX_VISUAL_CSS_PROPERTIES = 32;
export const MAX_VISUAL_STYLE_SOURCES = 32;
export const MAX_VISUAL_SOURCE_DECLARATIONS = 24;
export const MAX_VISUAL_TEXT_LENGTH = 96;
export const MAX_VISUAL_CSS_VALUE_LENGTH = 512;
export const MAX_VISUAL_SNAPSHOT_ID_LENGTH = 256;

const VISUAL_METHOD_SET: ReadonlySet<string> = new Set([
  RPC_METHODS.getComponentBox,
  RPC_METHODS.captureVisualContext,
  RPC_METHODS.getComputedStyle,
  RPC_METHODS.getStyleSources,
]);
const VISUAL_STYLE_SOURCE_REASON_SET: ReadonlySet<string> = new Set([
  "no-matching-rule",
  "stylesheet-unavailable",
  "computed-style-unavailable",
]);

export function isVisualMethod(value: unknown): value is VisualMethod {
  return typeof value === "string" && VISUAL_METHOD_SET.has(value);
}

export function isVisualRect(value: unknown): value is VisualRect {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["x", "y", "width", "height"]) &&
      isFiniteNumber(value.x) &&
      isFiniteNumber(value.y) &&
      isNonNegativeFiniteNumber(value.width) &&
      isNonNegativeFiniteNumber(value.height)
    );
  } catch {
    return false;
  }
}

export function checkVisualViewportConstraints(value: unknown): value is VisualViewport {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["width", "height", "deviceScaleFactor"]) &&
      isNonNegativeFiniteNumber(value.width) &&
      isNonNegativeFiniteNumber(value.height) &&
      isPositiveFiniteNumber(value.deviceScaleFactor)
    );
  } catch {
    return false;
  }
}

export function checkVisualBoxConstraints(value: unknown): value is VisualBox {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["id", "label", "visible", "x", "y", "width", "height"]) &&
      isCanonicalBoundedString(value.id, MAX_IDENTIFIER_LENGTH) &&
      (!Object.hasOwn(value, "label") ||
        isCanonicalBoundedString(value.label, MAX_VISUAL_TEXT_LENGTH)) &&
      typeof value.visible === "boolean" &&
      isFiniteNumber(value.x) &&
      isFiniteNumber(value.y) &&
      isNonNegativeFiniteNumber(value.width) &&
      isNonNegativeFiniteNumber(value.height)
    );
  } catch {
    return false;
  }
}

export function isVisualComputedStyle(
  value: unknown,
  maximumProperties = MAX_VISUAL_CSS_PROPERTIES,
): value is VisualComputedStyle {
  try {
    if (!isPlainRecord(value) || !isJsonValue(value)) return false;
    const entries = Object.entries(value);
    const limit = Math.min(maximumProperties, MAX_VISUAL_CSS_PROPERTIES);
    return (
      Number.isSafeInteger(limit) &&
      limit >= 0 &&
      entries.length <= limit &&
      entries.every(
        ([property, cssValue]) =>
          isCanonicalCssProperty(property, MAX_VISUAL_TEXT_LENGTH) &&
          isCanonicalBoundedString(cssValue, MAX_VISUAL_CSS_VALUE_LENGTH),
      )
    );
  } catch {
    return false;
  }
}

export function checkVisualStyleSourceConstraints(value: unknown): value is VisualStyleSource {
  try {
    if (!isPlainRecord(value) || !isJsonValue(value)) return false;
    if (value.type === "inline") {
      return (
        value.provenance === "evidenced" &&
        hasOnlyKeys(value, ["type", "provenance", "declarations"]) &&
        hasNonEmptyVisualComputedStyle(value.declarations, MAX_VISUAL_SOURCE_DECLARATIONS)
      );
    }
    if (value.type === "class" || value.type === "stylesheet") {
      return (
        value.provenance === "evidenced" &&
        hasOnlyKeys(value, ["type", "provenance", "selector", "declarations"]) &&
        isCanonicalBoundedString(value.selector, MAX_VISUAL_TEXT_LENGTH) &&
        hasNonEmptyVisualComputedStyle(value.declarations, MAX_VISUAL_SOURCE_DECLARATIONS)
      );
    }
    return (
      value.type === "unknown" &&
      value.provenance === "unresolved" &&
      hasOnlyKeys(value, ["type", "provenance", "reason", "declarations"]) &&
      typeof value.reason === "string" &&
      VISUAL_STYLE_SOURCE_REASON_SET.has(value.reason) &&
      (!Object.hasOwn(value, "declarations") ||
        hasNonEmptyVisualComputedStyle(value.declarations, MAX_VISUAL_SOURCE_DECLARATIONS))
    );
  } catch {
    return false;
  }
}

export function checkGetComponentBoxParamsConstraints(value: unknown): value is GetComponentBoxParams {
  return isJsonValue(value) && isExactComponentParams(value);
}

export function isGetComponentBoxResult(
  value: unknown,
  params: GetComponentBoxParams,
): value is GetComponentBoxResult {
  try {
    if (!checkGetComponentBoxParamsConstraints(params)) return false;
    const componentId = normalizedComponentId(params);
    return (
      componentId !== undefined &&
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["componentId", "box", "capturedAt"]) &&
      value.componentId === componentId &&
      checkVisualBoxConstraints(value.box) &&
      value.box.id === componentId &&
      isNonNegativeSafeInteger(value.capturedAt)
    );
  } catch {
    return false;
  }
}

export function checkCaptureVisualContextParamsConstraints(value: unknown): value is CaptureVisualContextParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, [
        "componentId",
        "includeChildren",
        "includeDom",
        "includeComputedStyle",
        "includeStyleSources",
        "maxBoxes",
        "maxCssProperties",
      ]) &&
      isComponentIdInput(value.componentId) &&
      hasOptionalBoolean(value, "includeChildren") &&
      hasOptionalBoolean(value, "includeDom") &&
      hasOptionalBoolean(value, "includeComputedStyle") &&
      hasOptionalBoolean(value, "includeStyleSources") &&
      hasOptionalLimit(value, "maxBoxes", MAX_VISUAL_BOXES) &&
      hasOptionalLimit(value, "maxCssProperties", MAX_VISUAL_CSS_PROPERTIES)
    );
  } catch {
    return false;
  }
}

export function isCaptureVisualContextResult(
  value: unknown,
  params: CaptureVisualContextParams,
): value is CaptureVisualContextResult {
  try {
    if (!checkCaptureVisualContextParamsConstraints(params)) return false;
    const componentId = normalizedComponentId(params);
    if (
      componentId === undefined ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyKeys(value, [
        "componentId",
        "snapshotId",
        "viewport",
        "componentBox",
        "childBoxes",
        "domBoxes",
        "computedStyle",
        "styleSources",
        "capturedAt",
      ]) ||
      value.componentId !== componentId ||
      !isCanonicalBoundedString(value.snapshotId, MAX_VISUAL_SNAPSHOT_ID_LENGTH) ||
      !checkVisualViewportConstraints(value.viewport) ||
      !checkVisualBoxConstraints(value.componentBox) ||
      value.componentBox.id !== componentId ||
      !isNonNegativeSafeInteger(value.capturedAt)
    ) {
      return false;
    }
    const boxLimit = params.maxBoxes ?? MAX_VISUAL_BOXES;
    const cssLimit = params.maxCssProperties ?? MAX_VISUAL_CSS_PROPERTIES;
    return (
      validateOptionalVisualBoxes(
        value,
        "childBoxes",
        boxLimit,
        params.includeChildren !== false,
      ) &&
      validateOptionalVisualBoxes(value, "domBoxes", boxLimit, params.includeDom !== false) &&
      validateOptionalComputedStyle(
        value,
        "computedStyle",
        cssLimit,
        params.includeComputedStyle !== false,
      ) &&
      validateOptionalStyleSources(
        value,
        params.includeStyleSources === true,
        isPlainRecord(value.computedStyle) ? Object.keys(value.computedStyle) : undefined,
      )
    );
  } catch {
    return false;
  }
}

export function checkGetComputedStyleParamsConstraints(value: unknown): value is GetComputedStyleParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, [
        "componentId",
        "properties",
        "includeCustomProperties",
        "maxProperties",
      ]) &&
      isComponentIdInput(value.componentId) &&
      hasOptionalCssProperties(value, "properties") &&
      hasOptionalBoolean(value, "includeCustomProperties") &&
      hasOptionalLimit(value, "maxProperties", MAX_VISUAL_CSS_PROPERTIES) &&
      (value.includeCustomProperties === true || !containsCustomProperties(value.properties))
    );
  } catch {
    return false;
  }
}

export function isGetComputedStyleResult(
  value: unknown,
  params: GetComputedStyleParams,
): value is GetComputedStyleResult {
  try {
    if (!checkGetComputedStyleParamsConstraints(params)) return false;
    const componentId = normalizedComponentId(params);
    const propertyLimit = params.maxProperties ?? MAX_VISUAL_CSS_PROPERTIES;
    return (
      componentId !== undefined &&
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["componentId", "computedStyle", "capturedAt"]) &&
      value.componentId === componentId &&
      isVisualComputedStyle(value.computedStyle, propertyLimit) &&
      hasOnlyRequestedCssProperties(value.computedStyle, params.properties) &&
      isNonNegativeSafeInteger(value.capturedAt)
    );
  } catch {
    return false;
  }
}

export function checkGetStyleSourcesParamsConstraints(value: unknown): value is GetStyleSourcesParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["componentId", "properties", "maxSources"]) &&
      isComponentIdInput(value.componentId) &&
      hasOptionalCssProperties(value, "properties") &&
      hasOptionalLimit(value, "maxSources", MAX_VISUAL_STYLE_SOURCES)
    );
  } catch {
    return false;
  }
}

export function isGetStyleSourcesResult(
  value: unknown,
  params: GetStyleSourcesParams,
): value is GetStyleSourcesResult {
  try {
    if (!checkGetStyleSourcesParamsConstraints(params)) return false;
    const componentId = normalizedComponentId(params);
    const sourceLimit = params.maxSources ?? MAX_VISUAL_STYLE_SOURCES;
    return (
      componentId !== undefined &&
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["componentId", "styleSources", "capturedAt"]) &&
      value.componentId === componentId &&
      isVisualStyleSourceCollection(value.styleSources, sourceLimit, params.properties) &&
      isNonNegativeSafeInteger(value.capturedAt)
    );
  } catch {
    return false;
  }
}

type ValidatedVisualRequest =
  | { ok: true; method: "get_component_box"; params: GetComponentBoxParams }
  | { ok: true; method: "capture_visual_context"; params: CaptureVisualContextParams }
  | { ok: true; method: "get_computed_style"; params: GetComputedStyleParams }
  | { ok: true; method: "get_style_sources"; params: GetStyleSourcesParams };

export function validateVisualRequest(
  request: RpcRequest,
): ValidatedVisualRequest | { ok: false; error: RpcError } {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (!isVisualMethod(request.method)) {
      return {
        ok: false,
        error: { code: RPC_ERROR_CODES.methodNotFound, message: "Method is not visual" },
      };
    }
    if (!isBoundedNonEmptyString(request.sessionId, MAX_IDENTIFIER_LENGTH)) {
      return invalidParamsResult("Visual request requires a sessionId");
    }
    const input = Object.hasOwn(request, "params") ? request.params : undefined;
    switch (request.method) {
      case RPC_METHODS.getComponentBox:
        if (!isGetComponentBoxParams(input)) return invalidParamsResult("Invalid box params");
        return { ok: true, method: request.method, params: normalizeComponentIdParams(input) };
      case RPC_METHODS.captureVisualContext:
        if (!isCaptureVisualContextParams(input)) {
          return invalidParamsResult("Invalid visual context params");
        }
        return { ok: true, method: request.method, params: normalizeComponentIdParams(input) };
      case RPC_METHODS.getComputedStyle:
        if (!isGetComputedStyleParams(input)) {
          return invalidParamsResult("Invalid computed style params");
        }
        return { ok: true, method: request.method, params: normalizeComponentIdParams(input) };
      case RPC_METHODS.getStyleSources:
        if (!isGetStyleSourcesParams(input)) {
          return invalidParamsResult("Invalid style source params");
        }
        return { ok: true, method: request.method, params: normalizeComponentIdParams(input) };
    }
  } catch {
    return invalidParamsResult("Invalid visual request");
  }
}

function hasOptionalCssProperties(record: Record<string, unknown>, key: string): boolean {
  if (!Object.hasOwn(record, key)) return true;
  return isCanonicalCssPropertyCollection(
    record[key],
    MAX_VISUAL_CSS_PROPERTIES,
    MAX_VISUAL_TEXT_LENGTH,
  );
}

function containsCustomProperties(value: unknown): boolean {
  return Array.isArray(value) && value.some((property) => property.startsWith("--"));
}

function hasNonEmptyVisualComputedStyle(value: unknown, maximumProperties: number): boolean {
  return (
    isVisualComputedStyle(value, maximumProperties) &&
    isPlainRecord(value) &&
    Object.keys(value).length > 0
  );
}

function isVisualBoxCollection(value: unknown, maximumBoxes: number): value is VisualBox[] {
  const limit = Math.min(maximumBoxes, MAX_VISUAL_BOXES);
  if (!Number.isSafeInteger(limit) || limit < 0 || !Array.isArray(value) || value.length > limit) {
    return false;
  }
  const ids = new Set<string>();
  for (const box of value) {
    if (!checkVisualBoxConstraints(box) || ids.has(box.id)) return false;
    ids.add(box.id);
  }
  return true;
}

function validateOptionalVisualBoxes(
  record: Record<string, unknown>,
  key: "childBoxes" | "domBoxes",
  maximumBoxes: number,
  allowed: boolean,
): boolean {
  if (!Object.hasOwn(record, key)) return true;
  return allowed && isVisualBoxCollection(record[key], maximumBoxes);
}

function validateOptionalComputedStyle(
  record: Record<string, unknown>,
  key: "computedStyle",
  maximumProperties: number,
  allowed: boolean,
): boolean {
  if (!Object.hasOwn(record, key)) return true;
  return allowed && isVisualComputedStyle(record[key], maximumProperties);
}

function validateOptionalStyleSources(
  record: Record<string, unknown>,
  allowed: boolean,
  requestedProperties: readonly string[] | undefined,
): boolean {
  if (!Object.hasOwn(record, "styleSources")) return true;
  return (
    allowed &&
    isVisualStyleSourceCollection(
      record.styleSources,
      MAX_VISUAL_STYLE_SOURCES,
      requestedProperties,
    )
  );
}

function isVisualStyleSourceCollection(
  value: unknown,
  maximumSources: number,
  requestedProperties: readonly string[] | undefined,
): value is VisualStyleSource[] {
  const limit = Math.min(maximumSources, MAX_VISUAL_STYLE_SOURCES);
  return (
    Number.isSafeInteger(limit) &&
    limit >= 0 &&
    Array.isArray(value) &&
    value.length <= limit &&
    value.every(
      (source) =>
        checkVisualStyleSourceConstraints(source) &&
        hasOnlyRequestedCssProperties(source.declarations, requestedProperties),
    )
  );
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetComponentBoxParams(value: unknown): value is GetComponentBoxParams {
  try {return checkGetComponentBoxParamsConstraints(value) && GetComponentBoxParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isVisualBox(value: unknown): value is VisualBox {
  try {return checkVisualBoxConstraints(value) && VisualBoxSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isCaptureVisualContextParams(value: unknown): value is CaptureVisualContextParams {
  try {return checkCaptureVisualContextParamsConstraints(value) && CaptureVisualContextParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isVisualViewport(value: unknown): value is VisualViewport {
  try {return checkVisualViewportConstraints(value) && VisualViewportSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isVisualStyleSource(value: unknown): value is VisualStyleSource {
  try {return checkVisualStyleSourceConstraints(value) && VisualStyleSourceSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetComputedStyleParams(value: unknown): value is GetComputedStyleParams {
  try {return checkGetComputedStyleParamsConstraints(value) && GetComputedStyleParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetStyleSourcesParams(value: unknown): value is GetStyleSourcesParams {
  try {return checkGetStyleSourcesParamsConstraints(value) && GetStyleSourcesParamsSchema.safeParse(value).success;} catch {return false;}
}

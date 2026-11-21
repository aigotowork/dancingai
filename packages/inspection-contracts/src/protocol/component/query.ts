import {ComponentSummarySchema, ComponentSummaryMetaSchema, ComponentSourceLocationSchema, ComponentFlagsSchema, GetPageSnapshotParamsSchema, DiveIntoComponentParamsSchema, SearchComponentsParamsSchema, GetComponentSummaryParamsSchema, GetComponentSourceParamsSchema} from "../schema/component.js";
import { RPC_ERROR_CODES, RPC_METHODS } from "../transport/catalog.js";
import { isComponentLocator, type ComponentLocator } from "../../values/index.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import { isComponentUseSiteId } from "./use-site.js";

export { COMPONENT_USE_SITE_ID_PATTERN } from "./use-site.js";

import {
  hasOnlyKeys,
  hasOptionalBoolean,
  isBoundedNonEmptyString,
  isComponentIdInput,
  isNonNegativeSafeInteger,
  isPlainRecord,
  isPositiveSafeInteger,
  isRuntimeComponentId,
  MAX_IDENTIFIER_LENGTH,
  normalizeComponentIdParams,
} from "../internal/validation.js";
import { isJsonValue, MAX_RPC_JSON_VALUES } from "../transport/json.js";

export type ComponentSourceLocation = import("zod").infer<typeof import("../schema/component.js").ComponentSourceLocationSchema>;

export type ComponentSummaryMeta = import("zod").infer<typeof import("../schema/component.js").ComponentSummaryMetaSchema>;

export type ComponentFlags = import("zod").infer<typeof import("../schema/component.js").ComponentFlagsSchema>;

export type ComponentSummary = import("zod").infer<typeof import("../schema/component.js").ComponentSummarySchema>;

export type GetPageSnapshotParams = import("zod").infer<typeof import("../schema/component.js").GetPageSnapshotParamsSchema>;

export type GetPageSnapshotResult = import("zod").infer<typeof import("../schema/component.js").GetPageSnapshotResultSchema>;

export type DiveIntoComponentParams = import("zod").infer<typeof import("../schema/component.js").DiveIntoComponentParamsSchema>;

export type DiveIntoComponentResult = import("zod").infer<typeof import("../schema/component.js").DiveIntoComponentResultSchema>;

export type SearchComponentsParams = import("zod").infer<typeof import("../schema/component.js").SearchComponentsParamsSchema>;

export type SearchComponentsResult = import("zod").infer<typeof import("../schema/component.js").SearchComponentsResultSchema>;

export type GetComponentSummaryParams = import("zod").infer<typeof import("../schema/component.js").GetComponentSummaryParamsSchema>;

export type GetComponentSummaryResult = import("zod").infer<typeof import("../schema/component.js").GetComponentSummaryResultSchema>;

export type GetComponentSourceParams = import("zod").infer<typeof import("../schema/component.js").GetComponentSourceParamsSchema>;

export type GetComponentSourceResult = import("zod").infer<typeof import("../schema/component.js").GetComponentSourceResultSchema>;

export type ComponentQueryMethod =
  | "get_page_snapshot"
  | "dive_into_component"
  | "search_components"
  | "get_component_summary"
  | "get_component_source";

export const DEFAULT_COMPONENT_QUERY_LIMIT = 50;
export const MAX_COMPONENT_QUERY_LIMIT = 200;
export const MAX_COMPONENT_ID_LENGTH = 256;
export const MAX_COMPONENT_DISPLAY_STRING_LENGTH = 256;
export const MAX_COMPONENT_TAGS = 32;
export const MAX_COMPONENT_TAG_LENGTH = 64;
export const MAX_COMPONENT_SOURCE_PATH_LENGTH = 2_048;
const COMPONENT_QUERY_METHOD_SET: ReadonlySet<string> = new Set([
  RPC_METHODS.getPageSnapshot,
  RPC_METHODS.diveIntoComponent,
  RPC_METHODS.searchComponents,
  RPC_METHODS.getComponentSummary,
  RPC_METHODS.getComponentSource,
]);

export function isComponentQueryMethod(value: unknown): value is ComponentQueryMethod {
  return typeof value === "string" && COMPONENT_QUERY_METHOD_SET.has(value);
}

export function checkComponentSourceLocationConstraints(value: unknown): value is ComponentSourceLocation {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["file", "line", "column"]) &&
      isNormalizedSourcePath(value.file) &&
      isPositiveSafeInteger(value.line) &&
      (!Object.hasOwn(value, "column") || isNonNegativeSafeInteger(value.column))
    );
  } catch {
    return false;
  }
}

export function checkComponentSummaryMetaConstraints(value: unknown): value is ComponentSummaryMeta {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["name", "role", "domain", "tags"]) &&
      hasOptionalCanonicalComponentString(value, "name") &&
      hasOptionalCanonicalComponentString(value, "role") &&
      hasOptionalCanonicalComponentString(value, "domain") &&
      (!Object.hasOwn(value, "tags") || isComponentTags(value.tags))
    );
  } catch {
    return false;
  }
}

export function checkComponentFlagsConstraints(value: unknown): value is ComponentFlags {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, [
        "hasDebugMeta",
        "hasState",
        "hasOperations",
        "hasError",
        "hasNetwork",
        "hasVisualWarning",
      ]) &&
      hasOptionalBoolean(value, "hasDebugMeta") &&
      hasOptionalBoolean(value, "hasState") &&
      hasOptionalBoolean(value, "hasOperations") &&
      hasOptionalBoolean(value, "hasError") &&
      hasOptionalBoolean(value, "hasNetwork") &&
      hasOptionalBoolean(value, "hasVisualWarning")
    );
  } catch {
    return false;
  }
}

export function checkComponentSummaryConstraints(value: unknown): value is ComponentSummary {
  try {
    if (
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyKeys(value, [
        "id",
        "locator",
        "useSiteId",
        "displayName",
        "parentId",
        "childCount",
        "meta",
        "source",
        "flags",
        "lastSeenAt",
      ]) ||
      !isRuntimeComponentId(value.id) ||
      !isComponentUseSiteId(value.useSiteId) ||
      value.id.trim() === value.useSiteId ||
      !isCanonicalComponentString(value.displayName, MAX_COMPONENT_DISPLAY_STRING_LENGTH) ||
      !isNonNegativeSafeInteger(value.childCount) ||
      value.childCount > MAX_RPC_JSON_VALUES ||
      !checkComponentFlagsConstraints(value.flags) ||
      !isNonNegativeSafeInteger(value.lastSeenAt)
    ) {
      return false;
    }
    return (
      (!Object.hasOwn(value, "parentId") || isRuntimeComponentId(value.parentId)) &&
      (!Object.hasOwn(value, "locator") || isComponentLocator(value.locator)) &&
      (!Object.hasOwn(value, "meta") || checkComponentSummaryMetaConstraints(value.meta)) &&
      (!Object.hasOwn(value, "source") || checkComponentSourceLocationConstraints(value.source))
    );
  } catch {
    return false;
  }
}

export function checkGetPageSnapshotParamsConstraints(value: unknown): value is GetPageSnapshotParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["depth", "limit", "cursor"]) && isQueryCursor(value.cursor) &&
      (!Object.hasOwn(value, "depth") || value.depth === 1) &&
      (!Object.hasOwn(value, "limit") || isQueryLimit(value.limit))
    );
  } catch {
    return false;
  }
}

export function isGetPageSnapshotResult(
  value: unknown,
  params: GetPageSnapshotParams,
): value is GetPageSnapshotResult {
  try {
    if (!checkGetPageSnapshotParamsConstraints(params) || !isPlainRecord(value) || !isJsonValue(value)) {
      return false;
    }
    if (
      !hasOnlyKeys(value, ["components", "capturedAt", "truncated", "nextCursor"]) ||
      !isNonNegativeSafeInteger(value.capturedAt) ||
      typeof value.truncated !== "boolean"
    ) {
      return false;
    }
    return isQueryPage(value, params) && isComponentSummaryCollection(value.components, effectiveLimit(params), value.truncated);
  } catch {
    return false;
  }
}

export function checkDiveIntoComponentParamsConstraints(value: unknown): value is DiveIntoComponentParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["componentId", "limit", "cursor"]) && isQueryCursor(value.cursor) &&
      isComponentIdInput(value.componentId) &&
      (!Object.hasOwn(value, "limit") || isQueryLimit(value.limit))
    );
  } catch {
    return false;
  }
}

export function isDiveIntoComponentResult(
  value: unknown,
  params: DiveIntoComponentParams,
): value is DiveIntoComponentResult {
  try {
    if (!checkDiveIntoComponentParamsConstraints(params) || !isPlainRecord(value) || !isJsonValue(value)) {
      return false;
    }
    if (
      !hasOnlyKeys(value, ["componentId", "children", "truncated", "nextCursor"]) ||
      !isRuntimeComponentId(value.componentId) ||
      value.componentId !== params.componentId.trim() ||
      typeof value.truncated !== "boolean"
    ) {
      return false;
    }
    return isQueryPage(value, params) && isComponentSummaryCollection(value.children, effectiveLimit(params), value.truncated);
  } catch {
    return false;
  }
}

export function checkSearchComponentsParamsConstraints(value: unknown): value is SearchComponentsParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["text", "hasState", "hasOperations", "hasVisualWarning", "limit", "cursor"]) && isQueryCursor(value.cursor) &&
      (!Object.hasOwn(value, "text") || isComponentString(value.text)) &&
      hasOptionalBoolean(value, "hasState") &&
      hasOptionalBoolean(value, "hasOperations") &&
      hasOptionalBoolean(value, "hasVisualWarning") &&
      (!Object.hasOwn(value, "limit") || isQueryLimit(value.limit))
    );
  } catch {
    return false;
  }
}

export function isSearchComponentsResult(
  value: unknown,
  params: SearchComponentsParams,
): value is SearchComponentsResult {
  try {
    if (!checkSearchComponentsParamsConstraints(params) || !isPlainRecord(value) || !isJsonValue(value)) {
      return false;
    }
    return (
      hasOnlyKeys(value, ["components", "truncated", "nextCursor"]) &&
      typeof value.truncated === "boolean" && isQueryPage(value, params) &&
      isComponentSummaryCollection(value.components, effectiveLimit(params), value.truncated)
    );
  } catch {
    return false;
  }
}

export function checkGetComponentSummaryParamsConstraints(value: unknown): value is GetComponentSummaryParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["componentId"]) &&
      isComponentIdInput(value.componentId)
    );
  } catch {
    return false;
  }
}

export function isGetComponentSummaryResult(
  value: unknown,
  params: GetComponentSummaryParams,
): value is GetComponentSummaryResult {
  try {
    return (
      checkGetComponentSummaryParamsConstraints(params) &&
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["component"]) &&
      checkComponentSummaryConstraints(value.component) &&
      value.component.id === params.componentId.trim()
    );
  } catch {
    return false;
  }
}

export function checkGetComponentSourceParamsConstraints(value: unknown): value is GetComponentSourceParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["componentId"]) &&
      isComponentIdInput(value.componentId)
    );
  } catch {
    return false;
  }
}

export function isGetComponentSourceResult(
  value: unknown,
  params: GetComponentSourceParams,
): value is GetComponentSourceResult {
  try {
    return (
      checkGetComponentSourceParamsConstraints(params) &&
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyKeys(value, ["componentId", "source"]) &&
      isRuntimeComponentId(value.componentId) &&
      value.componentId === params.componentId.trim() &&
      (value.source === null || checkComponentSourceLocationConstraints(value.source))
    );
  } catch {
    return false;
  }
}

type ValidatedComponentQueryRequest =
  | { ok: true; method: "get_page_snapshot"; params: GetPageSnapshotParams }
  | { ok: true; method: "dive_into_component"; params: DiveIntoComponentParams }
  | { ok: true; method: "search_components"; params: SearchComponentsParams }
  | { ok: true; method: "get_component_summary"; params: GetComponentSummaryParams }
  | { ok: true; method: "get_component_source"; params: GetComponentSourceParams };

export function validateComponentQueryRequest(
  request: RpcRequest,
): ValidatedComponentQueryRequest | { ok: false; error: RpcError } {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (!isComponentQueryMethod(request.method)) {
      return {
        ok: false,
        error: { code: RPC_ERROR_CODES.methodNotFound, message: "Method is not a component query" },
      };
    }
    if (!isBoundedNonEmptyString(request.sessionId, MAX_IDENTIFIER_LENGTH)) {
      return invalidParamsResult("Component query requires a sessionId");
    }

    const hasParams = Object.hasOwn(request, "params");
    const input = hasParams ? request.params : {};
    switch (request.method) {
      case RPC_METHODS.getPageSnapshot:
        if (!isGetPageSnapshotParams(input))
          return invalidParamsResult("Invalid page snapshot params");
        return { ok: true, method: request.method, params: normalizePageSnapshotParams(input) };
      case RPC_METHODS.diveIntoComponent:
        if (!isDiveIntoComponentParams(input))
          return invalidParamsResult("Invalid component dive params");
        return { ok: true, method: request.method, params: normalizeDiveParams(input) };
      case RPC_METHODS.searchComponents:
        if (!isSearchComponentsParams(input))
          return invalidParamsResult("Invalid component search params");
        return { ok: true, method: request.method, params: normalizeSearchParams(input) };
      case RPC_METHODS.getComponentSummary:
        if (!isGetComponentSummaryParams(input))
          return invalidParamsResult("Invalid component summary params");
        return { ok: true, method: request.method, params: normalizeComponentIdParams(input) };
      case RPC_METHODS.getComponentSource:
        if (!isGetComponentSourceParams(input))
          return invalidParamsResult("Invalid component source params");
        return { ok: true, method: request.method, params: normalizeComponentIdParams(input) };
    }
  } catch {
    return invalidParamsResult("Invalid component query request");
  }
}

function isComponentString(value: unknown): value is string {
  return isBoundedNonEmptyString(value, MAX_COMPONENT_DISPLAY_STRING_LENGTH);
}

function isCanonicalComponentString(value: unknown, maximumLength: number): value is string {
  return isBoundedNonEmptyString(value, maximumLength) && value.trim() === value;
}

function hasOptionalCanonicalComponentString(
  record: Record<string, unknown>,
  key: string,
): boolean {
  return (
    !Object.hasOwn(record, key) ||
    isCanonicalComponentString(record[key], MAX_COMPONENT_DISPLAY_STRING_LENGTH)
  );
}

function isComponentTags(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_COMPONENT_TAGS &&
    value.every((tag) => isCanonicalComponentString(tag, MAX_COMPONENT_TAG_LENGTH)) &&
    new Set(value).size === value.length
  );
}

function isNormalizedSourcePath(value: unknown): value is string {
  if (!isCanonicalComponentString(value, MAX_COMPONENT_SOURCE_PATH_LENGTH)) return false;
  if (value.includes("\\") || value.includes("\0") || value.startsWith("/")) return false;
  if (/^[A-Za-z]:/.test(value)) return false;
  const segments = value.split("/");
  return segments.every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
}

function isQueryLimit(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= MAX_COMPONENT_QUERY_LIMIT
  );
}

function effectiveLimit(params: { limit?: number | undefined }): number {
  return params.limit ?? DEFAULT_COMPONENT_QUERY_LIMIT;
}

function isComponentSummaryCollection(
  value: unknown,
  limit: number,
  truncated: boolean,
): value is ComponentSummary[] {
  if (!Array.isArray(value) || value.length > limit || value.length > MAX_COMPONENT_QUERY_LIMIT) {
    return false;
  }
  if (truncated && value.length !== limit) return false;
  const ids = new Set<string>();
  const definitions = new Map<string, ComponentSummary>();
  for (const item of value) {
    if (!checkComponentSummaryConstraints(item) || ids.has(item.id)) return false;
    ids.add(item.id);
    const previous = definitions.get(item.useSiteId);
    if (previous && !sameDefinitionFacts(previous, item)) return false;
    definitions.set(item.useSiteId, item);
  }
  return true;
}

function sameDefinitionFacts(left: ComponentSummary, right: ComponentSummary): boolean {
  return (
    left.displayName === right.displayName &&
    sameOptionalSource(left.source, right.source) &&
    sameOptionalMeta(left.meta, right.meta)
  );
}

function sameOptionalSource(
  left: ComponentSourceLocation | undefined,
  right: ComponentSourceLocation | undefined,
): boolean {
  if (left === undefined || right === undefined) return left === right;
  return left.file === right.file && left.line === right.line && left.column === right.column;
}

function sameOptionalMeta(
  left: ComponentSummaryMeta | undefined,
  right: ComponentSummaryMeta | undefined,
): boolean {
  if (left === undefined || right === undefined) return left === right;
  return (
    left.name === right.name &&
    left.role === right.role &&
    left.domain === right.domain &&
    sameStringArray(left.tags, right.tags)
  );
}

function sameStringArray(left: string[] | undefined, right: string[] | undefined): boolean {
  if (left === undefined || right === undefined) return left === right;
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function normalizePageSnapshotParams(value: GetPageSnapshotParams): GetPageSnapshotParams {
  return { depth: 1, limit: effectiveLimit(value), ...copyCursor(value) };
}

function normalizeDiveParams(value: DiveIntoComponentParams): DiveIntoComponentParams {
  return { componentId: value.componentId.trim(), limit: effectiveLimit(value), ...copyCursor(value) };
}

function normalizeSearchParams(value: SearchComponentsParams): SearchComponentsParams {
  const normalized: SearchComponentsParams = { limit: effectiveLimit(value), ...copyCursor(value) };
  if (typeof value.text === "string") normalized.text = value.text.trim();
  if (typeof value.hasState === "boolean") normalized.hasState = value.hasState;
  if (typeof value.hasOperations === "boolean") normalized.hasOperations = value.hasOperations;
  if (typeof value.hasVisualWarning === "boolean") {
    normalized.hasVisualWarning = value.hasVisualWarning;
  }
  return normalized;
}

function isQueryCursor(value: unknown): boolean {
  return value === undefined || value === null || isBoundedNonEmptyString(value, 2048);
}
function copyCursor(value: { cursor?: string | null | undefined }): { cursor?: string | null } {
  return value.cursor === undefined ? {} : { cursor: value.cursor };
}
function isQueryPage(value: Record<string, unknown>, params: { cursor?: string | null | undefined }): boolean {
  if (params.cursor === undefined) return value.nextCursor === undefined;
  return value.truncated === true
    ? typeof value.nextCursor === "string" && isQueryCursor(value.nextCursor) && value.nextCursor !== params.cursor
    : value.nextCursor === null;
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isComponentSummary(value: unknown): value is ComponentSummary {
  try {return checkComponentSummaryConstraints(value) && ComponentSummarySchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isComponentSummaryMeta(value: unknown): value is ComponentSummaryMeta {
  try {return checkComponentSummaryMetaConstraints(value) && ComponentSummaryMetaSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isComponentSourceLocation(value: unknown): value is ComponentSourceLocation {
  try {return checkComponentSourceLocationConstraints(value) && ComponentSourceLocationSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isComponentFlags(value: unknown): value is ComponentFlags {
  try {return checkComponentFlagsConstraints(value) && ComponentFlagsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetPageSnapshotParams(value: unknown): value is GetPageSnapshotParams {
  try {return checkGetPageSnapshotParamsConstraints(value) && GetPageSnapshotParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isDiveIntoComponentParams(value: unknown): value is DiveIntoComponentParams {
  try {return checkDiveIntoComponentParamsConstraints(value) && DiveIntoComponentParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isSearchComponentsParams(value: unknown): value is SearchComponentsParams {
  try {return checkSearchComponentsParamsConstraints(value) && SearchComponentsParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetComponentSummaryParams(value: unknown): value is GetComponentSummaryParams {
  try {return checkGetComponentSummaryParamsConstraints(value) && GetComponentSummaryParamsSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetComponentSourceParams(value: unknown): value is GetComponentSourceParams {
  try {return checkGetComponentSourceParamsConstraints(value) && GetComponentSourceParamsSchema.safeParse(value).success;} catch {return false;}
}

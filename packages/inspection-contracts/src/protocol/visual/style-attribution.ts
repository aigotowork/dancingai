import {checkComponentSourceLocationConstraints, type ComponentSourceLocation, isComponentSourceLocation} from "../component/query.js";
import {GetStyleAttributionParamsSchema} from "../schema/visual.js";
import { type EvidenceLimitation, isEvidenceLimitationCollection } from "../evidence.js";
import {
  hasOnlyArrayDataProperties,
  hasOnlyDataProperties,
  hasOnlyKeys,
  hasOptionalLimit,
  isCanonicalBoundedString,
  isComponentIdInput,
  isNonNegativeSafeInteger,
  isPlainRecord,
  isRuntimeComponentId,
  MAX_IDENTIFIER_LENGTH,
  normalizeComponentIdParams,
  normalizedComponentId,
} from "../internal/validation.js";
import { RPC_ERROR_CODES, RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import { isJsonValue } from "../transport/json.js";
import { isVisualComputedStyle, type VisualComputedStyle } from "./component.js";
import {
  hasOnlyRequestedCssProperties,
  isCanonicalCssProperty,
  isCanonicalCssPropertyCollection,
} from "./css.js";

export const MAX_STYLE_ATTRIBUTION_SOURCES = 32;
export const MAX_STYLE_ATTRIBUTION_DECLARATIONS = 24;
export const MAX_STYLE_ATTRIBUTION_SOURCE_IDS = 8;
export const MAX_STYLE_ATTRIBUTION_UNRESOLVED_GROUPS = 7;
export const MAX_STYLE_ATTRIBUTION_UNRESOLVED_PROPERTIES = 32;
export const MAX_STYLE_ATTRIBUTION_INPUT_HINTS = 64;
export const MAX_STYLE_ATTRIBUTION_LIMITATIONS = 16;
export const MAX_STYLE_ATTRIBUTION_TEXT_LENGTH = 96;
export const MAX_STYLE_ATTRIBUTION_CSS_VALUE_LENGTH = 512;

export type GetStyleAttributionParams = import("zod").infer<typeof import("../schema/visual.js").GetStyleAttributionParamsSchema>;

export type StyleAttributionSource = import("zod").infer<typeof import("../schema/visual.js").StyleAttributionSourceSchema>;

export type StylePropertyAttribution = import("zod").infer<typeof import("../schema/visual.js").StylePropertyAttributionSchema>;

export type UnresolvedStyleReason = import("zod").infer<typeof import("../schema/visual.js").UnresolvedStyleReasonSchema>;

export type UnresolvedStyleGroup = import("zod").infer<typeof import("../schema/visual.js").UnresolvedStyleGroupSchema>;

export type GetStyleAttributionResult = import("zod").infer<typeof import("../schema/visual.js").GetStyleAttributionResultSchema>;

export type StyleAttributionMethod = "get_style_attribution";

const UNRESOLVED_STYLE_REASONS = [
  "no-matching-rule",
  "stylesheet-unavailable",
  "computed-style-unavailable",
  "identity-unproven",
  "adapter-unavailable",
  "source-conflict",
  "source-limit",
] as const satisfies readonly UnresolvedStyleReason[];

const UNRESOLVED_STYLE_REASON_SET: ReadonlySet<string> = new Set(UNRESOLVED_STYLE_REASONS);

export function checkGetStyleAttributionParamsConstraints(value: unknown): value is GetStyleAttributionParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["componentId", "properties", "maxSources"]) &&
      isComponentIdInput(value.componentId) &&
      (!Object.hasOwn(value, "properties") ||
        isCanonicalCssPropertyCollection(
          value.properties,
          MAX_STYLE_ATTRIBUTION_UNRESOLVED_PROPERTIES,
          MAX_STYLE_ATTRIBUTION_TEXT_LENGTH,
        )) &&
      hasOptionalLimit(value, "maxSources", MAX_STYLE_ATTRIBUTION_SOURCES)
    );
  } catch {
    return false;
  }
}

export function isGetStyleAttributionResult(
  value: unknown,
  params: GetStyleAttributionParams,
): value is GetStyleAttributionResult {
  try {
    if (
      !checkGetStyleAttributionParamsConstraints(params) ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value)
    ) {
      return false;
    }
    const componentId = normalizedComponentId(params);
    if (componentId === undefined || value.componentId !== componentId) return false;
    if (value.status === "unavailable") {
      return (
        hasOnlyKeys(value, ["status", "componentId", "reason"]) &&
        (value.reason === "component-unavailable" || value.reason === "evidence-stale")
      );
    }
    if (
      value.status !== "captured" ||
      !hasOnlyKeys(value, [
        "status",
        "componentId",
        "captureId",
        "capturedAt",
        "sources",
        "properties",
        "unresolved",
        "partial",
        "truncated",
        "limitations",
      ]) ||
      !isCanonicalBoundedString(value.captureId, MAX_IDENTIFIER_LENGTH) ||
      !isNonNegativeSafeInteger(value.capturedAt) ||
      typeof value.partial !== "boolean" ||
      typeof value.truncated !== "boolean" ||
      (value.truncated && !value.partial) ||
      !isEvidenceLimitationCollection(value.limitations, MAX_STYLE_ATTRIBUTION_LIMITATIONS) ||
      (value.limitations.length > 0 && !value.partial) ||
      (value.partial && value.limitations.length === 0)
    ) {
      return false;
    }
    const sourceLimit = params.maxSources ?? MAX_STYLE_ATTRIBUTION_SOURCES;
    const sources = validateStyleSources(
      value.sources,
      sourceLimit,
      componentId,
      params.properties,
    );
    if (sources === undefined) return false;
    const resolvedProperties = validatePropertyAttributions(
      value.properties,
      sources,
      params.properties,
    );
    if (resolvedProperties === undefined) return false;
    const unresolvedProperties = validateUnresolvedGroups(
      value.unresolved,
      params.properties,
      resolvedProperties,
    );
    if (unresolvedProperties === undefined) return false;
    const hasSourceLimit = value.limitations.some(
      (limitation) => limitation.code === "source-limit",
    );
    return (
      (!value.truncated || hasSourceLimit) &&
      (!unresolvedProperties.hasSourceLimit || (value.partial && value.truncated && hasSourceLimit))
    );
  } catch {
    return false;
  }
}

export function validateStyleAttributionRequest(
  request: RpcRequest,
):
  | { ok: true; method: StyleAttributionMethod; params: GetStyleAttributionParams }
  | { ok: false; error: RpcError } {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (request.method !== RPC_METHODS.getStyleAttribution) {
      return {
        ok: false,
        error: {
          code: RPC_ERROR_CODES.methodNotFound,
          message: "Method is not style attribution",
        },
      };
    }
    if (!isCanonicalBoundedString(request.sessionId, MAX_IDENTIFIER_LENGTH)) {
      return invalidParamsResult("Style attribution RPC requires a canonical sessionId");
    }
    const input = Object.hasOwn(request, "params") ? request.params : undefined;
    if (!isGetStyleAttributionParams(input)) {
      return invalidParamsResult("Invalid style-attribution params");
    }
    return {
      ok: true,
      method: request.method,
      params: normalizeComponentIdParams(input),
    };
  } catch {
    return invalidParamsResult("Invalid style-attribution request");
  }
}

function validateStyleSources(
  value: unknown,
  maximum: number,
  componentId: string,
  requestedProperties: readonly string[] | undefined,
): ReadonlyMap<string, StyleAttributionSource> | undefined {
  if (!Array.isArray(value) || !hasOnlyArrayDataProperties(value) || value.length > maximum) {
    return undefined;
  }
  const sources = new Map<string, StyleAttributionSource>();
  let previousSortKey: string | undefined;
  for (const source of value) {
    if (
      !isStyleAttributionSource(source, componentId, requestedProperties) ||
      sources.has(source.id)
    ) {
      return undefined;
    }
    const sortKey = styleSourceSortKey(source);
    if (previousSortKey !== undefined && compareCanonicalText(previousSortKey, sortKey) >= 0) {
      return undefined;
    }
    previousSortKey = sortKey;
    sources.set(source.id, source);
  }
  const hintIds = new Set<string>();
  for (const source of sources.values()) {
    if (source.tier !== "generated-hint") continue;
    if (hintIds.has(source.hintId)) return undefined;
    hintIds.add(source.hintId);
  }
  for (const source of sources.values()) {
    if (
      source.tier === "adapter-attribution" &&
      !source.inputHintIds.every((hintId) => hintIds.has(hintId))
    ) {
      return undefined;
    }
  }
  return sources;
}

function isStyleAttributionSource(
  value: unknown,
  componentId: string,
  requestedProperties: readonly string[] | undefined,
): value is StyleAttributionSource {
  if (
    !isPlainRecord(value) ||
    !hasOnlyDataProperties(value) ||
    !isCanonicalBoundedString(value.id, MAX_IDENTIFIER_LENGTH) ||
    !isCanonicalBoundedString(value.label, MAX_STYLE_ATTRIBUTION_TEXT_LENGTH)
  ) {
    return false;
  }
  if (value.tier === "runtime-declaration") {
    const selectorIsValid =
      value.kind === "inline"
        ? !Object.hasOwn(value, "selector")
        : value.kind === "stylesheet" &&
          isCanonicalBoundedString(value.selector, MAX_STYLE_ATTRIBUTION_TEXT_LENGTH);
    return (
      hasOnlyKeys(value, [
        "id",
        "tier",
        "kind",
        "label",
        "componentId",
        "elementId",
        "visualRevision",
        "selector",
        "declarations",
      ]) &&
      selectorIsValid &&
      value.componentId === componentId &&
      isRuntimeComponentId(value.componentId) &&
      isCanonicalBoundedString(value.elementId, MAX_IDENTIFIER_LENGTH) &&
      isNonNegativeSafeInteger(value.visualRevision) &&
      isNonEmptyStyleDeclarations(value.declarations, requestedProperties)
    );
  }
  if (value.tier === "generated-hint") {
    return (
      hasOnlyKeys(value, [
        "id",
        "tier",
        "kind",
        "label",
        "useSiteId",
        "hintGeneration",
        "hintId",
        "source",
      ]) &&
      (value.kind === "tailwind-token" || value.kind === "css-module-local") &&
      isCanonicalBoundedString(value.useSiteId, MAX_IDENTIFIER_LENGTH) &&
      isNonNegativeSafeInteger(value.hintGeneration) &&
      isCanonicalBoundedString(value.hintId, MAX_IDENTIFIER_LENGTH) &&
      checkComponentSourceLocationConstraints(value.source)
    );
  }
  if (value.tier === "adapter-attribution") {
    return (
      hasOnlyKeys(value, [
        "id",
        "tier",
        "label",
        "adapterId",
        "adapterVersion",
        "adapterEpoch",
        "componentId",
        "useSiteId",
        "inputHintIds",
        "declarations",
      ]) &&
      isCanonicalBoundedString(value.adapterId, MAX_IDENTIFIER_LENGTH) &&
      isCanonicalBoundedString(value.adapterVersion, MAX_STYLE_ATTRIBUTION_TEXT_LENGTH) &&
      isNonNegativeSafeInteger(value.adapterEpoch) &&
      value.componentId === componentId &&
      isRuntimeComponentId(value.componentId) &&
      isCanonicalBoundedString(value.useSiteId, MAX_IDENTIFIER_LENGTH) &&
      isIdentifierCollection(value.inputHintIds, MAX_STYLE_ATTRIBUTION_INPUT_HINTS) &&
      isNonEmptyStyleDeclarations(value.declarations, requestedProperties)
    );
  }
  return false;
}

function isNonEmptyStyleDeclarations(
  value: unknown,
  requestedProperties: readonly string[] | undefined,
): value is VisualComputedStyle {
  return (
    isVisualComputedStyle(value, MAX_STYLE_ATTRIBUTION_DECLARATIONS) &&
    isPlainRecord(value) &&
    Object.keys(value).length > 0 &&
    hasOnlyRequestedCssProperties(value, requestedProperties)
  );
}

function isIdentifierCollection(value: unknown, maximum: number): value is string[] {
  return (
    Array.isArray(value) &&
    hasOnlyArrayDataProperties(value) &&
    value.length <= maximum &&
    value.every((item) => isCanonicalBoundedString(item, MAX_IDENTIFIER_LENGTH)) &&
    new Set(value).size === value.length
  );
}

function validatePropertyAttributions(
  value: unknown,
  sources: ReadonlyMap<string, StyleAttributionSource>,
  requestedProperties: readonly string[] | undefined,
): Set<string> | undefined {
  if (
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length > MAX_STYLE_ATTRIBUTION_UNRESOLVED_PROPERTIES
  ) {
    return undefined;
  }
  const properties = new Set<string>();
  let previousProperty: string | undefined;
  for (const attribution of value) {
    if (!isStylePropertyAttribution(attribution, sources, requestedProperties)) return undefined;
    if (
      properties.has(attribution.property) ||
      (previousProperty !== undefined &&
        compareCanonicalText(previousProperty, attribution.property) >= 0)
    ) {
      return undefined;
    }
    previousProperty = attribution.property;
    properties.add(attribution.property);
  }
  return properties;
}

function isStylePropertyAttribution(
  value: unknown,
  sources: ReadonlyMap<string, StyleAttributionSource>,
  requestedProperties: readonly string[] | undefined,
): value is StylePropertyAttribution {
  if (
    !isPlainRecord(value) ||
    !hasOnlyDataProperties(value) ||
    !hasOnlyKeys(value, ["property", "computedValue", "state", "sourceIds"]) ||
    !isCanonicalCssProperty(value.property, MAX_STYLE_ATTRIBUTION_TEXT_LENGTH) ||
    !isRequestedProperty(value.property, requestedProperties) ||
    !isCanonicalBoundedString(value.computedValue, MAX_STYLE_ATTRIBUTION_CSS_VALUE_LENGTH) ||
    (value.state !== "single-source" &&
      value.state !== "corroborated" &&
      value.state !== "conflict") ||
    !Array.isArray(value.sourceIds) ||
    !hasOnlyArrayDataProperties(value.sourceIds) ||
    value.sourceIds.length === 0 ||
    value.sourceIds.length > MAX_STYLE_ATTRIBUTION_SOURCE_IDS ||
    new Set(value.sourceIds).size !== value.sourceIds.length ||
    !value.sourceIds.every(
      (sourceId) =>
        isCanonicalBoundedString(sourceId, MAX_IDENTIFIER_LENGTH) && sources.has(sourceId),
    ) ||
    (value.state === "single-source" && value.sourceIds.length !== 1) ||
    (value.state !== "single-source" && value.sourceIds.length < 2) ||
    (value.state === "corroborated" &&
      new Set(
        value.sourceIds.map((sourceId) =>
          styleSourceEvidenceClass(sources.get(sourceId) as StyleAttributionSource),
        ),
      ).size < 2)
  ) {
    return false;
  }
  const actualOrder = value.sourceIds.join("\0");
  const expectedOrder = [...value.sourceIds]
    .sort((left, right) =>
      compareCanonicalText(
        styleSourceSortKey(sources.get(left) as StyleAttributionSource),
        styleSourceSortKey(sources.get(right) as StyleAttributionSource),
      ),
    )
    .join("\0");
  return actualOrder === expectedOrder;
}

function validateUnresolvedGroups(
  value: unknown,
  requestedProperties: readonly string[] | undefined,
  resolvedProperties: ReadonlySet<string>,
): { hasSourceLimit: boolean } | undefined {
  if (
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length > MAX_STYLE_ATTRIBUTION_UNRESOLVED_GROUPS
  ) {
    return undefined;
  }
  const reasons = new Set<UnresolvedStyleReason>();
  const properties = new Set<string>();
  let totalProperties = 0;
  let previousReasonIndex = -1;
  for (const group of value) {
    if (!isPlainRecord(group) || !hasOnlyDataProperties(group)) return undefined;
    if (
      !hasOnlyKeys(group, ["reason", "properties"]) ||
      typeof group.reason !== "string" ||
      !UNRESOLVED_STYLE_REASON_SET.has(group.reason) ||
      reasons.has(group.reason as UnresolvedStyleReason) ||
      !Array.isArray(group.properties) ||
      !hasOnlyArrayDataProperties(group.properties) ||
      group.properties.length === 0
    ) {
      return undefined;
    }
    const reasonIndex = UNRESOLVED_STYLE_REASONS.indexOf(group.reason as UnresolvedStyleReason);
    if (reasonIndex <= previousReasonIndex) return undefined;
    previousReasonIndex = reasonIndex;
    reasons.add(group.reason as UnresolvedStyleReason);
    let previousProperty: string | undefined;
    for (const item of group.properties) {
      if (!isUnresolvedProperty(item, requestedProperties)) return undefined;
      if (
        resolvedProperties.has(item.property) ||
        properties.has(item.property) ||
        (previousProperty !== undefined &&
          compareCanonicalText(previousProperty, item.property) >= 0)
      ) {
        return undefined;
      }
      previousProperty = item.property;
      properties.add(item.property);
      totalProperties += 1;
      if (totalProperties > MAX_STYLE_ATTRIBUTION_UNRESOLVED_PROPERTIES) return undefined;
    }
  }
  return { hasSourceLimit: reasons.has("source-limit") };
}

function isUnresolvedProperty(
  value: unknown,
  requestedProperties: readonly string[] | undefined,
): value is { property: string; computedValue?: string } {
  return (
    isPlainRecord(value) &&
    hasOnlyDataProperties(value) &&
    hasOnlyKeys(value, ["property", "computedValue"]) &&
    isCanonicalCssProperty(value.property, MAX_STYLE_ATTRIBUTION_TEXT_LENGTH) &&
    isRequestedProperty(value.property, requestedProperties) &&
    (!Object.hasOwn(value, "computedValue") ||
      isCanonicalBoundedString(value.computedValue, MAX_STYLE_ATTRIBUTION_CSS_VALUE_LENGTH))
  );
}

function isRequestedProperty(
  property: string,
  requestedProperties: readonly string[] | undefined,
): boolean {
  return requestedProperties === undefined || requestedProperties.includes(property);
}

function styleSourceSortKey(source: StyleAttributionSource): string {
  const rank =
    source.tier === "runtime-declaration"
      ? source.kind === "inline"
        ? "0"
        : "1"
      : source.tier === "adapter-attribution"
        ? "2"
        : "3";
  return `${rank}:${source.id}`;
}

function styleSourceEvidenceClass(source: StyleAttributionSource): string {
  return source.tier === "runtime-declaration" ? `runtime:${source.kind}` : source.tier;
}

function compareCanonicalText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetStyleAttributionParams(value: unknown): value is GetStyleAttributionParams {
  try {return checkGetStyleAttributionParamsConstraints(value) && GetStyleAttributionParamsSchema.safeParse(value).success;} catch {return false;}
}

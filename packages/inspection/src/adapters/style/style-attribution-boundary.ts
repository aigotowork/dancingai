import type { ComponentIndexRecord, SourceLocation } from "@dancingai/inspection-contracts/values";
import { validateLibraryVersions } from "../registry/adapter-contract-boundary.js";
import type {
  CopiedRuntimeStyleSource,
  CopiedStyleAttributionContext,
  CopiedStyleSourceHint,
  StyleAdapterAttribution,
  StyleAttributionClaim,
  StyleAttributionInputEvidence,
  StyleAttributionSource,
  StyleEvidenceStamp,
} from "./style-attribution.js";

const MAX_PROPERTIES = 32;
const MAX_RUNTIME_SOURCES = 32;
const MAX_SOURCE_HINTS = 64;
const MAX_CLAIMS = 32;
const MAX_DECLARATIONS = 24;
const MAX_INPUT_IDS = 8;
const MAX_LIMITATIONS = 16;
const MAX_LABEL_LENGTH = 96;
const MAX_VALUE_LENGTH = 512;

function requireText(
  value: unknown,
  field: string,
  max = MAX_LABEL_LENGTH,
): asserts value is string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > max) {
    throw new TypeError(`${field} must be a non-empty string of at most ${max} characters`);
  }
}

function requireEpoch(value: unknown, field: string): asserts value is number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new TypeError(`${field} must be a non-negative safe integer`);
  }
}

function copyLocation(value: unknown, field: string): SourceLocation {
  if (typeof value !== "object" || value === null) throw new TypeError(`${field} is invalid`);
  const location = value as Record<string, unknown>;
  requireText(location.file, `${field} file`, MAX_VALUE_LENGTH);
  if (!Number.isSafeInteger(location.line) || (location.line as number) < 1) {
    throw new TypeError(`${field} line is invalid`);
  }
  if (
    location.column !== undefined &&
    (!Number.isSafeInteger(location.column) || (location.column as number) < 0)
  ) {
    throw new TypeError(`${field} column is invalid`);
  }
  return {
    file: location.file,
    line: location.line as number,
    ...(location.column === undefined ? {} : { column: location.column as number }),
  };
}

function copyStringRecord(
  value: unknown,
  field: string,
  maxEntries: number,
): Readonly<Record<string, string>> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError(`${field} must be an object`);
  }
  const entries = Object.entries(value);
  if (entries.length > maxEntries) throw new TypeError(`${field} exceeds its entry limit`);
  const copied: Record<string, string> = {};
  for (const [key, item] of entries) {
    requireText(key, `${field} key`);
    requireText(item, `${field} value`, MAX_VALUE_LENGTH);
    copied[key] = item;
  }
  return copied;
}

function copyComponent(value: unknown): ComponentIndexRecord {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("style attribution component is invalid");
  }
  const component = value as ComponentIndexRecord;
  requireText(component.id, "style attribution component id");
  requireText(component.useSiteId, "style attribution component useSiteId");
  requireText(component.displayName, "style attribution component displayName", 256);
  if (!Array.isArray(component.childrenIds) || component.childrenIds.length > 256) {
    throw new TypeError("style attribution component childrenIds are invalid");
  }
  const childrenIds = component.childrenIds.map((id) => {
    requireText(id, "style attribution child id");
    return id;
  });
  if (!Number.isFinite(component.lastSeenAt) || component.lastSeenAt < 0) {
    throw new TypeError("style attribution component lastSeenAt is invalid");
  }
  const flags: ComponentIndexRecord["flags"] = {};
  for (const name of [
    "hasDebugMeta",
    "hasState",
    "hasOperations",
    "hasError",
    "hasNetwork",
    "hasVisualWarning",
  ] as const) {
    const flag = component.flags[name];
    if (flag !== undefined && typeof flag !== "boolean") {
      throw new TypeError("style attribution component flags are invalid");
    }
    if (flag !== undefined) flags[name] = flag;
  }
  let meta: ComponentIndexRecord["meta"];
  if (component.meta !== undefined) {
    meta = {};
    for (const name of ["name", "role", "domain"] as const) {
      const item = component.meta[name];
      if (item !== undefined) {
        requireText(item, `style attribution component meta ${name}`);
        meta[name] = item;
      }
    }
    if (component.meta.tags !== undefined) {
      if (!Array.isArray(component.meta.tags) || component.meta.tags.length > 32) {
        throw new TypeError("style attribution component meta tags are invalid");
      }
      meta.tags = component.meta.tags.map((tag) => {
        requireText(tag, "style attribution component meta tag");
        return tag;
      });
    }
  }
  if (component.parentId !== undefined) {
    requireText(component.parentId, "style attribution component parentId");
  }
  return {
    id: component.id,
    useSiteId: component.useSiteId,
    displayName: component.displayName,
    childrenIds,
    flags,
    lastSeenAt: component.lastSeenAt,
    ...(meta === undefined ? {} : { meta }),
    ...(component.source === undefined
      ? {}
      : { source: copyLocation(component.source, "component source") }),
    ...(component.parentId === undefined ? {} : { parentId: component.parentId }),
  };
}

function copyStamp(value: unknown): StyleEvidenceStamp {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("style attribution stamp is invalid");
  }
  const stamp = value as StyleEvidenceStamp;
  requireText(stamp.componentId, "style attribution stamp componentId");
  for (const [field, item] of [
    ["sessionEpoch", stamp.sessionEpoch],
    ["indexGeneration", stamp.indexGeneration],
    ["mountedRevision", stamp.mountedRevision],
    ["visualRevision", stamp.visualRevision],
    ["adapterEpoch", stamp.adapterEpoch],
  ] as const) {
    requireEpoch(item, `style attribution stamp ${field}`);
  }
  if (stamp.hintGeneration !== undefined) {
    requireEpoch(stamp.hintGeneration, "style attribution stamp hintGeneration");
  }
  return {
    sessionEpoch: stamp.sessionEpoch,
    componentId: stamp.componentId,
    indexGeneration: stamp.indexGeneration,
    mountedRevision: stamp.mountedRevision,
    visualRevision: stamp.visualRevision,
    ...(stamp.hintGeneration === undefined ? {} : { hintGeneration: stamp.hintGeneration }),
    adapterEpoch: stamp.adapterEpoch,
  };
}

function copyRuntimeSource(value: unknown): CopiedRuntimeStyleSource {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("copied runtime style source is invalid");
  }
  const source = value as CopiedRuntimeStyleSource;
  requireText(source.id, "copied runtime style source id");
  if (source.type !== "inline" && source.type !== "class" && source.type !== "stylesheet") {
    throw new TypeError("copied runtime style source type is invalid");
  }
  const declarations = copyStringRecord(
    source.declarations,
    "copied runtime style source declarations",
    MAX_DECLARATIONS,
  );
  if (source.type === "inline") return { id: source.id, type: "inline", declarations };
  requireText(source.selector, "copied runtime style source selector");
  return { id: source.id, type: source.type, selector: source.selector, declarations };
}

function copySourceHint(value: unknown, useSiteId: string): CopiedStyleSourceHint {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("copied style source hint is invalid");
  }
  const hint = value as CopiedStyleSourceHint;
  requireText(hint.id, "copied style source hint id");
  requireText(hint.useSiteId, "copied style source hint useSiteId");
  if (hint.useSiteId !== useSiteId)
    throw new TypeError("copied style source hint useSiteId is stale");
  if (hint.kind !== "tailwind" && hint.kind !== "css-module") {
    throw new TypeError("copied style source hint kind is invalid");
  }
  if (hint.className !== undefined) requireText(hint.className, "copied style hint className");
  if (hint.moduleName !== undefined) requireText(hint.moduleName, "copied style hint moduleName");
  return {
    id: hint.id,
    useSiteId: hint.useSiteId,
    kind: hint.kind,
    ...(hint.className === undefined ? {} : { className: hint.className }),
    ...(hint.moduleName === undefined ? {} : { moduleName: hint.moduleName }),
    ...(hint.declarations === undefined
      ? {}
      : {
          declarations: copyStringRecord(
            hint.declarations,
            "copied style hint declarations",
            MAX_DECLARATIONS,
          ),
        }),
    ...(hint.source === undefined
      ? {}
      : { source: copyLocation(hint.source, "copied style hint source") }),
  };
}

export function copyStyleAttributionContext(
  value: CopiedStyleAttributionContext,
  adapterEpoch: number,
): CopiedStyleAttributionContext {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("copied style attribution context is invalid");
  }
  const component = copyComponent(value.component);
  requireText(value.useSiteId, "copied style attribution useSiteId");
  if (component.useSiteId !== value.useSiteId) {
    throw new TypeError("copied style attribution component useSiteId does not match");
  }
  const stamp = copyStamp(value.stamp);
  if (stamp.componentId !== component.id) {
    throw new TypeError("copied style attribution stamp componentId does not match");
  }
  if (stamp.adapterEpoch !== adapterEpoch) {
    throw new TypeError("copied style attribution adapterEpoch is stale");
  }
  if (
    !Number.isSafeInteger(value.maxSources) ||
    value.maxSources < 1 ||
    value.maxSources > MAX_CLAIMS
  ) {
    throw new TypeError("copied style attribution maxSources is invalid");
  }
  const computedStyle = copyStringRecord(
    value.computedStyle,
    "copied computed style",
    MAX_PROPERTIES,
  );
  if (!Array.isArray(value.runtimeSources) || value.runtimeSources.length > MAX_RUNTIME_SOURCES) {
    throw new TypeError("copied runtime style sources exceed their limit");
  }
  if (!Array.isArray(value.sourceHints) || value.sourceHints.length > MAX_SOURCE_HINTS) {
    throw new TypeError("copied style source hints exceed their limit");
  }
  const runtimeSources = value.runtimeSources.map(copyRuntimeSource);
  const sourceHints = value.sourceHints.map((hint) => copySourceHint(hint, value.useSiteId));
  const inputIds = [...runtimeSources, ...sourceHints].map((item) => item.id);
  if (new Set(inputIds).size !== inputIds.length) {
    throw new TypeError("copied style attribution input ids must be unique");
  }
  validateLibraryVersions(value.libraryVersions);
  return {
    component,
    useSiteId: value.useSiteId,
    computedStyle,
    runtimeSources,
    sourceHints,
    stamp,
    maxSources: value.maxSources,
    ...(value.libraryVersions === undefined
      ? {}
      : { libraryVersions: { ...value.libraryVersions } }),
    ...(value.signal === undefined ? {} : { signal: value.signal }),
  };
}

export function styleAttributionInputEvidence(
  context: CopiedStyleAttributionContext,
): StyleAttributionInputEvidence {
  return {
    componentId: context.component.id,
    useSiteId: context.useSiteId,
    stamp: { ...context.stamp },
    computedProperties: Object.keys(context.computedStyle).sort(),
    runtimeSourceIds: context.runtimeSources.map((source) => source.id),
    sourceHintIds: context.sourceHints.map((hint) => hint.id),
  };
}

function copyAttributionSource(value: unknown): StyleAttributionSource {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("style attribution claim source is invalid");
  }
  const source = value as StyleAttributionSource;
  if (source.type !== "tailwind" && source.type !== "css-module" && source.type !== "library") {
    throw new TypeError("style attribution claim source type is invalid");
  }
  if (source.className !== undefined) requireText(source.className, "style attribution className");
  if (source.selector !== undefined) requireText(source.selector, "style attribution selector");
  return {
    type: source.type,
    ...(source.className === undefined ? {} : { className: source.className }),
    ...(source.selector === undefined ? {} : { selector: source.selector }),
    ...(source.declarations === undefined
      ? {}
      : {
          declarations: copyStringRecord(
            source.declarations,
            "style attribution declarations",
            MAX_DECLARATIONS,
          ),
        }),
    ...(source.source === undefined
      ? {}
      : { source: copyLocation(source.source, "style attribution source") }),
  };
}

export function validateStyleAdapterAttribution(
  context: CopiedStyleAttributionContext,
  value: unknown,
): StyleAdapterAttribution {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("style adapter attribution must be an object");
  }
  const attribution = value as StyleAdapterAttribution;
  if (
    !Array.isArray(attribution.claims) ||
    attribution.claims.length > Math.min(context.maxSources, MAX_CLAIMS)
  ) {
    throw new TypeError("style attribution claims exceed their limit");
  }
  if (!Array.isArray(attribution.limitations) || attribution.limitations.length > MAX_LIMITATIONS) {
    throw new TypeError("style attribution limitations exceed their limit");
  }
  if (typeof attribution.truncated !== "boolean") {
    throw new TypeError("style attribution truncated must be boolean");
  }
  const availableInputIds = new Set([
    ...context.runtimeSources.map((source) => source.id),
    ...context.sourceHints.map((hint) => hint.id),
  ]);
  const availableHintIds = new Set(context.sourceHints.map((hint) => hint.id));
  const claimIds = new Set<string>();
  const claims: StyleAttributionClaim[] = attribution.claims.map((claim) => {
    if (typeof claim !== "object" || claim === null) {
      throw new TypeError("style attribution claim is invalid");
    }
    requireText(claim.id, "style attribution claim id");
    if (claimIds.has(claim.id)) throw new TypeError("style attribution claim ids must be unique");
    claimIds.add(claim.id);
    if (
      !Array.isArray(claim.inputIds) ||
      claim.inputIds.length < 1 ||
      claim.inputIds.length > MAX_INPUT_IDS
    ) {
      throw new TypeError("style attribution claim inputIds are invalid");
    }
    const inputIds = claim.inputIds.map((inputId: unknown) => {
      requireText(inputId, "style attribution claim input id");
      if (!availableInputIds.has(inputId)) {
        throw new TypeError("style attribution claim references an unknown input id");
      }
      return inputId;
    });
    if (new Set(inputIds).size !== inputIds.length) {
      throw new TypeError("style attribution claim inputIds must be unique");
    }
    if (!inputIds.some((inputId: string) => availableHintIds.has(inputId))) {
      throw new TypeError("style attribution claim must reference a current source hint id");
    }
    return { id: claim.id, inputIds, source: copyAttributionSource(claim.source) };
  });
  const limitations = attribution.limitations.map((limitation) => {
    requireText(limitation, "style attribution limitation", MAX_VALUE_LENGTH);
    return limitation;
  });
  return { claims, limitations, truncated: attribution.truncated };
}

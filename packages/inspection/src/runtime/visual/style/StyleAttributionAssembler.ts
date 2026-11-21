import {
  type CopiedAdapterAttributionFailure,
  type CopiedAdapterStyleAttribution,
  type CopiedRuntimeStyleSource,
  type CopiedUnresolvedStyleEvidence,
  type GeneratedStyleSourceHint,
  STYLE_ATTRIBUTION_LIMITS,
  type StyleAttributionAssemblyInput,
  type StyleAttributionAssemblyOutcome,
  type StyleAttributionSource,
  type StyleAttributionSourceBase,
  type StyleEvidenceLimitation,
  type StyleEvidenceStamp,
  type StylePropertyAttribution,
  type UnresolvedStyleGroup,
  type UnresolvedStyleReason,
} from "./StyleAttributionContracts.js";

export function styleEvidenceStampsEqual(
  left: StyleEvidenceStamp,
  right: StyleEvidenceStamp,
): boolean {
  return (
    left.sessionEpoch === right.sessionEpoch &&
    left.componentId === right.componentId &&
    left.indexGeneration === right.indexGeneration &&
    left.mountedRevision === right.mountedRevision &&
    left.visualRevision === right.visualRevision &&
    left.hintGeneration === right.hintGeneration &&
    left.adapterEpoch === right.adapterEpoch
  );
}

/** Pure copied-evidence merge. It owns no DOM, Provider, Adapter, HMR, or cache lifecycle. */
export function assembleStyleAttribution(
  input: StyleAttributionAssemblyInput,
): StyleAttributionAssemblyOutcome {
  const validationError = validateInput(input);
  if (validationError !== undefined) {
    return { status: "error", code: "invalid-input", message: validationError };
  }
  if (!styleEvidenceStampsEqual(input.beforeStamp, input.afterStamp)) {
    return { status: "unavailable", reason: "evidence-stale" };
  }

  const state = createBuildState();
  const requestedProperties = normalizeRequestedProperties(input.requestedProperties, state);
  const requested = new Set(requestedProperties);
  const computedStyle = normalizeComputedStyle(input.computedStyle, requestedProperties, state);
  const acceptedSources: StyleAttributionSource[] = [];
  const sourceFingerprints = new Map<string, string>();
  const hintSourceIds = new Map<string, string>();

  for (const source of input.runtimeSources) {
    const normalized = normalizeRuntimeSource(source, input, requested, state);
    if (normalized !== undefined) {
      const conflict = addUniqueSource(acceptedSources, sourceFingerprints, normalized);
      if (conflict !== undefined) return conflict;
    }
  }

  const hints = input.sourceHints.slice(0, STYLE_ATTRIBUTION_LIMITS.maxHintsPerUseSite);
  if (input.sourceHints.length > hints.length) {
    markTruncated(state);
    addLimitation(state, "hint-limit", "Generated hints exceeded the per-use-site limit");
    for (const hint of input.sourceHints.slice(hints.length)) {
      markPropertiesFromDeclarations(state.limitedProperties, hint.declarations, requested);
    }
  }
  for (const hint of hints) {
    const normalized = normalizeHint(hint, input, requested, state);
    if (normalized === undefined) continue;
    const existingHintSource = hintSourceIds.get(normalized.hintId);
    if (existingHintSource !== undefined && existingHintSource !== normalized.id) {
      return {
        status: "error",
        code: "invalid-input",
        message: `Hint identity ${normalized.hintId} is ambiguous`,
      };
    }
    hintSourceIds.set(normalized.hintId, normalized.id);
    const conflict = addUniqueSource(acceptedSources, sourceFingerprints, normalized);
    if (conflict !== undefined) return conflict;
  }

  const baseSourceIds = new Set(acceptedSources.map((source) => source.id));
  for (const source of input.adapterAttributions) {
    const normalized = normalizeAdapterSource(
      source,
      input,
      requested,
      hintSourceIds,
      baseSourceIds,
      state,
    );
    if (normalized !== undefined) {
      const conflict = addUniqueSource(acceptedSources, sourceFingerprints, normalized);
      if (conflict !== undefined) return conflict;
    }
  }

  for (const failure of [...(input.adapterFailures ?? [])].sort(compareAdapterFailures)) {
    state.partial = true;
    addLimitation(
      state,
      "adapter-unavailable",
      `${boundedIdentity(failure.adapterId)}:${failure.code}`,
    );
  }

  acceptedSources.sort(compareSources);
  const sourceLimit = normalizeLimit(input.maxSources, STYLE_ATTRIBUTION_LIMITS.maxSources);
  const boundedSources = selectBoundedSources(
    acceptedSources,
    sourceLimit,
    hintSourceIds,
    requested,
    state,
  );
  if (boundedSources.length < acceptedSources.length) {
    markTruncated(state);
    addLimitation(state, "source-limit", "Style sources exceeded the output limit");
    for (const source of acceptedSources.slice(sourceLimit)) {
      markPropertiesFromDeclarations(state.limitedProperties, source.declarations, requested);
    }
  }
  const selectedIds = new Set(boundedSources.map((source) => source.id));
  const sources = boundedSources.map((source) =>
    sanitizeCorroborationLinks(source, selectedIds, state),
  );

  const explicitUnresolved = normalizeUnresolved(input.unresolved ?? [], requested, state);
  const adapterUnavailable = adapterUnavailableProperties(input.adapterFailures ?? [], requested);
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const propertyAttributions: StylePropertyAttribution[] = [];
  const unresolvedEntries = new Map<UnresolvedStyleReason, Map<string, string | undefined>>();

  for (const property of requestedProperties) {
    const explicit = explicitUnresolved.get(property);
    const computedValue = computedStyle[property] ?? explicit?.computedValue;
    if (state.limitedProperties.has(property)) {
      addUnresolved(unresolvedEntries, "source-limit", property, computedValue);
      continue;
    }
    const claims = sources.filter((source) => property in source.declarations);
    if (claims.length > STYLE_ATTRIBUTION_LIMITS.maxSourceIdsPerProperty) {
      markTruncated(state);
      addLimitation(state, "source-limit", `${property}: too many source identities`);
      addUnresolved(unresolvedEntries, "source-limit", property, computedValue);
      continue;
    }
    if (claims.length === 0) {
      const reason =
        explicit?.reason ??
        (state.invalidIdentityProperties.has(property)
          ? "identity-unproven"
          : adapterUnavailable.has(property)
            ? "adapter-unavailable"
            : computedValue === undefined
              ? "computed-style-unavailable"
              : "identity-unproven");
      addUnresolved(unresolvedEntries, reason, property, computedValue);
      continue;
    }
    const sourceIds = claims.map((source) => source.id);
    const values = new Set(claims.map((source) => source.declarations[property]));
    let stateValue: StylePropertyAttribution["state"];
    if (claims.length === 1) {
      stateValue = "single-source";
    } else if (values.size === 1 && isExplicitlyCorroborated(claims, sourceById, hintSourceIds)) {
      stateValue = "corroborated";
    } else {
      stateValue = "conflict";
      addLimitation(state, "source-conflict", property);
    }
    propertyAttributions.push({
      property,
      ...(computedValue === undefined ? {} : { computedValue }),
      state: stateValue,
      sourceIds,
    });
  }

  const unresolved = buildUnresolvedGroups(unresolvedEntries, state);
  if (state.limitationOverflow) markTruncated(state);
  return {
    status: "found",
    value: {
      componentId: input.componentId,
      captureId: input.captureId,
      capturedAt: input.capturedAt,
      sources,
      properties: propertyAttributions,
      unresolved,
      partial: state.partial,
      truncated: state.truncated,
      limitations: [...state.limitations].sort(compareLimitations),
    },
  };
}

interface BuildState {
  readonly limitations: StyleEvidenceLimitation[];
  readonly limitedProperties: Set<string>;
  readonly invalidIdentityProperties: Set<string>;
  partial: boolean;
  truncated: boolean;
  limitationOverflow: boolean;
}

const UNRESOLVED_ORDER: readonly UnresolvedStyleReason[] = [
  "no-matching-rule",
  "stylesheet-unavailable",
  "computed-style-unavailable",
  "identity-unproven",
  "adapter-unavailable",
  "source-conflict",
  "source-limit",
];

function createBuildState(): BuildState {
  return {
    limitations: [],
    limitedProperties: new Set(),
    invalidIdentityProperties: new Set(),
    partial: false,
    truncated: false,
    limitationOverflow: false,
  };
}

function validateInput(input: StyleAttributionAssemblyInput): string | undefined {
  if (!isBoundedIdentity(input.componentId)) return "componentId is invalid";
  if (!isBoundedIdentity(input.useSiteId)) return "useSiteId is invalid";
  if (!isBoundedIdentity(input.captureId)) return "captureId is invalid";
  if (!Number.isFinite(input.capturedAt)) return "capturedAt is invalid";
  if (
    input.beforeStamp.componentId !== input.componentId ||
    input.afterStamp.componentId !== input.componentId
  ) {
    return "Style evidence stamp does not match componentId";
  }
  return undefined;
}

function normalizeRequestedProperties(
  properties: readonly string[],
  state: BuildState,
): readonly string[] {
  const normalizedValues = properties.map(normalizeProperty);
  if (normalizedValues.some((property) => property === undefined)) {
    markTruncated(state);
    addLimitation(state, "source-limit", "Requested properties contained invalid labels");
  }
  const normalized = [...new Set(normalizedValues.filter(isPresent))].sort();
  if (normalized.length > STYLE_ATTRIBUTION_LIMITS.maxRequestedProperties) {
    markTruncated(state);
    addLimitation(state, "source-limit", "Requested properties exceeded the limit");
  }
  return normalized.slice(0, STYLE_ATTRIBUTION_LIMITS.maxRequestedProperties);
}

function normalizeComputedStyle(
  style: Readonly<Record<string, string>>,
  properties: readonly string[],
  state: BuildState,
): Record<string, string> {
  const result: Record<string, string> = {};
  const requested = new Set(properties);
  for (const [rawProperty, value] of Object.entries(style).sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    const property = normalizeProperty(rawProperty);
    if (property === undefined || !requested.has(property) || property in result) continue;
    result[property] = truncateValue(value, property, state);
  }
  return result;
}

function normalizeRuntimeSource(
  source: CopiedRuntimeStyleSource,
  input: StyleAttributionAssemblyInput,
  requested: ReadonlySet<string>,
  state: BuildState,
): CopiedRuntimeStyleSource | undefined {
  if (
    !isSourceBaseValid(source) ||
    source.componentId !== input.componentId ||
    source.visualRevision !== input.beforeStamp.visualRevision ||
    !isBoundedIdentity(source.elementId) ||
    (source.kind === "runtime-stylesheet" &&
      (!isBoundedIdentity(source.sheetId) ||
        !isBoundedIdentity(source.ruleId) ||
        source.selector.trim().length === 0))
  ) {
    markInvalidSource(source, requested, state);
    return undefined;
  }
  const common = normalizeSourceBase(source, requested, state);
  if (common === undefined) return undefined;
  return source.kind === "runtime-inline"
    ? {
        ...common,
        kind: "runtime-inline",
        componentId: source.componentId,
        elementId: source.elementId,
        visualRevision: source.visualRevision,
      }
    : {
        ...common,
        kind: "runtime-stylesheet",
        componentId: source.componentId,
        elementId: source.elementId,
        visualRevision: source.visualRevision,
        sheetId: source.sheetId,
        ruleId: source.ruleId,
        selector: truncateLabel(source.selector, source.id, state),
      };
}

function normalizeHint(
  source: GeneratedStyleSourceHint,
  input: StyleAttributionAssemblyInput,
  requested: ReadonlySet<string>,
  state: BuildState,
): GeneratedStyleSourceHint | undefined {
  if (
    !isSourceBaseValid(source) ||
    source.useSiteId !== input.useSiteId ||
    source.hintGeneration !== input.beforeStamp.hintGeneration ||
    !isBoundedIdentity(source.hintId) ||
    (source.sourceLocation !== undefined &&
      (source.sourceLocation.file.trim().length === 0 ||
        !Number.isSafeInteger(source.sourceLocation.line) ||
        source.sourceLocation.line < 1 ||
        !Number.isSafeInteger(source.sourceLocation.column) ||
        source.sourceLocation.column < 0))
  ) {
    markInvalidSource(source, requested, state);
    return undefined;
  }
  const common = normalizeSourceBase(source, requested, state);
  if (common === undefined) return undefined;
  return {
    ...common,
    kind: "generated-hint",
    useSiteId: source.useSiteId,
    hintGeneration: source.hintGeneration,
    hintId: source.hintId,
    ...(source.sourceLocation === undefined
      ? {}
      : {
          sourceLocation: {
            file: truncateLabel(source.sourceLocation.file, source.id, state),
            line: source.sourceLocation.line,
            column: source.sourceLocation.column,
          },
        }),
  };
}

function normalizeAdapterSource(
  source: CopiedAdapterStyleAttribution,
  input: StyleAttributionAssemblyInput,
  requested: ReadonlySet<string>,
  hintSourceIds: ReadonlyMap<string, string>,
  baseSourceIds: ReadonlySet<string>,
  state: BuildState,
): CopiedAdapterStyleAttribution | undefined {
  const inputHintIds = uniqueSorted(source.inputHintIds);
  const inputSourceIds = uniqueSorted(source.inputSourceIds ?? []);
  if (
    !isSourceBaseValid(source) ||
    source.componentId !== input.componentId ||
    source.useSiteId !== input.useSiteId ||
    source.adapterEpoch !== input.beforeStamp.adapterEpoch ||
    !isBoundedIdentity(source.adapterId) ||
    !isBoundedIdentity(source.adapterVersion) ||
    inputHintIds.length === 0 ||
    inputHintIds.some((id) => !hintSourceIds.has(id)) ||
    inputSourceIds.some((id) => !baseSourceIds.has(id))
  ) {
    markInvalidSource(source, requested, state);
    return undefined;
  }
  const common = normalizeSourceBase(source, requested, state);
  if (common === undefined) return undefined;
  return {
    ...common,
    kind: "adapter-attribution",
    adapterId: source.adapterId,
    adapterVersion: source.adapterVersion,
    adapterEpoch: source.adapterEpoch,
    componentId: source.componentId,
    useSiteId: source.useSiteId,
    inputHintIds,
    ...(inputSourceIds.length === 0 ? {} : { inputSourceIds }),
  };
}

function normalizeSourceBase(
  source: StyleAttributionSource,
  requested: ReadonlySet<string>,
  state: BuildState,
): StyleAttributionSourceBase | undefined {
  const declarations = normalizeDeclarations(source.declarations, requested, source.id, state);
  if (Object.keys(declarations).length === 0) return undefined;
  const corroboratesSourceIds = uniqueSorted(source.corroboratesSourceIds ?? []);
  return {
    id: source.id,
    label: truncateLabel(source.label, source.id, state),
    declarations,
    ...(corroboratesSourceIds.length === 0 ? {} : { corroboratesSourceIds }),
  };
}

function normalizeDeclarations(
  declarations: Readonly<Record<string, string>>,
  requested: ReadonlySet<string>,
  sourceId: string,
  state: BuildState,
): Record<string, string> {
  const normalized = new Map<string, string>();
  for (const [rawProperty, value] of Object.entries(declarations).sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    const property = normalizeProperty(rawProperty);
    if (property === undefined || !requested.has(property) || typeof value !== "string") continue;
    if (!normalized.has(property)) normalized.set(property, value);
  }
  const candidates = [...normalized].sort(([left], [right]) => left.localeCompare(right));
  const limited = candidates.slice(0, STYLE_ATTRIBUTION_LIMITS.maxDeclarationsPerSource);
  if (limited.length < candidates.length) {
    markTruncated(state);
    addLimitation(state, "declaration-limit", `${sourceId}: declarations exceeded the limit`);
    for (const [property] of candidates.slice(limited.length))
      state.limitedProperties.add(property);
  }
  return Object.fromEntries(
    limited.map(([property, value]) => [property, truncateValue(value, property, state)]),
  );
}

function addUniqueSource(
  sources: StyleAttributionSource[],
  fingerprints: Map<string, string>,
  source: StyleAttributionSource,
): StyleAttributionAssemblyOutcome | undefined {
  const fingerprint = JSON.stringify(source);
  const existing = fingerprints.get(source.id);
  if (existing !== undefined) {
    return existing === fingerprint
      ? undefined
      : {
          status: "error",
          code: "source-id-conflict",
          message: `Source ID ${source.id} has conflicting payloads`,
        };
  }
  fingerprints.set(source.id, fingerprint);
  sources.push(source);
  return undefined;
}

function normalizeUnresolved(
  unresolved: readonly CopiedUnresolvedStyleEvidence[],
  requested: ReadonlySet<string>,
  state: BuildState,
): ReadonlyMap<
  string,
  { readonly reason: UnresolvedStyleReason; readonly computedValue?: string }
> {
  const result = new Map<
    string,
    { readonly reason: UnresolvedStyleReason; readonly computedValue?: string }
  >();
  for (const entry of [...unresolved].sort(compareUnresolvedEvidence)) {
    const property = normalizeProperty(entry.property);
    if (property === undefined || !requested.has(property) || result.has(property)) continue;
    result.set(property, {
      reason: entry.reason,
      ...(entry.computedValue === undefined
        ? {}
        : { computedValue: truncateValue(entry.computedValue, property, state) }),
    });
  }
  return result;
}

function sanitizeCorroborationLinks(
  source: StyleAttributionSource,
  selectedIds: ReadonlySet<string>,
  state: BuildState,
): StyleAttributionSource {
  const original = source.corroboratesSourceIds ?? [];
  const corroboratesSourceIds = uniqueSorted(original).filter((id) => selectedIds.has(id));
  if (corroboratesSourceIds.length === original.length) return source;
  state.partial = true;
  addLimitation(state, "identity-unproven", `${source.id}: corroboration link unavailable`);
  const { corroboratesSourceIds: _discarded, ...rest } = source;
  return {
    ...rest,
    ...(corroboratesSourceIds.length === 0 ? {} : { corroboratesSourceIds }),
  } as StyleAttributionSource;
}

function selectBoundedSources(
  acceptedSources: readonly StyleAttributionSource[],
  sourceLimit: number,
  hintSourceIds: ReadonlyMap<string, string>,
  requested: ReadonlySet<string>,
  state: BuildState,
): StyleAttributionSource[] {
  const selected = acceptedSources.slice(0, sourceLimit);
  const selectedIds = new Set(selected.map((source) => source.id));
  return selected.filter((source) => {
    if (source.kind !== "adapter-attribution") return true;
    const requiredIds = [
      ...source.inputHintIds.map((hintId) => hintSourceIds.get(hintId)).filter(isPresent),
      ...(source.inputSourceIds ?? []),
    ];
    if (requiredIds.every((id) => selectedIds.has(id))) return true;
    markTruncated(state);
    addLimitation(state, "source-limit", `${source.id}: attribution inputs were truncated`);
    markPropertiesFromDeclarations(state.limitedProperties, source.declarations, requested);
    return false;
  });
}

function adapterUnavailableProperties(
  failures: readonly CopiedAdapterAttributionFailure[],
  requested: ReadonlySet<string>,
): ReadonlySet<string> {
  const properties = new Set<string>();
  for (const failure of failures) {
    for (const value of failure.properties) {
      const property = normalizeProperty(value);
      if (property !== undefined && requested.has(property)) properties.add(property);
    }
  }
  return properties;
}

function isExplicitlyCorroborated(
  claims: readonly StyleAttributionSource[],
  sourceById: ReadonlyMap<string, StyleAttributionSource>,
  hintSourceIds: ReadonlyMap<string, string>,
): boolean {
  const claimIds = new Set(claims.map((source) => source.id));
  const visited = new Set<string>();
  const pending = [claims[0]?.id].filter(isPresent);
  while (pending.length > 0) {
    const id = pending.pop();
    if (id === undefined || visited.has(id)) continue;
    visited.add(id);
    const source = sourceById.get(id);
    if (source === undefined) continue;
    const linked = new Set(source.corroboratesSourceIds ?? []);
    if (source.kind === "adapter-attribution") {
      for (const hintId of source.inputHintIds) {
        const hintSourceId = hintSourceIds.get(hintId);
        if (hintSourceId !== undefined) linked.add(hintSourceId);
      }
      for (const sourceId of source.inputSourceIds ?? []) linked.add(sourceId);
    }
    for (const candidate of claims) {
      if ((candidate.corroboratesSourceIds ?? []).includes(id)) linked.add(candidate.id);
    }
    for (const linkedId of linked) {
      if (claimIds.has(linkedId) && !visited.has(linkedId)) pending.push(linkedId);
    }
  }
  return visited.size === claimIds.size;
}

function buildUnresolvedGroups(
  entries: ReadonlyMap<UnresolvedStyleReason, ReadonlyMap<string, string | undefined>>,
  state: BuildState,
): readonly UnresolvedStyleGroup[] {
  let count = 0;
  const groups: UnresolvedStyleGroup[] = [];
  for (const reason of UNRESOLVED_ORDER) {
    const values = entries.get(reason);
    if (values === undefined || values.size === 0) continue;
    const properties: { property: string; computedValue?: string }[] = [];
    for (const [property, computedValue] of [...values].sort(([left], [right]) =>
      left.localeCompare(right),
    )) {
      if (count >= STYLE_ATTRIBUTION_LIMITS.maxUnresolvedEntries) {
        markTruncated(state);
        addLimitation(state, "unresolved-limit", "Unresolved properties exceeded the limit");
        break;
      }
      properties.push({ property, ...(computedValue === undefined ? {} : { computedValue }) });
      count += 1;
    }
    if (properties.length > 0) groups.push({ reason, properties });
  }
  return groups;
}

function addUnresolved(
  entries: Map<UnresolvedStyleReason, Map<string, string | undefined>>,
  reason: UnresolvedStyleReason,
  property: string,
  computedValue: string | undefined,
): void {
  const group = entries.get(reason) ?? new Map<string, string | undefined>();
  if (![...entries.values()].some((values) => values.has(property))) {
    group.set(property, computedValue);
    entries.set(reason, group);
  }
}

function markInvalidSource(
  source: StyleAttributionSource,
  requested: ReadonlySet<string>,
  state: BuildState,
): void {
  state.partial = true;
  addLimitation(state, "identity-unproven", boundedIdentity(source.id));
  markPropertiesFromDeclarations(state.invalidIdentityProperties, source.declarations, requested);
}

function markPropertiesFromDeclarations(
  target: Set<string>,
  declarations: Readonly<Record<string, string>>,
  requested: ReadonlySet<string>,
): void {
  for (const value of Object.keys(declarations)) {
    const property = normalizeProperty(value);
    if (property !== undefined && requested.has(property)) target.add(property);
  }
}

function addLimitation(
  state: BuildState,
  code: StyleEvidenceLimitation["code"],
  detail: string,
): void {
  const limitation = { code, detail: truncate(detail, STYLE_ATTRIBUTION_LIMITS.maxLabelLength) };
  const existingIndex = state.limitations.findIndex((entry) => entry.code === code);
  if (existingIndex >= 0) {
    const existing = state.limitations[existingIndex];
    if (existing !== undefined && limitation.detail.localeCompare(existing.detail) < 0) {
      state.limitations[existingIndex] = limitation;
    }
    return;
  }
  if (state.limitations.length >= STYLE_ATTRIBUTION_LIMITS.maxLimitations) {
    state.limitationOverflow = true;
    return;
  }
  state.limitations.push(limitation);
}

function markTruncated(state: BuildState): void {
  state.partial = true;
  state.truncated = true;
}

function truncateValue(value: string, property: string, state: BuildState): string {
  if (value.length <= STYLE_ATTRIBUTION_LIMITS.maxCssValueLength) return value;
  markTruncated(state);
  addLimitation(state, "value-truncated", property);
  return value.slice(0, STYLE_ATTRIBUTION_LIMITS.maxCssValueLength);
}

function truncateLabel(value: string, sourceId: string, state: BuildState): string {
  if (value.length <= STYLE_ATTRIBUTION_LIMITS.maxLabelLength) return value;
  markTruncated(state);
  addLimitation(state, "label-truncated", sourceId);
  return value.slice(0, STYLE_ATTRIBUTION_LIMITS.maxLabelLength);
}

function normalizeProperty(value: string): string | undefined {
  const normalized = value.trim().toLowerCase();
  return normalized.length > 0 && normalized.length <= STYLE_ATTRIBUTION_LIMITS.maxLabelLength
    ? normalized
    : undefined;
}

function compareSources(left: StyleAttributionSource, right: StyleAttributionSource): number {
  return sourceTier(left) - sourceTier(right) || left.id.localeCompare(right.id);
}

function compareAdapterFailures(
  left: CopiedAdapterAttributionFailure,
  right: CopiedAdapterAttributionFailure,
): number {
  return left.adapterId.localeCompare(right.adapterId) || left.code.localeCompare(right.code);
}

function compareLimitations(left: StyleEvidenceLimitation, right: StyleEvidenceLimitation): number {
  return left.code.localeCompare(right.code) || left.detail.localeCompare(right.detail);
}

function compareUnresolvedEvidence(
  left: CopiedUnresolvedStyleEvidence,
  right: CopiedUnresolvedStyleEvidence,
): number {
  const leftProperty = normalizeProperty(left.property) ?? left.property;
  const rightProperty = normalizeProperty(right.property) ?? right.property;
  return (
    leftProperty.localeCompare(rightProperty) ||
    UNRESOLVED_ORDER.indexOf(left.reason) - UNRESOLVED_ORDER.indexOf(right.reason) ||
    (left.computedValue ?? "").localeCompare(right.computedValue ?? "")
  );
}

function sourceTier(source: StyleAttributionSource): number {
  if (source.kind === "runtime-inline") return 0;
  if (source.kind === "runtime-stylesheet") return 1;
  if (source.kind === "adapter-attribution") return 2;
  return 3;
}

function isSourceBaseValid(source: StyleAttributionSource): boolean {
  return isBoundedIdentity(source.id) && source.label.trim().length > 0;
}

function isBoundedIdentity(value: string): boolean {
  return value.trim().length > 0 && value.length <= STYLE_ATTRIBUTION_LIMITS.maxLabelLength;
}

function boundedIdentity(value: string): string {
  return truncate(value.length === 0 ? "unknown" : value, STYLE_ATTRIBUTION_LIMITS.maxLabelLength);
}

function normalizeLimit(value: number | undefined, hardLimit: number): number {
  if (value === undefined || !Number.isFinite(value)) return hardLimit;
  return Math.min(hardLimit, Math.max(0, Math.floor(value)));
}

function uniqueSorted(values: readonly string[]): readonly string[] {
  return [...new Set(values)].sort();
}

function truncate(value: string, limit: number): string {
  return value.length <= limit ? value : value.slice(0, limit);
}

function isPresent<T>(value: T | undefined): value is T {
  return value !== undefined;
}

import { isMountedComponentId } from "../component/mounted-component-id.js";
import {
  COMPONENT_VISUAL_LIMITS,
  type ComponentVisualRequestKind,
} from "./component-visual-value.js";
import {
  type ComponentVisualComputedStyleOptions,
  type ComponentVisualContextOptions,
  ComponentVisualInputError,
  type ComponentVisualProviderRegistration,
  type ComponentVisualStyleSourceOptions,
  DEFAULT_COMPONENT_VISUAL_SNAPSHOT_LIMIT,
  DEFAULT_COMPONENT_VISUAL_TTL_MS,
  MAX_COMPONENT_VISUAL_SNAPSHOT_LIMIT,
  MAX_COMPONENT_VISUAL_TTL_MS,
  MAX_PROVIDER_ID_LENGTH,
  MAX_PROVIDER_TAGS,
} from "./visual-contracts.js";

export interface NormalizedContextOptions extends Required<ComponentVisualContextOptions> {}

export interface NormalizedComputedStyleOptions {
  readonly properties?: readonly string[];
  readonly includeCustomProperties: boolean;
  readonly maxProperties: number;
}

export interface NormalizedStyleSourceOptions {
  readonly properties?: readonly string[];
  readonly maxSources: number;
}

export type NormalizedVisualRequest =
  | { readonly kind: "box"; readonly componentId: string }
  | {
      readonly kind: "context";
      readonly componentId: string;
      readonly options: NormalizedContextOptions;
    }
  | {
      readonly kind: "computed-style";
      readonly componentId: string;
      readonly options: NormalizedComputedStyleOptions;
    }
  | {
      readonly kind: "style-sources";
      readonly componentId: string;
      readonly options: NormalizedStyleSourceOptions;
    };

export interface NormalizedVisualProviderRegistration {
  readonly id: string;
  readonly tags: readonly string[];
  readonly capabilities: readonly ComponentVisualRequestKind[];
  readonly collect: ComponentVisualProviderRegistration["collect"];
}

export interface VisualCacheIdentity {
  readonly registryGeneration: number;
  readonly providerEpoch: number;
  readonly componentRevision: number;
  readonly allInvalidationEpoch: number;
  readonly tagEpochs: readonly (readonly [string, number])[];
}

export function normalizeVisualProviderRegistration(
  registration: ComponentVisualProviderRegistration,
): NormalizedVisualProviderRegistration {
  if (!isPlainDataRecord(registration)) {
    throw new TypeError("Visual provider registration must be an object");
  }
  const registrationKeys = Reflect.ownKeys(registration);
  if (
    registrationKeys.length > 4 ||
    registrationKeys.some(
      (key) => typeof key !== "string" || !["id", "tags", "capabilities", "collect"].includes(key),
    )
  ) {
    throw new TypeError("Visual provider registration has unknown fields");
  }
  assertBoundedText(registration.id, MAX_PROVIDER_ID_LENGTH, "Visual provider id");
  if (typeof registration.collect !== "function") {
    throw new TypeError("Visual provider collector must be callable");
  }
  if (!Array.isArray(registration.capabilities) || registration.capabilities.length === 0) {
    throw new TypeError("Visual provider capabilities must be non-empty");
  }
  const capabilities = [...new Set(registration.capabilities)];
  if (
    capabilities.length !== registration.capabilities.length ||
    capabilities.some((value) => !isVisualKind(value))
  ) {
    throw new TypeError("Visual provider capabilities must be unique visual request kinds");
  }
  return {
    id: registration.id,
    tags: normalizeTags(registration.tags),
    capabilities,
    collect: registration.collect,
  };
}

export function createBoxVisualRequest(componentId: unknown): NormalizedVisualRequest {
  return { kind: "box", componentId: readComponentVisualId(componentId) };
}

export function createContextVisualRequest(
  componentId: unknown,
  options: ComponentVisualContextOptions | undefined,
): NormalizedVisualRequest {
  return {
    kind: "context",
    componentId: readComponentVisualId(componentId),
    options: normalizeContextOptions(options),
  };
}

export function createComputedStyleVisualRequest(
  componentId: unknown,
  options: ComponentVisualComputedStyleOptions | undefined,
): NormalizedVisualRequest {
  return {
    kind: "computed-style",
    componentId: readComponentVisualId(componentId),
    options: normalizeComputedStyleOptions(options),
  };
}

export function createStyleSourcesVisualRequest(
  componentId: unknown,
  options: ComponentVisualStyleSourceOptions | undefined,
): NormalizedVisualRequest {
  return {
    kind: "style-sources",
    componentId: readComponentVisualId(componentId),
    options: normalizeStyleSourceOptions(options),
  };
}

export function readComponentVisualId(value: unknown): string {
  if (!isMountedComponentId(value)) {
    throw new ComponentVisualInputError("invalid-component-id");
  }
  return value;
}

export function readVisualSnapshotId(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > COMPONENT_VISUAL_LIMITS.maxSnapshotIdLength ||
    value.trim() !== value ||
    value.includes("\0")
  ) {
    throw new ComponentVisualInputError("invalid-snapshot-id");
  }
  return value;
}

export function readVisualCacheTag(value: unknown): string {
  if (!isBoundedText(value, MAX_PROVIDER_ID_LENGTH)) {
    throw new ComponentVisualInputError("invalid-cache-tag");
  }
  return value;
}

export function buildVisualRequestTags(
  componentId: string,
  generation: number,
  provider: Pick<NormalizedVisualProviderRegistration, "id" | "tags">,
): string[] {
  return [
    "visual",
    `component:${componentId}`,
    `provider:${provider.id}`,
    `registry:${generation}`,
    ...provider.tags,
  ];
}

export function createVisualCacheKey(
  request: NormalizedVisualRequest,
  identity: VisualCacheIdentity,
): string {
  return JSON.stringify({
    componentId: request.componentId,
    kind: request.kind,
    options: "options" in request ? request.options : null,
    registryGeneration: identity.registryGeneration,
    providerEpoch: identity.providerEpoch,
    componentRevision: identity.componentRevision,
    allInvalidationEpoch: identity.allInvalidationEpoch,
    tagEpochs: identity.tagEpochs,
  });
}

export function readVisualTtl(value: number | undefined): number {
  const ttl = value ?? DEFAULT_COMPONENT_VISUAL_TTL_MS;
  if (!Number.isSafeInteger(ttl) || ttl < 1 || ttl > MAX_COMPONENT_VISUAL_TTL_MS) {
    throw new RangeError(
      `Component visual TTL must be an integer between 1 and ${MAX_COMPONENT_VISUAL_TTL_MS}ms`,
    );
  }
  return ttl;
}

export function readVisualSnapshotLimit(value: number | undefined): number {
  const limit = value ?? DEFAULT_COMPONENT_VISUAL_SNAPSHOT_LIMIT;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_COMPONENT_VISUAL_SNAPSHOT_LIMIT) {
    throw new RangeError(
      `Component visual snapshot limit must be an integer between 1 and ${MAX_COMPONENT_VISUAL_SNAPSHOT_LIMIT}`,
    );
  }
  return limit;
}

export function compareVisualText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function normalizeContextOptions(
  value: ComponentVisualContextOptions | undefined,
): NormalizedContextOptions {
  const record = normalizeOptionsRecord(value, [
    "includeChildren",
    "includeDom",
    "includeComputedStyle",
    "includeStyleSources",
    "maxBoxes",
    "maxCssProperties",
  ]);
  return {
    includeChildren: readBoolean(record, "includeChildren", true),
    includeDom: readBoolean(record, "includeDom", true),
    includeComputedStyle: readBoolean(record, "includeComputedStyle", true),
    includeStyleSources: readBoolean(record, "includeStyleSources", false),
    maxBoxes: readLimit(record, "maxBoxes", COMPONENT_VISUAL_LIMITS.maxBoxes),
    maxCssProperties: readLimit(
      record,
      "maxCssProperties",
      COMPONENT_VISUAL_LIMITS.maxCssProperties,
    ),
  };
}

function normalizeComputedStyleOptions(
  value: ComponentVisualComputedStyleOptions | undefined,
): NormalizedComputedStyleOptions {
  const record = normalizeOptionsRecord(value, [
    "properties",
    "includeCustomProperties",
    "maxProperties",
  ]);
  const includeCustomProperties = readBoolean(record, "includeCustomProperties", false);
  const properties = normalizeProperties(record, includeCustomProperties);
  return {
    ...(properties === undefined ? {} : { properties }),
    includeCustomProperties,
    maxProperties: readLimit(record, "maxProperties", COMPONENT_VISUAL_LIMITS.maxCssProperties),
  };
}

function normalizeStyleSourceOptions(
  value: ComponentVisualStyleSourceOptions | undefined,
): NormalizedStyleSourceOptions {
  const record = normalizeOptionsRecord(value, ["properties", "maxSources"]);
  const properties = normalizeProperties(record, true);
  return {
    ...(properties === undefined ? {} : { properties }),
    maxSources: readLimit(record, "maxSources", COMPONENT_VISUAL_LIMITS.maxStyleSources),
  };
}

function normalizeProperties(
  record: Record<string, unknown>,
  allowCustomProperties: boolean,
): readonly string[] | undefined {
  if (!Object.hasOwn(record, "properties")) return undefined;
  const value = record.properties;
  if (!Array.isArray(value) || value.length > COMPONENT_VISUAL_LIMITS.maxCssProperties) {
    throw new ComponentVisualInputError("invalid-property");
  }
  const properties = [...value];
  if (
    properties.some(
      (property) =>
        typeof property !== "string" ||
        property.length === 0 ||
        property.length > COMPONENT_VISUAL_LIMITS.maxTextLength ||
        property.trim() !== property ||
        !/^(?:--[a-z0-9_-]+|[a-z][a-z0-9-]*)$/.test(property) ||
        (property.startsWith("--") && !allowCustomProperties),
    ) ||
    new Set(properties).size !== properties.length
  ) {
    throw new ComponentVisualInputError("invalid-property");
  }
  return properties.sort();
}

function normalizeOptionsRecord(
  value: object | undefined,
  keys: readonly string[],
): Record<string, unknown> {
  if (value === undefined) return {};
  if (!isPlainDataRecord(value) || Object.keys(value).some((key) => !keys.includes(key))) {
    throw new ComponentVisualInputError("invalid-options");
  }
  for (const key of Object.keys(value)) {
    if (value[key] === undefined) throw new ComponentVisualInputError("invalid-options");
  }
  return value;
}

function readBoolean(record: Record<string, unknown>, key: string, fallback: boolean): boolean {
  if (!Object.hasOwn(record, key)) return fallback;
  if (typeof record[key] !== "boolean") throw new ComponentVisualInputError("invalid-options");
  return record[key];
}

function readLimit(record: Record<string, unknown>, key: string, maximum: number): number {
  if (!Object.hasOwn(record, key)) return maximum;
  const value = record[key];
  if (!Number.isSafeInteger(value) || (value as number) < 1 || (value as number) > maximum) {
    throw new ComponentVisualInputError("invalid-limit");
  }
  return value as number;
}

function normalizeTags(value: readonly string[] | undefined): readonly string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_PROVIDER_TAGS) {
    throw new RangeError("Too many visual provider tags");
  }
  const tags = [...new Set(value)];
  if (
    tags.length !== value.length ||
    tags.some((tag) => !isBoundedText(tag, MAX_PROVIDER_ID_LENGTH))
  ) {
    throw new TypeError("Visual provider tags must be unique bounded strings");
  }
  return tags.sort(compareVisualText);
}

function assertBoundedText(
  value: unknown,
  maximum: number,
  label: string,
): asserts value is string {
  if (!isBoundedText(value, maximum)) {
    throw new TypeError(`${label} must be a bounded non-empty string`);
  }
}

function isBoundedText(value: unknown, maximum: number): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maximum &&
    value.trim() === value &&
    !value.includes("\0")
  );
}

function isVisualKind(value: unknown): value is ComponentVisualRequestKind {
  return (
    value === "box" ||
    value === "context" ||
    value === "computed-style" ||
    value === "style-sources"
  );
}

function isPlainDataRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return false;
    return Reflect.ownKeys(value).every((key) => {
      if (typeof key !== "string") return false;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return descriptor?.enumerable === true && "value" in descriptor;
    });
  } catch {
    return false;
  }
}

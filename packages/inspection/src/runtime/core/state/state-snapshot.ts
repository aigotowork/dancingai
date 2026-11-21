import type {
  ComponentStateSnapshot,
  NamedHookState,
  SerializedValue,
  SourceLocation,
  StateAdapterSnapshot,
} from "@dancingai/inspection-contracts/values";
import { isMountedComponentId } from "../component/mounted-component-id.js";

export interface ComponentStateSnapshotLimits {
  readonly maxHooks: number;
  readonly maxAdapters: number;
  readonly maxDepth: number;
  readonly maxArrayLength: number;
  readonly maxObjectKeys: number;
  readonly maxStringLength: number;
  readonly maxTotalNodes: number;
  readonly maxSourcePathLength: number;
}

export const DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS: ComponentStateSnapshotLimits = {
  maxHooks: 100,
  maxAdapters: 50,
  maxDepth: 6,
  maxArrayLength: 50,
  maxObjectKeys: 50,
  maxStringLength: 2_000,
  maxTotalNodes: 500,
  maxSourcePathLength: 1_024,
};

export type ComponentStateSnapshotValidationCode =
  | "invalid-shape"
  | "invalid-component-id"
  | "component-mismatch"
  | "invalid-timestamp"
  | "too-many-hooks"
  | "too-many-adapters"
  | "duplicate-hook-index"
  | "duplicate-adapter-id"
  | "invalid-hook"
  | "invalid-adapter"
  | "invalid-source"
  | "invalid-serialized-value";

export class ComponentStateSnapshotValidationError extends Error {
  readonly code: ComponentStateSnapshotValidationCode;

  constructor(code: ComponentStateSnapshotValidationCode, message?: string) {
    super(message ?? `Invalid component state snapshot: ${code}`);
    this.name = "ComponentStateSnapshotValidationError";
    this.code = code;
  }
}

interface ValidationContext {
  readonly limits: ComponentStateSnapshotLimits;
  nodes: number;
}

export function cloneAndValidateComponentStateSnapshot(
  value: unknown,
  componentId: string,
  limits: ComponentStateSnapshotLimits = DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS,
): ComponentStateSnapshot {
  if (!isComponentId(componentId)) {
    throw new ComponentStateSnapshotValidationError("invalid-component-id");
  }
  if (
    !isPlainRecord(value) ||
    !hasOnlyKnownKeys(value, ["componentId", "hooks", "relatedGlobalState", "capturedAt"])
  ) {
    throw new ComponentStateSnapshotValidationError("invalid-shape");
  }
  assertDataProperties(value, "invalid-shape");
  if (value.componentId !== componentId) {
    throw new ComponentStateSnapshotValidationError("component-mismatch");
  }
  assertNoUndefinedOptionalFields(value, ["hooks", "relatedGlobalState"]);
  const capturedAt = readTimestamp(value.capturedAt);
  const context: ValidationContext = { limits, nodes: 0 };
  const hooks = readHooks(value.hooks, context);
  const relatedGlobalState = readAdapters(value.relatedGlobalState, context);
  return {
    componentId,
    ...(hooks === undefined ? {} : { hooks }),
    ...(relatedGlobalState === undefined ? {} : { relatedGlobalState }),
    capturedAt,
  };
}

export function cloneAndValidateStateAdapterSnapshot(
  value: unknown,
  limits: ComponentStateSnapshotLimits = DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS,
): StateAdapterSnapshot {
  if (!isPlainRecord(value) || !hasOnlyKnownKeys(value, ["adapter", "value", "capturedAt"])) {
    throw new ComponentStateSnapshotValidationError("invalid-adapter");
  }
  assertDataProperties(value, "invalid-adapter");
  return readAdapter(value, { limits, nodes: 0 });
}

export function cloneAndValidateSerializedValue(
  value: unknown,
  limits: ComponentStateSnapshotLimits = DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS,
): SerializedValue {
  return cloneSerializedValue(value, { limits, nodes: 0 });
}

function readHooks(value: unknown, context: ValidationContext): NamedHookState[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new ComponentStateSnapshotValidationError("invalid-hook");
  if (value.length > context.limits.maxHooks) {
    throw new ComponentStateSnapshotValidationError("too-many-hooks");
  }
  const seen = new Set<number>();
  const hooks: NamedHookState[] = [];
  for (const item of value) {
    if (
      !isPlainRecord(item) ||
      !hasOnlyKnownKeys(item, ["index", "name", "kind", "value", "source"])
    ) {
      throw new ComponentStateSnapshotValidationError("invalid-hook");
    }
    assertDataProperties(item, "invalid-hook");
    assertNoUndefinedOptionalFields(item, ["name", "kind", "source"]);
    const index = item.index;
    if (!isSafeIndex(index) || seen.has(index)) {
      throw new ComponentStateSnapshotValidationError(
        isSafeIndex(index) && seen.has(index) ? "duplicate-hook-index" : "invalid-hook",
      );
    }
    seen.add(index);
    const hook: NamedHookState = {
      index,
      ...(item.name === undefined ? {} : { name: readBoundedString(item.name, "invalid-hook") }),
      ...(item.kind === undefined ? {} : { kind: readHookKind(item.kind) }),
      value: cloneSerializedValue(item.value, context),
      ...(item.source === undefined ? {} : { source: readSource(item.source, context.limits) }),
    };
    hooks.push(hook);
  }
  return hooks;
}

function readAdapters(
  value: unknown,
  context: ValidationContext,
): StateAdapterSnapshot[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new ComponentStateSnapshotValidationError("invalid-adapter");
  if (value.length > context.limits.maxAdapters) {
    throw new ComponentStateSnapshotValidationError("too-many-adapters");
  }
  const seen = new Set<string>();
  const adapters: StateAdapterSnapshot[] = [];
  for (const item of value) {
    if (!isPlainRecord(item) || !hasOnlyKnownKeys(item, ["adapter", "value", "capturedAt"])) {
      throw new ComponentStateSnapshotValidationError("invalid-adapter");
    }
    assertDataProperties(item, "invalid-adapter");
    const adapter = readAdapter(item, context);
    if (seen.has(adapter.adapter)) {
      throw new ComponentStateSnapshotValidationError("duplicate-adapter-id");
    }
    seen.add(adapter.adapter);
    adapters.push(adapter);
  }
  return adapters;
}

function readAdapter(
  value: Record<string, unknown>,
  context: ValidationContext,
): StateAdapterSnapshot {
  return {
    adapter: readBoundedString(value.adapter, "invalid-adapter"),
    value: cloneSerializedValue(value.value, context),
    capturedAt: readTimestamp(value.capturedAt),
  };
}

function cloneSerializedValue(
  value: unknown,
  context: ValidationContext,
  depth = 0,
): SerializedValue {
  if (context.nodes >= context.limits.maxTotalNodes) {
    throw new ComponentStateSnapshotValidationError("invalid-serialized-value");
  }
  context.nodes += 1;
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return Object.is(value, -0) ? 0 : value;
  if (typeof value === "string") {
    if (value.length > context.limits.maxStringLength) {
      throw new ComponentStateSnapshotValidationError("invalid-serialized-value");
    }
    return value;
  }
  if (depth >= context.limits.maxDepth) {
    throw new ComponentStateSnapshotValidationError("invalid-serialized-value");
  }
  if (Array.isArray(value)) {
    if (value.length > context.limits.maxArrayLength) {
      throw new ComponentStateSnapshotValidationError("invalid-serialized-value");
    }
    const result: SerializedValue[] = [];
    for (let index = 0; index < value.length; index += 1) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      if (descriptor === undefined || !("value" in descriptor)) {
        throw new ComponentStateSnapshotValidationError("invalid-serialized-value");
      }
      result.push(cloneSerializedValue(descriptor.value, context, depth + 1));
    }
    return result;
  }
  if (!isPlainRecord(value)) {
    throw new ComponentStateSnapshotValidationError("invalid-serialized-value");
  }
  const keys = Object.keys(value);
  if (keys.length > context.limits.maxObjectKeys) {
    throw new ComponentStateSnapshotValidationError("invalid-serialized-value");
  }
  const result: { [key: string]: SerializedValue } = {};
  for (const key of keys.sort()) {
    if (
      key.length > context.limits.maxStringLength ||
      key === "__proto__" ||
      key === "constructor" ||
      key === "prototype"
    ) {
      throw new ComponentStateSnapshotValidationError("invalid-serialized-value");
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !("value" in descriptor)) {
      throw new ComponentStateSnapshotValidationError("invalid-serialized-value");
    }
    Object.defineProperty(result, key, {
      configurable: true,
      enumerable: true,
      value: cloneSerializedValue(descriptor.value, context, depth + 1),
      writable: true,
    });
  }
  return result;
}

function readSource(value: unknown, limits: ComponentStateSnapshotLimits): SourceLocation {
  if (!isPlainRecord(value) || !hasOnlyKnownKeys(value, ["file", "line", "column"])) {
    throw new ComponentStateSnapshotValidationError("invalid-source");
  }
  assertDataProperties(value, "invalid-source");
  const file = readBoundedString(value.file, "invalid-source", limits.maxSourcePathLength);
  assertNoUndefinedOptionalFields(value, ["column"]);
  if (!isSafeIndex(value.line, false)) {
    throw new ComponentStateSnapshotValidationError("invalid-source");
  }
  if (value.column !== undefined && !isSafeIndex(value.column, true)) {
    throw new ComponentStateSnapshotValidationError("invalid-source");
  }
  return {
    file,
    line: value.line,
    ...(value.column === undefined ? {} : { column: value.column }),
  };
}

function readHookKind(value: unknown): NonNullable<NamedHookState["kind"]> {
  if (
    value === "useState" ||
    value === "useReducer" ||
    value === "useMemo" ||
    value === "useRef" ||
    value === "unknown"
  )
    return value;
  throw new ComponentStateSnapshotValidationError("invalid-hook");
}

function readTimestamp(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new ComponentStateSnapshotValidationError("invalid-timestamp");
  }
  return value;
}

function readBoundedString(
  value: unknown,
  code: ComponentStateSnapshotValidationCode,
  max = DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS.maxStringLength,
): string {
  if (typeof value !== "string" || value.length === 0 || value.length > max) {
    throw new ComponentStateSnapshotValidationError(code);
  }
  return value;
}

function isSafeIndex(value: unknown, allowZero = true): value is number {
  return (
    typeof value === "number" && Number.isSafeInteger(value) && (allowZero ? value >= 0 : value > 0)
  );
}

function isComponentId(value: unknown): value is string {
  return isMountedComponentId(value);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasOnlyKnownKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function assertNoUndefinedOptionalFields(
  value: Record<string, unknown>,
  keys: readonly string[],
): void {
  for (const key of keys) {
    if (Object.hasOwn(value, key) && value[key] === undefined) {
      throw new ComponentStateSnapshotValidationError("invalid-shape");
    }
  }
}

function assertDataProperties(
  value: Record<string, unknown>,
  code: ComponentStateSnapshotValidationCode,
): void {
  for (const key of Object.keys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !("value" in descriptor)) {
      throw new ComponentStateSnapshotValidationError(code);
    }
  }
}

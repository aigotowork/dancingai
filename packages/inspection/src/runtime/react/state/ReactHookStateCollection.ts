import { DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS } from "../../core/index.js";
import type { ComponentIndexRecord, NamedHookState, SerializedValue } from "@dancingai/inspection-contracts/values";
import type { ReactInspectionResult } from "../contracts.js";
import type { HookRuntimeDriver } from "./HookRuntimeReader.js";
import type { HookSourceMapMergeResult, HookSourceMapResolver } from "./HookSourceMapResolver.js";
import type { ReactHookStateCollectionOutcome } from "./ReactHookStateProviderPort.js";

const CORE_STATE_VALUE_NODE_BUDGET = 500;
const CORE_STATE_ARRAY_LENGTH = DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS.maxArrayLength;
const CORE_STATE_OBJECT_KEYS = DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS.maxObjectKeys;

export interface ReactHookStateCollectionInput {
  readonly component: ComponentIndexRecord;
  readonly hookDriver: HookRuntimeDriver;
  readonly resolver: HookSourceMapResolver | undefined;
  readonly resolveFiber: (componentId: string) => object | undefined;
  readonly now: () => number;
}

/** Reads, merges, and bounds one request-time Hook snapshot without retaining it. */
export function collectReactHookState(
  input: ReactHookStateCollectionInput,
): ReactHookStateCollectionOutcome {
  const held = input.resolveFiber(input.component.id);
  if (held === undefined) return hookNotFound("fiber-not-found");

  const runtime = input.hookDriver.readHookValuesFromFiber(held);
  if (runtime.status !== "ok") return mapHookRuntimeFailure(runtime);
  if (input.resolver === undefined) return hookUnsupported("hook-source-map-not-configured");
  const merged = input.resolver.mergeFromFiber(held, runtime.value);
  if (merged.status !== "ok") return mapHookSourceMapFailure(merged);
  if (!merged.value.complete) {
    return hookUnsupported("hook-state-mismatch", "runtime-source-map-index-mismatch");
  }
  return {
    status: "found",
    hooks: boundHookStates(merged.value.hooks),
    capturedAt: boundedNow(input.now),
  };
}

function mapHookRuntimeFailure(
  result: Exclude<ReactInspectionResult<readonly unknown[]>, { readonly status: "ok" }>,
): ReactHookStateCollectionOutcome {
  if (result.status === "unavailable") {
    if (result.reason === "unmounted") return hookUnmounted();
    return hookNotFound(result.reason);
  }
  if (result.status === "unsupported") {
    return hookUnsupported(
      result.reason === "unsupported-react-version"
        ? "unsupported-react-version"
        : "unsupported-fiber-layout",
      result.detail,
    );
  }
  return hookError("hook-runtime-failure");
}

function mapHookSourceMapFailure(
  result: Exclude<HookSourceMapMergeResult, { readonly status: "ok" }>,
): ReactHookStateCollectionOutcome {
  switch (result.status) {
    case "missing":
      if (result.reason === "unmounted") return hookUnmounted();
      if (result.reason === "fiber-not-found") return hookNotFound("fiber-not-found");
      return hookUnsupported("source-map-not-found", result.detail);
    case "unsupported":
      return hookUnsupported("unsupported-fiber-layout", result.detail);
    case "mismatch":
      return hookUnsupported(result.reason, result.detail);
    case "error":
      return hookError("source-map-provider-failure");
  }
}

function hookNotFound(
  reason: "component-not-found" | "fiber-not-found",
): ReactHookStateCollectionOutcome {
  return { capability: "component-hook-state-provider", status: "not-found", reason };
}

function hookUnmounted(): ReactHookStateCollectionOutcome {
  return {
    capability: "component-hook-state-provider",
    status: "unmounted",
    reason: "component-unmounted",
  };
}

function hookUnsupported(
  reason:
    | "unsupported-react-version"
    | "unsupported-fiber-layout"
    | "hook-source-map-not-configured"
    | "source-map-not-found"
    | "source-map-incomplete"
    | "source-map-invalid"
    | "source-map-wrapper-mismatch"
    | "hook-state-mismatch",
  detail?: string,
): ReactHookStateCollectionOutcome {
  return {
    capability: "component-hook-state-provider",
    status: "unsupported",
    reason,
    ...(detail === undefined ? {} : { detail }),
  };
}

function hookError(
  reason: "hook-runtime-failure" | "source-map-provider-failure" | "invalid-driver-result",
): ReactHookStateCollectionOutcome {
  return { capability: "component-hook-state-provider", status: "error", reason };
}

function cloneHookState(hook: NamedHookState): NamedHookState {
  return {
    index: hook.index,
    value: hook.value,
    ...(hook.name === undefined ? {} : { name: hook.name }),
    ...(hook.kind === undefined ? {} : { kind: hook.kind }),
    ...(hook.source === undefined ? {} : { source: { ...hook.source } }),
  };
}

function boundHookStates(hooks: readonly NamedHookState[]): NamedHookState[] {
  if (hooks.length === 0) return [];
  let remaining = CORE_STATE_VALUE_NODE_BUDGET;
  return hooks.map((hook, index) => {
    const remainingHooks = hooks.length - index;
    const budget = Math.max(1, Math.floor(remaining / remainingHooks));
    const bounded = boundSerializedValue(hook.value, budget);
    remaining -= bounded.nodes;
    return { ...cloneHookState(hook), value: bounded.value };
  });
}

interface BoundedSerializedValue {
  readonly value: SerializedValue;
  readonly nodes: number;
}

function boundSerializedValue(value: SerializedValue, budget: number): BoundedSerializedValue {
  if (typeof value !== "object" || value === null) return { value, nodes: 1 };
  if (budget <= 1) return { value: "...[truncated]", nodes: 1 };

  const entries = Array.isArray(value)
    ? value.map((entry, index) => [String(index), entry] as const)
    : Object.keys(value)
        .sort()
        .map((key) => [key, value[key] as SerializedValue] as const);
  const isArray = Array.isArray(value);
  const output: SerializedValue[] | Record<string, SerializedValue> = isArray ? [] : {};
  let remaining = budget - 1;
  let processed = 0;
  const maxEntries = isArray ? CORE_STATE_ARRAY_LENGTH : CORE_STATE_OBJECT_KEYS;
  const lengthLimited = entries.length > maxEntries;
  const outputEntryLimit = lengthLimited ? Math.max(0, maxEntries - 1) : maxEntries;
  const entryCapacity = Math.min(
    entries.length,
    outputEntryLimit,
    Math.max(0, entries.length > remaining ? remaining - 1 : remaining),
  );

  for (const [key, entry] of entries.slice(0, entryCapacity)) {
    const remainingEntries = entryCapacity - processed;
    const entryBudget = Math.max(1, Math.floor(remaining / remainingEntries));
    const bounded = boundSerializedValue(entry, entryBudget);
    if (isArray) {
      (output as SerializedValue[]).push(bounded.value);
    } else {
      Object.defineProperty(output, key, {
        configurable: true,
        enumerable: true,
        value: bounded.value,
        writable: true,
      });
    }
    remaining -= bounded.nodes;
    processed += 1;
  }
  if (processed < entries.length && remaining > 0) {
    if (isArray) {
      (output as SerializedValue[]).push("...[truncated]");
    } else {
      Object.defineProperty(output, "$truncated", {
        configurable: true,
        enumerable: true,
        value: "...[truncated]",
        writable: true,
      });
    }
    remaining -= 1;
  }
  return { value: output, nodes: budget - remaining };
}

function boundedNow(now: () => number): number {
  try {
    const value = now();
    return Number.isSafeInteger(value) && value >= 0 ? value : Date.now();
  } catch {
    return Date.now();
  }
}

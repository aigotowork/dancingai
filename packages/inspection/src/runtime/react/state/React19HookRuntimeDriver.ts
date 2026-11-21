import { type SerializedValue, safeSerialize } from "@dancingai/inspection-contracts/values";
import type { ReactCommitBridge } from "../compatibility/react-19-1-1/bridge.js";
import {
  type FiberRootLike,
  findHostRoot,
  isFiberLike,
  isObjectLike,
  resolveCurrentFiberForRoot,
} from "../compatibility/react-19-1-1/FiberLayout.js";
import type { ReactFiberHandle } from "../component/ReactComponentIndexer.js";
import {
  type ReactCapabilitySupport,
  type ReactInspectionResult,
  unsupportedReactCapability,
} from "../contracts.js";
import type { HookRuntimeDriver, RuntimeHookKind, RuntimeHookValue } from "./HookRuntimeReader.js";

const HOOK_RUNTIME_READING_CAPABILITY = "hook-runtime-reading" as const;
const DEFAULT_MAX_HOOKS = 100;
const MAX_VALUE_SCAN_DEPTH = 4;
const MAX_VALUE_SCAN_KEYS = 100;

/**
 * The bridge is intentionally required instead of a caller-supplied version string.
 * `installReactCommitBridge` is the source of renderer/version evidence in production.
 */
export interface React19HookRuntimeDriverOptions {
  readonly bridge: Pick<ReactCommitBridge, "hasSupportedRenderer" | "supportedReactVersions">;
  readonly resolveFiber?: (componentId: string) => ReactFiberHandle | undefined;
  readonly isDisposed?: () => boolean;
  readonly maxHooks?: number;
}

interface HookNodeFields {
  readonly memoizedState: unknown;
  readonly queue: unknown;
  readonly next: unknown;
}

/** Reads the shared supported Hook layout without retaining private objects. */
export class React19HookRuntimeDriver implements HookRuntimeDriver {
  readonly #bridge: Pick<ReactCommitBridge, "hasSupportedRenderer" | "supportedReactVersions">;
  readonly #resolveFiber: ((componentId: string) => ReactFiberHandle | undefined) | undefined;
  readonly #isDisposed: () => boolean;
  readonly #maxHooks: number;

  constructor(options: React19HookRuntimeDriverOptions) {
    this.#bridge = options.bridge;
    this.#resolveFiber = options.resolveFiber;
    this.#isDisposed = options.isDisposed ?? (() => false);
    this.#maxHooks = normalizeLimit(options.maxHooks, DEFAULT_MAX_HOOKS);
  }

  get capability(): ReactCapabilitySupport {
    if (this.#isDisposed()) {
      return unsupportedReactCapability(
        HOOK_RUNTIME_READING_CAPABILITY,
        "capability-disabled",
        "disposed",
      );
    }
    if (!this.#bridge.hasSupportedRenderer) {
      return unsupportedReactCapability(
        HOOK_RUNTIME_READING_CAPABILITY,
        "unsupported-react-version",
        "renderer-version-unverifiable-or-mismatched",
      );
    }
    return {
      capability: HOOK_RUNTIME_READING_CAPABILITY,
      status: "supported",
      implementation: "react-dom-hook-list",
      ...(this.#bridge.supportedReactVersions === undefined
        ? {}
        : { reactVersions: this.#bridge.supportedReactVersions }),
    };
  }

  readHookValues(componentId: string): ReactInspectionResult<readonly RuntimeHookValue[]> {
    const capability = this.capability;
    if (capability.status === "unsupported") return capability;
    if (typeof componentId !== "string" || componentId.length === 0) {
      return unavailable("component-not-found");
    }
    const fiber = this.#resolveFiber?.(componentId);
    if (fiber === undefined) return unavailable("component-not-found");
    return this.readHookValuesFromFiber(fiber);
  }

  readHookValuesFromFiber(
    fiber: ReactFiberHandle,
  ): ReactInspectionResult<readonly RuntimeHookValue[]> {
    const capability = this.capability;
    if (capability.status === "unsupported") return capability;
    try {
      if (!isFiberLike(fiber)) return unavailable("fiber-not-found");
      const tag = readDataProperty(fiber, "tag");
      if (!tag.ok || typeof tag.value !== "number") return unavailable("fiber-not-found");
      const hostRoot = findHostRoot(fiber);
      const root = hostRoot?.stateNode;
      if (!isObjectLike(root)) return unavailable("unmounted");
      const current = resolveCurrentFiberForRoot(fiber, root as FiberRootLike);
      if (current.status === "unmounted") return unavailable("unmounted");
      if (current.status === "invalid") {
        return unsupportedReactCapability(
          HOOK_RUNTIME_READING_CAPABILITY,
          "unsupported-fiber-layout",
          current.detail,
        );
      }
      if (!isHookFiberTag(current.fiber.tag)) {
        return unsupportedReactCapability(
          HOOK_RUNTIME_READING_CAPABILITY,
          "unsupported-fiber-layout",
          "unsupported-hook-fiber-tag",
        );
      }
      const memoizedState = readDataProperty(current.fiber, "memoizedState");
      if (!memoizedState.ok) {
        return unsupportedReactCapability(
          HOOK_RUNTIME_READING_CAPABILITY,
          "unsupported-fiber-layout",
          "hook-list-head-unreadable",
        );
      }
      return readHookList(memoizedState.value, this.#maxHooks);
    } catch {
      return {
        capability: HOOK_RUNTIME_READING_CAPABILITY,
        status: "error",
        reason: "driver-failure",
      };
    }
  }
}

/** Structural slot probe shared with read-only browser observation. This alone does not establish renderer/version support. */
export function readHookList(
  head: unknown,
  maxHooks: number,
): ReactInspectionResult<readonly RuntimeHookValue[]> {
  if (head === null || head === undefined) return ok([]);
  if (!isObjectLike(head)) return unsupported("hook-list-head-invalid");

  const values: RuntimeHookValue[] = [];
  const visited = new Set<object>();
  let current: unknown = head;
  for (let index = 0; index < maxHooks; index += 1) {
    if (!isObjectLike(current)) return unsupported("hook-next-invalid");
    if (visited.has(current)) return unsupported("hook-cycle");
    visited.add(current);
    const fields = readHookNodeFields(current);
    if (fields === undefined) return unsupported("hook-node-invalid");
    values.push({
      index,
      preview: serializeHookValue(fields.memoizedState),
      kind: inferHookKind(fields.memoizedState, fields.queue),
    });
    if (fields.next === null) return ok(values);
    if (!isObjectLike(fields.next)) return unsupported("hook-next-invalid");
    current = fields.next;
  }
  return unsupported("hook-list-limit-exceeded");
}

function readHookNodeFields(value: object): HookNodeFields | undefined {
  const memoizedState = readDataProperty(value, "memoizedState");
  const baseState = readDataProperty(value, "baseState");
  const baseQueue = readDataProperty(value, "baseQueue");
  const queue = readDataProperty(value, "queue");
  const next = readDataProperty(value, "next");
  if (!memoizedState.ok || !baseState.ok || !baseQueue.ok || !queue.ok || !next.ok)
    return undefined;
  if (queue.value !== null && !isObjectLike(queue.value)) return undefined;
  if (next.value !== null && !isObjectLike(next.value)) return undefined;
  return { memoizedState: memoizedState.value, queue: queue.value, next: next.value };
}

function inferHookKind(value: unknown, queue: unknown): RuntimeHookKind {
  if (isObjectLike(queue)) {
    const reducer = readDataProperty(queue, "lastRenderedReducer");
    if (reducer.ok && typeof reducer.value === "function") {
      return reducer.value.name === "basicStateReducer" ? "useState" : "useReducer";
    }
    return "unknown";
  }
  if (isObjectLike(value)) {
    const current = readDataProperty(value, "current");
    if (current.ok && Object.keys(value).length === 1) return "useRef";
  }
  if (Array.isArray(value) && value.length === 2) {
    const deps = value[1];
    if ((deps === null || Array.isArray(deps)) && typeof value[0] !== "function") {
      return "useMemo";
    }
  }
  return "unknown";
}

function serializeHookValue(value: unknown): SerializedValue {
  if (containsReactPrivate(value, 0, new Set<object>())) return { $type: "unsupported" };
  return redactFunctionNames(safeSerialize(value));
}

function redactFunctionNames(value: SerializedValue): SerializedValue {
  if (Array.isArray(value)) return value.map(redactFunctionNames);
  if (typeof value !== "object" || value === null) return value;
  if (value.$type === "function") return { $type: "function" };
  if (value.$type === "error") {
    return {
      $type: "error",
      message: redactFunctionNames(value.message),
      name: redactFunctionNames(value.name),
    };
  }
  if (value.$type === "record" && Array.isArray(value.entries)) {
    const entries = value.entries as Array<{
      readonly key: string;
      readonly value: SerializedValue;
    }>;
    return {
      $type: "record",
      entries: entries.map((entry) => ({
        key: entry.key,
        value: redactFunctionNames(entry.value),
      })),
      ...(value.truncated === undefined
        ? {}
        : {
            truncated:
              typeof value.truncated === "string"
                ? value.truncated
                : { $type: "max-total" as const },
          }),
    };
  }
  if (typeof value.$type === "string") return value;
  const result: Record<string, SerializedValue> = {};
  for (const [key, entry] of Object.entries(value as Record<string, SerializedValue>)) {
    const redacted = redactFunctionNames(entry);
    if (isFunctionMarker(redacted)) continue;
    result[key] = redacted;
  }
  return result;
}

function isFunctionMarker(value: SerializedValue): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    value.$type === "function"
  );
}

function containsReactPrivate(value: unknown, depth: number, visited: Set<object>): boolean {
  if (depth > MAX_VALUE_SCAN_DEPTH || typeof value !== "object" || value === null) return false;
  if (visited.has(value)) return false;
  visited.add(value);
  try {
    if (looksLikeFiber(value)) return true;
    if (isDomLike(value)) return false;
    if (Array.isArray(value)) {
      for (const item of value.slice(0, MAX_VALUE_SCAN_KEYS)) {
        if (containsReactPrivate(item, depth + 1, visited)) return true;
      }
      return false;
    }
    for (const key of Object.keys(value).slice(0, MAX_VALUE_SCAN_KEYS)) {
      const property = readDataProperty(value, key);
      if (property.ok && containsReactPrivate(property.value, depth + 1, visited)) return true;
    }
    return false;
  } catch {
    return true;
  }
}

function looksLikeFiber(value: object): boolean {
  const tag = readDataProperty(value, "tag");
  if (!tag.ok || typeof tag.value !== "number") return false;
  return ["return", "child", "sibling", "alternate"].every((key) => {
    const property = readDataProperty(value, key);
    return (
      property.ok &&
      (property.value === null || property.value === undefined || isObjectLike(property.value))
    );
  });
}

function isDomLike(value: object): boolean {
  const nodeType = readDataProperty(value, "nodeType");
  const nodeName = readDataProperty(value, "nodeName");
  return (
    nodeType.ok &&
    typeof nodeType.value === "number" &&
    nodeName.ok &&
    typeof nodeName.value === "string"
  );
}

function isHookFiberTag(tag: unknown): boolean {
  return tag === 0 || tag === 11 || tag === 14 || tag === 15;
}

function readDataProperty(
  value: object,
  key: PropertyKey,
): { readonly ok: true; readonly value: unknown } | { readonly ok: false } {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor !== undefined && "value" in descriptor
      ? { ok: true, value: descriptor.value }
      : { ok: false };
  } catch {
    return { ok: false };
  }
}

function normalizeLimit(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

function ok(
  value: readonly RuntimeHookValue[],
): ReactInspectionResult<readonly RuntimeHookValue[]> {
  return { capability: HOOK_RUNTIME_READING_CAPABILITY, status: "ok", value };
}

function unsupported(detail: string): ReactInspectionResult<never> {
  return unsupportedReactCapability(
    HOOK_RUNTIME_READING_CAPABILITY,
    "unsupported-fiber-layout",
    detail,
  );
}

function unavailable(
  reason: "component-not-found" | "fiber-not-found" | "unmounted",
): ReactInspectionResult<never> {
  return { capability: HOOK_RUNTIME_READING_CAPABILITY, status: "unavailable", reason };
}

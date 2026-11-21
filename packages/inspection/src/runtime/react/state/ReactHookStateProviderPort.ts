import {
  type ComponentStateCollectionContext,
  cloneAndValidateSerializedValue,
} from "../../core/index.js";
import type {
  ComponentIndexRecord,
  ComponentStateSnapshot,
  NamedHookState,
  SerializedValue,
} from "@dancingai/inspection-contracts/values";

export const COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY = "component-hook-state-provider" as const;

const MAX_COMPONENT_ID_LENGTH = 256;
const MAX_REDACTIONS = 100;
const MAX_REDACTION_SCAN_NODES = 500;

export type ReactHookStateRedactionCode =
  | "bounded-value"
  | "function-value"
  | "private-value"
  | "sensitive-value"
  | "unreadable-value";

export interface ReactHookStateRedaction {
  readonly hookIndex: number;
  readonly code: ReactHookStateRedactionCode;
}

export type ReactHookStateProviderResult =
  | {
      readonly capability: typeof COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY;
      readonly status: "ok" | "redacted";
      readonly value: ComponentStateSnapshot;
      readonly redactions: readonly ReactHookStateRedaction[];
      readonly producerEpoch: number;
      readonly mountedRevision: number;
    }
  | {
      readonly capability: typeof COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY;
      readonly status: "not-found";
      readonly reason: "component-not-found" | "fiber-not-found";
    }
  | {
      readonly capability: typeof COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY;
      readonly status: "unmounted";
      readonly reason: "component-unmounted";
    }
  | {
      readonly capability: typeof COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY;
      readonly status: "unsupported";
      readonly reason:
        | "unsupported-react-version"
        | "unsupported-fiber-layout"
        | "hook-source-map-not-configured"
        | "source-map-not-found"
        | "source-map-incomplete"
        | "source-map-invalid"
        | "source-map-wrapper-mismatch"
        | "hook-state-mismatch";
      readonly detail?: string;
    }
  | {
      readonly capability: typeof COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY;
      readonly status: "stale";
      readonly reason: "producer-invalidated" | "mounted-revision-changed" | "core-context-stale";
    }
  | {
      readonly capability: typeof COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY;
      readonly status: "aborted";
      readonly reason: "request-aborted";
    }
  | {
      readonly capability: typeof COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY;
      readonly status: "released";
      readonly reason: "lease-released";
    }
  | {
      readonly capability: typeof COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY;
      readonly status: "disposed";
      readonly reason: "producer-disposed";
    }
  | {
      readonly capability: typeof COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY;
      readonly status: "error";
      readonly reason:
        | "hook-runtime-failure"
        | "source-map-provider-failure"
        | "invalid-driver-result";
      readonly detail?: "request-validation-failed" | "hook-state-validation-failed";
    };

export interface ReactHookStatePort {
  collect(
    componentId: string,
    context: ComponentStateCollectionContext,
  ): ReactHookStateProviderResult;
}

export type ReactHookStateCollectionOutcome =
  | {
      readonly status: "found";
      readonly hooks: readonly NamedHookState[];
      readonly capturedAt: number;
    }
  | Extract<
      ReactHookStateProviderResult,
      { readonly status: "not-found" | "unmounted" | "unsupported" | "error" }
    >;

export interface ReactHookStateProviderOwner {
  readonly getEpoch: () => number;
  readonly getMountedRevision: () => number;
  readonly isDisposed: () => boolean;
  readonly getComponent: (componentId: string) => ComponentIndexRecord | undefined;
  readonly collectHookState: (component: ComponentIndexRecord) => ReactHookStateCollectionOutcome;
}

export interface ReactHookStateLeaseState {
  readonly isReleased: () => boolean;
}

/** Creates the lazy Hook collector without reading Fiber or source-map state. */
export function createReactHookStatePort(
  owner: ReactHookStateProviderOwner,
  lease: ReactHookStateLeaseState,
): ReactHookStatePort {
  return {
    collect(componentId, context) {
      const lifecycle = lifecycleResult(owner, lease);
      if (lifecycle !== undefined) return lifecycle;
      if (!isValidRequest(componentId, context))
        return errorResult("invalid-driver-result", "request-validation-failed");
      if (context.signal.aborted) return abortedResult();

      const producerEpoch = owner.getEpoch();
      const mountedRevision = owner.getMountedRevision();
      const component = owner.getComponent(componentId);
      if (component === undefined) return notFoundResult("component-not-found");
      if (!sameComponentIdentity(component, context.component)) {
        return staleResult("core-context-stale");
      }

      let collected: ReactHookStateCollectionOutcome;
      try {
        collected = owner.collectHookState(component);
      } catch {
        return errorResult("hook-runtime-failure");
      }
      const invalid = requestInvalidation(
        owner,
        lease,
        context.signal,
        producerEpoch,
        mountedRevision,
      );
      if (invalid !== undefined) return invalid;
      if (collected.status !== "found") return collected;

      let hooks: NamedHookState[];
      try {
        hooks = collected.hooks.map(cloneHookState);
      } catch {
        return errorResult("invalid-driver-result", "hook-state-validation-failed");
      }
      const snapshot: ComponentStateSnapshot = {
        componentId,
        hooks,
        capturedAt: collected.capturedAt,
      };
      const redactions = collectRedactions(snapshot.hooks ?? []);
      return {
        capability: COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY,
        status: redactions.length === 0 ? "ok" : "redacted",
        value: snapshot,
        redactions,
        producerEpoch,
        mountedRevision,
      };
    },
  };
}

function cloneHookState(hook: NamedHookState): NamedHookState {
  if (!Number.isSafeInteger(hook.index) || hook.index < 0) {
    throw new TypeError("invalid-hook-index");
  }
  const value = cloneAndValidateSerializedValue(hook.value);
  return {
    index: hook.index,
    value,
    ...(hook.name === undefined ? {} : { name: hook.name }),
    ...(hook.kind === undefined ? {} : { kind: hook.kind }),
    ...(hook.source === undefined ? {} : { source: { ...hook.source } }),
  };
}

function requestInvalidation(
  owner: ReactHookStateProviderOwner,
  lease: ReactHookStateLeaseState,
  signal: AbortSignal,
  producerEpoch: number,
  mountedRevision: number,
): ReactHookStateProviderResult | undefined {
  const lifecycle = lifecycleResult(owner, lease);
  if (lifecycle !== undefined) return lifecycle;
  if (signal.aborted) return abortedResult();
  if (owner.getEpoch() !== producerEpoch) return staleResult("producer-invalidated");
  if (owner.getMountedRevision() !== mountedRevision) {
    return staleResult("mounted-revision-changed");
  }
  return undefined;
}

function lifecycleResult(
  owner: ReactHookStateProviderOwner,
  lease: ReactHookStateLeaseState,
): ReactHookStateProviderResult | undefined {
  if (owner.isDisposed()) {
    return {
      capability: COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY,
      status: "disposed",
      reason: "producer-disposed",
    };
  }
  if (lease.isReleased()) {
    return {
      capability: COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY,
      status: "released",
      reason: "lease-released",
    };
  }
  return undefined;
}

function collectRedactions(hooks: readonly NamedHookState[]): ReactHookStateRedaction[] {
  const result: ReactHookStateRedaction[] = [];
  let remaining = MAX_REDACTION_SCAN_NODES;
  for (const hook of hooks) {
    const codes = new Set<ReactHookStateRedactionCode>();
    const stack: SerializedValue[] = [hook.value];
    while (stack.length > 0 && remaining > 0) {
      const value = stack.pop();
      if (value === undefined) continue;
      remaining -= 1;
      if (typeof value === "string") {
        if (value.endsWith("...[truncated]")) codes.add("bounded-value");
        continue;
      }
      if (typeof value !== "object" || value === null) continue;
      if (Array.isArray(value)) {
        for (const entry of value) stack.push(entry);
        continue;
      }
      const marker = typeof value.$type === "string" ? value.$type : undefined;
      const code = redactionCode(marker);
      if (code !== undefined) codes.add(code);
      for (const entry of serializedChildren(value)) stack.push(entry);
    }
    if (remaining === 0) codes.add("bounded-value");
    for (const code of codes) {
      if (result.length >= MAX_REDACTIONS) return result;
      result.push({ hookIndex: hook.index, code });
    }
  }
  return result;
}

function redactionCode(marker: string | undefined): ReactHookStateRedactionCode | undefined {
  switch (marker) {
    case "redacted":
      return "sensitive-value";
    case "function":
      return "function-value";
    case "dom-node":
    case "unsupported":
      return "private-value";
    case "circular":
    case "max-depth":
    case "max-total":
    case "truncated":
      return "bounded-value";
    case "unreadable":
      return "unreadable-value";
    default:
      return undefined;
  }
}

function serializedChildren(
  value: Exclude<SerializedValue, null | boolean | number | string | unknown[]>,
): SerializedValue[] {
  if (value.$type === "error") return [value.message, value.name];
  if (value.$type === "record" && Array.isArray(value.entries)) {
    return (value.entries as Array<{ readonly value: SerializedValue }>).map(
      (entry) => entry.value,
    );
  }
  if (typeof value.$type === "string") return [];
  return Object.values(value as Record<string, SerializedValue>);
}

function isValidRequest(componentId: string, context: ComponentStateCollectionContext): boolean {
  return (
    typeof componentId === "string" &&
    componentId.length > 0 &&
    componentId.length <= MAX_COMPONENT_ID_LENGTH &&
    isPlainRecord(context) &&
    hasOnlyDataProperties(context) &&
    isComponentRecord(context.component) &&
    context.component.id === componentId &&
    isAbortSignal(context.signal)
  );
}

function sameComponentIdentity(left: ComponentIndexRecord, right: ComponentIndexRecord): boolean {
  return (
    left.id === right.id &&
    left.useSiteId === right.useSiteId &&
    left.displayName === right.displayName &&
    left.parentId === right.parentId
  );
}

function isComponentRecord(value: unknown): value is ComponentIndexRecord {
  return (
    isPlainRecord(value) &&
    hasOnlyDataProperties(value) &&
    typeof value.id === "string" &&
    typeof value.useSiteId === "string" &&
    typeof value.displayName === "string" &&
    Array.isArray(value.childrenIds) &&
    isPlainRecord(value.flags) &&
    typeof value.lastSeenAt === "number" &&
    Number.isFinite(value.lastSeenAt)
  );
}

function isAbortSignal(value: unknown): value is AbortSignal {
  try {
    return (
      typeof value === "object" &&
      value !== null &&
      typeof (value as AbortSignal).aborted === "boolean" &&
      typeof (value as AbortSignal).addEventListener === "function"
    );
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  try {
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  } catch {
    return false;
  }
}

function hasOnlyDataProperties(value: object): boolean {
  try {
    return Object.keys(value).every((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return descriptor !== undefined && "value" in descriptor;
    });
  } catch {
    return false;
  }
}

function notFoundResult(
  reason: "component-not-found" | "fiber-not-found",
): ReactHookStateProviderResult {
  return { capability: COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY, status: "not-found", reason };
}

function staleResult(
  reason: "producer-invalidated" | "mounted-revision-changed" | "core-context-stale",
): ReactHookStateProviderResult {
  return { capability: COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY, status: "stale", reason };
}

function abortedResult(): ReactHookStateProviderResult {
  return {
    capability: COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY,
    status: "aborted",
    reason: "request-aborted",
  };
}

function errorResult(
  reason: "hook-runtime-failure" | "source-map-provider-failure" | "invalid-driver-result",
  detail?: "request-validation-failed" | "hook-state-validation-failed",
): ReactHookStateProviderResult {
  return {
    capability: COMPONENT_HOOK_STATE_PROVIDER_CAPABILITY,
    status: "error",
    reason,
    ...(detail === undefined ? {} : { detail }),
  };
}

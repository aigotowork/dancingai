import type {
  ComponentIndexRecord,
  ComponentInstanceId,
  ComponentOperation,
  OperationSource,
} from "@dancingai/inspection-contracts/values";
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
import { ControlledPropsAnalyzer } from "./ControlledPropsAnalyzer.js";
import { PublicUiOperationAnalyzer } from "./PublicUiOperationAnalyzer.js";
import type {
  ReactOperationDiscoveryDriver,
  ReactOperationDiscoverySnapshot,
} from "./ReactOperationDiscovery.js";
import { RefMethodReader } from "./RefMethodReader.js";

const OPERATION_DISCOVERY_CAPABILITY = "operation-discovery" as const;
const MAX_OPERATIONS = 64;

export interface React19OperationDiscoveryDriverOptions {
  readonly bridge: Pick<ReactCommitBridge, "hasSupportedRenderer" | "supportedReactVersions">;
  readonly resolveFiber?: (componentId: string) => ReactFiberHandle | undefined;
  readonly componentIdForFiber?: (fiber: ReactFiberHandle) => ComponentInstanceId | undefined;
  readonly isDisposed?: () => boolean;
  readonly controlledPropsAnalyzer?: ControlledPropsAnalyzer;
  readonly refMethodReader?: RefMethodReader;
  readonly uiOperationAnalyzer?: PublicUiOperationAnalyzer;
}

/** Shared supported Fiber implementation of request-time public operation discovery. */
export class React19OperationDiscoveryDriver implements ReactOperationDiscoveryDriver {
  readonly #bridge: Pick<ReactCommitBridge, "hasSupportedRenderer" | "supportedReactVersions">;
  readonly #resolveFiber: ((componentId: string) => ReactFiberHandle | undefined) | undefined;
  readonly #componentIdForFiber:
    | ((fiber: ReactFiberHandle) => ComponentInstanceId | undefined)
    | undefined;
  readonly #isDisposed: () => boolean;
  readonly #controlledPropsAnalyzer: ControlledPropsAnalyzer;
  readonly #refMethodReader: RefMethodReader;
  readonly #uiOperationAnalyzer: PublicUiOperationAnalyzer;

  constructor(options: React19OperationDiscoveryDriverOptions) {
    this.#bridge = options.bridge;
    this.#resolveFiber = options.resolveFiber;
    this.#componentIdForFiber = options.componentIdForFiber;
    this.#isDisposed = options.isDisposed ?? (() => false);
    this.#controlledPropsAnalyzer =
      options.controlledPropsAnalyzer ?? new ControlledPropsAnalyzer();
    this.#refMethodReader = options.refMethodReader ?? new RefMethodReader();
    this.#uiOperationAnalyzer = options.uiOperationAnalyzer ?? new PublicUiOperationAnalyzer();
  }

  get capability(): ReactCapabilitySupport {
    if (this.#isDisposed()) {
      return unsupportedReactCapability(
        OPERATION_DISCOVERY_CAPABILITY,
        "capability-disabled",
        "disposed",
      );
    }
    if (!this.#bridge.hasSupportedRenderer) {
      return unsupportedReactCapability(
        OPERATION_DISCOVERY_CAPABILITY,
        "unsupported-react-version",
        "renderer-version-unverifiable-or-mismatched",
      );
    }
    return {
      capability: OPERATION_DISCOVERY_CAPABILITY,
      status: "supported",
      implementation: "react-dom-public-operations",
      ...(this.#bridge.supportedReactVersions === undefined
        ? {}
        : { reactVersions: this.#bridge.supportedReactVersions }),
    };
  }

  discoverOperations(
    component: ComponentIndexRecord,
  ): ReactInspectionResult<ReactOperationDiscoverySnapshot> {
    const capability = this.capability;
    if (capability.status === "unsupported") return capability;
    if (typeof component.id !== "string" || component.id.length === 0) {
      return unavailable("component-not-found");
    }
    const fiber = this.#resolveFiber?.(component.id);
    if (fiber === undefined) return unavailable("component-not-found");
    return this.discoverOperationsFromFiber(component, fiber);
  }

  discoverOperationsFromFiber(
    component: ComponentIndexRecord,
    fiber: ReactFiberHandle,
  ): ReactInspectionResult<ReactOperationDiscoverySnapshot> {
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
      if (current.status === "invalid") return unsupported(current.detail);
      const ownerId = this.#componentIdForFiber?.(current.fiber);
      if (this.#componentIdForFiber !== undefined && ownerId !== component.id) {
        return unavailable("component-not-found");
      }
      const props = readDataProperty(current.fiber, "memoizedProps");
      if (!props.ok || !isObjectLike(props.value)) return unsupported("operation-props-unreadable");

      const controlled = this.#controlledPropsAnalyzer.inferOperations(
        component,
        props.value as Record<string, unknown>,
      );
      if (controlled.status !== "ok") {
        return {
          capability: OPERATION_DISCOVERY_CAPABILITY,
          status: "error",
          reason: "invalid-driver-result",
        };
      }
      const ref = this.#refMethodReader.readOperations(component, current.fiber);
      const ui = this.#uiOperationAnalyzer.analyze(
        component,
        current.fiber,
        this.#componentIdForFiber,
      );
      const merged = mergeOperations(ref.operations, controlled.value, ui.operations);
      return ok({
        operations: merged.operations,
        diagnostics: [
          ...ref.diagnostics,
          ...ui.diagnostics,
          ...(merged.truncated
            ? [
                {
                  code: "operation-limit-exceeded" as const,
                  source: "operation-discovery" as const,
                },
              ]
            : []),
        ],
      });
    } catch {
      return {
        capability: OPERATION_DISCOVERY_CAPABILITY,
        status: "error",
        reason: "driver-failure",
      };
    }
  }
}

const SOURCE_PRIORITY: Record<OperationSource, number> = {
  ref: 0,
  "class-instance": 1,
  "controlled-props": 2,
  adapter: 3,
  ui: 4,
};

function mergeOperations(...sources: readonly (readonly ComponentOperation[])[]): {
  readonly operations: ComponentOperation[];
  readonly truncated: boolean;
} {
  const operations = sources.flat().sort((left, right) => {
    const source = SOURCE_PRIORITY[left.source] - SOURCE_PRIORITY[right.source];
    if (source !== 0) return source;
    return compareText(left.name, right.name);
  });
  const names = new Set<string>();
  const result: ComponentOperation[] = [];
  for (const operation of operations) {
    if (names.has(operation.name)) continue;
    names.add(operation.name);
    result.push({
      ...operation,
      ...(operation.parameters === undefined
        ? {}
        : { parameters: operation.parameters.map((parameter) => ({ ...parameter })) }),
      ...(operation.sourceLocation === undefined
        ? {}
        : { sourceLocation: { ...operation.sourceLocation } }),
    });
    if (result.length === MAX_OPERATIONS) {
      return { operations: result, truncated: operations.length > result.length };
    }
  }
  return { operations: result, truncated: false };
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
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

function ok(
  value: ReactOperationDiscoverySnapshot,
): ReactInspectionResult<ReactOperationDiscoverySnapshot> {
  return { capability: OPERATION_DISCOVERY_CAPABILITY, status: "ok", value };
}

function unavailable(
  reason: "component-not-found" | "fiber-not-found" | "unmounted",
): ReactInspectionResult<never> {
  return { capability: OPERATION_DISCOVERY_CAPABILITY, status: "unavailable", reason };
}

function unsupported(detail: string): ReactInspectionResult<never> {
  return unsupportedReactCapability(
    OPERATION_DISCOVERY_CAPABILITY,
    "unsupported-fiber-layout",
    detail,
  );
}

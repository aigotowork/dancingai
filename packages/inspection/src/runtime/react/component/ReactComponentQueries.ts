import { inspectionContains, inspectionParent, isInspectionToolNode } from "../dom/InspectionRoots.js";
import type { ComponentIndexRecord, ComponentInstanceId } from "@dancingai/inspection-contracts/values";
import {
  type FiberLike,
  type FiberRootLike,
  findHostRoot,
  isFiberLike,
  isObjectLike,
  MAX_FIBER_ANCESTRY,
  probeFiberRoot,
  REACT_CONTAINER_MARKER_PREFIX,
  REACT_FIBER_MARKER_PREFIX,
  resolveCurrentFiberForRoot,
} from "../compatibility/react-19-1-1/FiberLayout.js";
import { type ReactInspectionResult, unsupportedReactCapability } from "../contracts.js";
import { cloneComponentRecord } from "./ReactComponentCapture.js";
import type { ReactFiberHandle } from "./ReactComponentIndexer.js";

const COMPONENT_INDEXING_CAPABILITY = "component-indexing" as const;

export interface ReactComponentQueriesInput {
  readonly fiberIds: WeakMap<object, ComponentInstanceId>;
  readonly getRecords: () => ReadonlyMap<ComponentInstanceId, ComponentIndexRecord>;
  readonly isDisposed: () => boolean;
}

/** Owns version-private index queries without owning the producer lifecycle or view. */
export class ReactComponentQueries {
  readonly #input: ReactComponentQueriesInput;

  constructor(input: ReactComponentQueriesInput) {
    this.#input = input;
  }

  resolveComponentFromDom(node: Element): ReactInspectionResult<ComponentIndexRecord> {
    if (this.#input.isDisposed()) return disposedResult();
    if (isInspectionToolNode(node) || (node.ownerDocument && !inspectionContains(node.ownerDocument, node))) return unavailableResult("component-not-found");
    let current: Element | null = node;
    let sawMarker = false;
    while (current !== null) {
      let resolved: ComponentIndexRecord | undefined;
      for (const key of Object.getOwnPropertyNames(current)) {
        if (
          !key.startsWith(REACT_FIBER_MARKER_PREFIX) &&
          !key.startsWith(REACT_CONTAINER_MARKER_PREFIX)
        ) {
          continue;
        }
        sawMarker = true;
        const value = (current as unknown as Record<string, unknown>)[key];
        if (!isFiberLike(value)) {
          if (value !== null && value !== undefined) {
            return unsupportedResult("invalid-dom-fiber-marker");
          }
          continue;
        }
        const result = this.resolveComponentFromFiber(value);
        if (result.status === "ok") {
          if (resolved === undefined) {
            resolved = result.value;
          } else if (resolved.id !== result.value.id) {
            return unavailableResult("component-not-found", "ambiguous-dom-fiber-association");
          }
          continue;
        }
        if (result.status === "unsupported" || result.status === "error") return result;
        if (result.reason === "unmounted") return result;
      }
      if (resolved !== undefined) return okResult(resolved);
      current = inspectionParent(current);
    }
    return unavailableResult(sawMarker ? "component-not-found" : "fiber-not-found");
  }

  resolveComponentFromFiber(fiber: ReactFiberHandle): ReactInspectionResult<ComponentIndexRecord> {
    if (this.#input.isDisposed()) return disposedResult();
    if (!isFiberLike(fiber)) return unavailableResult("fiber-not-found");
    const hostRoot = findHostRoot(fiber);
    const root = hostRoot?.stateNode;
    if (!isObjectLike(root)) return unavailableResult("unmounted");
    const rootProbe = probeFiberRoot(root);
    if ("detail" in rootProbe) return unsupportedResult(rootProbe.detail);
    const currentResolution = resolveCurrentFiberForRoot(fiber, root as FiberRootLike);
    if (currentResolution.status === "invalid") {
      return unsupportedResult(currentResolution.detail);
    }
    if (currentResolution.status === "unmounted") return unavailableResult("unmounted");

    const records = this.#input.getRecords();
    let candidate: FiberLike | null | undefined = currentResolution.fiber;
    for (
      let depth = 0;
      depth < MAX_FIBER_ANCESTRY && candidate !== null && candidate !== undefined;
      depth += 1
    ) {
      const id = this.#input.fiberIds.get(candidate as object);
      if (id !== undefined) {
        const record = records.get(id);
        if (record !== undefined) return okResult(cloneComponentRecord(record));
      }
      candidate = candidate.return;
    }
    return unavailableResult("component-not-found");
  }

  getChildren(componentId: string): ReactInspectionResult<readonly ComponentIndexRecord[]> {
    if (this.#input.isDisposed()) return disposedResult();
    const records = this.#input.getRecords();
    const record = records.get(componentId);
    if (record === undefined) return unavailableResult("component-not-found");
    return okResult(
      record.childrenIds
        .map((id) => records.get(id))
        .filter((child): child is ComponentIndexRecord => child !== undefined)
        .map(cloneComponentRecord),
    );
  }

  getParent(componentId: string): ReactInspectionResult<ComponentIndexRecord | undefined> {
    if (this.#input.isDisposed()) return disposedResult();
    const records = this.#input.getRecords();
    const record = records.get(componentId);
    if (record === undefined) return unavailableResult("component-not-found");
    return okResult(
      record.parentId === undefined
        ? undefined
        : cloneComponentRecord(records.get(record.parentId) as ComponentIndexRecord),
    );
  }
}

function okResult<T>(value: T): ReactInspectionResult<T> {
  return { capability: COMPONENT_INDEXING_CAPABILITY, status: "ok", value };
}

function unavailableResult(
  reason: "component-not-found" | "fiber-not-found" | "unmounted",
  detail?: string,
): ReactInspectionResult<never> {
  return {
    capability: COMPONENT_INDEXING_CAPABILITY,
    status: "unavailable",
    reason,
    ...(detail === undefined ? {} : { detail }),
  };
}

function unsupportedResult(detail: string): ReactInspectionResult<never> {
  return unsupportedReactCapability(
    COMPONENT_INDEXING_CAPABILITY,
    "unsupported-fiber-layout",
    detail,
  );
}

function disposedResult(): ReactInspectionResult<never> {
  return unsupportedReactCapability(
    COMPONENT_INDEXING_CAPABILITY,
    "capability-disabled",
    "disposed",
  );
}

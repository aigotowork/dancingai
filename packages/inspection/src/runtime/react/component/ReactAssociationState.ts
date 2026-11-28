/** @aiPurpose Own revision-scoped association and bounded direct or screenshot-only rendered-root borrowing. */
import type { ComponentIndexRecord, ComponentInstanceId, SerializedValue } from "@dancingai/inspection-contracts/values";
import {
  type FiberLike,
  type FiberRootLike,
  findHostRoot,
  isFiberLike,
  isHostPortalFiber,
  isObjectLike,
  MAX_FIBER_ANCESTRY,
  MAX_FIBER_NODES,
  probeFiberRoot,
  resolveCurrentFiberForRoot,
  validFiberLinks,
} from "../compatibility/react-19-1-1/FiberLayout.js";
import {
  inspectionContains,
  inspectionParent,
  isInspectionToolNode,
} from "../dom/InspectionRoots.js";
import { serializeComponentProps } from "./component-props.js";
import {
  errorAssociationResult,
  MAX_COMPONENT_DOM_ROOTS,
  notFoundAssociationResult,
  okAssociationResult,
  type ReactAssociationResult,
  type ReactDomRootVisitSummary,
  type ReactRenderedDomRootVisitSummary,
  staleAssociationResult,
  unavailableAssociationResult,
  unsupportedAssociationResult,
} from "./ReactAssociationPort.js";
import { type CapturedPropsMembership, cloneComponentRecord } from "./ReactComponentCapture.js";
import {
  observeDomCandidates,
  type ReactCandidateObservationUnit,
  type ReactCandidateSampler,
  STALE_CANDIDATE_OBSERVATION,
} from "./ReactDomCandidateObservation.js";

export interface ReactAssociationView {
  readonly records: ReadonlyMap<ComponentInstanceId, ComponentIndexRecord>;
  readonly fiberIds: WeakMap<object, ComponentInstanceId>;
  readonly fiberRefs: ReadonlyMap<ComponentInstanceId, WeakRef<object>>;
  readonly hostIds: WeakMap<Element, ComponentInstanceId>;
  readonly propsMembership: WeakMap<FiberLike, CapturedPropsMembership>;
}

interface ResolvedAssociationFiber {
  readonly status: "resolved";
  readonly fiber: FiberLike;
  readonly root: FiberRootLike;
  readonly rootCurrent: FiberLike;
}

interface CollectedDomRoots {
  readonly status: "collected";
  readonly roots: readonly Element[];
  readonly truncated: boolean;
  readonly descendant?: boolean;
  readonly portal?: boolean;
}

interface InvalidDomRootCollection {
  readonly status: "invalid";
  readonly detail: "fiber-cycle" | "invalid-fiber-links" | "traversal-limit-exceeded";
}

interface UnsupportedAssociationState {
  readonly epoch: number;
  readonly reason: "unsupported-react-version" | "unsupported-fiber-layout";
  readonly detail?: string;
}

/** Owns association revision/capture truth and lends roots only during one callback. */
export class ReactAssociationState {
  #revision = 0;
  #epoch = 0;
  #capturedEpoch = 0;
  #captured = false;
  #unsupported: UnsupportedAssociationState | undefined;
  #view: ReactAssociationView = emptyView();
  #observingCandidates = false;

  get revision(): number {
    return this.#revision;
  }

  invalidate(dirtyVersion: number): void {
    this.#epoch = dirtyVersion;
    this.#revision = nextRevision(this.#revision);
  }

  markCaptured(dirtyVersion: number, view: ReactAssociationView): void {
    this.#captured = true;
    this.#epoch = dirtyVersion;
    this.#capturedEpoch = dirtyVersion;
    this.#unsupported = undefined;
    this.#view = view;
    this.#revision = nextRevision(this.#revision);
  }

  markUnsupported(
    dirtyVersion: number,
    reason: "unsupported-react-version" | "unsupported-fiber-layout",
    detail?: string,
  ): void {
    this.#unsupported = {
      epoch: dirtyVersion,
      reason,
      ...(detail === undefined ? {} : { detail }),
    };
    this.#revision = nextRevision(this.#revision);
  }

  resolveComponentFromElement(element: Element): ReactAssociationResult<ComponentIndexRecord> {
    const invalid = this.#validity();
    if (invalid !== undefined) return invalid;
    if (
      !isElement(element) ||
      isInspectionToolNode(element) ||
      (element.ownerDocument && !inspectionContains(element.ownerDocument, element))
    )
      return notFoundAssociationResult("fiber-not-found");

    const visited = new Set<Element>();
    let current: Element | null = element;
    for (let depth = 0; depth < MAX_FIBER_ANCESTRY && current !== null; depth += 1) {
      if (visited.has(current)) {
        return unsupportedAssociationResult("unsupported-fiber-layout", "dom-ancestry-cycle");
      }
      visited.add(current);
      const componentId = this.#view.hostIds.get(current);
      if (componentId !== undefined) {
        const record = this.#view.records.get(componentId);
        return record === undefined
          ? staleAssociationResult()
          : okAssociationResult(cloneComponentRecord(record));
      }
      current = inspectionParent(current);
    }
    if (current !== null) {
      return unsupportedAssociationResult(
        "unsupported-fiber-layout",
        "dom-ancestry-limit-exceeded",
      );
    }
    return notFoundAssociationResult("component-not-found");
  }

  withComponentDomRoots(
    componentId: string,
    visit: (root: Element) => void,
  ): ReactAssociationResult<ReactDomRootVisitSummary> {
    const result = this.#borrowDomRoots(componentId, visit, false);
    return result.status === "ok"
      ? okAssociationResult({ visited: result.value.visited, truncated: result.value.truncated })
      : result;
  }

  /** A separate historical observation; it never lends currentness to other queries. */
  observeComponentDomCandidates(
    componentIds: readonly string[],
    sample: ReactCandidateSampler,
    current: () => void,
  ): ReactAssociationResult<ReactCandidateObservationUnit> {
    if (this.#observingCandidates)
      return errorAssociationResult("driver-failure", "observation-busy");
    const invalid = this.#validity();
    if (invalid) return invalid;
    if (!Array.isArray(componentIds) || typeof sample !== "function")
      return errorAssociationResult("invalid-driver-result", "invalid-observation-targets");
    const revision = this.#revision;
    const check = () => {
      current();
      if (this.#revision !== revision || this.#validity()) throw STALE_CANDIDATE_OBSERVATION;
    };
    this.#observingCandidates = true;
    try {
      check();
      const length = Object.getOwnPropertyDescriptor(componentIds, "length")?.value;
      check();
      if (!Number.isInteger(length) || length < 0 || length > 32)
        return errorAssociationResult("invalid-driver-result", "invalid-observation-targets");
      const ids: string[] = [];
      for (let index = 0; index < length; index++) {
        const descriptor = Object.getOwnPropertyDescriptor(componentIds, index);
        check();
        if (
          !descriptor ||
          !("value" in descriptor) ||
          typeof descriptor.value !== "string" ||
          !descriptor.value.length ||
          ids.includes(descriptor.value)
        )
          return errorAssociationResult("invalid-driver-result", "invalid-observation-targets");
        ids.push(descriptor.value);
      }
      const value = observeDomCandidates(this.#view, Object.freeze(ids), sample, check);
      current();
      return okAssociationResult(
        this.#revision === revision && !this.#validity()
          ? value
          : {
              ...value,
              outcomes: value.outcomes.map((outcome) => ({
                ...outcome,
                association: staleAssociationResult(),
              })),
            },
      );
    } catch (error) {
      return error === STALE_CANDIDATE_OBSERVATION
        ? staleAssociationResult()
        : errorAssociationResult("callback-failure");
    } finally {
      this.#observingCandidates = false;
    }
  }

  readComponentProps(componentId: string): ReactAssociationResult<SerializedValue> {
    const invalid = this.#validity();
    if (invalid !== undefined) return invalid;
    if (typeof componentId !== "string" || !this.#view.records.has(componentId))
      return notFoundAssociationResult("component-not-found");
    const revision = this.#revision;
    const resolution = this.#resolvePropsFiber(componentId);
    if (resolution.status !== "resolved") return resolution;
    const descriptor = Object.getOwnPropertyDescriptor(resolution.fiber, "memoizedProps");
    if (!descriptor || !("value" in descriptor))
      return unsupportedAssociationResult("unsupported-fiber-layout", "component-props-unreadable");
    const value = serializeComponentProps(descriptor.value);
    return this.#isCurrent(revision, resolution)
      ? okAssociationResult(value)
      : staleAssociationResult();
  }

  /** @aiPurpose Borrow first rendered hosts for explicit component screenshot geometry.
   * @aiUsage The callback must finish DOM reads synchronously; direct association remains separate. */
  withRenderedComponentDomRoots(
    componentId: string,
    visit: (root: Element) => void,
  ): ReactAssociationResult<ReactRenderedDomRootVisitSummary> {
    return this.#borrowDomRoots(componentId, visit, true);
  }

  #borrowDomRoots(
    componentId: string,
    visit: (root: Element) => void,
    rendered: boolean,
  ): ReactAssociationResult<ReactRenderedDomRootVisitSummary> {
    const invalid = this.#validity();
    if (invalid !== undefined) return invalid;
    if (typeof componentId !== "string" || !this.#view.records.has(componentId)) {
      return notFoundAssociationResult("component-not-found");
    }
    if (typeof visit !== "function") return errorAssociationResult("callback-failure");

    const associationRevision = this.#revision;
    const resolution = this.#resolveAssociationFiber(componentId);
    if (resolution.status !== "resolved") return resolution;
    const collection = this.#collectComponentDomRoots(resolution.fiber, componentId, rendered);
    if (collection.status === "invalid") {
      return unsupportedAssociationResult("unsupported-fiber-layout", collection.detail);
    }
    if (!this.#isCurrent(associationRevision, resolution)) return staleAssociationResult();
    if (collection.portal) return unavailableAssociationResult("portal-root-unsupported");
    if (collection.roots.length === 0) return unavailableAssociationResult("dom-root-not-found");

    let visited = 0;
    for (const root of collection.roots) {
      if (!this.#isCurrent(associationRevision, resolution)) return staleAssociationResult();
      try {
        visit(root);
      } catch {
        return errorAssociationResult("callback-failure");
      }
      visited += 1;
      if (!this.#isCurrent(associationRevision, resolution)) return staleAssociationResult();
    }
    return okAssociationResult({
      visited,
      truncated: collection.truncated,
      basis: collection.descendant ? "descendant-dom" : "component-dom",
    });
  }

  clear(): void {
    this.#captured = false;
    this.#unsupported = undefined;
    this.#view = emptyView();
  }

  #validity(): ReactAssociationResult<never> | undefined {
    const unsupported = this.#unsupported;
    if (unsupported?.epoch === this.#epoch) {
      return unsupportedAssociationResult(unsupported.reason, unsupported.detail);
    }
    if (!this.#captured) return unavailableAssociationResult("index-not-ready");
    if (this.#capturedEpoch !== this.#epoch) return staleAssociationResult();
    return undefined;
  }

  #resolveAssociationFiber(
    componentId: string,
  ): ResolvedAssociationFiber | ReactAssociationResult<never> {
    const held = this.#view.fiberRefs.get(componentId)?.deref();
    if (!isFiberLike(held)) return notFoundAssociationResult("fiber-not-found");
    const hostRoot = findHostRoot(held);
    const root = hostRoot?.stateNode;
    if (!isObjectLike(root)) return unavailableAssociationResult("unmounted");
    const rootProbe = probeFiberRoot(root);
    if ("detail" in rootProbe) {
      return unsupportedAssociationResult("unsupported-fiber-layout", rootProbe.detail);
    }
    const current = resolveCurrentFiberForRoot(held, root as FiberRootLike);
    if (current.status === "invalid") {
      return unsupportedAssociationResult("unsupported-fiber-layout", current.detail);
    }
    if (current.status === "unmounted") return unavailableAssociationResult("unmounted");
    if (this.#view.fiberIds.get(current.fiber as object) !== componentId) {
      return staleAssociationResult();
    }
    return {
      status: "resolved",
      fiber: current.fiber,
      root: root as FiberRootLike,
      rootCurrent: rootProbe.current,
    };
  }

  #resolvePropsFiber(componentId: string): ResolvedAssociationFiber | ReactAssociationResult<never> {
    const held = this.#view.fiberRefs.get(componentId)?.deref();
    if (!isFiberLike(held)) return notFoundAssociationResult("fiber-not-found");
    const membership = this.#view.propsMembership.get(held);
    if (membership === undefined) return this.#resolveAssociationFiber(componentId);
    if (this.#view.fiberIds.get(held) !== componentId) return staleAssociationResult();
    const root = membership.root.deref();
    const current = membership.current.deref();
    if (root === undefined || current === undefined || root.current !== current)
      return staleAssociationResult();
    const alternate = membership.alternate?.deref();
    if (
      (held.alternate ?? undefined) !== alternate ||
      (alternate !== undefined && alternate.alternate !== held)
    ) {
      return this.#resolveAssociationFiber(componentId);
    }
    return { status: "resolved", fiber: held, root, rootCurrent: current };
  }

  #isCurrent(revision: number, resolution: ResolvedAssociationFiber): boolean {
    return this.#revision === revision && resolution.root.current === resolution.rootCurrent;
  }

  #collectComponentDomRoots(
    componentFiber: FiberLike,
    componentId: string,
    rendered: boolean,
  ): CollectedDomRoots | InvalidDomRootCollection {
    const first = componentFiber.child;
    if (first === null || first === undefined) {
      return { status: "collected", roots: [], truncated: false };
    }
    if (!isFiberLike(first)) return { status: "invalid", detail: "invalid-fiber-links" };

    const stack: Array<{ readonly fiber: FiberLike; readonly hasHostAncestor: boolean }> = [
      { fiber: first, hasHostAncestor: false },
    ];
    const visited = new Set<FiberLike>();
    const seenRoots = new Set<Element>();
    const roots: Element[] = [];
    let truncated = false;
    let descendant = false;

    while (stack.length > 0) {
      const entry = stack.pop();
      if (entry === undefined) continue;
      const fiber = entry.fiber;
      if (visited.has(fiber)) return { status: "invalid", detail: "fiber-cycle" };
      visited.add(fiber);
      if (visited.size > MAX_FIBER_NODES) {
        return { status: "invalid", detail: "traversal-limit-exceeded" };
      }
      if (!validFiberLinks(fiber)) return { status: "invalid", detail: "invalid-fiber-links" };
      if (isFiberLike(fiber.sibling)) {
        stack.push({ fiber: fiber.sibling, hasHostAncestor: entry.hasHostAncestor });
      }

      const indexedId = this.#view.fiberIds.get(fiber as object);
      if (indexedId !== undefined && indexedId !== componentId) {
        if (!rendered) continue;
        descendant = true;
      }
      if (rendered && isHostPortalFiber(fiber)) {
        return { status: "collected", roots: [], truncated: false, portal: true };
      }
      const element = isElement(fiber.stateNode) ? fiber.stateNode : undefined;
      if (
        element !== undefined &&
        !entry.hasHostAncestor &&
        !seenRoots.has(element) &&
        !isInspectionToolNode(element) &&
        (!element.ownerDocument || inspectionContains(element.ownerDocument, element))
      ) {
        seenRoots.add(element);
        if (roots.length < MAX_COMPONENT_DOM_ROOTS) roots.push(element);
        else truncated = true;
      }
      // First hosts cover their physical descendants once; nested registered roots
      // and portals below that host cannot widen this screenshot rectangle.
      if (rendered && element !== undefined) continue;
      if (isFiberLike(fiber.child)) {
        stack.push({
          fiber: fiber.child,
          hasHostAncestor: isHostPortalFiber(fiber)
            ? false
            : entry.hasHostAncestor || element !== undefined,
        });
      }
    }
    return { status: "collected", roots, truncated, descendant };
  }
}

function emptyView(): ReactAssociationView {
  return {
    records: new Map(),
    fiberIds: new WeakMap(),
    fiberRefs: new Map(),
    hostIds: new WeakMap(),
    propsMembership: new WeakMap(),
  };
}

function nextRevision(value: number): number {
  return value >= Number.MAX_SAFE_INTEGER ? 0 : value + 1;
}

function isElement(value: unknown): value is Element {
  return isObjectLike(value) && (value as { nodeType?: unknown }).nodeType === 1;
}

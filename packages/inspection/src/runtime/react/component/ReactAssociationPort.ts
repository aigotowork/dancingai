/** @aiPurpose Lend current component DOM roots synchronously without exporting React or DOM ownership. */
import type { ComponentIndexRecord, SerializedValue } from "@dancingai/inspection-contracts/values";
import type { ReactRuntimeFailureReason, ReactRuntimeUnsupportedReason } from "../contracts.js";
import type {
  ReactCandidateObservationUnit,
  ReactCandidateSampler,
} from "./ReactDomCandidateObservation.js";

export const COMPONENT_ASSOCIATION_CAPABILITY = "component-association" as const;
export const MAX_COMPONENT_DOM_ROOTS = 16;
const STOP_DOM_ROOT_BORROWING = Symbol("stop-dom-root-borrowing");

export type ReactAssociationNotFoundReason = "component-not-found" | "fiber-not-found";

export type ReactAssociationUnavailableReason =
  | "index-not-ready"
  | "unmounted"
  | "dom-root-not-found"
  | "portal-root-unsupported";

export type ReactAssociationErrorReason = ReactRuntimeFailureReason | "callback-failure";

export type ReactAssociationResult<T> =
  | {
      readonly capability: typeof COMPONENT_ASSOCIATION_CAPABILITY;
      readonly status: "ok";
      readonly value: T;
    }
  | {
      readonly capability: typeof COMPONENT_ASSOCIATION_CAPABILITY;
      readonly status: "not-found";
      readonly reason: ReactAssociationNotFoundReason;
    }
  | {
      readonly capability: typeof COMPONENT_ASSOCIATION_CAPABILITY;
      readonly status: "unavailable";
      readonly reason: ReactAssociationUnavailableReason;
    }
  | {
      readonly capability: typeof COMPONENT_ASSOCIATION_CAPABILITY;
      readonly status: "unsupported";
      readonly reason: ReactRuntimeUnsupportedReason;
      readonly detail?: string;
    }
  | {
      readonly capability: typeof COMPONENT_ASSOCIATION_CAPABILITY;
      readonly status: "stale";
      readonly reason: "association-invalidated";
    }
  | {
      readonly capability: typeof COMPONENT_ASSOCIATION_CAPABILITY;
      readonly status: "released";
      readonly reason: "lease-released";
    }
  | {
      readonly capability: typeof COMPONENT_ASSOCIATION_CAPABILITY;
      readonly status: "disposed";
      readonly reason: "producer-disposed";
    }
  | {
      readonly capability: typeof COMPONENT_ASSOCIATION_CAPABILITY;
      readonly status: "error";
      readonly reason: ReactAssociationErrorReason;
      readonly detail?: string;
    };

export interface ReactDomRootVisitSummary {
  readonly visited: number;
  readonly truncated: boolean;
}

/** @aiPurpose Describe a bounded rendered subtree borrow, not a single owned DOM root.
 * @aiUsage Only screenshot geometry consumers opt into crossing indexed descendants. */
export interface ReactRenderedDomRootVisitSummary extends ReactDomRootVisitSummary {
  readonly basis: "component-dom" | "descendant-dom";
}

/** Local-only association surface. DOM roots are synchronously borrowed, never returned. */
export interface ReactAssociationPort {
  /** Historical candidates only; copied material is sealed before any synchronous sampler runs. */
  observeComponentDomCandidates?(
    componentIds: readonly string[],
    sample: ReactCandidateSampler,
    current: () => void,
  ): ReactAssociationResult<ReactCandidateObservationUnit>;
  resolveComponentFromElement(element: Element): ReactAssociationResult<ComponentIndexRecord>;

  /** Committed current props, serialized once; independent of Hook-map support. */
  readComponentProps?(componentId: string): ReactAssociationResult<SerializedValue>;

  withComponentDomRoots(
    componentId: string,
    visit: (root: Element) => void,
  ): ReactAssociationResult<ReactDomRootVisitSummary>;

  /** First host elements across registered descendants; portals before a host are unsupported. */
  withRenderedComponentDomRoots?(
    componentId: string,
    visit: (root: Element) => void,
  ): ReactAssociationResult<ReactRenderedDomRootVisitSummary>;
}

/** Internal association-only lease used by the unified producer-scoped provider lease. */
export interface ReactAssociationLease {
  readonly association: ReactAssociationPort;
  release(): void;
}

export interface ReactAssociationLeaseOwner {
  readonly observeComponentDomCandidates?: (
    componentIds: readonly string[],
    sample: ReactCandidateSampler,
    current: () => void,
  ) => ReactAssociationResult<ReactCandidateObservationUnit>;
  /** Changes whenever the producer's current association view changes. */
  readonly getEpoch: () => number;
  readonly isDisposed: () => boolean;
  readonly readComponentProps?: (componentId: string) => ReactAssociationResult<SerializedValue>;
  readonly resolveComponentFromElement: (
    element: Element,
  ) => ReactAssociationResult<ComponentIndexRecord>;
  readonly withComponentDomRoots: (
    componentId: string,
    visit: (root: Element) => void,
  ) => ReactAssociationResult<ReactDomRootVisitSummary>;
  readonly withRenderedComponentDomRoots?: (
    componentId: string,
    visit: (root: Element) => void,
  ) => ReactAssociationResult<ReactRenderedDomRootVisitSummary>;
}

/** Creates one idempotent lease without performing any association work. */
export function createReactAssociationLease(
  owner: ReactAssociationLeaseOwner,
): ReactAssociationLease {
  let released = false;

  const execute = <T>(operation: () => ReactAssociationResult<T>): ReactAssociationResult<T> => {
    if (released) return releasedResult();
    if (owner.isDisposed()) return disposedResult();
    const epoch = owner.getEpoch();
    let result: ReactAssociationResult<T>;
    try {
      result = operation();
    } catch {
      result = errorResult("driver-failure");
    }
    if (released) return releasedResult();
    if (owner.isDisposed()) return disposedResult();
    if (owner.getEpoch() !== epoch) return staleResult();
    return result;
  };

  const observeCandidates = owner.observeComponentDomCandidates;
  const association: ReactAssociationPort = {
    ...(observeCandidates === undefined
      ? {}
      : {
          observeComponentDomCandidates(
            componentIds: readonly string[],
            sample: ReactCandidateSampler,
            current: () => void,
          ) {
            const check = () => {
              if (released || owner.isDisposed()) throw STOP_DOM_ROOT_BORROWING;
              current();
              if (released || owner.isDisposed()) throw STOP_DOM_ROOT_BORROWING;
            };
            if (released) return releasedResult();
            if (owner.isDisposed()) return disposedResult();
            const epoch = owner.getEpoch();
            let result: ReactAssociationResult<ReactCandidateObservationUnit>;
            try {
              check();
              result = Reflect.apply(observeCandidates, owner, [componentIds, sample, check]);
              check();
            } catch {
              result = errorResult("callback-failure");
            }
            if (released) return releasedResult();
            if (owner.isDisposed()) return disposedResult();
            // Keep actual sampling intervals/effects while withdrawing every candidate value.
            if (result.status === "ok" && owner.getEpoch() !== epoch)
              return okAssociationResult({
                ...result.value,
                outcomes: result.value.outcomes.map((outcome) => ({
                  ...outcome,
                  association: staleAssociationResult(),
                })),
              });
            return result;
          },
        }),
    resolveComponentFromElement(element) {
      return execute(() => owner.resolveComponentFromElement(element));
    },
    ...(owner.readComponentProps === undefined
      ? {}
      : {
          readComponentProps(componentId: string) {
            return execute(() => owner.readComponentProps!(componentId));
          },
        }),
    withComponentDomRoots(componentId, visit) {
      return execute(() => {
        if (typeof visit !== "function") return errorAssociationResult("callback-failure");
        return owner.withComponentDomRoots(componentId, (root) => {
          if (released || owner.isDisposed()) throw STOP_DOM_ROOT_BORROWING;
          visit(root);
          if (released || owner.isDisposed()) throw STOP_DOM_ROOT_BORROWING;
        });
      });
    },
    ...(owner.withRenderedComponentDomRoots === undefined
      ? {}
      : {
          withRenderedComponentDomRoots(componentId: string, visit: (root: Element) => void) {
            return execute(() => {
              if (typeof visit !== "function") return errorAssociationResult("callback-failure");
              return owner.withRenderedComponentDomRoots!(componentId, (root) => {
                if (released || owner.isDisposed()) throw STOP_DOM_ROOT_BORROWING;
                visit(root);
                if (released || owner.isDisposed()) throw STOP_DOM_ROOT_BORROWING;
              });
            });
          },
        }),
  };

  return {
    association,
    release() {
      released = true;
    },
  };
}

export function okAssociationResult<T>(value: T): ReactAssociationResult<T> {
  return { capability: COMPONENT_ASSOCIATION_CAPABILITY, status: "ok", value };
}

export function notFoundAssociationResult(
  reason: ReactAssociationNotFoundReason,
): ReactAssociationResult<never> {
  return { capability: COMPONENT_ASSOCIATION_CAPABILITY, status: "not-found", reason };
}

export function unavailableAssociationResult(
  reason: ReactAssociationUnavailableReason,
): ReactAssociationResult<never> {
  return { capability: COMPONENT_ASSOCIATION_CAPABILITY, status: "unavailable", reason };
}

export function unsupportedAssociationResult(
  reason: ReactRuntimeUnsupportedReason,
  detail?: string,
): ReactAssociationResult<never> {
  return {
    capability: COMPONENT_ASSOCIATION_CAPABILITY,
    status: "unsupported",
    reason,
    ...(detail === undefined ? {} : { detail }),
  };
}

export function staleAssociationResult(): ReactAssociationResult<never> {
  return {
    capability: COMPONENT_ASSOCIATION_CAPABILITY,
    status: "stale",
    reason: "association-invalidated",
  };
}

export function errorAssociationResult(
  reason: ReactAssociationErrorReason,
  detail?: string,
): ReactAssociationResult<never> {
  return {
    capability: COMPONENT_ASSOCIATION_CAPABILITY,
    status: "error",
    reason,
    ...(detail === undefined ? {} : { detail }),
  };
}

function releasedResult(): ReactAssociationResult<never> {
  return {
    capability: COMPONENT_ASSOCIATION_CAPABILITY,
    status: "released",
    reason: "lease-released",
  };
}

function disposedResult(): ReactAssociationResult<never> {
  return {
    capability: COMPONENT_ASSOCIATION_CAPABILITY,
    status: "disposed",
    reason: "producer-disposed",
  };
}

function staleResult(): ReactAssociationResult<never> {
  return staleAssociationResult();
}

function errorResult(reason: ReactAssociationErrorReason): ReactAssociationResult<never> {
  return errorAssociationResult(reason);
}

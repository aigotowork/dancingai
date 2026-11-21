/**
 * Runtime Visual's structural view of a component-root association. This file
 * intentionally has no dependency on Runtime React; Client may adapt any
 * producer-scoped association with the same synchronous visitor shape.
 */

export interface VisualRootVisitSummary {
  readonly visited: number;
  readonly truncated: boolean;
}

export type VisualRootBorrowResult<T> =
  | { readonly status: "ok"; readonly value: T }
  | { readonly status: "not-found"; readonly reason: string }
  | { readonly status: "unavailable"; readonly reason: string }
  | { readonly status: "unsupported"; readonly reason: string; readonly detail?: string }
  | { readonly status: "stale"; readonly reason: string }
  | { readonly status: "released"; readonly reason: string }
  | { readonly status: "disposed"; readonly reason: string }
  | { readonly status: "error"; readonly reason: string; readonly detail?: string };

export type VisualRootVisit = (root: Element) => void;

/**
 * A structural borrow port. The callback is synchronous and receives one live
 * root at a time; implementations must not return or retain those roots.
 */
export interface VisualRootBorrower {
  readonly withComponentRoots: (
    componentId: string,
    visit: VisualRootVisit,
  ) => VisualRootBorrowResult<VisualRootVisitSummary>;
}

/** Compatibility spelling for direct association adapters. */
export interface VisualDomRootBorrower {
  readonly withComponentDomRoots: (
    componentId: string,
    visit: VisualRootVisit,
  ) => VisualRootBorrowResult<VisualRootVisitSummary>;
  /** Opt-in screenshot-only first hosts, crossing registered descendants. */
  readonly withRenderedComponentDomRoots?: (
    componentId: string,
    visit: VisualRootVisit,
  ) => VisualRootBorrowResult<VisualRootVisitSummary & {
    readonly basis: "component-dom" | "descendant-dom";
  }>;
}

export type ComponentRootBorrower = VisualRootBorrower | VisualDomRootBorrower;

/** Invoke either accepted structural spelling without importing Runtime React. */
export function borrowComponentRoots(
  borrower: ComponentRootBorrower,
  componentId: string,
  visit: VisualRootVisit,
): VisualRootBorrowResult<VisualRootVisitSummary> {
  try {
    if ("withComponentRoots" in borrower && typeof borrower.withComponentRoots === "function") {
      return borrower.withComponentRoots(componentId, visit);
    }
    if (
      "withComponentDomRoots" in borrower &&
      typeof borrower.withComponentDomRoots === "function"
    ) {
      return borrower.withComponentDomRoots(componentId, visit);
    }
    return {
      status: "unsupported",
      reason: "borrower-contract-unavailable",
    };
  } catch {
    return {
      status: "error",
      reason: "borrower-failure",
    };
  }
}

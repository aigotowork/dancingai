/** @aiPurpose Probe private Fiber layout and prove committed membership afresh for each synchronous read. */
export const REACT_FIBER_MARKER_PREFIX = "__reactFiber$";
export const REACT_CONTAINER_MARKER_PREFIX = "__reactContainer$";
export const MAX_FIBER_NODES = 20_000;
export const MAX_FIBER_ANCESTRY = 512;
const MAX_SUPPORTED_WORK_TAG = 31;
const REQUIRED_FIBER_DATA_FIELDS = [
  "return",
  "child",
  "sibling",
  "alternate",
  "stateNode",
] as const;

export interface FiberLike {
  /** Scalar React element key; copied only as a bounded locator clue. */
  readonly key?: unknown;
  readonly tag?: unknown;
  readonly return?: FiberLike | null;
  readonly child?: FiberLike | null;
  readonly sibling?: FiberLike | null;
  readonly alternate?: FiberLike | null;
  readonly stateNode?: unknown;
  /** React ref slot (private, version-probed only). */
  readonly ref?: unknown;
  readonly memoizedProps?: unknown;
  /** React function-component Hook list head (private, version-probed only). */
  readonly memoizedState?: unknown;
  readonly elementType?: unknown;
  readonly type?: unknown;
}

export interface FiberRootLike {
  readonly current?: FiberLike | null;
  readonly containerInfo?: unknown;
}

export interface FiberRootProbe {
  readonly root: FiberRootLike;
  readonly current: FiberLike;
  readonly container: unknown;
}

export interface FiberProbeFailure {
  readonly detail:
    | "invalid-root"
    | "root-current-mismatch"
    | "invalid-fiber-links"
    | "traversal-limit-exceeded"
    | "fiber-cycle"
    | "invalid-current-fiber"
    | "alternate-mismatch"
    | "fiber-membership-mismatch";
}

export type CurrentFiberResolution =
  | { readonly status: "mounted"; readonly fiber: FiberLike }
  | { readonly status: "unmounted" }
  | { readonly status: "invalid"; readonly detail: FiberProbeFailure["detail"] };

export function isObjectLike(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

export function isFiberLike(value: unknown): value is FiberLike {
  return isObjectLike(value);
}

export function isCredibleFiberLike(value: unknown): value is FiberLike {
  if (!isObjectLike(value)) return false;
  try {
    const tagDescriptor = Object.getOwnPropertyDescriptor(value, "tag");
    if (tagDescriptor === undefined || !("value" in tagDescriptor)) return false;
    const tag = tagDescriptor.value;
    if (
      typeof tag !== "number" ||
      !Number.isInteger(tag) ||
      tag < 0 ||
      tag > MAX_SUPPORTED_WORK_TAG
    ) {
      return false;
    }
    return REQUIRED_FIBER_DATA_FIELDS.every((field) => {
      const descriptor = Object.getOwnPropertyDescriptor(value, field);
      return descriptor !== undefined && "value" in descriptor;
    });
  } catch {
    return false;
  }
}

export function isHostRootFiber(value: unknown): value is FiberLike {
  return isCredibleFiberLike(value) && value.tag === 3;
}

export function isHostPortalFiber(value: unknown): value is FiberLike {
  return isCredibleFiberLike(value) && value.tag === 4;
}

export function readFiberRootFromHostRoot(value: unknown): FiberRootLike | undefined {
  if (!isHostRootFiber(value) || !isObjectLike(value.stateNode)) return undefined;
  const root = value.stateNode as FiberRootLike;
  return root.current !== undefined || root.containerInfo !== undefined ? root : undefined;
}

export function probeFiberRoot(value: unknown): FiberRootProbe | FiberProbeFailure {
  if (!isObjectLike(value)) return { detail: "invalid-root" };
  const candidate = value as FiberRootLike;
  const current = candidate.current;
  if (!isHostRootFiber(current)) return { detail: "invalid-current-fiber" };
  if (!isObjectLike(current.stateNode) || current.stateNode !== value) {
    return { detail: "root-current-mismatch" };
  }
  if (!validFiberLinks(current)) return { detail: "invalid-fiber-links" };
  return { root: candidate, current, container: candidate.containerInfo };
}

export function currentFiberForRoot(fiber: FiberLike, root: FiberRootLike): FiberLike | undefined {
  const result = resolveCurrentFiberForRoot(fiber, root);
  return result.status === "mounted" ? result.fiber : undefined;
}

/**
 * @aiPurpose Resolve held/alternate membership in one committed child/sibling traversal.
 * @aiUsage Call afresh for each read; no membership or shape evidence survives this call.
 * @aiBehavior Return ancestry cannot prove mountedness; both reachable sides remain invalid.
 */
export function resolveCurrentFiberForRoot(
  fiber: FiberLike,
  root: FiberRootLike,
): CurrentFiberResolution {
  const rootProbe = probeFiberRoot(root);
  if ("detail" in rootProbe) return { status: "invalid", detail: rootProbe.detail };
  const alternate = fiber.alternate;
  if (alternate !== null && alternate !== undefined) {
    if (!isFiberLike(alternate) || alternate.alternate !== fiber) {
      return { status: "invalid", detail: "alternate-mismatch" };
    }
  }

  return findCommittedPair(rootProbe.current, fiber, alternate ?? undefined);
}

export function isReachableFromRoot(fiber: FiberLike, rootFiber: FiberLike): boolean {
  const visited = new Set<FiberLike>();
  let current: FiberLike | null | undefined = fiber;
  for (let depth = 0; depth < MAX_FIBER_ANCESTRY && current !== null; depth += 1) {
    if (current === rootFiber) return true;
    if (!isFiberLike(current) || visited.has(current)) return false;
    visited.add(current);
    current = (current as FiberLike).return;
  }
  return false;
}

export function findHostRoot(fiber: FiberLike): FiberLike | undefined {
  const visited = new Set<FiberLike>();
  let current: FiberLike | null | undefined = fiber;
  for (let depth = 0; depth < MAX_FIBER_ANCESTRY && current !== null; depth += 1) {
    if (!isFiberLike(current) || visited.has(current)) return undefined;
    visited.add(current);
    if (isHostRootFiber(current)) return current;
    current = (current as FiberLike).return;
  }
  return undefined;
}

export function validFiberLinks(fiber: FiberLike): boolean {
  return validFiberLinksWithProbe(fiber, isCredibleFiberLike);
}

function validFiberLinksWithProbe(
  fiber: FiberLike,
  credible: (value: unknown) => boolean,
): boolean {
  if (!credible(fiber)) return false;
  return (
    isOptionalFiberLink(fiber.return, credible) &&
    isOptionalFiberLink(fiber.child, credible) &&
    isOptionalFiberLink(fiber.sibling, credible) &&
    isOptionalFiberLink(fiber.alternate, credible)
  );
}

function findCommittedPair(
  root: FiberLike,
  held: FiberLike,
  alternate: FiberLike | undefined,
): CurrentFiberResolution {
  const stack: FiberLike[] = [root];
  const visited = new Set<FiberLike>();
  // Neighbours repeat across these probes. Share only their own-data shape within
  // this synchronous search, never across a callback, query, capture or commit.
  const shapes = new WeakMap<object, boolean>();
  const credible = (value: unknown): boolean => {
    if (!isObjectLike(value)) return false;
    const known = shapes.get(value);
    if (known !== undefined) return known;
    const result = isCredibleFiberLike(value);
    shapes.set(value, result);
    return result;
  };
  let heldFound = false;
  let alternateFound = false;
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) continue;
    if (visited.has(current)) return { status: "invalid", detail: "fiber-cycle" };
    visited.add(current);
    if (visited.size > MAX_FIBER_NODES) {
      return { status: "invalid", detail: "traversal-limit-exceeded" };
    }
    if (!validFiberLinksWithProbe(current, credible)) {
      return { status: "invalid", detail: "invalid-fiber-links" };
    }
    if (current === held) heldFound = true;
    if (current === alternate) alternateFound = true;
    if (heldFound && alternateFound) {
      return { status: "invalid", detail: "fiber-membership-mismatch" };
    }
    // Match the old prefix: without an alternate, unrelated later branches were
    // never needed to prove this target. With one, its absence still needs proof.
    if (heldFound && alternate === undefined) return { status: "mounted", fiber: held };
    if (isFiberLike(current.sibling)) stack.push(current.sibling);
    if (isFiberLike(current.child)) stack.push(current.child);
  }
  if (heldFound) return { status: "mounted", fiber: held };
  if (alternateFound && alternate !== undefined) return { status: "mounted", fiber: alternate };
  return { status: "unmounted" };
}

function isOptionalFiberLink(
  value: unknown,
  credible: (value: unknown) => boolean,
): value is FiberLike | null | undefined {
  return value === null || value === undefined || credible(value);
}

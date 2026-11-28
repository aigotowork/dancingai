import { inspectionContains, inspectionDocument, inspectionRoots, isInspectionToolNode } from "../dom/InspectionRoots.js";
import type {
  ReactCommitBridge,
  ReactCommitRootSignal,
} from "../compatibility/react-19-1-1/bridge.js";
import {
  type FiberLike,
  type FiberRootLike,
  findHostRoot,
  isFiberLike,
  isHostRootFiber,
  isObjectLike,
  probeFiberRoot,
  REACT_CONTAINER_MARKER_PREFIX,
  REACT_FIBER_MARKER_PREFIX,
} from "../compatibility/react-19-1-1/FiberLayout.js";

export interface ReactRootCandidate {
  readonly root: FiberRootLike;
  readonly current: FiberLike;
  readonly container: unknown;
}

interface ScannedRootCoverage {
  readonly scope: ParentNode;
  readonly revision: number;
}

export interface ReactRootDiscoveryResult {
  readonly roots: readonly ReactRootCandidate[];
  readonly sawMarker: boolean;
  readonly scannedCoverage?: ScannedRootCoverage;
  readonly failure?: "unsupported-fiber-layout" | "unsupported-react-version";
  readonly detail?: string;
}

/** Owns the producer's one weak root-membership view. */
export class ReactRootDiscovery {
  readonly #bridge: Pick<ReactCommitBridge, "evidence" | "hasSupportedRenderer">;
  #knownRoot = false;
  #rootRefs: WeakRef<object>[] = [];
  readonly #observedRenderers = new WeakMap<object, string>();
  #scannedScope: WeakRef<ParentNode> | undefined;
  #coverageRevision = 0;

  constructor(bridge: Pick<ReactCommitBridge, "evidence" | "hasSupportedRenderer">) {
    this.#bridge = bridge;
  }

  get knownRoot(): boolean {
    return this.#knownRoot;
  }

  recordCommit(signal: ReactCommitRootSignal | undefined): boolean {
    if (signal === undefined) return true;
    const renderer = this.#bridge.evidence.find(
      (entry) => String(entry.rendererId) === String(signal.rendererId),
    );
    if (!renderer?.supported) return false;
    this.#observedRenderers.set(signal.root, String(renderer.rendererId));
    if (this.#rootRefs.some((entry) => entry.deref() === signal.root)) return true;
    this.#rootRefs.push(new WeakRef(signal.root));
    if (this.#rootRefs.length > 256) {
      this.#rootRefs.splice(0, this.#rootRefs.length - 256);
      this.invalidateCoverage();
    }
    return true;
  }

  invalidateCoverage(): void {
    this.#scannedScope = undefined;
    this.#coverageRevision += 1;
  }

  discover(scope: ParentNode, allowCached = false): ReactRootDiscoveryResult {
    const roots = new Map<object, ReactRootCandidate>();
    const evidence = this.#bridge.evidence;
    const hasUnverifiedRenderer = evidence.some((entry) => !entry.supported);
    const supportedRendererIds = hasUnverifiedRenderer
      ? new Set(evidence.filter((entry) => entry.supported).map((entry) => String(entry.rendererId)))
      : undefined;
    const coverageRevision = this.#coverageRevision;
    let sawMarker = false;
    let failureDetail: string | undefined;
    for (const rootRef of this.#rootRefs) {
      const root = rootRef.deref();
      if (root === undefined) continue;
      if (supportedRendererIds !== undefined) {
        const rendererId = this.#observedRenderers.get(root);
        if (rendererId === undefined || !supportedRendererIds.has(rendererId)) continue;
      }
      const probe = probeFiberRoot(root);
      if ("detail" in probe) {
        failureDetail ??= probe.detail;
        continue;
      }
      if (withinScope(scope, probe.container)) roots.set(root, probe);
    }

    const scan = !allowCached || hasUnverifiedRenderer || this.#scannedScope?.deref() !== scope;
    if (scan) this.#scannedScope = undefined;
    for (const node of scan ? discoverNodes(scope) : []) {
      for (const key of Object.getOwnPropertyNames(node)) {
        const isContainer = key.startsWith(REACT_CONTAINER_MARKER_PREFIX);
        const isFiber = key.startsWith(REACT_FIBER_MARKER_PREFIX);
        if (!isContainer && !isFiber) continue;
        sawMarker = true;
        const value = (node as unknown as Record<string, unknown>)[key];
        if (value === null || value === undefined) continue;
        if (!isFiberLike(value)) {
          failureDetail ??= "invalid-root-marker";
          continue;
        }
        const hostRoot = isContainer ? value : findHostRoot(value);
        const rootValue = isHostRootFiber(hostRoot) ? hostRoot.stateNode : undefined;
        if (!isObjectLike(rootValue)) {
          failureDetail ??= "invalid-root-marker";
          continue;
        }
        const probe = probeFiberRoot(rootValue);
        if ("detail" in probe) {
          failureDetail ??= probe.detail;
          continue;
        }
        if (isContainer && probe.container !== node) {
          failureDetail ??= "container-mismatch";
          continue;
        }
        if (withinScope(scope, probe.container)) {
          // A compatible renderer elsewhere on the page cannot authorize an
          // unrelated DOM root. Mixed registries require observed commit evidence.
          if (hasUnverifiedRenderer && !roots.has(rootValue)) {
            return {
              roots: [],
              sawMarker,
              failure: "unsupported-react-version",
              detail: "root-renderer-unverifiable",
            };
          }
          roots.set(rootValue, probe);
        }
      }
    }

    if (
      failureDetail !== undefined &&
      this.#bridge.hasSupportedRenderer &&
      (roots.size === 0 || this.#knownRoot)
    ) {
      return {
        roots: [],
        sawMarker,
        failure: "unsupported-fiber-layout",
        detail: failureDetail,
      };
    }
    const scannedCoverage = scan && roots.size > 0 && !hasUnverifiedRenderer && this.#bridge.hasSupportedRenderer
      ? { scope, revision: coverageRevision }
      : undefined;
    return { roots: [...roots.values()], sawMarker, ...(scannedCoverage ? { scannedCoverage } : {}) };
  }

  replaceCommittedRoots(roots: readonly ReactRootCandidate[], coverage?: ScannedRootCoverage): void {
    this.#knownRoot = true;
    this.#rootRefs = roots.map((entry) => new WeakRef(entry.root as object));
    // Only a published capture can vouch for all roots from a completed scan.
    if (coverage?.revision === this.#coverageRevision) this.#scannedScope = new WeakRef(coverage.scope);
  }

  clear(): void {
    this.#rootRefs = [];
    this.invalidateCoverage();
  }
}

function discoverNodes(scope: ParentNode): readonly ParentNode[] {
  const document = inspectionDocument(scope);
  const scopes: readonly ParentNode[] = document
    ? inspectionRoots(document).refresh().filter((root) => inspectionContains(scope, root))
    : [scope];
  const result: ParentNode[] = [];
  for (const root of scopes.includes(scope) ? scopes : [scope, ...scopes]) {
    if (!isInspectionToolNode(root as Node)) result.push(root);
    for (const node of root.querySelectorAll?.("*") ?? []) {
      if (!isInspectionToolNode(node)) result.push(node);
    }
  }
  return result;
}

function withinScope(scope: ParentNode, value: unknown): boolean {
  if (!isObjectLike(value) || !("nodeType" in value)) return true;
  return inspectionContains(scope, value as unknown as Node);
}

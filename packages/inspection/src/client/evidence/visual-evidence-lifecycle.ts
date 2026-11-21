import type {
  LayoutRelationsParams, LayoutRelationsResult,
  CompareVisualSnapshotsParams,
  CompareVisualSnapshotsResult,
  CreateVisualSnapshotParams,
  CreateVisualSnapshotResult,
  DetectVisualAnomaliesParams,
  DetectVisualAnomaliesResult,
  EvidenceScope,
  EvidenceTarget,
} from "@dancingai/inspection-contracts/protocol";
import { DEFAULT_VISUAL_ANOMALY_LIMIT } from "@dancingai/inspection-contracts/protocol";
import type { ReactProviderPortLease } from "../../runtime/react/index.js";
import type { VisualContextCollector, VisualSnapshotStore } from "../../runtime/visual/index.js";
import {
  createVisualSnapshot as createRuntimeVisualSnapshot,
  createVisualContextCollector,
  DeterministicVisualDiffService,
  InMemoryVisualSnapshotStore,
} from "../../runtime/visual/index.js";
import { createId } from "@dancingai/inspection-contracts/values";
import {
  copyEvidenceTarget,
  mapAnomaly,
  mapComparison,
  mapLimitations,
} from "./visual-evidence-projection.js";

const MAX_SESSION_SNAPSHOTS = 64;

interface StoredSnapshot {
  readonly scope: EvidenceScope;
  readonly target: EvidenceTarget;
}

/* Runtime Visual owns collection and diff algorithms; Client owns scope and bounded storage. */

/**
 * @aiPurpose Borrow the existing Client-owned React provider lease for visual capture.
 * @aiUsage Supply the installation identity lifecycle; do not create another association owner.
 */
export interface VisualEvidenceIdentityPort {
  acquireProviderPorts(): ReactProviderPortLease | undefined;
}

/**
 * @aiPurpose Synchronize visual invalidation before collecting current evidence.
 * @aiUsage Supply the installation freshness observer to internal visual composition.
 */
export interface VisualEvidenceFreshnessPort {
  ensureFresh(): void;
}

/**
 * @aiPurpose Describe the component and region capture operations needed by Client evidence.
 * @aiUsage Use the Runtime Visual collector or an internal test fixture with the same copied-result contract.
 */
export type VisualEvidenceCollector = Pick<
  VisualContextCollector,
  "captureComponent" | "captureRegion"
>;

/**
 * @aiPurpose Supply identity, freshness and visual services to Client evidence composition.
 * @aiUsage Assemble internally; snapshot contents are cleared when the current session ends.
 */
export interface VisualEvidenceLifecycleOptions {
  readonly identity: VisualEvidenceIdentityPort;
  readonly visualFreshness?: VisualEvidenceFreshnessPort;
  readonly document?: Document;
  readonly now?: () => number;
  readonly visualCollectorFactory?: (lease: ReactProviderPortLease) => VisualEvidenceCollector;
  readonly snapshotStoreFactory?: () => VisualSnapshotStore;
}

/**
 * @aiPurpose Own visual anomaly requests, bounded session snapshots and snapshot comparison.
 * @aiUsage Activate after identity readiness, clear session evidence on replacement, and dispose on teardown.
 */
export interface VisualEvidenceLifecycle {
  activate(): unknown;
  deactivate(): unknown;
  detectVisualAnomalies(
    params: DetectVisualAnomaliesParams,
    scope: EvidenceScope,
    signal: AbortSignal,
  ): Promise<DetectVisualAnomaliesResult>;
  getLayoutRelations(params: LayoutRelationsParams, scope: EvidenceScope, signal: AbortSignal): Promise<LayoutRelationsResult>;
  createVisualSnapshot(
    params: CreateVisualSnapshotParams,
    scope: EvidenceScope,
    signal: AbortSignal,
  ): Promise<CreateVisualSnapshotResult>;
  compareVisualSnapshots(
    params: CompareVisualSnapshotsParams,
    scope: EvidenceScope,
  ): CompareVisualSnapshotsResult;
  clearSession(): void;
  dispose(): unknown;
}

/**
 * @aiPurpose Compose borrowed-root visual collection and session-owned snapshot storage.
 * @aiUsage Create internally once per installation and bind requests to the current session lifecycle.
 */
export function createVisualEvidenceLifecycle(
  options: VisualEvidenceLifecycleOptions,
): VisualEvidenceLifecycle {
  const now = options.now ?? Date.now;
  const snapshotStore = options.snapshotStoreFactory?.() ?? new InMemoryVisualSnapshotStore();
  const diffService = new DeterministicVisualDiffService();
  const snapshotMetadata = new Map<string, StoredSnapshot>();
  let collector: VisualEvidenceCollector | undefined;
  let activated = false;
  let disposed = false;

  return {
    activate,
    deactivate,
    detectVisualAnomalies,
    getLayoutRelations,
    createVisualSnapshot,
    compareVisualSnapshots,
    clearSession,
    dispose,
  };

  function activate(): unknown {
    if (disposed) throw new Error("Cannot activate disposed visual evidence lifecycle");
    if (activated) return undefined;
    const lease = options.identity.acquireProviderPorts();
    if (lease === undefined) return new Error("Runtime evidence React association is unavailable");
    try {
      collector =
        options.visualCollectorFactory?.(lease) ??
        createVisualContextCollector({
          rootBorrower: lease.association,
          ...(options.document === undefined ? {} : { document: options.document }),
          now,
        });
      activated = true;
      return undefined;
    } catch (error) {
      collector = undefined;
      return error;
    }
  }

  function deactivate(): unknown {
    if (disposed) return undefined;
    activated = false;
    collector = undefined;
    clearSession();
    return undefined;
  }

  async function detectVisualAnomalies(
    params: DetectVisualAnomaliesParams,
    scope: EvidenceScope,
    signal: AbortSignal,
  ): Promise<DetectVisualAnomaliesResult> {
    const activeCollector = requireCollector();
    options.visualFreshness?.ensureFresh();
    const maximum = params.maxAnomalies ?? DEFAULT_VISUAL_ANOMALY_LIMIT;
    const context = await captureTarget(activeCollector, params.target, signal, {
      includeComputedStyle: true,
      includeRelations: false,
      includeAnomalies: true,
      detectors: params.detectors,
      maxAnomalies: maximum,
    });
    throwIfAborted(signal);
    const snapshotId = createId("visual-snapshot");
    storeSnapshot(snapshotId, params.target, context, scope);
    const sourceAnomalies = context.anomalies ?? [];
    const anomalies = sourceAnomalies.map((anomaly, index) =>
      mapAnomaly(anomaly, index, snapshotId, params.target, scope, context.capturedAt),
    );
    const detectionTruncated =
      sourceAnomalies.length === maximum &&
      (context.limitations ?? []).some((item) => item.startsWith("anomalies-truncated:"));
    const limitations = mapLimitations([
      ...(context.limitations ?? []),
      ...(context.truncated ? ["visual context root or box evidence was truncated"] : []),
    ]);
    return {
      status: detectionTruncated ? "truncated" : anomalies.length === 0 ? "empty" : "found",
      ...scope,
      snapshotId,
      anomalies,
      limitations,
      capturedAt: context.capturedAt,
      truncated: detectionTruncated,
    };
  }

  async function getLayoutRelations(params: LayoutRelationsParams, scope: EvidenceScope, signal: AbortSignal): Promise<LayoutRelationsResult> {
    const activeCollector = requireCollector();
    options.visualFreshness?.ensureFresh();
    const context = await captureTarget(activeCollector, params.target, signal, {includeComputedStyle: false, includeRelations: true, includeAnomalies: false, maxBoxes: params.maxBoxes ?? 64});
    signal.throwIfAborted(); requireActive();
    const boxes = [...new Map([...(context.componentBox ? [context.componentBox] : []), ...(context.childBoxes?.length ? context.childBoxes : context.domBoxes ?? [])].map(box => [box.id, box])).values()].slice(0, (params.maxBoxes ?? 64) + 1);
    const ids = new Set(boxes.map(box => box.id));
    const all = (context.relations ?? []).filter(relation => ids.has(relation.from) && ids.has(relation.to));
    const limit = params.maxRelations ?? 128;
    const limitations = [...(context.limitations ?? []), 'geometry-is-not-css-causation-or-hit-testing'];
    if (all.length > limit) limitations.push('relation-limit');
    return {...scope, target: copyEvidenceTarget(params.target), coordinateSpace: 'viewport-css-pixels', capturedAt: context.capturedAt, viewport: {...context.viewport}, boxes, relations: all.slice(0, limit), truncated: context.truncated || all.length > limit, limitations: limitations.slice(0, 32)};
  }

  async function createVisualSnapshot(
    params: CreateVisualSnapshotParams,
    scope: EvidenceScope,
    signal: AbortSignal,
  ): Promise<CreateVisualSnapshotResult> {
    const activeCollector = requireCollector();
    options.visualFreshness?.ensureFresh();
    const context = await captureTarget(activeCollector, params.target, signal, {
      includeComputedStyle: params.includeComputedStyle ?? false,
      includeRelations: params.includeRelations ?? false,
      includeAnomalies: params.includeAnomalies ?? false,
      ...(params.maxBoxes === undefined ? {} : { maxBoxes: params.maxBoxes }),
      ...(params.maxCssProperties === undefined
        ? {}
        : { maxCssProperties: params.maxCssProperties }),
      ...(params.maxAnomalies === undefined ? {} : { maxAnomalies: params.maxAnomalies }),
    });
    throwIfAborted(signal);
    const id = createId("visual-snapshot");
    storeSnapshot(id, params.target, context, scope);
    return {
      status: "created",
      snapshot: {
        id,
        ...scope,
        target: copyEvidenceTarget(params.target),
        viewport: { ...context.viewport },
        ...(params.label === undefined ? {} : { label: params.label }),
        capturedAt: context.capturedAt,
        limitations: mapLimitations([
          ...(context.limitations ?? []),
          ...(context.truncated ? ["visual context root or box evidence was truncated"] : []),
        ]),
      },
    };
  }

  function compareVisualSnapshots(
    params: CompareVisualSnapshotsParams,
    scope: EvidenceScope,
  ): CompareVisualSnapshotsResult {
    requireActive();
    const beforeMetadata = snapshotMetadata.get(params.beforeSnapshotId);
    const afterMetadata = snapshotMetadata.get(params.afterSnapshotId);
    const before =
      beforeMetadata?.scope.projectId === scope.projectId &&
      beforeMetadata.scope.sessionId === scope.sessionId
        ? snapshotStore.get(params.beforeSnapshotId)
        : undefined;
    const after =
      afterMetadata?.scope.projectId === scope.projectId &&
      afterMetadata.scope.sessionId === scope.sessionId
        ? snapshotStore.get(params.afterSnapshotId)
        : undefined;
    const missingSnapshotIds = [
      ...(before === undefined ? [params.beforeSnapshotId] : []),
      ...(after === undefined ? [params.afterSnapshotId] : []),
    ];
    if (missingSnapshotIds.length > 0) {
      return { status: "not-found", ...scope, missingSnapshotIds };
    }
    if (
      before === undefined ||
      after === undefined ||
      beforeMetadata === undefined ||
      afterMetadata === undefined
    ) {
      return { status: "not-found", ...scope, missingSnapshotIds: [params.beforeSnapshotId] };
    }
    const comparison = diffService.compare(before, after);
    const sameTarget =
      JSON.stringify(beforeMetadata.target) === JSON.stringify(afterMetadata.target);
    if (!comparison.compatible || !sameTarget) {
      const limitations = mapLimitations([
        ...comparison.limitations,
        ...(sameTarget ? [] : ["snapshot targets are incompatible"]),
      ]);
      return {
        status: "incompatible",
        ...scope,
        beforeSnapshotId: params.beforeSnapshotId,
        afterSnapshotId: params.afterSnapshotId,
        reason: sameTarget ? "Visual snapshots are incompatible" : "Snapshot targets differ",
        limitations:
          limitations.length > 0
            ? limitations
            : [{ code: "incompatible-evidence", message: "Visual evidence is incompatible" }],
      };
    }
    return mapComparison(comparison, params, scope);
  }

  function clearSession(): void {
    snapshotStore.clear();
    snapshotMetadata.clear();
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    activated = false;
    collector = undefined;
    clearSession();
    return undefined;
  }

  function storeSnapshot(
    id: string,
    target: EvidenceTarget,
    context: Awaited<ReturnType<VisualContextCollector["captureComponent"]>>,
    scope: EvidenceScope,
  ): void {
    while (snapshotMetadata.size >= MAX_SESSION_SNAPSHOTS) {
      const oldest = snapshotMetadata.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      snapshotMetadata.delete(oldest);
      snapshotStore.delete(oldest);
    }
    snapshotStore.set(createRuntimeVisualSnapshot(id, context));
    snapshotMetadata.set(id, {
      scope: { ...scope },
      target: copyEvidenceTarget(target),
    });
  }

  function requireCollector(): VisualEvidenceCollector {
    requireActive();
    if (collector === undefined) throw new Error("Visual evidence collector is unavailable");
    return collector;
  }

  function requireActive(): void {
    if (disposed || !activated) throw new Error("Visual evidence lifecycle is inactive");
  }
}

async function captureTarget(
  collector: VisualEvidenceCollector,
  target: EvidenceTarget,
  signal: AbortSignal,
  options: {
    readonly includeComputedStyle: boolean;
    readonly includeRelations: boolean;
    readonly includeAnomalies: boolean;
    readonly detectors?: DetectVisualAnomaliesParams["detectors"];
    readonly maxBoxes?: number;
    readonly maxCssProperties?: number;
    readonly maxAnomalies?: number;
  },
): Promise<Awaited<ReturnType<VisualContextCollector["captureComponent"]>>> {
  const captureOptions = {
    signal,
    includeChildren: true,
    includeDom: true,
    includeStyleSources: false,
    includeComputedStyle: options.includeComputedStyle,
    includeRelations: options.includeRelations,
    includeAnomalies: options.includeAnomalies,
    ...(options.detectors === undefined ? {} : { detectors: options.detectors }),
    ...(options.maxBoxes === undefined ? {} : { maxBoxes: options.maxBoxes }),
    ...(options.maxCssProperties === undefined
      ? {}
      : { maxCssProperties: options.maxCssProperties }),
    ...(options.maxAnomalies === undefined ? {} : { maxAnomalies: options.maxAnomalies }),
  };
  return target.type === "component"
    ? collector.captureComponent(target.componentId, captureOptions)
    : collector.captureRegion(target.rect, captureOptions);
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new Error("Visual evidence request was aborted");
}

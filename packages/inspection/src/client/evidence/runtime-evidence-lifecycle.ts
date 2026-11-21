import type { AdapterRegistry } from "../../adapters/index.js";
import type {
  StateSourcesResult, GlobalStateParams, GlobalStateResult, LayoutRelationsParams, LayoutRelationsResult,
  CompareVisualSnapshotsParams,
  CompareVisualSnapshotsResult,
  CreateVisualSnapshotParams,
  CreateVisualSnapshotResult,
  DetectVisualAnomaliesParams,
  DetectVisualAnomaliesResult,
  EvidenceScope,
  GetAdapterHealthParams,
  GetAdapterHealthResult,
} from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus } from "../../runtime/core/index.js";
import type { ReactProviderPortLease } from "../../runtime/react/index.js";
import type { ClientAdapterContextLifecycle } from "../providers/adapter-context-lifecycle.js";
import { createEcosystemEvidenceLifecycle } from "./ecosystem-evidence-lifecycle.js";
import type { ClientStyleHintLifecycle } from "./style-hint-lifecycle.js";
import {
  createVisualEvidenceLifecycle,
  type VisualEvidenceCollector,
  type VisualEvidenceFreshnessPort,
  type VisualEvidenceIdentityPort,
} from "./visual-evidence-lifecycle.js";

export interface RuntimeEvidenceIdentityPort extends VisualEvidenceIdentityPort {
  acquireProviderPorts(): ReactProviderPortLease | undefined;
}

export interface RuntimeEvidenceFreshnessPort extends VisualEvidenceFreshnessPort {
  ensureFresh(): void;
}

export type RuntimeEvidenceVisualCollector = VisualEvidenceCollector;

export interface ClientRuntimeEvidenceLifecycleOptions {
  readonly bus: ComponentDebugBus;
  readonly identity: RuntimeEvidenceIdentityPort;
  readonly projectId: string;
  readonly styleHints: ClientStyleHintLifecycle;
  readonly adapterContext: ClientAdapterContextLifecycle;
  readonly visualFreshness?: RuntimeEvidenceFreshnessPort;
  readonly document?: Document;
  readonly now?: () => number;
  readonly adapterRegistryFactory?: () => AdapterRegistry;
  readonly visualCollectorFactory?: (
    lease: ReactProviderPortLease,
  ) => RuntimeEvidenceVisualCollector;
  readonly snapshotStoreFactory?: Parameters<
    typeof createVisualEvidenceLifecycle
  >[0]["snapshotStoreFactory"];
}

export interface ClientRuntimeEvidenceLifecycle {
  readonly adapterRegistry: AdapterRegistry;
  activate(): unknown;
  getStateSources(scope: EvidenceScope): StateSourcesResult;
  getGlobalState(params: GlobalStateParams, scope: EvidenceScope, signal: AbortSignal): Promise<GlobalStateResult>;
  getLayoutRelations(params: LayoutRelationsParams, scope: EvidenceScope, signal: AbortSignal): Promise<LayoutRelationsResult>;
  detectVisualAnomalies(
    params: DetectVisualAnomaliesParams,
    scope: EvidenceScope,
    signal: AbortSignal,
  ): Promise<DetectVisualAnomaliesResult>;
  createVisualSnapshot(
    params: CreateVisualSnapshotParams,
    scope: EvidenceScope,
    signal: AbortSignal,
  ): Promise<CreateVisualSnapshotResult>;
  compareVisualSnapshots(
    params: CompareVisualSnapshotsParams,
    scope: EvidenceScope,
  ): CompareVisualSnapshotsResult;
  getAdapterHealth(
    params: GetAdapterHealthParams,
    scope: EvidenceScope,
    signal: AbortSignal,
  ): Promise<GetAdapterHealthResult>;
  clearSession(): void;
  dispose(): unknown;
}

/**
 * Owns the installation-scoped runtime evidence boundary. Domain state lives in the
 * ecosystem and visual evidence authorities; this scope only composes their
 * activation and terminal cleanup while preserving the existing call shape.
 */
export function createClientRuntimeEvidenceLifecycle(
  options: ClientRuntimeEvidenceLifecycleOptions,
): ClientRuntimeEvidenceLifecycle {
  const ecosystem = createEcosystemEvidenceLifecycle({
    bus: options.bus,
    styleHints: options.styleHints,
    adapterContext: options.adapterContext,
    ...(options.now === undefined ? {} : { now: options.now }),
    ...(options.adapterRegistryFactory === undefined
      ? {}
      : { adapterRegistryFactory: options.adapterRegistryFactory }),
  });
  const visual = createVisualEvidenceLifecycle({
    identity: options.identity,
    ...(options.visualFreshness === undefined ? {} : { visualFreshness: options.visualFreshness }),
    ...(options.document === undefined ? {} : { document: options.document }),
    ...(options.now === undefined ? {} : { now: options.now }),
    ...(options.visualCollectorFactory === undefined
      ? {}
      : { visualCollectorFactory: options.visualCollectorFactory }),
    ...(options.snapshotStoreFactory === undefined
      ? {}
      : { snapshotStoreFactory: options.snapshotStoreFactory }),
  });
  let activated = false;
  let disposed = false;

  return {
    adapterRegistry: ecosystem.adapterRegistry,
    activate,
    getStateSources: ecosystem.getStateSources,
    getGlobalState: ecosystem.getGlobalState,
    getLayoutRelations: visual.getLayoutRelations,
    detectVisualAnomalies: visual.detectVisualAnomalies,
    createVisualSnapshot: visual.createVisualSnapshot,
    compareVisualSnapshots: visual.compareVisualSnapshots,
    getAdapterHealth: ecosystem.getAdapterHealth,
    clearSession: visual.clearSession,
    dispose,
  };

  function activate(): unknown {
    if (disposed) throw new Error("Cannot activate disposed runtime evidence lifecycle");
    if (activated) return undefined;
    const visualError = visual.activate();
    if (visualError !== undefined) return visualError;
    const ecosystemError = ecosystem.activate();
    if (ecosystemError !== undefined) {
      visual.deactivate();
      return ecosystemError;
    }
    activated = true;
    return undefined;
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    activated = false;
    let firstError = visual.dispose();
    const ecosystemError = ecosystem.dispose();
    firstError ??= ecosystemError;
    return firstError;
  }
}

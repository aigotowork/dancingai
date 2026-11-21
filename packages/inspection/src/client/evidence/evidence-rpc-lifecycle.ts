import {StateSourcesParamsSchema, StateSourcesResultSchema, GlobalStateParamsSchema, GlobalStateResultSchema, LayoutRelationsParamsSchema, LayoutRelationsResultSchema} from '@dancingai/inspection-contracts/protocol';
import {
  isCompareVisualSnapshotsParams,
  isCompareVisualSnapshotsResult,
  isCreateVisualSnapshotParams,
  isCreateVisualSnapshotResult,
  isDetectVisualAnomaliesParams,
  isDetectVisualAnomaliesResult,
  isGetAdapterHealthParams,
  isGetAdapterHealthResult,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus } from "../../runtime/core/index.js";
import type { RuntimeRpcHandler, RuntimeWsConnection } from "../../transport/index.js";
import type { ClientRuntimeEvidenceLifecycle } from "./runtime-evidence-lifecycle.js";

const EVIDENCE_CAPABILITIES = ["visual-anomalies", "adapters", "visual-comparison", "state-sources", "layout-relations"] as const;

interface ConnectionBinding {
  readonly connection: RuntimeWsConnection;
  readonly epoch: number;
  readonly controller: AbortController;
  readonly unregister: Array<() => void>;
  readonly releaseCapabilities: Array<() => void>;
  readonly unsubscribeLifecycle: () => void;
  terminal: boolean;
}

export interface ClientEvidenceRpcLifecycle {
  activate(): unknown;
  bindConnection(connection: RuntimeWsConnection): void;
  unbindConnection(): unknown;
  dispose(): unknown;
}

/** Owns evidence handlers and suppresses work from replaced connection epochs. */
export function createClientEvidenceRpcLifecycle(
  bus: ComponentDebugBus,
  runtimeEvidence: ClientRuntimeEvidenceLifecycle,
  projectId: string,
): ClientEvidenceRpcLifecycle {
  let binding: ConnectionBinding | undefined;
  let epoch = 0;
  let active = false;
  let disposed = false;

  return { activate, bindConnection, unbindConnection, dispose };

  function activate(): unknown {
    if (disposed) throw new Error("Cannot activate disposed evidence RPC lifecycle");
    if (active) return undefined;
    const current = binding;
    active = true;
    try {
      if (current !== undefined) registerBindingResources(current);
      return undefined;
    } catch (error) {
      active = false;
      const cleanupError = current === undefined ? undefined : cleanupBindingResources(current);
      return cleanupError ?? error;
    }
  }

  function bindConnection(connection: RuntimeWsConnection): void {
    if (disposed) throw new Error("Cannot bind disposed evidence RPC lifecycle");
    if (binding !== undefined) throw new Error("Evidence RPC connection is already bound");
    const controller = new AbortController();
    const currentEpoch = ++epoch;
    let current: ConnectionBinding | undefined;
    const unsubscribeLifecycle = connection.subscribeLifecycle((observation) => {
      if (
        current === undefined ||
        binding !== current ||
        current.epoch !== epoch ||
        observation.state === "ready"
      ) {
        return;
      }
      current.terminal = true;
      current.controller.abort();
      cleanupBindingResources(current);
      runtimeEvidence.clearSession();
    });
    current = {
      connection,
      epoch: currentEpoch,
      controller,
      unregister: [],
      releaseCapabilities: [],
      unsubscribeLifecycle,
      terminal: false,
    };
    binding = current;
    try {
      if (active) registerBindingResources(current);
    } catch (error) {
      const cleanupError = unbindConnection();
      throw cleanupError ?? error;
    }
  }

  function unbindConnection(): unknown {
    const current = binding;
    if (current === undefined) return undefined;
    binding = undefined;
    epoch += 1;
    current.terminal = true;
    current.controller.abort();
    let firstError = cleanupBindingResources(current);
    try {
      current.unsubscribeLifecycle();
    } catch (error) {
      firstError ??= error;
    }
    runtimeEvidence.clearSession();
    return firstError;
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    active = false;
    return unbindConnection();
  }

  function registerBindingResources(current: ConnectionBinding): void {
    if (current.terminal || current.controller.signal.aborted) {
      throw new Error("Cannot register evidence handlers on a terminal connection");
    }
    const handlers: ReadonlyArray<readonly [string, RuntimeRpcHandler]> = [
      [RPC_METHODS.getStateSources, async input => {assertCurrent(current); const params = StateSourcesParamsSchema.parse(input); const sessionId = requireSession(current); const result = runtimeEvidence.getStateSources({projectId, sessionId}); assertCurrentSession(current, sessionId); return StateSourcesResultSchema.parse(result);}],
      [RPC_METHODS.getGlobalState, async input => {assertCurrent(current); const params = GlobalStateParamsSchema.parse(input); const sessionId = requireSession(current); const result = await runtimeEvidence.getGlobalState(params, {projectId, sessionId}, current.controller.signal); assertCurrentSession(current, sessionId); return GlobalStateResultSchema.parse(result);}],
      [RPC_METHODS.getLayoutRelations, async input => {assertCurrent(current); const params = LayoutRelationsParamsSchema.parse(input); const sessionId = requireSession(current); const result = await runtimeEvidence.getLayoutRelations(params, {projectId, sessionId}, current.controller.signal); assertCurrentSession(current, sessionId); return LayoutRelationsResultSchema.parse(result);}],
      [RPC_METHODS.detectVisualAnomalies, (input) => detectVisualAnomalies(current, input)],
      [RPC_METHODS.createVisualSnapshot, (input) => createVisualSnapshot(current, input)],
      [RPC_METHODS.compareVisualSnapshot, (input) => compareVisualSnapshots(current, input)],
      [RPC_METHODS.getAdapterHealth, (input) => getAdapterHealth(current, input)],
    ];
    try {
      for (const [method, handler] of handlers) {
        current.unregister.push(current.connection.registerHandler(method, handler));
      }
      for (const capability of EVIDENCE_CAPABILITIES) {
        current.releaseCapabilities.push(bus.registerRuntimeCapability(capability));
      }
    } catch (error) {
      cleanupBindingResources(current);
      throw error;
    }
  }

  async function detectVisualAnomalies(
    current: ConnectionBinding,
    input: unknown,
  ): Promise<unknown> {
    assertCurrent(current);
    if (!isDetectVisualAnomaliesParams(input)) {
      throw new TypeError(`Invalid params for ${RPC_METHODS.detectVisualAnomalies}`);
    }
    const sessionId = requireSession(current);
    const result = await runtimeEvidence.detectVisualAnomalies(
      input,
      { projectId, sessionId },
      current.controller.signal,
    );
    assertCurrentSession(current, sessionId);
    if (!isDetectVisualAnomaliesResult(result, input, sessionId)) {
      throw new TypeError(`Invalid result for ${RPC_METHODS.detectVisualAnomalies}`);
    }
    return result;
  }

  async function createVisualSnapshot(
    current: ConnectionBinding,
    input: unknown,
  ): Promise<unknown> {
    assertCurrent(current);
    if (!isCreateVisualSnapshotParams(input)) {
      throw new TypeError(`Invalid params for ${RPC_METHODS.createVisualSnapshot}`);
    }
    const sessionId = requireSession(current);
    const result = await runtimeEvidence.createVisualSnapshot(
      input,
      { projectId, sessionId },
      current.controller.signal,
    );
    assertCurrentSession(current, sessionId);
    if (!isCreateVisualSnapshotResult(result, input, sessionId)) {
      throw new TypeError(`Invalid result for ${RPC_METHODS.createVisualSnapshot}`);
    }
    return result;
  }

  function compareVisualSnapshots(current: ConnectionBinding, input: unknown): unknown {
    assertCurrent(current);
    if (!isCompareVisualSnapshotsParams(input)) {
      throw new TypeError(`Invalid params for ${RPC_METHODS.compareVisualSnapshot}`);
    }
    const sessionId = requireSession(current);
    const result = runtimeEvidence.compareVisualSnapshots(input, { projectId, sessionId });
    assertCurrentSession(current, sessionId);
    if (!isCompareVisualSnapshotsResult(result, input, sessionId)) {
      throw new TypeError(`Invalid result for ${RPC_METHODS.compareVisualSnapshot}`);
    }
    return result;
  }

  async function getAdapterHealth(current: ConnectionBinding, input: unknown): Promise<unknown> {
    assertCurrent(current);
    if (!isGetAdapterHealthParams(input)) {
      throw new TypeError(`Invalid params for ${RPC_METHODS.getAdapterHealth}`);
    }
    const sessionId = requireSession(current);
    const result = await runtimeEvidence.getAdapterHealth(
      input,
      { projectId, sessionId },
      current.controller.signal,
    );
    assertCurrentSession(current, sessionId);
    if (!isGetAdapterHealthResult(result, input, sessionId)) {
      throw new TypeError(`Invalid result for ${RPC_METHODS.getAdapterHealth}`);
    }
    return result;
  }

  function requireSession(current: ConnectionBinding): string {
    const sessionId = current.connection.sessionId;
    if (typeof sessionId !== "string" || sessionId.trim().length === 0) {
      throw new Error("Runtime session is unavailable");
    }
    return sessionId;
  }

  function assertCurrent(current: ConnectionBinding): void {
    if (
      disposed ||
      !active ||
      binding !== current ||
      current.epoch !== epoch ||
      current.terminal ||
      current.controller.signal.aborted
    ) {
      throw new Error("Evidence request belongs to an inactive connection");
    }
  }

  function assertCurrentSession(current: ConnectionBinding, sessionId: string): void {
    assertCurrent(current);
    if (current.connection.sessionId !== sessionId) {
      throw new Error("Evidence request session was replaced");
    }
  }
}

function cleanupBindingResources(current: ConnectionBinding): unknown {
  let firstError = cleanupFunctions(current.unregister);
  const capabilityError = cleanupFunctions(current.releaseCapabilities);
  firstError ??= capabilityError;
  return firstError;
}

function cleanupFunctions(functions: Array<() => void>): unknown {
  let firstError: unknown;
  for (const cleanup of functions.splice(0).reverse()) {
    try {
      cleanup();
    } catch (error) {
      firstError ??= error;
    }
  }
  return firstError;
}

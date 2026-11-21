import { isRuntimeSession, type RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import { createOperationsFeature } from "./commands.js";
import type { OperationCommands, OperationContext, OperationHostState } from "./contracts.js";
import { emptyOperationState } from "./initial.js";
import { type OperationView, projectOperations } from "./projection.js";
import { reduceOperationState } from "./reducer.js";
export interface OperationWorkspaceOptions {
  /** The host already validated this current project/session and owns its connection. */
  readonly session: Readonly<RuntimeSession>;
  readonly componentId: string | null;
  readonly capabilities: readonly string[];
  readonly transport: Pick<DevtoolsTransport, "request">;
}
export interface OperationWorkspace {
  readonly commands: OperationCommands;
  getState(): OperationHostState;
  getView(): OperationView;
  subscribe(listener: () => void): () => void;
  /** Any replacement discards old discovery/confirmation and fences pending delivery. */
  setComponent(componentId: string | null): void;
  setCapabilities(capabilities: readonly string[]): void;
  /** Revokes current connection/authority. To admit another project/session, construct a new workspace. */
  dispose(): void;
}
/** Inert binding over borrowed admitted I/O: construction/mount never discovers or invokes. */
export function createOperationWorkspace(options: OperationWorkspaceOptions): OperationWorkspace {
  if (!isRuntimeSession(options.session))
    throw new Error("Operations require a validated Runtime session");
  let disposed = false,
    epoch = 0,
    sequence = 0;
  const generations = new Map<string, number>(),
    listeners = new Set<() => void>();
  let state: OperationHostState = {
    connection: { status: "connected" },
    selectedSessionId: options.session.id,
    selectedComponentId: componentId(options.componentId),
    runtimeInfo: {
      status: "ready",
      data: { capabilities: Object.freeze([...options.capabilities]) },
    },
    operations: emptyOperationState("idle"),
  };
  let view = project();
  function project(): OperationView {
    return {
      operations: projectOperations(state.operations),
      capabilities: [
        {
          id: "component-operations",
          status: disposed
            ? "disconnected"
            : state.selectedComponentId === null
              ? "unavailable"
              : state.runtimeInfo.status === "ready" &&
                  state.runtimeInfo.data.capabilities.includes("component-operations")
                ? "available"
                : "runtime-unsupported",
          missingRuntimeCapabilities:
            state.runtimeInfo.status === "ready" &&
            state.runtimeInfo.data.capabilities.includes("component-operations")
              ? []
              : ["component-operations"],
        },
      ],
    };
  }
  function publish() {
    view = project();
    for (const listener of listeners) listener();
  }
  function assertActive() {
    if (disposed) throw new Error("Operation workspace is disposed");
  }
  function reset() {
    epoch++;
    generations.clear();
    state = { ...state, operations: emptyOperationState(disposed ? "disconnected" : "idle") };
    publish();
  }
  const context: OperationContext<{ epoch: number; channel: string; generation: number }> = {
    transport: options.transport,
    store: {
      getState: () => state,
      dispatch(action) {
        if (disposed) return;
        state = { ...state, operations: reduceOperationState(state.operations, action) };
        publish();
      },
    },
    freshness: {
      begin(channel) {
        const generation = (generations.get(channel) ?? 0) + 1;
        generations.set(channel, generation);
        return { epoch, channel, generation };
      },
      isCurrent: (token) =>
        !disposed && token.epoch === epoch && generations.get(token.channel) === token.generation,
      invalidate(channel) {
        generations.set(channel, (generations.get(channel) ?? 0) + 1);
      },
    },
    assertActive,
    isDisposed: () => disposed,
    now: Date.now,
    nextId: () => `attempt_${++sequence}`,
    requireRuntimeCapability(capability) {
      if (
        state.runtimeInfo.status !== "ready" ||
        !state.runtimeInfo.data.capabilities.includes(capability)
      )
        throw new RangeError(`Runtime capability unavailable: ${capability}`);
    },
  };
  return {
    commands: createOperationsFeature(context),
    getState: () => state,
    getView: () => view,
    subscribe(listener) {
      assertActive();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setComponent(value) {
      assertActive();
      state = { ...state, selectedComponentId: componentId(value) };
      reset();
    },
    setCapabilities(capabilities) {
      assertActive();
      state = {
        ...state,
        runtimeInfo: { status: "ready", data: { capabilities: Object.freeze([...capabilities]) } },
      };
      reset();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      state = {
        ...state,
        connection: { status: "disconnected" },
        selectedSessionId: null,
        selectedComponentId: null,
        runtimeInfo: { status: "disconnected" },
      };
      reset();
      listeners.clear();
    },
  };
}
function componentId(value: string | null): string | null {
  if (value !== null && !value.trim()) throw new Error("Current component identity is required");
  return value;
}

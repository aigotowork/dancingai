/** @aiPurpose Bind shared visual commands to one host-admitted Runtime and an owned evidence lifetime. */
import {
  isGetComponentBoxParams,
  isRuntimeSession,
  type RuntimeSession,
} from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import { createVisualFeature } from "./commands.js";
import type {
  VisualCommands,
  VisualContext,
  VisualView,
  VisualWorkspaceState,
} from "./contracts.js";
import { createInitialVisualState } from "./model.js";
import { reduceVisualState, retainVisualCapabilities } from "./state.js";

export interface VisualWorkspaceOptions {
  readonly session: Readonly<RuntimeSession>;
  readonly componentId: string | null;
  readonly capabilities: readonly string[];
  readonly transport: Pick<DevtoolsTransport, "request">;
}
export interface VisualWorkspace {
  getState(): VisualWorkspaceState;
  getView(): VisualView;
  subscribe(listener: () => void): () => void;
  readonly commands: VisualCommands;
  /** Host validates mounted identity before admission. Replacement clears all evidence. */
  setComponent(componentId: string | null): void;
  setCapabilities(capabilities: readonly string[]): void;
  /** Terminal local publication fence; leaves borrowed transport and remote captures alone. */
  dispose(): void;
}

/** @aiPurpose Own only visual evidence for an admitted session. @aiUsage Dispose before replacing authority or closing the borrowed transport. */
export function createVisualWorkspace(options: VisualWorkspaceOptions): VisualWorkspace {
  if (!isRuntimeSession(options.session))
    throw new TypeError("Visual evidence requires a validated Runtime session");
  validateComponent(options.componentId);
  const session = Object.freeze({ ...options.session });
  let disposed = false,
    epoch = 0;
  const generations = new Map<string, number>(),
    listeners = new Set<() => void>();
  let state: VisualWorkspaceState = {
    connection: { status: "connected" },
    selectedSessionId: session.id,
    selectedComponentId: options.componentId,
    sessions: { status: "ready", data: [session] },
    runtimeInfo: {
      status: "ready",
      data: { capabilities: Object.freeze([...options.capabilities]) },
    },
    ...createInitialVisualState(),
  };
  let view = projectVisualView(state);
  function assertActive() {
    if (disposed) throw new Error("Visual workspace is disposed");
  }
  function publish() {
    view = projectVisualView(state);
    for (const listener of listeners) listener();
  }
  const context: VisualContext<{ epoch: number; channel: string; generation: number }> = {
    transport: options.transport,
    store: {
      getState: () => state,
      dispatch(action) {
        if (disposed) return;
        state = reduceVisualState(state, action);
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
    requireRuntimeCapability(capability) {
      if (
        state.runtimeInfo.status !== "ready" ||
        !state.runtimeInfo.data.capabilities.includes(capability)
      )
        throw new RangeError(`Runtime capability unavailable: ${capability}`);
    },
  };
  return {
    commands: createVisualFeature(context),
    getState: () => state,
    getView: () => view,
    subscribe(listener) {
      assertActive();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setComponent(componentId) {
      assertActive();
      validateComponent(componentId);
      if (componentId === state.selectedComponentId) return;
      epoch++;
      generations.clear();
      state = { ...state, selectedComponentId: componentId, ...createInitialVisualState() };
      publish();
    },
    setCapabilities(capabilities) {
      assertActive();
      epoch++;
      generations.clear();
      // A readiness replacement also revokes in-flight resources, including withdraw/re-admit races.
      state = {
        ...retainVisualCapabilities(state, capabilities),
        runtimeInfo: { status: "ready", data: { capabilities: Object.freeze([...capabilities]) } },
      };
      publish();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      epoch++;
      generations.clear();
      state = {
        ...state,
        connection: { status: "disconnected" },
        selectedComponentId: null,
        ...createInitialVisualState("disconnected"),
      };
      publish();
      listeners.clear();
    },
  };
}

/** @aiPurpose Project explicit evidence and current availability without acquiring evidence. @aiUsage Feed either admitted binding into the shared React panels. */
export function projectVisualView(state: VisualWorkspaceState): VisualView {
  const capabilities = ["visual-context", "visual-anomalies", "visual-comparison"].map((id) => {
    const supported =
      state.runtimeInfo.status === "ready" && state.runtimeInfo.data.capabilities.includes(id);
    const status =
      state.connection.status !== "connected"
        ? "disconnected"
        : state.selectedSessionId === null || state.selectedComponentId === null
          ? "requires-session"
          : state.runtimeInfo.status !== "ready"
            ? "runtime-pending"
            : supported
              ? "available"
              : "runtime-unsupported";
    return { id, status, missingRuntimeCapabilities: supported ? [] : [id] } as const;
  });
  return {
    visual: state.visual,
    anomalies: state.anomalies,
    visualComparison: state.visualComparison,
    capabilities,
  };
}

function validateComponent(componentId: string | null) {
  if (componentId !== null && !isGetComponentBoxParams({ componentId }))
    throw new TypeError("Visual evidence requires an admitted component ID");
}

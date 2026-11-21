import {createBrowserId} from '@dancingai/ui/dom';
import { isRuntimeSession, type RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import { AUDIT_METHODS, reviewAccess } from "./access.js";
import type {
  AuditCommands,
  AuditComponent,
  AuditContext,
  AuditWorkspaceState,
} from "./contracts.js";
import { createAuditDiagnostics } from "./diagnostics.js";
import { createComponentAuditCommands } from "./execution.js";
import { createInitialAuditState } from "./model.js";
import { reduceAuditState, retainAuditOutcomes } from "./state.js";

/** One validated live session; the host revokes it by disposing this instance before closing borrowed I/O. */
export interface AuditWorkspaceOptions {
  readonly session: Readonly<RuntimeSession>;
  readonly capabilities: readonly string[];
  readonly component: AuditComponent | null;
  readonly transport: Pick<DevtoolsTransport, "request">;
  readonly refreshReadiness: () => Promise<readonly string[]>;
  readonly refreshIssues: () => Promise<void>;
  readonly selectIssue: (issueId: string) => Promise<void>;
}
export interface AuditWorkspace {
  getState(): AuditWorkspaceState;
  getView(): ReturnType<typeof projectAuditView>;
  subscribe(listener: () => void): () => void;
  readonly commands: AuditCommands;
  /** Only the host's validated current mounted target may enter this port; replacement revokes all prior work. */
  setComponent(component: AuditComponent | null): void;
  /** Publish current advertised callable capabilities. Losing one cannot authorize later publication. */
  setCapabilities(capabilities: readonly string[]): void;
  dispose(): void;
}
/** Standalone feature binding, sharing original commands and transitions with the Console adapter. No request on construction. */
export function createAuditWorkspace(options: AuditWorkspaceOptions): AuditWorkspace {
  if (!isRuntimeSession(options.session))
    throw new Error("Audit requires a validated Runtime session");
  const session = Object.freeze({ ...options.session });
  let component = copyComponent(options.component);
  let disposed = false,
    epoch = 0,
    sequence = 0;
  let readinessGeneration = 0;
  const generations = new Map<string, number>();
  const listeners = new Set<() => void>();
  let state: AuditWorkspaceState = {
    connection: { status: "connected" },
    selectedSessionId: session.id,
    sessions: { status: "ready", data: [session] },
    runtimeInfo: {
      status: "ready",
      data: { capabilities: Object.freeze([...options.capabilities]) },
    },
    selectedComponentId: component?.id ?? null,
    reviewInsights: createInitialAuditState(),
  };
  let view = projectAuditView(state, component);
  function publish() {
    view = projectAuditView(state, component);
    for (const listener of listeners) listener();
  }
  function assertActive() {
    if (disposed) throw new Error("Audit workspace is disposed");
  }
  function setCapabilities(capabilities: readonly string[]) {
    assertActive();
    readinessGeneration += 1;
    const previous = state.runtimeInfo;
    const withdrawn =
      previous.status === "ready" &&
      Object.values(AUDIT_METHODS).some(
        (method) => previous.data.capabilities.includes(method) && !capabilities.includes(method),
      );
    let insights = retainAuditOutcomes(state.reviewInsights, capabilities);
    if (withdrawn) {
      epoch += 1;
      // Revoke the entire pending chain, including promotion waiting for Issue refresh.
      const idle = createInitialAuditState();
      insights = { ...insights };
      for (const key of Object.keys(idle) as Array<keyof typeof idle>) {
        if (insights[key].resource.status === "loading")
          Object.assign(insights, { [key]: idle[key] });
      }
    }
    state = {
      ...state,
      runtimeInfo: { status: "ready", data: { capabilities: Object.freeze([...capabilities]) } },
      reviewInsights: insights,
    };
    publish();
  }
  const context: AuditContext<{ channel: string; generation: number; epoch: number }> = {
    transport: options.transport,
    store: {
      getState: () => state,
      dispatch(action) {
        if (disposed) return;
        state = { ...state, reviewInsights: reduceAuditState(state.reviewInsights, action) };
        publish();
      },
    },
    freshness: {
      begin(channel) {
        const generation = (generations.get(channel) ?? 0) + 1;
        generations.set(channel, generation);
        return { channel, generation, epoch };
      },
      isCurrent: (token) =>
        !disposed && token.epoch === epoch && generations.get(token.channel) === token.generation,
      invalidate(channel) {
        generations.set(channel, (generations.get(channel) ?? 0) + 1);
      },
    },
    getSelectedComponent: () => component,
    assertActive,
    isDisposed: () => disposed,
    now: Date.now,
    nextId: (namespace) => `${namespace}_${createBrowserId()}_${++sequence}`,
  };
  const diagnostics = createAuditDiagnostics(context, {
    async refreshReviewReadiness() {
      assertActive();
      const generation = ++readinessGeneration;
      const admittedEpoch = epoch;
      const capabilities = await options.refreshReadiness();
      if (!disposed && epoch === admittedEpoch && readinessGeneration === generation)
        setCapabilities(capabilities);
    },
    refreshIssues: options.refreshIssues,
    selectIssue: options.selectIssue,
  });
  return {
    getState: () => state,
    getView: () => view,
    commands: { ...diagnostics, ...createComponentAuditCommands(context, diagnostics) },
    subscribe(listener) {
      assertActive();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setComponent(next) {
      assertActive();
      component = copyComponent(next);
      epoch += 1;
      generations.clear();
      state = {
        ...state,
        selectedComponentId: component?.id ?? null,
        reviewInsights: createInitialAuditState(),
      };
      publish();
    },
    setCapabilities,
    dispose() {
      if (disposed) return;
      disposed = true;
      epoch += 1;
      generations.clear();
      state = {
        ...state,
        connection: { status: "disconnected" },
        selectedSessionId: null,
        sessions: { status: "disconnected" },
        runtimeInfo: { status: "disconnected" },
        selectedComponentId: null,
        reviewInsights: createInitialAuditState("disconnected"),
      };
      component = null;
      publish();
      listeners.clear();
    },
  };
}
function copyComponent(component: AuditComponent | null): AuditComponent | null {
  if (component && (!component.id.trim() || !component.displayName.trim()))
    throw new Error("Invalid current Audit component");
  return component ? Object.freeze({ ...component }) : null;
}
function projectAuditView(state: AuditWorkspaceState, component: AuditComponent | null) {
  return {
    connection: state.connection,
    selectedSession: state.selectedSessionId ? { id: state.selectedSessionId } : null,
    selectedComponentId: state.selectedComponentId,
    selectedComponent: component,
    review: {
      insights: state.reviewInsights,
      insightAccess: {
        execution: reviewAccess(state, "execution"),
        audit: reviewAccess(state, "audit"),
        anomalies: reviewAccess(state, "anomalies"),
        promotion: reviewAccess(state, "promotion"),
      },
    },
  };
}

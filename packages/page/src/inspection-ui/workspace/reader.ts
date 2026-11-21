import type { RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import { issueContextAccess, readIssueContext } from "./context.js";
import {
  createInitialIssueState,
  type IssueAction,
  type IssueReadCommands,
  type IssueReadContext,
  type IssueWorkspaceState,
  type IssueWorkspaceView,
} from "./model.js";
import { projectIssueQueue, selectedCanonicalIssue } from "./projection.js";
import { createIssueReadCommands } from "./reads.js";
import { reduceIssuesFeature } from "./reducer.js";

export interface IssueWorkspaceReader {
  getState(): IssueWorkspaceState;
  getView(): IssueWorkspaceView;
  subscribe(listener: () => void): () => void;
  readonly commands: IssueReadCommands & { refreshReviewContext(): Promise<void> };
  dispose(): void;
}
/** Host admits one validated live session and keeps connection ownership. Dispose on any authority change. */
export interface IssueWorkspaceReaderOptions {
  readonly traceLimit?: number;
  readonly pageTraversal?: "append" | "replace";
  readonly session: Readonly<RuntimeSession>;
  readonly capabilities: readonly string[];
  readonly transport: Pick<DevtoolsTransport, "request">;
  readonly readLiveSessionIds: () => Promise<readonly string[]>;
  readonly refreshReadiness: () => Promise<void>;
}
/** Standalone state binding for the same original reducer/commands consumed by the console adapter. */
export function createIssueWorkspaceReader(
  options: IssueWorkspaceReaderOptions,
): IssueWorkspaceReader {
  const session = Object.freeze({ ...options.session });
  const capabilities = Object.freeze([...options.capabilities]);
  let disposed = false,
    sequence = 0;
  const generations = new Map<string, number>();
  const listeners = new Set<() => void>();
  let state: IssueWorkspaceState = {
    connection: { status: "connected" },
    selectedSessionId: session.id,
    sessions: { status: "ready", data: [session] },
    runtimeInfo: { status: "ready", data: { capabilities } },
    issues: createInitialIssueState(),
    reviewInsights: { context: { scope: null, params: null, resource: { status: "idle" } } },
  };
  let view = projectView(state);
  const store = {
    getState: () => state,
    dispatch(action: IssueAction) {
      if (disposed) return;
      state = reduceIssuesFeature(state, action);
      if (action.type === "review.insight.changed")
        state = { ...state, reviewInsights: { context: action.query } };
      if (action.type === "issue.selection.changed")
        state = {
          ...state,
          reviewInsights: { context: { scope: null, params: null, resource: { status: "idle" } } },
        };
      view = projectView(state);
      for (const listener of listeners) listener();
    },
  };
  const context: IssueReadContext<{ readonly channel: string; readonly generation: number }> = {
    ...(options.traceLimit === undefined ? {} : { traceLimit: options.traceLimit }),
    ...(options.pageTraversal === undefined ? {} : { pageTraversal: options.pageTraversal }),
    transport: options.transport,
    store,
    freshness: {
      begin(channel) {
        const generation = (generations.get(channel) ?? 0) + 1;
        generations.set(channel, generation);
        return { channel, generation };
      },
      isCurrent: (token) => !disposed && generations.get(token.channel) === token.generation,
      invalidate(channel) {
        generations.set(channel, (generations.get(channel) ?? 0) + 1);
      },
    },
    assertActive() {
      if (disposed) throw new Error("Issue reader is disposed");
    },
    isDisposed: () => disposed,
    requireRuntimeCapability(capability) {
      if (!capabilities.includes(capability))
        throw new Error("Issue reads are unavailable in this Runtime");
    },
    now: () => Date.now(),
    nextId: (namespace) => `${namespace}_${++sequence}`,
    readLiveSessionIds: options.readLiveSessionIds,
  };
  const commands = {
    ...createIssueReadCommands(context),
    refreshReviewContext: () => readIssueContext(context, options.refreshReadiness),
  };
  return {
    getState: store.getState,
    getView: () => view,
    commands,
    subscribe(listener) {
      context.assertActive();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      disposed = true;
      generations.clear();
      listeners.clear();
    },
  };
}
function projectView(state: IssueWorkspaceState): IssueWorkspaceView {
  const queue = projectIssueQueue(state);
  const available =
    state.runtimeInfo.status === "ready" &&
    state.runtimeInfo.data.capabilities.includes("review-issues");
  return {
    issues: {
      ...state.issues,
      queue,
      record: selectedCanonicalIssue(state),
      selectedIssue: queue.items.find((i) => i.id === state.issues.selectedIssueId) ?? null,
    },
    capabilities: [
      {
        id: "review-issues",
        status: available ? "available" : "runtime-unsupported",
        missingRuntimeCapabilities: available ? [] : ["review-issues"],
      },
    ],
    review: {
      insights: state.reviewInsights,
      insightAccess: { context: issueContextAccess(state) },
    },
  };
}

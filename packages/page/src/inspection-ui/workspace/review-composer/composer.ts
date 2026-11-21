import {createBrowserId} from '@dancingai/ui/dom';
import { isRuntimeSession, type RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import { createReviewComposerCommands } from "./commands.js";
import type {
  ReviewComposerCommands,
  ReviewComposerContext,
  ReviewComposerHandoff,
  ReviewComposerHostState,
} from "./contracts.js";
import { createInitialReviewDraft, type ReviewDraftRecovery } from "./model.js";
import { canSubmitReview, projectReviewReadiness, type ReviewComposerView } from "./projection.js";
import { unbindReviewDraft } from "./recovery.js";
import { reduceReviewComposer } from "./reducer.js";
export interface ReviewComposerAdmission {
  readonly session: Readonly<RuntimeSession>;
  readonly capabilities: readonly string[];
  readonly selectedComponent: { readonly id: string; readonly displayName: string } | null;
}
export interface ReviewComposerOptions extends ReviewComposerAdmission, ReviewComposerHandoff {
  readonly transport: Pick<DevtoolsTransport, "request">;
  /** In-memory facts retained by a previous disposed host; never restores its target or submission authority. */
  readonly initialRecovery?: Readonly<ReviewDraftRecovery> | null;
  /** Optional host overlay: it must deliver its validated selected target via commands.setReviewTarget. */
  readonly beginSelection?: (sessionId: string) => Promise<void>;
  readonly endSelection?: (sessionId: string | null) => void;
}
export interface ReviewComposer {
  readonly commands: ReviewComposerCommands;
  getState(): ReviewComposerHostState;
  getView(): ReviewComposerView;
  subscribe(listener: () => void): () => void;
  /** Selection changes do not retarget the pinned draft or admitted submission. */
  setSelectedComponent(component: ReviewComposerAdmission["selectedComponent"]): void;
  /** Host-revalidated authority/readiness replacement keeps recovery facts and revokes old work. */
  replaceAdmission(admission: ReviewComposerAdmission): void;
  dispose(): void;
}
/** Own only a standalone draft/publication lifetime. Borrow I/O; never connect, disconnect or capture on mount. */
export function createReviewComposer(options: ReviewComposerOptions): ReviewComposer {
  let session = copySession(options.session),
    selected = options.selectedComponent === null ? null : { ...options.selectedComponent };
  let disposed = false,
    epoch = 0,
    sequence = 0;
  const generations = new Map<string, number>(),
    listeners = new Set<() => void>();
  let targetName: { id: string; displayName: string } | null = null;
  let state: ReviewComposerHostState = {
    connection: { status: "connected" },
    selectedSessionId: session.id,
    selectedComponentId: selected?.id ?? null,
    runtimeInfo: { status: "ready", data: { capabilities: [...options.capabilities] } },
    review: { ...createInitialReviewDraft(), recovery: options.initialRecovery ?? null },
  };
  let view = project();
  function project(): ReviewComposerView {
    const capabilities = ["review-issues", "recent-timeline"].map((id) => ({
      id,
      status: disposed
        ? ("disconnected" as const)
        : state.runtimeInfo.status === "ready" &&
            state.runtimeInfo.data.capabilities.includes(id === "recent-timeline" ? "timeline" : id)
          ? ("available" as const)
          : ("runtime-unsupported" as const),
      missingRuntimeCapabilities:
        state.runtimeInfo.status === "ready" &&
        state.runtimeInfo.data.capabilities.includes(id === "recent-timeline" ? "timeline" : id)
          ? []
          : [id],
    }));
    const readiness = projectReviewReadiness(state, capabilities[0]);
    const target = state.review.target;
    return {
      selectedComponentId: state.selectedComponentId,
      capabilities,
      canSelectRegion: options.beginSelection !== undefined,
      review: {
        draft: state.review,
        readiness,
        canSubmit: canSubmitReview(state.review, readiness),
        targetLabel:
          target === null
            ? null
            : target.target.type === "page"
              ? "整个页面"
              : target.target.type === "region"
              ? "Selected page region"
              : targetName?.id === target.target.componentId
                ? targetName.displayName
                : "Selected component",
      },
    };
  }
  function publish() {
    view = project();
    for (const listener of listeners) listener();
  }
  function assertActive() {
    if (disposed) throw new Error("Review composer is disposed");
  }
  const context: ReviewComposerContext<{ epoch: number; key: string; generation: number }> = {
    transport: options.transport,
    store: {
      getState: () => state,
      dispatch(action) {
        if (disposed) return;
        const review = reduceReviewComposer(state.review, action);
        if (review === state.review) return;
        if (
          (action.type === "review.open" || action.type === "review.target.changed") &&
          action.target?.target.componentId === selected?.id
        )
          targetName = selected;
        state = { ...state, review };
        publish();
      },
    },
    freshness: {
      begin(_channel, identity) {
        const key = identity?.subjectId ?? "review",
          generation = (generations.get(key) ?? 0) + 1;
        generations.set(key, generation);
        return { key, generation, epoch };
      },
      isCurrent: (token) =>
        !disposed && token.epoch === epoch && generations.get(token.key) === token.generation,
      invalidate() {
        epoch++;
        generations.clear();
      },
    },
    getScope: () => (disposed ? null : { projectId: session.projectId, sessionId: session.id }),
    assertActive,
    isDisposed: () => disposed,
    now: Date.now,
    nextId: (namespace) => `${namespace}_${createBrowserId()}_${++sequence}`,
    requireRuntimeCapability(capability) {
      if (
        state.runtimeInfo.status !== "ready" ||
        !state.runtimeInfo.data.capabilities.includes(capability)
      )
        throw new RangeError(`Runtime capability unavailable: ${capability}`);
    },
    beginSelection:
      options.beginSelection ??
      (async () => {
        throw new Error("Region selection is not provided by this host");
      }),
    disableReviewForSession: (sessionId) => options.endSelection?.(sessionId),
  };
  return {
    commands: createReviewComposerCommands(context, options),
    getState: () => state,
    getView: () => view,
    subscribe(listener) {
      assertActive();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setSelectedComponent(component) {
      assertActive();
      selected = component === null ? null : { ...component };
      state = { ...state, selectedComponentId: selected?.id ?? null };
      publish();
    },
    replaceAdmission(admission) {
      assertActive();
      const next = copySession(admission.session);
      options.endSelection?.(session.id);
      epoch++;
      generations.clear();
      session = next;
      selected = admission.selectedComponent === null ? null : { ...admission.selectedComponent };
      targetName = null;
      state = {
        connection: { status: "connected" },
        selectedSessionId: session.id,
        selectedComponentId: selected?.id ?? null,
        runtimeInfo: { status: "ready", data: { capabilities: [...admission.capabilities] } },
        review: unbindReviewDraft(state.review),
      };
      publish();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      epoch++;
      generations.clear();
      options.endSelection?.(session.id);
      state = {
        ...state,
        connection: { status: "disconnected" },
        selectedSessionId: null,
        selectedComponentId: null,
        runtimeInfo: { status: "disconnected" },
        review: unbindReviewDraft(state.review, "disconnected"),
      };
      publish();
      listeners.clear();
    },
  };
}
function copySession(session: Readonly<RuntimeSession>): Readonly<RuntimeSession> {
  if (!isRuntimeSession(session))
    throw new Error("Review requires a validated current Runtime session");
  return Object.freeze({ ...session });
}

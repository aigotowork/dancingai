import type { Dispatch } from "react";
import {
  type ConsoleAction,
  type ConsoleState,
  consoleReducer,
  isTransientIncident,
} from "./domain";
import { IncidentActionError } from "./public-actions";
import { acknowledgeIncident, fetchIncidentDetails, IncidentServiceError } from "./service";

type ActionKind = "detail" | "acknowledgement" | "clear" | "reset";
interface PendingAction {
  readonly generation: number;
  readonly requestId: number;
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
}

/** Private workflow with one pending slot per action, immediate invalidation and commit settlement. */
export function createIncidentWorkflow(initial: ConsoleState, dispatch: Dispatch<ConsoleAction>) {
  let current = initial;
  let mounted = false;
  let revision = 0;
  const pending = new Map<ActionKind, PendingAction>();
  const requests = new Map<"detail" | "acknowledgement", AbortController>();

  function cancel(kind: ActionKind, reason: "stale" | "unmounted") {
    pending.get(kind)?.reject(new IncidentActionError(reason));
    pending.delete(kind);
    if (kind === "detail" || kind === "acknowledgement") {
      requests.get(kind)?.abort();
      requests.delete(kind);
    }
  }

  function transition(action: ConsoleAction) {
    if (!mounted) return;
    const next = consoleReducer(current, action);
    if (action.type === "reset" || next.selectionGeneration !== current.selectionGeneration) {
      cancel("detail", "stale");
      cancel("acknowledgement", "stale");
    }
    if (
      ["reset", "select-incident", "set-query", "set-severity", "clear-filters"].includes(
        action.type,
      )
    ) {
      cancel("clear", "stale");
      cancel("reset", "stale");
    }
    current = next;
    revision += 1;
    dispatch(action);
  }

  function run(kind: ActionKind, expectedRevision: number): Promise<void> {
    if (!mounted) return Promise.reject(new IncidentActionError("unmounted"));
    if (pending.has(kind)) return Promise.reject(new IncidentActionError("pending"));
    if (revision !== expectedRevision) return Promise.reject(new IncidentActionError("stale"));
    if (
      (kind === "detail" || kind === "acknowledgement") &&
      (!isTransientIncident(current.selectedIncidentId) ||
        (kind === "detail"
          ? current.detail.phase === "loading"
          : current.acknowledgement.phase === "pending"))
    ) {
      return Promise.reject(new IncidentActionError("unavailable"));
    }
    const action: ConsoleAction =
      kind === "detail"
        ? { type: "retry-details" }
        : kind === "acknowledgement"
          ? { type: "acknowledgement-started" }
          : kind === "clear"
            ? { type: "clear-filters" }
            : { type: "reset" };
    transition(action);
    return new Promise<void>((resolve, reject) => {
      pending.set(kind, {
        generation: current.selectionGeneration,
        requestId:
          kind === "acknowledgement" ? current.acknowledgement.requestId : current.detail.requestId,
        resolve,
        reject,
      });
    });
  }

  function commit(state: ConsoleState) {
    for (const [kind, entry] of pending) {
      const resource = kind === "acknowledgement" ? state.acknowledgement : state.detail;
      const filtersClear = state.filters.query === "" && state.filters.severity === "all";
      const settled =
        kind === "detail"
          ? entry.generation === state.selectionGeneration &&
            entry.requestId === resource.requestId &&
            ["ready", "failed", "unavailable"].includes(resource.phase)
          : kind === "acknowledgement"
            ? entry.generation === state.selectionGeneration &&
              entry.requestId === resource.requestId &&
              ["acknowledged", "failed"].includes(resource.phase)
            : kind === "clear"
              ? filtersClear
              : filtersClear &&
                state.selectedIncidentId === null &&
                state.detail.phase === "idle" &&
                state.acknowledgement.phase === "idle" &&
                state.timeline.length === 0;
      if (settled) {
        pending.delete(kind);
        entry.resolve();
      }
    }
  }

  function request(kind: "detail" | "acknowledgement", generation: number, requestId: number) {
    if (!mounted) return;
    const controller = new AbortController();
    requests.set(kind, controller);
    const perform = async () => {
      try {
        if (kind === "detail") {
          const details = await fetchIncidentDetails(controller.signal);
          if (!controller.signal.aborted)
            transition({ type: "detail-ready", generation, requestId, summary: details.summary });
        } else {
          await acknowledgeIncident(controller.signal);
          if (!controller.signal.aborted)
            transition({ type: "acknowledgement-ready", generation, requestId });
        }
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        const failure =
          error instanceof IncidentServiceError
            ? error
            : new IncidentServiceError(
                "unavailable",
                kind === "detail"
                  ? "Incident details are unavailable."
                  : "Incident acknowledgement is unavailable.",
              );
        transition(
          kind === "detail"
            ? {
                type: "detail-failed",
                generation,
                requestId,
                kind: failure.kind,
                message: failure.message,
              }
            : { type: "acknowledgement-failed", generation, requestId, message: failure.message },
        );
      }
    };
    void perform();
    return () => {
      controller.abort();
      if (requests.get(kind) === controller) requests.delete(kind);
    };
  }

  return {
    get revision() {
      return revision;
    },
    mount: () => {
      mounted = true;
    },
    dispose: () => {
      mounted = false;
      for (const kind of ["detail", "acknowledgement", "clear", "reset"] as const)
        cancel(kind, "unmounted");
    },
    transition,
    run,
    commit,
    request,
  };
}

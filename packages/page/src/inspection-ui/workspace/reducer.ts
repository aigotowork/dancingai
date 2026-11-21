/** @aiPurpose Apply Issue read transitions while retaining unknown resolution effects across selection. */

import type { DevtoolsIssueState, IssueAction } from "./model.js";
import { interruptIssueResolution } from "./resolution/model.js";

export function reduceIssuesFeature<S extends { readonly issues: DevtoolsIssueState }>(
  state: S,
  action: IssueAction,
): S {
  const event = action;
  switch (event.type) {
    case "issues.query.changed":
      return {
        ...state,
        issues: {
          ...state.issues,
          queue: { query: event.query, pages: [], scope: null, requestKind: "replace" },
          list: { status: "idle" },
        },
      };
    case "issues.loading":
      return {
        ...state,
        issues: {
          ...state.issues,
          queue: {
            ...state.issues.queue,
            scope: event.scope ?? state.issues.queue.scope,
            requestKind: event.requestKind ?? "replace",
          },
          list: { status: "loading" },
        },
      };
    case "issues.resolved":
      return {
        ...state,
        issues: {
          ...state.issues,
          queue: {
            ...state.issues.queue,
            pages:
              event.result.status === "unavailable"
                ? state.issues.queue.pages
                : !event.replace && state.issues.queue.requestKind === "append"
                  ? [...state.issues.queue.pages, event.result]
                  : [event.result],
          },
          list: {
            status:
              event.result.status !== "unavailable" && event.result.issues.length === 0
                ? "empty"
                : "ready",
            data: event.result,
          },
        },
      };
    case "issues.failed":
      return {
        ...state,
        issues: { ...state.issues, list: { status: "error", failure: event.failure } },
      };
    case "issue.selection.changed":
      return {
        ...state,
        issues: {
          ...state.issues,
          selectedIssueId: event.issueId,
          record: null,
          trace: { status: event.issueId === null ? "idle" : "loading" },
          screenshot: { status: "idle" },
          resolution:
            event.issueId === state.issues.selectedIssueId
              ? state.issues.resolution
              : interruptIssueResolution(state.issues.resolution),
        },
      };
    case "issue.trace.loading":
      return { ...state, issues: { ...state.issues, trace: { status: "loading" } } };
    case "issue.trace.resolved":
      return {
        ...state,
        issues: {
          ...state.issues,
          record: event.result.status === "found" ? event.result.trace.issue : null,
          trace: { status: "ready", data: event.result },
        },
      };
    case "issue.trace.failed":
      return {
        ...state,
        issues: { ...state.issues, trace: { status: "error", failure: event.failure } },
      };
    case "issue.trace.attempted":
      return {
        ...state,
        issues: {
          ...state.issues,
          traceAttempts: Object.freeze([...state.issues.traceAttempts, event.attempt].slice(-8)),
        },
      };
    case "issue.screenshot.loading":
      return { ...state, issues: { ...state.issues, screenshot: { status: "loading" } } };
    case "issue.screenshot.resolved":
      return {
        ...state,
        issues: { ...state.issues, screenshot: { status: "ready", data: event.result } },
      };
    case "issue.screenshot.failed":
      return {
        ...state,
        issues: {
          ...state.issues,
          screenshot: { status: "error", failure: event.failure },
        },
      };
    case "issue.resolution.changed":
      return { ...state, issues: { ...state.issues, resolution: event.resolution } };
    default:
      return state;
  }
}

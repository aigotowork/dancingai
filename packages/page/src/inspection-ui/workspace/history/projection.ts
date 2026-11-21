import type { IssueSummary, IssueTrace, PersistentIssueScopeDescriptor } from "@dancingai/inspection-contracts/protocol";
import type { HistoryAdmission, IssueHistoryState } from "./contracts.js";
import { sameHistoryAdmission, sameRetainedScope } from "./scope.js";

export function retainedScopes(
  history: IssueHistoryState<HistoryAdmission>,
): readonly PersistentIssueScopeDescriptor[] {
  const scopes = new Map<string, PersistentIssueScopeDescriptor>();
  for (const page of history.scopes.pages) {
    for (const scope of page.scopes) scopes.set(scope.selector.retainedSessionId, scope);
  }
  return [...scopes.values()];
}

export function retainedIssues(
  history: IssueHistoryState<HistoryAdmission>,
): readonly IssueSummary[] {
  const issues = new Map<string, IssueSummary>();
  for (const page of history.issues.pages) {
    for (const issue of page.issues) {
      const previous = issues.get(issue.id);
      if (previous === undefined || issue.revision > previous.revision) issues.set(issue.id, issue);
    }
  }
  return [...issues.values()];
}

/** A retained trace can never establish the current authorization used to expose it. */
export function retainedTrace(
  history: IssueHistoryState<HistoryAdmission>,
  authorization: HistoryAdmission | null,
): IssueTrace | null {
  const { trace, selectedScope, selectedIssueId } = history;
  const result = trace.resource.status === "ready" ? trace.resource.data : null;
  if (
    result?.status !== "found" ||
    !sameHistoryAdmission(trace.authorization, authorization) ||
    !sameRetainedScope(result.retainedScope, selectedScope?.scope ?? null) ||
    result.trace.issue.id !== selectedIssueId ||
    (history.selectedIssueRevision !== null &&
      result.trace.issue.revision !== history.selectedIssueRevision)
  )
    return null;
  return result.trace;
}

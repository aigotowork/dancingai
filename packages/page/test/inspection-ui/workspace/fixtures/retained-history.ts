import type {GetPersistentIssuesParams,GetPersistentIssueTraceParams} from "@dancingai/inspection-contracts/protocol";
import {reviewIssue,reviewSummary} from "./issues.js";
export {deferred} from "./issues.js";
const reviewScope={projectId:"project_one",sessionId:"session_one"};

export const retainedScope = { projectId: "project_one", sessionId: "runtime_old" };
export const descriptor = {
  selector: { retainedSessionId: retainedScope.sessionId },
  scope: retainedScope,
  issueCount: 2,
  oldestIssueAt: 1,
  newestIssueAt: 2,
};
export function scopePage() {
  return {
    status: "found",
    authorization: reviewScope,
    limit: 50,
    scopes: [descriptor],
    truncated: false,
  };
}
export function issuePage(params: GetPersistentIssuesParams) {
  const scope = { ...retainedScope, sessionId: params.selector.retainedSessionId };
  return {
    status: "found",
    authorization: reviewScope,
    selector: params.selector,
    retainedScope: scope,
    limit: 50,
    issues: [{ ...reviewSummary(), scope }],
    truncated: false,
  };
}
export function traceResult(params: GetPersistentIssueTraceParams) {
  const scope = { ...retainedScope, sessionId: params.selector.retainedSessionId };
  return {
    status: "found",
    authorization: reviewScope,
    selector: params.selector,
    retainedScope: scope,
    trace: {
      issue: { ...reviewIssue(params.issueId), scope },
      events: [],
      partial: false,
      truncated: false,
      limitations: [],
    },
  };
}

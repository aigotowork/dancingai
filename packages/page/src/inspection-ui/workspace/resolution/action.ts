/** @aiPurpose Submit one displayed-revision decision and preserve unknown effects across host replacement. */
import { isIssueRecord, isResolveIssueParams, isResolveIssueResult, RPC_METHODS, type ResolveIssueParams } from "@dancingai/inspection-contracts/protocol";
import { applicationValidationError, normalizeApplicationFailure } from "../failure.js";
import { sameReviewScope } from "../access.js";
import type { IssueResolutionAction, IssueResolutionAdmission, IssueResolutionOptions } from "./contracts.js";
import { createInitialIssueResolution, type IssueResolutionAttempt } from "./model.js";

/**
 * @aiPurpose Own the reusable resolution command over one host-owned state slot.
 * @aiUsage Dispose before transport; supply explicit live write admission independently of Issue reading.
 */
export function createIssueResolutionAction(options: IssueResolutionOptions): IssueResolutionAction {
  let disposed = false;
  let active: { attempt: IssueResolutionAttempt; admission: IssueResolutionAdmission; dispatched: boolean; known: boolean; invalidated: boolean } | null = null;
  function current(admission: IssueResolutionAdmission, revision = false): boolean {
    const next = disposed ? null : options.getAdmission();
    return next !== null && next.authority === admission.authority &&
      next.issue.id === admission.issue.id && sameReviewScope(next.issue.scope, admission.issue.scope) &&
      (!revision || next.issue.revision === admission.issue.revision);
  }
  function interrupt(): void {
    if (!active || active.invalidated || current(active.admission)) return;
    active.invalidated = true;
    if (active.known) return;
    options.state.set({
      ...options.state.get(), issueId: active.attempt.params.issueId, attempt: active.attempt,
      status: active.dispatched ? "unknown" : "error", result: null,
      failure: { code: active.dispatched ? "RESOLUTION_INTERRUPTED" : "RESOLUTION_NOT_DISPATCHED",
        message: active.dispatched ? "Selection or authority changed while saving; the original outcome is unknown." : "Mutation authority changed before dispatch; nothing was sent.", source: "transport" },
    });
  }
  const unsubscribe = options.subscribeHost(interrupt);
  return {
    async resolveIssue(issueId, resolved, note) {
      if (disposed) throw new Error("Issue resolution action is disposed");
      if (active || options.state.get().status === "unknown") return;
      const supplied = options.getAdmission();
      if (!supplied || supplied.issue.id !== issueId) return;
      if (!isIssueRecord(supplied.issue)) throw new RangeError("Resolution requires a canonical Issue");
      const admission = { ...supplied, issue: { ...supplied.issue, scope: { ...supplied.issue.scope } } };
      const params: ResolveIssueParams = {
        issueId, clientMutationId: options.nextMutationId(), expectedRevision: admission.issue.revision,
        action: resolved ? "resolve" : "reopen", ...(note?.trim() ? { note: note.trim() } : {}),
      };
      if (!isResolveIssueParams(params)) throw new RangeError("Invalid Issue resolution note");
      const attempt = Object.freeze({ scope: Object.freeze({ ...admission.issue.scope }), params: Object.freeze(params) });
      const running = { attempt, admission, dispatched: false, known: false, invalidated: false };
      active = running;
      options.state.set({ status: "saving", issueId, attempt, pending: true, result: null, failure: null });
      const isCurrent = () => !running.invalidated && current(admission);
      try {
        if (!isCurrent() || !current(admission, true)) {
          running.invalidated = true;
          options.state.set({ ...options.state.get(), status: "error", result: null,
            failure: { code: "RESOLUTION_NOT_DISPATCHED", message: "Displayed Issue or mutation authority changed before dispatch; nothing was sent.", source: "validation" } });
          return;
        }
        running.dispatched = true;
        const result = await options.transport.request({ method: RPC_METHODS.resolveIssue, params, sessionId: attempt.scope.sessionId });
        if (!isCurrent()) { interrupt(); return; }
        if (!isResolveIssueResult(result, params, attempt.scope.sessionId) ||
          !sameReviewScope("issue" in result ? result.issue.scope : result, attempt.scope))
          throw applicationValidationError("Invalid issue resolution response; the original outcome is unknown.");
        running.known = true;
        options.state.set({ status: "saved", issueId, attempt, pending: true, result, failure: null });
        if (!isCurrent() || result.status === "unavailable") return;
        if (result.status === "updated" || result.status === "unchanged") options.publishIssue?.(result.issue);
        // A read failure cannot undo an already correlated canonical mutation result.
        if (isCurrent()) await options.refreshCurrent(isCurrent).catch(() => undefined);
      } catch (error) {
        if (running.known) return;
        if (!isCurrent()) { interrupt(); return; }
        options.state.set({ status: "unknown", issueId, attempt, pending: false, result: null, failure: normalizeApplicationFailure(error) });
      } finally {
        if (active === running) {
          active = null;
          const state = options.state.get();
          if (state.attempt === attempt && state.pending) options.state.set({ ...state, pending: false });
        }
      }
    },
    acknowledgeIssueResolution() {
      if (disposed || active || options.state.get().status !== "unknown") return;
      options.state.set(createInitialIssueResolution());
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      interrupt();
      unsubscribe();
    },
  };
}

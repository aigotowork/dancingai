import type { EvidenceScope } from "@dancingai/inspection-contracts/protocol";
import type { HistoryAdmission, IssueHistoryState } from "./contracts.js";

export function createInitialIssueHistory<A extends HistoryAdmission = EvidenceScope>(
  status: "idle" | "disconnected" = "idle",
): IssueHistoryState<A> {
  const request = { authorization: null, params: null, resource: { status } };
  return {
    notice: null,
    scopes: { ...request, pages: [], kind: "replace" },
    selectedScope: null,
    query: {},
    issues: { ...request, pages: [], kind: "replace" },
    selectedIssueId: null,
    selectedIssueRevision: null,
    trace: request,
  };
}

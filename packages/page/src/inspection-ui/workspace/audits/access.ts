import { type EvidenceScope, isRuntimeSession, RPC_METHODS } from "@dancingai/inspection-contracts/protocol";
import { sameReviewScope } from "../access.js";
import type { AuditWorkspaceState } from "./contracts.js";
import type { AuditResourceKey } from "./model.js";
export { sameReviewScope };
export type AuditAccessStatus =
  | "ready"
  | "disconnected"
  | "requires-session"
  | "pending"
  | "unavailable";
export const AUDIT_METHODS = {
  execution: RPC_METHODS.runComponentAudit,
  audit: RPC_METHODS.getAuditRun,
  anomalies: RPC_METHODS.detectReviewAnomalies,
  promotion: RPC_METHODS.promoteIssue,
} as const;
export function getReviewScope(state: AuditWorkspaceState): Readonly<EvidenceScope> | null {
  if (state.connection.status !== "connected" || state.sessions.status !== "ready") return null;
  const session = state.sessions.data.find((item) => item.id === state.selectedSessionId);
  return isRuntimeSession(session) ? { projectId: session.projectId, sessionId: session.id } : null;
}
export function reviewAccess(state: AuditWorkspaceState, key: AuditResourceKey): AuditAccessStatus {
  if (state.connection.status !== "connected") return "disconnected";
  if (state.selectedSessionId === null) return "requires-session";
  if (state.runtimeInfo.status === "loading" || state.runtimeInfo.status === "idle")
    return "pending";
  if (getReviewScope(state) === null || state.runtimeInfo.status !== "ready") return "unavailable";
  return state.runtimeInfo.data.capabilities.includes(AUDIT_METHODS[key]) ? "ready" : "unavailable";
}

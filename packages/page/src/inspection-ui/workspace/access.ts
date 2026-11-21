import { type EvidenceScope, isRuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { IssueWorkspaceState as DevtoolsState } from "./model.js";
export function getReviewScope(state: DevtoolsState): Readonly<EvidenceScope> | null {
  if (state.connection.status !== "connected" || state.sessions.status !== "ready") return null;
  const session = state.sessions.data.find((item) => item.id === state.selectedSessionId);
  return isRuntimeSession(session) ? { projectId: session.projectId, sessionId: session.id } : null;
}

export function sameReviewScope(
  left: Readonly<EvidenceScope> | null,
  right: Readonly<EvidenceScope> | null,
): boolean {
  return (
    left !== null &&
    right !== null &&
    left.projectId === right.projectId &&
    left.sessionId === right.sessionId
  );
}

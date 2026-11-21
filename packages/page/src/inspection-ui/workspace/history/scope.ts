import type { EvidenceScope } from "@dancingai/inspection-contracts/protocol";
import type { HistoryAdmission } from "./contracts.js";
export function sameRetainedScope(a: EvidenceScope | null, b: EvidenceScope | null): boolean {
  return a !== null && b !== null && a.projectId === b.projectId && a.sessionId === b.sessionId;
}
export function sameHistoryAdmission(
  a: HistoryAdmission | null,
  b: HistoryAdmission | null,
): boolean {
  if (!a || !b || a.projectId !== b.projectId) return false;
  if ("kind" in a || "kind" in b)
    return (
      "kind" in a &&
      "kind" in b &&
      a.kind === b.kind &&
      a.instanceId === b.instanceId &&
      a.authorityId === b.authorityId
    );
  return a.sessionId === b.sessionId;
}

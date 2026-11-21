import {AuditFindingSchema, isAuditFinding, isJsonValue} from "@dancingai/inspection-contracts/protocol";
import type {AuditFinding} from "@dancingai/inspection-contracts/values";

/** Preserve original retained facts while narrowing provider metadata to bounded wire JSON. */
export function projectAuditFinding(finding: AuditFinding): ReturnType<typeof AuditFindingSchema.parse>;
export function projectAuditFinding(finding: Omit<AuditFinding, "scope">, scope: AuditFinding["scope"]): ReturnType<typeof AuditFindingSchema.parse>;
export function projectAuditFinding(finding: unknown, scope?: AuditFinding["scope"]) {
  if (!isJsonValue(finding) || typeof finding !== "object" || finding === null || Array.isArray(finding)) {
    throw new TypeError("Audit finding is not valid bounded JSON");
  }
  const scoped = scope === undefined ? finding : {...finding, scope};
  if (!isAuditFinding(scoped)) throw new TypeError("Audit finding is invalid");
  return AuditFindingSchema.parse(scoped);
}

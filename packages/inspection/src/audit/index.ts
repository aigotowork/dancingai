export { runAudit, runPageAudit } from "./audit/runner.js";
export type {
  AuditConfidence,
  AuditEvidenceFinding,
  AuditEvidenceResult,
  AuditRequest,
  AuditRunner,
} from "./evidence/audit-evidence.js";
export {
  auditFindingLimit,
  normalizeAuditResult,
  unavailableAudit,
} from "./evidence/audit-evidence.js";
export {
  buildElementLocator,
  buildElementSelector,
  elementLocator,
  locatorToSelectors,
  pageAnchor,
} from "./evidence/locator.js";
export { DEFAULT_AUDIT_LIMITS } from "./limits.js";
export type {
  AuditCategory,
  AuditCheckSummary,
  AuditElementLocator,
  AuditFinding,
  AuditLimitation,
  AuditLimitationCode,
  AuditLimits,
  AuditLocator,
  AuditOptions,
  AuditOutcome,
  AuditPageLocator,
  AuditReport,
  AuditScore,
  AuditScores,
  AuditSeverity,
} from "./types.js";
export { AUDIT_SCHEMA_VERSION } from "./types.js";
/** @aiPurpose Identify the current DOM rule semantics independently of report schema. @aiUsage Bump when rule meaning or finding identity changes. */
export const PAGE_AUDIT_RULESET_ID = "dancingai-dom-rules:1";

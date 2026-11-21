import {
  isReviewScope,
  isReviewSourceMetadata,
  isReviewTaxonomy,
  type ReviewScope,
  type ReviewSourceMetadata,
  type ReviewTaxonomy,
} from "./review.js";
import {
  hasOnlyReviewKeys,
  hasReviewDataProperties,
  isBoundedString,
  isReviewIdentifier,
  isReviewInteger,
  isReviewNumber,
  isReviewPlainRecord,
  isReviewString,
  isSafeReviewJson,
  MAX_REVIEW_ITEMS,
  MAX_REVIEW_LIMITATIONS,
  MAX_REVIEW_STRING_LENGTH,
} from "./review-validation.js";

export type AuditRunStatus = "completed" | "failed" | "superseded" | "archived";
export type AuditFindingStatus =
  | "open"
  | "unreviewed"
  | "promoted"
  | "linked"
  | "dismissed"
  | "accepted_exception"
  | "false_positive";
export type AuditSeverity = "critical" | "serious" | "moderate" | "minor";

export type AuditTarget =
  | { type: "component"; componentId: string }
  | { type: "selector"; selector: string }
  | { type: "page"; anchor: string };

export interface AuditFinding {
  id: string;
  runId: string;
  scope: ReviewScope;
  category: string;
  ruleId: string;
  severity: AuditSeverity;
  title: string;
  description: string;
  status: AuditFindingStatus;
  target?: AuditTarget;
  source?: ReviewSourceMetadata;
  taxonomy?: ReviewTaxonomy;
  metadata?: Record<string, unknown>;
  promotedIssueId?: string;
  observedAt: number;
}

/** @aiPurpose Retain conservative comparison conditions supplied by the page producer. @aiUsage Missing basis never permits a page comparison. */
export interface PageAuditBasis {
  rulesetId: string;
  documentId: string;
  url: string;
  registryGeneration: number;
  definitionGeneration: number;
  viewportWidth: number;
  viewportHeight: number;
  maxFindings: number;
}

export interface AuditRun {
  id: string;
  scope: ReviewScope;
  status: AuditRunStatus;
  startedAt: number;
  finishedAt?: number;
  findingCount: number;
  truncated: boolean;
  limitations: string[];
  page?: PageAuditBasis;
}

export type AuditRunSummary = AuditRun;
export type AuditFindingRecord = AuditFinding;
export type AuditRunRecord = AuditRun;

export const MAX_AUDIT_FINDINGS = MAX_REVIEW_ITEMS;
export const MAX_AUDIT_LIMITATIONS = MAX_REVIEW_LIMITATIONS;
export const MAX_AUDIT_METADATA_KEYS = 32;

const AUDIT_SEVERITIES: ReadonlySet<string> = new Set(["critical", "serious", "moderate", "minor"]);

export function isAuditTarget(value: unknown): value is AuditTarget {
  try {
    if (!isReviewPlainRecord(value) || !hasReviewDataProperties(value)) return false;
    if (value.type === "component") {
      return (
        hasOnlyReviewKeys(value, ["type", "componentId"]) && isReviewIdentifier(value.componentId)
      );
    }
    if (value.type === "selector") {
      return (
        hasOnlyReviewKeys(value, ["type", "selector"]) && isBoundedString(value.selector, 1_024)
      );
    }
    return (
      value.type === "page" &&
      hasOnlyReviewKeys(value, ["type", "anchor"]) &&
      isBoundedString(value.anchor, 512)
    );
  } catch {
    return false;
  }
}

export function isAuditFinding(value: unknown): value is AuditFinding {
  try {
    return (
      isReviewPlainRecord(value) &&
      isSafeReviewJson(value) &&
      hasReviewDataProperties(value) &&
      hasOnlyReviewKeys(value, [
        "id",
        "runId",
        "scope",
        "category",
        "ruleId",
        "severity",
        "title",
        "description",
        "status",
        "target",
        "source",
        "taxonomy",
        "metadata",
        "promotedIssueId",
        "observedAt",
      ]) &&
      isReviewIdentifier(value.id) &&
      isReviewIdentifier(value.runId) &&
      isReviewScope(value.scope) &&
      isReviewString(value.category, 128) &&
      isReviewString(value.ruleId, 256) &&
      typeof value.severity === "string" &&
      AUDIT_SEVERITIES.has(value.severity) &&
      isReviewString(value.title, 512) &&
      isReviewString(value.description, MAX_REVIEW_STRING_LENGTH) &&
      (value.status === "open" ||
        value.status === "unreviewed" ||
        value.status === "promoted" ||
        value.status === "linked" ||
        value.status === "dismissed" ||
        value.status === "accepted_exception" ||
        value.status === "false_positive") &&
      (!Object.hasOwn(value, "target") || isAuditTarget(value.target)) &&
      (!Object.hasOwn(value, "source") || isReviewSourceMetadata(value.source)) &&
      (!Object.hasOwn(value, "taxonomy") || isReviewTaxonomy(value.taxonomy)) &&
      (!Object.hasOwn(value, "metadata") || isAuditMetadata(value.metadata)) &&
      (!Object.hasOwn(value, "promotedIssueId") || isReviewIdentifier(value.promotedIssueId)) &&
      isReviewNumber(value.observedAt) &&
      (value.status !== "promoted" || Object.hasOwn(value, "promotedIssueId"))
    );
  } catch {
    return false;
  }
}

export function isAuditRun(value: unknown): value is AuditRun {
  try {
    return (
      isReviewPlainRecord(value) &&
      isSafeReviewJson(value) &&
      hasReviewDataProperties(value) &&
      hasOnlyReviewKeys(value, [
        "id",
        "scope",
        "status",
        "startedAt",
        "finishedAt",
        "findingCount",
        "truncated",
        "limitations",
        "page",
      ]) &&
      isReviewIdentifier(value.id) &&
      isReviewScope(value.scope) &&
      (!Object.hasOwn(value, "page") || isPageAuditBasis(value.page)) &&
      (value.status === "completed" ||
        value.status === "failed" ||
        value.status === "superseded" ||
        value.status === "archived") &&
      isReviewNumber(value.startedAt) &&
      (!Object.hasOwn(value, "finishedAt") ||
        (isReviewNumber(value.finishedAt) && value.finishedAt >= value.startedAt)) &&
      isReviewInteger(value.findingCount, MAX_AUDIT_FINDINGS) &&
      typeof value.truncated === "boolean" &&
      Array.isArray(value.limitations) &&
      value.limitations.length <= MAX_AUDIT_LIMITATIONS &&
      value.limitations.every((item) => isReviewString(item, 256)) &&
      (!value.truncated || value.limitations.length > 0)
    );
  } catch {
    return false;
  }
}

/** @aiPurpose Validate bounded page comparison facts. @aiUsage Call at retention and wire boundaries. */
export function isPageAuditBasis(value: unknown): value is PageAuditBasis {
  return isReviewPlainRecord(value) && hasReviewDataProperties(value) &&
    hasOnlyReviewKeys(value, ["rulesetId", "documentId", "url", "registryGeneration", "definitionGeneration", "viewportWidth", "viewportHeight", "maxFindings"]) &&
    isReviewIdentifier(value.rulesetId) && isReviewIdentifier(value.documentId) &&
    isBoundedString(value.url, 2048) && isReviewInteger(value.registryGeneration) && isReviewInteger(value.definitionGeneration) &&
    isReviewInteger(value.viewportWidth, 100000) && isReviewInteger(value.viewportHeight, 100000) &&
    isReviewInteger(value.maxFindings, 100) && value.maxFindings > 0;
}

function isAuditMetadata(value: unknown): value is Record<string, unknown> {
  return (
    isReviewPlainRecord(value) &&
    isSafeReviewJson(value) &&
    hasReviewDataProperties(value) &&
    Object.keys(value).length <= MAX_AUDIT_METADATA_KEYS
  );
}

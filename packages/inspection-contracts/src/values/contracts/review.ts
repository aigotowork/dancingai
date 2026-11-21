import {
  hasOnlyReviewKeys,
  hasReviewDataProperties,
  isBoundedString,
  isReviewIdentifier,
  isReviewInteger,
  isReviewNumber,
  isReviewPlainRecord,
  isReviewString,
  isReviewStringCollection,
  isSafeReviewJson,
  MAX_REVIEW_SOURCE_FILE_LENGTH,
  MAX_REVIEW_STRING_LENGTH,
} from "./review-validation.js";

export interface ReviewScope {
  projectId: string;
  sessionId: string;
}

export type ReviewTaxonomyDomain =
  | "visual"
  | "layout"
  | "interaction"
  | "content"
  | "logic"
  | "accessibility"
  | "performance"
  | "reliability"
  | "discoverability"
  | "general";

export type ReviewFindingSource =
  | "manual"
  | "browser"
  | "audit"
  | "audit_promotion"
  | "visual-anomaly"
  | "api"
  | "auto_console"
  | "auto_network"
  | "auto_render"
  | "auto_interaction"
  | "auto_layout";

export interface ReviewSourceMetadata {
  file?: string;
  line?: number;
  column?: number;
  componentName?: string;
  selector?: string;
  redacted?: boolean;
}

export interface ReviewTaxonomy {
  domain: ReviewTaxonomyDomain;
  source: ReviewFindingSource;
  category?: string;
  severity?: "critical" | "serious" | "moderate" | "minor" | "bug" | "suggestion" | "question";
  tags?: string[];
}

export type IssueTaxonomy = ReviewTaxonomy;
export type SourceMetadata = ReviewSourceMetadata;
export type TaxonomyMetadata = ReviewTaxonomy;

const REVIEW_DOMAINS: ReadonlySet<string> = new Set([
  "visual",
  "layout",
  "interaction",
  "content",
  "logic",
  "accessibility",
  "performance",
  "reliability",
  "discoverability",
  "general",
]);
const REVIEW_SOURCES: ReadonlySet<string> = new Set([
  "manual",
  "browser",
  "audit",
  "audit_promotion",
  "visual-anomaly",
  "api",
  "auto_console",
  "auto_network",
  "auto_render",
  "auto_interaction",
  "auto_layout",
]);
const REVIEW_SEVERITIES: ReadonlySet<string> = new Set([
  "critical",
  "serious",
  "moderate",
  "minor",
  "bug",
  "suggestion",
  "question",
  "blocker",
  "major",
]);

export function isReviewScope(value: unknown): value is ReviewScope {
  try {
    return (
      isReviewPlainRecord(value) &&
      hasReviewDataProperties(value) &&
      hasOnlyReviewKeys(value, ["projectId", "sessionId"]) &&
      isReviewIdentifier(value.projectId) &&
      isReviewIdentifier(value.sessionId)
    );
  } catch {
    return false;
  }
}

export function isReviewSourceMetadata(value: unknown): value is ReviewSourceMetadata {
  try {
    return (
      isReviewPlainRecord(value) &&
      isSafeReviewJson(value) &&
      hasReviewDataProperties(value) &&
      hasOnlyReviewKeys(value, [
        "file",
        "line",
        "column",
        "componentName",
        "selector",
        "redacted",
      ]) &&
      (!Object.hasOwn(value, "file") ||
        isBoundedString(value.file, MAX_REVIEW_SOURCE_FILE_LENGTH)) &&
      (!Object.hasOwn(value, "line") || (isReviewInteger(value.line) && value.line > 0)) &&
      (!Object.hasOwn(value, "column") || isReviewInteger(value.column)) &&
      (!Object.hasOwn(value, "componentName") || isReviewString(value.componentName, 256)) &&
      (!Object.hasOwn(value, "selector") || isReviewString(value.selector, 1_024)) &&
      (!Object.hasOwn(value, "redacted") || typeof value.redacted === "boolean") &&
      (Object.hasOwn(value, "file") ||
        Object.hasOwn(value, "componentName") ||
        Object.hasOwn(value, "selector") ||
        value.redacted === true)
    );
  } catch {
    return false;
  }
}

export function isReviewTaxonomy(value: unknown): value is ReviewTaxonomy {
  try {
    return (
      isReviewPlainRecord(value) &&
      isSafeReviewJson(value) &&
      hasReviewDataProperties(value) &&
      hasOnlyReviewKeys(value, ["domain", "source", "category", "severity", "tags"]) &&
      typeof value.domain === "string" &&
      REVIEW_DOMAINS.has(value.domain) &&
      typeof value.source === "string" &&
      REVIEW_SOURCES.has(value.source) &&
      (!Object.hasOwn(value, "category") || isReviewString(value.category, 256)) &&
      (!Object.hasOwn(value, "severity") ||
        (typeof value.severity === "string" && REVIEW_SEVERITIES.has(value.severity))) &&
      (!Object.hasOwn(value, "tags") || isReviewStringCollection(value.tags))
    );
  } catch {
    return false;
  }
}

export interface ReviewContextSection {
  key: string;
  title: string;
  content: string;
  truncated?: boolean;
}

export interface ReviewContextProjection {
  version: 1;
  scope: ReviewScope;
  issueId: string;
  title: string;
  summary?: string;
  source?: ReviewSourceMetadata;
  taxonomy?: ReviewTaxonomy;
  sections: ReviewContextSection[];
  limitations: string[];
  generatedAt: number;
  truncated: boolean;
}

export type ReviewContext = ReviewContextProjection;

export const MAX_REVIEW_CONTEXT_SECTIONS = 24;
export const MAX_REVIEW_CONTEXT_LIMITATIONS = 32;

export function isReviewContextSection(value: unknown): value is ReviewContextSection {
  try {
    return (
      isReviewPlainRecord(value) &&
      isSafeReviewJson(value) &&
      hasReviewDataProperties(value) &&
      hasOnlyReviewKeys(value, ["key", "title", "content", "truncated"]) &&
      isReviewString(value.key, 128) &&
      isReviewString(value.title, 256) &&
      isReviewString(value.content, MAX_REVIEW_STRING_LENGTH) &&
      (!Object.hasOwn(value, "truncated") || typeof value.truncated === "boolean")
    );
  } catch {
    return false;
  }
}

export function isReviewContextProjection(value: unknown): value is ReviewContextProjection {
  try {
    return (
      isReviewPlainRecord(value) &&
      isSafeReviewJson(value) &&
      hasReviewDataProperties(value) &&
      hasOnlyReviewKeys(value, [
        "version",
        "scope",
        "issueId",
        "title",
        "summary",
        "source",
        "taxonomy",
        "sections",
        "limitations",
        "generatedAt",
        "truncated",
      ]) &&
      value.version === 1 &&
      isReviewScope(value.scope) &&
      isReviewIdentifier(value.issueId) &&
      isReviewString(value.title, 256) &&
      (!Object.hasOwn(value, "summary") || isReviewString(value.summary)) &&
      (!Object.hasOwn(value, "source") || isReviewSourceMetadata(value.source)) &&
      (!Object.hasOwn(value, "taxonomy") || isReviewTaxonomy(value.taxonomy)) &&
      Array.isArray(value.sections) &&
      value.sections.length <= MAX_REVIEW_CONTEXT_SECTIONS &&
      value.sections.every(isReviewContextSection) &&
      Array.isArray(value.limitations) &&
      value.limitations.length <= MAX_REVIEW_CONTEXT_LIMITATIONS &&
      value.limitations.every((item) => isReviewString(item, 256)) &&
      isReviewNumber(value.generatedAt) &&
      typeof value.truncated === "boolean" &&
      (!value.truncated || value.limitations.length > 0)
    );
  } catch {
    return false;
  }
}

import {
  MAX_REVIEW_CONTEXT_LIMITATIONS,
  MAX_REVIEW_CONTEXT_SECTIONS,
  MAX_REVIEW_STRING_LENGTH,
  type ReviewContextProjection,
  type ReviewContextSection,
  type ReviewFindingSource,
  type ReviewScope,
  type ReviewSourceMetadata,
  type ReviewTaxonomy,
} from "@dancingai/inspection-contracts/values";
import type { EvidenceCapture, RuntimeIssue } from "./issue-contracts.js";

export const DEFAULT_REVIEW_CONTEXT_SECTION_LIMIT = MAX_REVIEW_CONTEXT_SECTIONS;
export const MAX_REVIEW_CONTEXT_SECTION_LIMIT = MAX_REVIEW_CONTEXT_SECTIONS;

export type ReviewContextUnavailableReason =
  | "session-unavailable"
  | "project-unavailable"
  | "disposed"
  | "session-mismatch"
  | "stale-generation";

export interface ReviewContextQueryOptions {
  /** Maximum number of sections returned. Lower values intentionally produce `truncated`. */
  readonly limit?: number;
  /** Clock used for the projection timestamp. Defaults to Date.now. */
  readonly clock?: () => number;
}

export interface ReviewContextScope extends ReviewScope {}

export interface ReviewContextUnavailableResult {
  readonly status: "unavailable";
  readonly issueId: string;
  readonly projectId?: string;
  readonly sessionId?: string;
  readonly reason: ReviewContextUnavailableReason;
}

export interface ReviewContextNotFoundResult {
  readonly status: "not-found";
  readonly issueId: string;
  readonly projectId: string;
  readonly sessionId: string;
}

export interface ReviewContextEmptyResult {
  readonly status: "empty";
  readonly context: ReviewContextProjection;
}

export interface ReviewContextFoundResult {
  readonly status: "found";
  readonly context: ReviewContextProjection;
}

export interface ReviewContextTruncatedResult {
  readonly status: "truncated";
  readonly context: ReviewContextProjection;
}

export type ReviewContextResult =
  | ReviewContextUnavailableResult
  | ReviewContextNotFoundResult
  | ReviewContextEmptyResult
  | ReviewContextFoundResult
  | ReviewContextTruncatedResult;

export type ReviewContextProjectionResult = ReviewContextResult;

/**
 * Build a fresh review projection from one immutable Issue snapshot. This function owns no
 * retention, cache or lifecycle state; IssueService remains the authority for those concerns.
 */
export function projectReviewContext(
  issue: RuntimeIssue,
  options: ReviewContextQueryOptions = {},
): ReviewContextEmptyResult | ReviewContextFoundResult | ReviewContextTruncatedResult {
  const limit = readSectionLimit(options.limit);
  const limitations: string[] = [];
  const sections: ReviewContextSection[] = [];
  const titleResult = readTitle(issue);
  const title = titleResult.content;
  if (titleResult.truncated) limitations.push("title:content-truncated");
  const summary = issue.annotation?.content;
  const source = readSource(issue);
  const taxonomy = readTaxonomy(issue);

  addSection(sections, limitations, "issue", "Issue", {
    id: issue.id,
    type: issue.type,
    status: issue.resolution.status,
    resolved: issue.resolved,
    version: issue.version,
    createdAt: issue.timestamp,
    ...(issue.route === undefined ? {} : { route: issue.route }),
    ...(issue.url === undefined ? {} : { url: issue.url }),
  });

  if (issue.annotation !== undefined) {
    addSection(sections, limitations, "annotation", "Annotation", issue.annotation.content);
  }

  if (issue.promotion !== undefined) {
    addSection(sections, limitations, "promotion", "Promoted source", issue.promotion);
  }

  if (issue.component !== undefined || issue.source !== undefined) {
    addSection(sections, limitations, "component", "Component", {
      ...(issue.component === undefined
        ? {}
        : {
            id: issue.component.id,
            useSiteId: issue.component.useSiteId,
            displayName: issue.component.displayName,
          }),
      ...(issue.source === undefined ? {} : { source: issue.source }),
      ...(issue.target === undefined ? {} : { target: issue.target }),
    });
  }

  addEvidenceSection(sections, limitations, "state", "State", issue.evidence.state);
  addEvidenceSection(sections, limitations, "visual", "Visual", issue.evidence.visual);
  addEvidenceSection(sections, limitations, "operations", "Operations", issue.evidence.operations);
  addEvidenceSection(sections, limitations, "timeline", "Timeline", issue.evidence.timeline);
  addEvidenceSection(sections, limitations, "browser", "Browser", issue.evidence.browser);
  addEvidenceSection(sections, limitations, "screenshot", "Screenshots", issue.evidence.screenshot);

  const truncatedByLimit = sections.length > limit;
  const boundedSections = sections.slice(0, limit);
  if (truncatedByLimit) limitations.push(`section-limit:${limit}`);
  const boundedSummary =
    summary === undefined ? undefined : boundText(summary, limitations, "summary");
  const boundedLimitations = uniqueBounded(limitations);
  const truncated =
    truncatedByLimit || boundedSections.some((section) => section.truncated === true);
  const context = {
    version: 1 as const,
    scope: {
      projectId: issue.projectId,
      sessionId: issue.sessionId,
    } satisfies ReviewScope,
    issueId: issue.id,
    title,
    ...(boundedSummary === undefined ? {} : { summary: boundedSummary }),
    ...(source === undefined ? {} : { source }),
    ...(taxonomy === undefined ? {} : { taxonomy }),
    sections: boundedSections,
    limitations: boundedLimitations,
    generatedAt: readClock(options.clock),
    truncated,
  } satisfies ReviewContextProjection;

  if (context.sections.length === 0) return { status: "empty", context };
  if (context.truncated) return { status: "truncated", context };
  return { status: "found", context };
}

function addEvidenceSection<T>(
  sections: ReviewContextSection[],
  limitations: string[],
  key: string,
  title: string,
  capture: EvidenceCapture<T>,
): void {
  if (capture.status === "captured") {
    addSection(sections, limitations, key, title, capture.value);
    if (capture.truncated === true) limitations.push(`${key}:truncated`);
    if (capture.partial === true) limitations.push(`${key}:partial`);
    for (const limitation of capture.limitations ?? []) limitations.push(`${key}:${limitation}`);
    return;
  }
  if (capture.status === "unavailable") limitations.push(`${key}:unavailable:${capture.reason}`);
  else if (capture.status === "error")
    limitations.push(`${key}:error:${capture.code ?? "unknown"}`);
  else limitations.push(`${key}:not-requested`);
}

function addSection(
  sections: ReviewContextSection[],
  limitations: string[],
  key: string,
  title: string,
  value: unknown,
): void {
  const serialized = typeof value === "string" ? value : stringify(value);
  const result = boundSectionContent(serialized);
  sections.push({
    key,
    title,
    content: result.content,
    ...(result.truncated ? { truncated: true } : {}),
  });
  if (result.truncated) limitations.push(`${key}:content-truncated`);
}

function boundSectionContent(value: string): {
  readonly content: string;
  readonly truncated: boolean;
} {
  if (value.length <= MAX_REVIEW_STRING_LENGTH) return { content: value, truncated: false };
  return {
    content: `${value.slice(0, MAX_REVIEW_STRING_LENGTH - 13)}...[truncated]`,
    truncated: true,
  };
}

function boundText(value: string, limitations: string[], key: string): string {
  const bounded = boundSectionContent(value);
  if (bounded.truncated) limitations.push(`${key}:content-truncated`);
  return bounded.content;
}

function stringify(value: unknown): string {
  try {
    const result = JSON.stringify(value);
    return result === undefined ? "" : result;
  } catch {
    return "[unavailable]";
  }
}

function readTitle(issue: RuntimeIssue): { readonly content: string; readonly truncated: boolean } {
  const annotation = issue.annotation?.content.trim();
  if (annotation !== undefined && annotation.length > 0) {
    const firstLine = annotation.split("\n", 1)[0] ?? annotation;
    return boundSectionContent(firstLine);
  }
  return { content: `${issue.type} issue`, truncated: false };
}

function readSource(issue: RuntimeIssue): ReviewSourceMetadata | undefined {
  if (issue.promotion?.origin === "audit" && issue.promotion.finding.source !== undefined) {
    return structuredClone(issue.promotion.finding.source);
  }
  if (issue.source === undefined && issue.component?.source === undefined) return undefined;
  const source = issue.source ?? issue.component?.source;
  if (source === undefined) return undefined;
  return {
    file: source.file,
    line: source.line,
    ...(source.column === undefined ? {} : { column: source.column }),
    ...(issue.component?.displayName === undefined
      ? {}
      : { componentName: issue.component.displayName }),
  };
}

function readTaxonomy(issue: RuntimeIssue): ReviewTaxonomy | undefined {
  if (issue.promotion !== undefined) return structuredClone(issue.promotion.request.taxonomy);
  const source: ReviewFindingSource =
    issue.type === "visual_anomaly"
      ? "visual-anomaly"
      : issue.type === "manual_review"
        ? "manual"
        : "api";
  const domain =
    issue.type === "visual_anomaly"
      ? "visual"
      : issue.type === "state_anomaly"
        ? "logic"
        : "general";
  return issue.annotation?.severity === undefined
    ? { domain, source }
    : { domain, source, severity: issue.annotation.severity };
}

function readSectionLimit(value: number | undefined): number {
  if (value === undefined) return DEFAULT_REVIEW_CONTEXT_SECTION_LIMIT;
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_REVIEW_CONTEXT_SECTION_LIMIT) {
    throw new RangeError(
      `Review context section limit must be between 1 and ${MAX_REVIEW_CONTEXT_SECTION_LIMIT}`,
    );
  }
  return value;
}

function readClock(clock: (() => number) | undefined): number {
  const value = clock?.() ?? Date.now();
  return Number.isFinite(value) && value >= 0 ? value : Date.now();
}

function uniqueBounded(values: readonly string[]): string[] {
  const result: string[] = [];
  for (const value of values) {
    if (result.includes(value)) continue;
    result.push(value.length > 256 ? value.slice(0, 256) : value);
    if (result.length >= MAX_REVIEW_CONTEXT_LIMITATIONS) break;
  }
  return result;
}

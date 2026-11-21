export const AUDIT_SCHEMA_VERSION = 1 as const;

export type AuditOutcome = "unavailable" | "empty" | "found" | "truncated";
export type AuditCategory = "seo" | "structure" | "best-practice";
export type AuditSeverity = "critical" | "serious" | "moderate" | "minor";

export interface AuditPageLocator {
  readonly scope: "page";
  readonly anchor: string;
}

export interface AuditElementLocator {
  readonly scope: "element";
  readonly selectors: readonly string[];
  readonly primarySelector: string;
  readonly tagName: string;
  readonly textSnippet?: string;
}

export type AuditLocator = AuditPageLocator | AuditElementLocator;

export interface AuditFinding {
  readonly id: string;
  readonly category: AuditCategory;
  readonly severity: AuditSeverity;
  readonly message: string;
  readonly help: string;
  readonly weight: number;
  readonly locator?: AuditLocator;
}

export interface AuditCheckSummary {
  readonly id: AuditCategory;
  readonly passed: number;
  readonly failed: number;
  readonly totalWeight: number;
  readonly passWeight: number;
  readonly score: number;
}

export interface AuditScore {
  readonly score: number;
  readonly passed: number;
  readonly failed: number;
  readonly totalWeight: number;
  readonly passWeight: number;
}

export interface AuditScores {
  readonly seo: AuditScore;
  readonly structure: AuditScore;
  readonly "best-practice": AuditScore;
  readonly overall: number;
}

export type AuditLimitationCode =
  | "document-unavailable"
  | "audit-exception"
  | "finding-limit"
  | "serialized-size"
  | "locator-limit"
  | "selector-depth"
  | "text-limit";

export interface AuditLimitation {
  readonly code: AuditLimitationCode;
  readonly message: string;
}

export interface AuditLimits {
  readonly maxFindings: number;
  readonly maxSelectorsPerFinding: number;
  readonly maxSelectorDepth: number;
  readonly maxSelectorLength: number;
  readonly maxTextLength: number;
  readonly maxMessageLength: number;
  readonly maxSerializedBytes: number;
  readonly maxLimitations: number;
}

export interface AuditOptions extends Partial<AuditLimits> {
  readonly url?: string;
}

export interface AuditReport {
  readonly schemaVersion: typeof AUDIT_SCHEMA_VERSION;
  readonly status: AuditOutcome;
  readonly url: string;
  readonly checks: readonly AuditCheckSummary[];
  readonly findings: readonly AuditFinding[];
  readonly scores: AuditScores;
  readonly limitations: readonly AuditLimitation[];
  readonly truncated: boolean;
}

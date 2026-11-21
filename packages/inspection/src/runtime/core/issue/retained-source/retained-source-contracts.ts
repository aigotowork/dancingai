import type {
  AnomalyEvidence,
  AuditFinding,
  AuditRun,
  IssuePromotionRequest,
  ReviewScope,
} from "@dancingai/inspection-contracts/values";
import type { IssueCreateResult } from "../issue-contracts.js";

/** Local capture consistency stamp. It does not grant transport authorization. */
export interface SourceCaptureStamp {
  readonly scope: ReviewScope;
  readonly sessionEpoch: number;
  readonly registryGeneration: number;
}

export interface RetainedSourceOptions {
  readonly auditRunLimit?: number;
  readonly ttlMs?: number;
  readonly byteLimit?: number;
}

export type SourceUnavailableReason =
  | "disposed"
  | "project-unavailable"
  | "session-unavailable"
  | "scope-mismatch"
  | "invalid-request"
  | "capture-invalidated"
  | "capacity"
  | "unsupported-origin"
  | "source-not-promotable"
  | "component-unavailable";

export interface SourceUnavailableResult {
  readonly status: "unavailable";
  readonly reason: SourceUnavailableReason;
}

export type SourceCaptureResult =
  | { readonly status: "ready"; readonly capture: SourceCaptureStamp }
  | SourceUnavailableResult;

export interface RetainAuditRunRequest {
  readonly capture: SourceCaptureStamp;
  readonly run: Omit<AuditRun, "id" | "scope" | "findingCount">;
  readonly findings: readonly Omit<AuditFinding, "runId" | "scope">[];
}

export interface AuditRunLookupRequest {
  readonly scope: ReviewScope;
  readonly runId: string;
  readonly limit?: number;
}

export type SourceMissingResult =
  | { readonly status: "not-found" }
  | { readonly status: "expired"; readonly reason: "ttl" | "evicted" | "session-replaced" };

export type AuditRunLookupResult =
  | {
      readonly status: "found" | "empty" | "truncated";
      readonly run: AuditRun;
      readonly findings: readonly AuditFinding[];
      readonly truncated: boolean;
      readonly limitations: readonly string[];
      readonly expiresAt: number;
    }
  | SourceMissingResult
  | SourceUnavailableResult;

export interface RetainVisualAnomaliesRequest {
  readonly capture: SourceCaptureStamp;
  readonly anomalies: readonly Omit<AnomalyEvidence, "id" | "scope">[];
  readonly truncated: boolean;
  readonly limitations: readonly string[];
}

export type RetainedAnomaliesResult =
  | {
      readonly status: "found" | "empty" | "truncated";
      readonly anomalies: readonly AnomalyEvidence[];
      readonly truncated: boolean;
      readonly limitations: readonly string[];
      readonly expiresAt: number;
    }
  | SourceUnavailableResult;

export type RetainedAnomalyResult =
  | { readonly status: "found"; readonly anomaly: AnomalyEvidence; readonly expiresAt: number }
  | SourceMissingResult
  | SourceUnavailableResult;

/** Immutable provenance captured only by explicit source promotion. */
export type IssuePromotionCapture =
  | {
      readonly origin: "audit";
      readonly request: IssuePromotionRequest;
      readonly finding: AuditFinding;
    }
  | {
      readonly origin: "visual-anomaly";
      readonly request: IssuePromotionRequest;
      readonly anomaly: AnomalyEvidence;
    };

export type IssuePromotionResult =
  | IssueCreateResult
  | SourceMissingResult
  | SourceUnavailableResult;

export const DEFAULT_SOURCE_AUDIT_RUN_LIMIT = 16;
export const MAX_SOURCE_AUDIT_RUN_LIMIT = 64;
export const MAX_SOURCE_ANOMALIES = 100;
export const DEFAULT_SOURCE_TTL_MS = 5 * 60_000;
export const MAX_SOURCE_TTL_MS = 60 * 60_000;
export const DEFAULT_SOURCE_BYTE_LIMIT = 2 * 1024 * 1024;
export const MAX_SOURCE_BYTE_LIMIT = 8 * 1024 * 1024;
export const DEFAULT_SOURCE_QUERY_LIMIT = 50;
export const MAX_SOURCE_QUERY_LIMIT = 100;

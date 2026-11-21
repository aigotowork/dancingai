import type {
  AuditFinding,
  AuditRun,
  EvidenceScope,
  PromoteIssueParams,
  ReviewUnavailableReason,
} from "@dancingai/inspection-contracts/protocol";
import type { RuntimeIssue } from "../../runtime/core/index.js";
import type { TimelineRecord } from "@dancingai/inspection-contracts/values";

/**
 * @aiPurpose Scope one retained audit lookup to the current connection.
 * @aiUsage Pass the requested run, bounded limit, trusted scope and cancellation signal.
 */
export interface ClientAuditRunProviderRequest {
  readonly runId: string;
  readonly limit: number;
  readonly scope: EvidenceScope;
  readonly signal: AbortSignal;
}

/**
 * @aiPurpose Describe retained audit availability and copied provider evidence.
 * @aiUsage Return unscoped records; Client validates and attaches the current scope.
 */
export type ClientAuditRunProviderResult =
  | { readonly status: "not-found" }
  | { readonly status: "unavailable"; readonly reason?: ReviewUnavailableReason }
  | {
      readonly status: "ok";
      readonly run: Omit<AuditRun, "scope">;
      readonly findings: readonly Omit<AuditFinding, "scope">[];
      readonly limitations: readonly string[];
      readonly truncated?: boolean;
    };

/**
 * @aiPurpose Expose runtime-owned retained audit lookup without starting collection.
 * @aiUsage Supply this provider through installDebugTools auditRunProvider.
 */
export interface ClientAuditRunProvider {
  getAuditRun(
    request: ClientAuditRunProviderRequest,
  ): ClientAuditRunProviderResult | Promise<ClientAuditRunProviderResult>;
}

/**
 * @aiPurpose Scope one explicit Issue promotion to the current connection.
 * @aiUsage Honor the trusted promotion scope and cancellation signal.
 */
export interface ClientIssuePromotionProviderRequest {
  readonly promotion: PromoteIssueParams & { readonly scope: EvidenceScope };
  readonly signal: AbortSignal;
}

/**
 * @aiPurpose Describe a committed Issue or unavailable promotion source.
 * @aiUsage Include Core retained lifecycle evidence when supporting capture receipts.
 */
export type ClientIssuePromotionProviderResult =
  | {
      readonly status: "created" | "existing";
      readonly issue: RuntimeIssue;
      readonly lifecycle?: TimelineRecord;
    }
  | { readonly status: "not-found" }
  | { readonly status: "unavailable"; readonly reason?: ReviewUnavailableReason };

/**
 * @aiPurpose Expose explicit promotion into an already committed Runtime Core Issue.
 * @aiUsage Supply this provider through installDebugTools issuePromotionProvider.
 */
export interface ClientIssuePromotionProvider {
  /** Opt in only when success supplies Core's retained lifecycle without recapture. */
  promoteWithReceipt?(
    request: ClientIssuePromotionProviderRequest,
  ): ClientIssuePromotionProviderResult | Promise<ClientIssuePromotionProviderResult>;
  promote(
    request: ClientIssuePromotionProviderRequest,
  ): ClientIssuePromotionProviderResult | Promise<ClientIssuePromotionProviderResult>;
}

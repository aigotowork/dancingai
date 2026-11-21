import type {
  DetectReviewAnomaliesParams,
  DetectReviewAnomaliesResult,
  EvidenceScope,
  GetAuditRunParams,
  GetAuditRunResult,
  PromoteIssueParams,
  PromoteIssueResult,
  RunComponentAuditParams,
  RunComponentAuditResult,
} from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsResource } from "../model.js";

/** A request and its trusted pre-request scope share the existing store resource lifetime. */
export interface AuditQuery<P, R> {
  readonly componentId?: string | null;
  readonly scope: Readonly<EvidenceScope> | null;
  readonly params: Readonly<P> | null;
  readonly resource: DevtoolsResource<Readonly<R>>;
}

export interface AuditState {
  readonly execution: AuditQuery<RunComponentAuditParams, RunComponentAuditResult>;
  readonly audit: AuditQuery<GetAuditRunParams, GetAuditRunResult>;
  readonly anomalies: AuditQuery<DetectReviewAnomaliesParams, DetectReviewAnomaliesResult>;
  readonly promotion: AuditQuery<PromoteIssueParams, PromoteIssueResult>;
}

export type AuditResourceKey = keyof AuditState;
export type AuditAction = {
  [K in AuditResourceKey]: {
    readonly type: "review.insight.changed";
    readonly key: K;
    readonly query: AuditState[K];
  };
}[AuditResourceKey];

/** Presentation intent; application resolves the current validated source before sending. */
export interface AuditPromotionSelection {
  readonly origin: "audit" | "visual-anomaly";
  readonly findingId: string;
  readonly issueType: PromoteIssueParams["issueType"];
  readonly domain: PromoteIssueParams["taxonomy"]["domain"];
}

export function emptyAuditQuery<P, R>(status: "idle" | "disconnected" = "idle"): AuditQuery<P, R> {
  return { scope: null, params: null, resource: { status } };
}

export function createInitialAuditState(status: "idle" | "disconnected" = "idle"): AuditState {
  return {
    execution: emptyAuditQuery(status),
    audit: emptyAuditQuery(status),
    anomalies: emptyAuditQuery(status),
    promotion: emptyAuditQuery(status),
  };
}

import type {
  CreateReviewIssueResult,
  GetRecentTimelineResult,
  GetReviewIssueCapturePlanResult,
  IssueSeverity,
  ReviewSelectionEventPayload,
} from "@dancingai/inspection-contracts/protocol";
import type { ReviewSubmissionIntent } from "../../control/submission.js";
import type { DevtoolsFailure, DevtoolsResource } from "../model.js";

/** UI-owned target identity. Evidence is fetched from the selected runtime on demand. */
export type DevtoolsReviewTarget = Readonly<ReviewSelectionEventPayload> | null;

export type DevtoolsReviewSeverity = IssueSeverity;

export type DevtoolsReviewDraftStatus =
  | "idle"
  | "selecting"
  | "editing"
  | "submitting"
  | "submitted"
  | "not-found"
  | "unavailable"
  | "error";

export type DevtoolsReviewEvidenceLane =
  | "state"
  | "visual"
  | "operation"
  | "browser"
  | "timeline"
  | "screenshot"
  | "anomaly"
  | "diff";

export type DevtoolsReviewEvidenceIntent = "requested-at-submit" | "not-requested";
export type DevtoolsReviewEvidenceReadiness = "ready" | "unavailable" | "unknown";

/** Read-only availability projection for the live review surface. */
export type DevtoolsReviewReadinessStatus =
  | "ready"
  | "requires-session"
  | "runtime-pending"
  | "unavailable"
  | "disconnected";

export interface DevtoolsReviewReadiness {
  readonly status: DevtoolsReviewReadinessStatus;
  readonly sessionId: string | null;
  readonly blockers: readonly string[];
}

export interface DevtoolsReviewEvidencePreview {
  readonly lane: DevtoolsReviewEvidenceLane;
  readonly intent: DevtoolsReviewEvidenceIntent;
  readonly readiness: DevtoolsReviewEvidenceReadiness;
  readonly reason?: string;
}

export interface ReviewDraftRecovery {
  readonly annotation: string;
  readonly severity: IssueSeverity;
  readonly includeScreenshot: boolean;
  readonly outcome: "unsent" | "unknown";
  readonly submission?: ReviewSubmissionIntent;
  readonly scope?: { readonly projectId: string; readonly sessionId: string };
  readonly result?: Readonly<CreateReviewIssueResult>;
}

export interface DevtoolsReviewDraft {
  readonly submission: ReviewSubmissionIntent | null;
  readonly scope: { readonly projectId: string; readonly sessionId: string } | null;
  readonly recovery: ReviewDraftRecovery | null;
  readonly submissionUncertain: boolean;
  readonly status: DevtoolsReviewDraftStatus;
  readonly target: DevtoolsReviewTarget;
  readonly annotation: string;
  readonly severity: DevtoolsReviewSeverity;
  readonly evidence: DevtoolsResource<Readonly<GetRecentTimelineResult>>;
  readonly capturePlan: DevtoolsResource<Readonly<GetReviewIssueCapturePlanResult>>;
  readonly clientMutationId: string | null;
  readonly result: Readonly<CreateReviewIssueResult> | null;
  readonly issueId: string | null;
  readonly failure: DevtoolsFailure | null;
  readonly evidencePreview: readonly DevtoolsReviewEvidencePreview[];
  readonly includeScreenshot: boolean;
}

export function createInitialReviewEvidencePreview(): readonly DevtoolsReviewEvidencePreview[] {
  return Object.freeze(
    (["state", "visual", "operation", "browser", "timeline"] as const).map((lane) => ({
      lane,
      intent: "requested-at-submit" as const,
      readiness: "unknown" as const,
    })),
  );
}

export function createInitialReviewDraft(
  status: "idle" | "disconnected" = "idle",
): DevtoolsReviewDraft {
  return {
    submission: null,
    scope: null,
    recovery: null,
    submissionUncertain: false,
    status: "idle",
    target: null,
    annotation: "",
    severity: "bug",
    evidence: { status },
    capturePlan: { status },
    clientMutationId: null,
    result: null,
    issueId: null,
    failure: null,
    evidencePreview: createInitialReviewEvidencePreview(),
    includeScreenshot: false,
  };
}

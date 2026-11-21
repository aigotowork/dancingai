import type {
  CreateReviewIssueResult,
  EvidenceScope,
  GetRecentTimelineResult,
  GetReviewIssueCapturePlanResult,
} from "@dancingai/inspection-contracts/protocol";
import type { ReviewSubmissionIntent } from "../../control/submission.js";
import type { DevtoolsFailure } from "../model.js";
import type { DevtoolsReviewSeverity, DevtoolsReviewTarget } from "./model.js";
export type ReviewComposerAction =
  | { readonly type: "review.open"; readonly target: DevtoolsReviewTarget }
  | { readonly type: "review.close" }
  | { readonly type: "review.recovery.adopted" }
  | { readonly type: "review.outcome.acknowledged" }
  | { readonly type: "review.target.changed"; readonly target: DevtoolsReviewTarget }
  | { readonly type: "review.annotation.changed"; readonly annotation: string }
  | { readonly type: "review.severity.changed"; readonly severity: DevtoolsReviewSeverity }
  | { readonly type: "review.evidence.loading" }
  | {
      readonly type: "review.evidence.resolved";
      readonly evidence: Readonly<GetRecentTimelineResult>;
    }
  | { readonly type: "review.evidence.failed"; readonly failure: DevtoolsFailure }
  | { readonly type: "review.capture-plan.loading" }
  | {
      readonly type: "review.capture-plan.resolved";
      readonly result: GetReviewIssueCapturePlanResult;
    }
  | { readonly type: "review.capture-plan.failed"; readonly failure: DevtoolsFailure }
  | {
      readonly type: "review.submission.loading";
      readonly clientMutationId: string;
      readonly submission?: ReviewSubmissionIntent;
      readonly scope?: EvidenceScope;
    }
  | {
      readonly type: "review.submission.resolved";
      readonly result: Readonly<CreateReviewIssueResult>;
    }
  | { readonly type: "review.submission.failed"; readonly failure: DevtoolsFailure }
  | { readonly type: "review.screenshot.changed"; readonly include: boolean };

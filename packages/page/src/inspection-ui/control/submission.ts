import {
  type CreateReviewIssueParams,
  type CreateReviewIssueResult,
  isCreateReviewIssueParams,
  isCreateReviewIssueResult,
} from "@dancingai/inspection-contracts/protocol";
import { copyReviewSelection } from "./model.js";

/** Frozen wire intent. This value preserves input; it confers no session or replay authority. */
export interface ReviewSubmissionIntent {
  readonly sessionId: string;
  readonly params: Readonly<CreateReviewIssueParams>;
}
/** Copy after canonical validation; neither submission nor evidence collection occurs here. */
export function freezeReviewSubmission(
  sessionId: string,
  params: CreateReviewIssueParams,
): ReviewSubmissionIntent {
  if (!isCreateReviewIssueParams(params))
    throw new TypeError("Review input exceeds the accepted Protocol bounds");
  return Object.freeze({
    sessionId,
    params: Object.freeze({
      ...params,
      ...(params.referenceImages === undefined ? {} : {referenceImages: Object.freeze(params.referenceImages.map(image => Object.freeze({...image})))}),
      selection: copyReviewSelection(params.selection),
      annotation: Object.freeze({ ...params.annotation }),
    }),
  });
}
/** Validate the exact original intent. A host that has trusted project scope additionally correlates that scope. */
export function isReviewSubmissionResult(
  value: unknown,
  intent: ReviewSubmissionIntent,
): value is CreateReviewIssueResult {
  return isCreateReviewIssueResult(value, intent.params, intent.sessionId);
}
export { copyReviewSelection } from "./model.js";

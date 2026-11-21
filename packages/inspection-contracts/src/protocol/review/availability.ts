import type { EvidenceScope } from "../evidence.js";

export type ReviewUnavailableReason = import("zod").infer<typeof import("../schema/review-issue.js").ReviewUnavailableReasonSchema>;

export interface ReviewUnavailableResult extends EvidenceScope {
  status: "unavailable";
  reason: ReviewUnavailableReason;
}

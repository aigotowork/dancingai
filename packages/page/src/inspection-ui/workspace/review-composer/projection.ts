import type { IssueCapabilityView } from "../model.js";
import type { ReviewComposerHostState } from "./contracts.js";
import type { DevtoolsReviewDraft, DevtoolsReviewReadiness } from "./model.js";
export interface ReviewComposerView {
  readonly selectedComponentId: string | null;
  readonly capabilities: readonly IssueCapabilityView[];
  readonly canSelectRegion?: boolean;
  readonly review: {
    readonly draft: DevtoolsReviewDraft;
    readonly targetLabel: string | null;
    readonly readiness: DevtoolsReviewReadiness;
    readonly canSubmit: boolean;
  };
}
export function projectReviewReadiness(
  state: Pick<ReviewComposerHostState, "selectedSessionId" | "runtimeInfo">,
  capability: (IssueCapabilityView & { readonly blockers?: readonly string[] }) | undefined,
): DevtoolsReviewReadiness {
  const sessionId = state.selectedSessionId;
  if (!capability) return { status: "unavailable", sessionId, blockers: ["review-issues"] };
  if (capability.status === "disconnected")
    return { status: "disconnected", sessionId, blockers: ["connection"] };
  if (capability.status === "requires-session")
    return { status: "requires-session", sessionId: null, blockers: ["session"] };
  if (capability.status === "runtime-pending")
    return {
      status: state.runtimeInfo.status === "error" ? "unavailable" : "runtime-pending",
      sessionId,
      blockers: capability.blockers ?? [],
    };
  if (capability.status !== "available")
    return {
      status: "unavailable",
      sessionId,
      blockers: [...(capability.blockers ?? []), ...capability.missingRuntimeCapabilities],
    };
  return { status: "ready", sessionId, blockers: [] };
}
export function canSubmitReview(
  draft: DevtoolsReviewDraft,
  readiness: DevtoolsReviewReadiness,
): boolean {
  return (
    draft.target !== null &&
    draft.annotation.trim().length > 0 &&
    draft.status !== "submitting" &&
    draft.status !== "submitted" &&
    draft.status !== "not-found" &&
    draft.recovery === null &&
    !draft.submissionUncertain &&
    readiness.status === "ready"
  );
}

import { createInitialReviewDraft, type DevtoolsReviewDraft } from "./model.js";

/** Retain scratch text and original references as facts, without target or mutation authority. */
export function unbindReviewDraft(
  draft: DevtoolsReviewDraft,
  status: "idle" | "disconnected" = "idle",
): DevtoolsReviewDraft {
  const recovery =
    draft.recovery ??
    (draft.annotation.trim() ||
    draft.includeScreenshot ||
    draft.severity !== "bug" ||
    draft.status === "submitting" ||
    draft.result
      ? {
          ...(draft.submission ? { submission: draft.submission } : {}),
          ...(draft.scope ? { scope: draft.scope } : {}),
          ...(draft.result ? { result: draft.result } : {}),
          annotation: draft.annotation,
          severity: draft.severity,
          includeScreenshot: draft.includeScreenshot,
          outcome:
            draft.status === "submitting" || draft.submissionUncertain
              ? ("unknown" as const)
              : ("unsent" as const),
        }
      : null);
  return { ...createInitialReviewDraft(status), recovery };
}

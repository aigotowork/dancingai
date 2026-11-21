/** @aiPurpose Preserve actual screenshot sampling geometry when projecting validated bytes into Core. */
import type { IssueScreenshotCaptureOutcome } from "../../runtime/core/index.js";
import type { ScreenshotCaptureOutcome } from "../../runtime/visual/index.js";

/** Projects Runtime Visual's local boundary outcomes into Core's neutral optional lane. */
export function mapScreenshotOutcome(
  outcome: ScreenshotCaptureOutcome,
): IssueScreenshotCaptureOutcome {
  switch (outcome.status) {
    case "captured":
      return { status: "captured", artifact: { ...outcome.artifact,
        ...(outcome.anchor.sampling === undefined ? {} : { sampling: outcome.anchor.sampling }),
      } };
    case "unavailable":
      return { status: "unavailable", code: outcome.code };
    case "stale":
    case "aborted":
      return { status: "unavailable", code: "stale-capture" };
    case "timeout":
      return { status: "error", code: outcome.code, message: "Screenshot capture timed out" };
    case "error":
      return { status: "error", code: outcome.code, message: outcome.message };
  }
}

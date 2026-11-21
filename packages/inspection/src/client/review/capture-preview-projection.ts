/** @aiPurpose Project bounded display facts and original image bytes without creating synthetic Issues. */
import {
  isReviewPreviewFact,
  type CaptureReviewPreviewParams,
  type CaptureReviewPreviewResult,
  type EvidenceScope,
  type ReviewPreviewFact,
  type ReviewPreviewFacts,
} from "@dancingai/inspection-contracts/protocol";
import type { EvidenceCapture, IssuePreviewResult, RuntimeIssue } from "../../runtime/core/index.js";

/** @aiPurpose Keep frozen producer data separate from presentation budgets. @aiUsage Called only after current Client connection/session validation. */
export function projectCapturePreview(
  result: IssuePreviewResult,
  params: CaptureReviewPreviewParams,
  scope: EvidenceScope,
): CaptureReviewPreviewResult {
  if (result.status === "unavailable") return { ...result, ...scope };
  const p = result.preview;
  return {
    status: "captured",
    preview: {
      id: p.id,
      scope: {
        ...scope,
        ...(p.request.route === undefined ? {} : { route: p.request.route }),
        ...(p.request.url === undefined ? {} : { url: p.request.url }),
      },
      selection: structuredClone(params.selection),
      capturedAt: p.capturedAt,
      expiresAt: p.expiresAt,
      facts: projectPreviewFacts(p.evidence),
      screenshots: p.screenshots.map((image) =>
        image.status === "unavailable"
          ? { ...image }
          : {
              role: image.role,
              status: "captured",
              ...structuredClone(image.artifact),
              capturedAt: image.capturedAt,
              ...(image.sourceComponentId === undefined
                ? {}
                : { sourceComponentId: image.sourceComponentId }),
            },
      ),
    },
  };
}

/** @aiPurpose Preserve the same original fact projection on the durable Issue. @aiUsage Map already-frozen evidence only; never collects. */
export function projectPreviewFacts(
  evidence: Pick<RuntimeIssue["evidence"], "state" | "visual" | "timeline">,
): ReviewPreviewFacts {
  return {
    state: fact(evidence.state),
    visual: fact(evidence.visual),
    timeline: fact(evidence.timeline),
  };
}

function fact(capture: EvidenceCapture<unknown>): ReviewPreviewFact {
  if (capture.status === "captured") {
    const partial = capture.partial === true || capture.truncated === true;
    const limitations = [...(capture.limitations ?? [])];
    if (partial && limitations.length === 0) limitations.push("capture-partial");
    const coverage = { partial, truncated: capture.truncated === true, limitations };
    const value = { status: "captured", capturedAt: capture.capturedAt, value: capture.value, coverage };
    if (isReviewPreviewFact(value)) return structuredClone(value);
    return { status: "unavailable", reason: "preview-fact-too-large", coverage: {
      partial: true, truncated: true,
      limitations: [...limitations.slice(0, 63), "preview-fact-too-large"],
    } };
  }
  return {
    status: "unavailable",
    reason:
      capture.status === "not-requested"
        ? "not-requested"
        : capture.status === "error"
          ? (capture.code ?? "capture-failed")
          : capture.reason.slice(0, 256),
  };
}

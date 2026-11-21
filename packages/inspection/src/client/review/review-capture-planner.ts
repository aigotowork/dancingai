import {
  type GetReviewIssueCapturePlanParams,
  type IssueEvidenceLane,
  type IssueEvidenceLanePlan,
  MAX_REVIEW_ISSUE_CAPTURE_PLAN_HISTORY_LIMIT,
  REVIEW_ISSUE_CAPTURE_PLAN_LOOKBACK_MS,
  REVIEW_ISSUE_CAPTURE_PLAN_POLICY_REVISION,
  type ReviewIssueCapturePlan,
} from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus, IssueEvidenceRequest } from "../../runtime/core/index.js";

export interface ClientReviewCapturePlannerOptions {
  readonly bus: Pick<ComponentDebugBus, "getRuntimeInfo">;
  readonly now?: () => number;
  readonly isScreenshotReady?: () => boolean;
  readonly isBrowserReady?: () => boolean;
}

export interface ClientReviewCapturePlanOptions {
  readonly includeScreenshot?: boolean;
}

export interface ClientReviewCapturePlanner {
  evaluate(
    selection: GetReviewIssueCapturePlanParams["selection"],
    options?: ClientReviewCapturePlanOptions,
  ): ReviewIssueCapturePlan;
  toCoreEvidence(plan: ReviewIssueCapturePlan): IssueEvidenceRequest;
}

const SEMANTICS: Readonly<Record<IssueEvidenceLane, IssueEvidenceLanePlan["semantics"]>> = {
  state: "snapshot",
  visual: "snapshot",
  screenshot: "snapshot",
  operation: "recent-terminal-history",
  browser: "causal-history",
  anomaly: "derived-history",
  diff: "derived-history",
  timeline: "causal-history",
};

/**
 * @aiPurpose Share capture policy and live provider readiness between preview and Issue creation.
 * @aiUsage Supply installation readiness probes; evaluating a plan never collects evidence.
 */
export function createClientReviewCapturePlanner(
  options: ClientReviewCapturePlannerOptions,
): ClientReviewCapturePlanner {
  const now = options.now ?? Date.now;
  return { evaluate, toCoreEvidence };

  function evaluate(
    selection: GetReviewIssueCapturePlanParams["selection"],
    planOptions: ClientReviewCapturePlanOptions = {},
  ): ReviewIssueCapturePlan {
    const capabilities = new Set(options.bus.getRuntimeInfo().capabilities);
    const componentId = selection.target.componentId;
    const screenshotRequested = planOptions.includeScreenshot === true;
    return {
      policyRevision: REVIEW_ISSUE_CAPTURE_PLAN_POLICY_REVISION,
      evaluatedAt: Math.max(selection.selectedAt, boundedNow(now)),
      target: {
        selectionKind: selection.target.type,
        ...(componentId === undefined ? {} : { componentId }),
      },
      lanes: {
        state: componentId ? requested("state", readiness(capabilities.has("hook-state"))) : notRequested("state"),
        visual: selection.target.type === "page" ? notRequested("visual") : requested("visual", readiness(capabilities.has("visual-context"))),
        screenshot: screenshotRequested
          ? requested(
              "screenshot",
              options.isScreenshotReady?.() === true
                ? { readiness: "ready" }
                : { readiness: "unavailable", reason: "provider-not-registered" },
            )
          : notRequested("screenshot"),
        operation: componentId ? requested("operation", readiness(capabilities.has("component-operations"))) : notRequested("operation"),
        browser: requested("browser", readiness(options.isBrowserReady?.() === true)),
        anomaly: requested("anomaly", { readiness: "unavailable", reason: "not-available" }),
        diff: requested("diff", { readiness: "unavailable", reason: "not-available" }),
        timeline: requested("timeline", readiness(capabilities.has("timeline"))),
      },
      history: {
        mode: "causal-default",
        anchor: "capture-start",
        lookbackMs: REVIEW_ISSUE_CAPTURE_PLAN_LOOKBACK_MS,
        scope: componentId === undefined ? "current-page" : "selected-component",
        limit: MAX_REVIEW_ISSUE_CAPTURE_PLAN_HISTORY_LIMIT,
      },
    };
  }

  function toCoreEvidence(plan: ReviewIssueCapturePlan): IssueEvidenceRequest {
    return {
      state: plan.lanes.state.intent === "requested",
      visual: plan.lanes.visual.intent === "requested",
      operations: plan.lanes.operation.intent === "requested",
      browser: plan.lanes.browser.intent === "requested",
      timeline: plan.lanes.timeline.intent === "requested",
      timelineLimit: plan.history.limit,
    };
  }
}

function requested(
  lane: IssueEvidenceLane,
  status: Pick<IssueEvidenceLanePlan, "readiness"> & Partial<Pick<IssueEvidenceLanePlan, "reason">>,
): IssueEvidenceLanePlan {
  return {
    intent: "requested",
    readiness: status.readiness,
    semantics: SEMANTICS[lane],
    ...(status.reason === undefined ? {} : { reason: status.reason }),
  };
}

function notRequested(lane: IssueEvidenceLane): IssueEvidenceLanePlan {
  return { intent: "not-requested", readiness: "unknown", semantics: SEMANTICS[lane] };
}

function readiness(
  available: boolean,
): Pick<IssueEvidenceLanePlan, "readiness"> & Partial<Pick<IssueEvidenceLanePlan, "reason">> {
  return available
    ? { readiness: "ready" }
    : { readiness: "unavailable", reason: "provider-not-registered" };
}

function boundedNow(now: () => number): number {
  const value = now();
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(Math.floor(value), Number.MAX_SAFE_INTEGER);
}

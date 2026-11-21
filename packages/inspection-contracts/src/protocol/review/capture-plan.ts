import {checkReviewSelectionEventPayloadConstraints} from "../component/overlay.js";
import {GetReviewIssueCapturePlanParamsSchema} from "../schema/review-issue.js";
import {
  isReviewSelectionEventPayload,
  type ReviewSelectionEventPayload,
} from "../component/overlay.js";
import { MAX_EVIDENCE_CODE_LENGTH } from "../evidence.js";
import {
  hasOnlyDataProperties,
  hasOnlyKeys,
  isCanonicalBoundedString,
  isNonNegativeSafeInteger,
  isPlainRecord,
  isPositiveSafeInteger,
  isRuntimeComponentId,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { MAX_TIMELINE_QUERY_LIMIT } from "../issue/timeline.js";
import { RPC_ERROR_CODES, RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import { isJsonValue } from "../transport/json.js";

export const REVIEW_ISSUE_CAPTURE_PLAN_POLICY_REVISION = "review-issue-capture/v1" as const;
export const REVIEW_ISSUE_CAPTURE_PLAN_LOOKBACK_MS = 120_000;
export const MAX_REVIEW_ISSUE_CAPTURE_PLAN_HISTORY_LIMIT = MAX_TIMELINE_QUERY_LIMIT;

export type IssueEvidenceLane =
  | "state"
  | "visual"
  | "screenshot"
  | "operation"
  | "browser"
  | "anomaly"
  | "diff"
  | "timeline";
export type IssueEvidenceLaneIntent = import("zod").infer<typeof import("../schema/review-issue.js").IssueEvidenceLaneIntentSchema>;
export type IssueEvidenceLaneReadiness = import("zod").infer<typeof import("../schema/review-issue.js").IssueEvidenceLaneReadinessSchema>;
export type IssueEvidenceLaneSemantics = import("zod").infer<typeof import("../schema/review-issue.js").IssueEvidenceLaneSemanticsSchema>;

export type IssueEvidenceLanePlan = import("zod").infer<typeof import("../schema/review-issue.js").IssueEvidenceLanePlanSchema>;

export type ReviewIssueCapturePlan = import("zod").infer<typeof import("../schema/review-issue.js").ReviewIssueCapturePlanSchema>;

export type GetReviewIssueCapturePlanParams = import("zod").infer<typeof import("../schema/review-issue.js").GetReviewIssueCapturePlanParamsSchema>;

export type GetReviewIssueCapturePlanResult = import("zod").infer<typeof import("../schema/review-issue.js").GetReviewIssueCapturePlanResultSchema>;

export type ReviewCapturePlanMethod = "get_review_issue_capture_plan";

const ISSUE_EVIDENCE_LANES = [
  "state",
  "visual",
  "screenshot",
  "operation",
  "browser",
  "anomaly",
  "diff",
  "timeline",
] as const satisfies readonly IssueEvidenceLane[];

const LANE_SEMANTICS: Readonly<Record<IssueEvidenceLane, IssueEvidenceLaneSemantics>> = {
  state: "snapshot",
  visual: "snapshot",
  screenshot: "snapshot",
  operation: "recent-terminal-history",
  browser: "causal-history",
  anomaly: "derived-history",
  diff: "derived-history",
  timeline: "causal-history",
};

const EVIDENCE_CODE_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

export function checkGetReviewIssueCapturePlanParamsConstraints(
  value: unknown,
): value is GetReviewIssueCapturePlanParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["selection", "includeScreenshot"]) &&
      (!Object.hasOwn(value, "includeScreenshot") ||
        typeof value.includeScreenshot === "boolean") &&
      checkReviewSelectionEventPayloadConstraints(value.selection)
    );
  } catch {
    return false;
  }
}

export function isGetReviewIssueCapturePlanResult(
  value: unknown,
  params: GetReviewIssueCapturePlanParams,
): value is GetReviewIssueCapturePlanResult {
  try {
    if (
      !checkGetReviewIssueCapturePlanParamsConstraints(params) ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value)
    ) {
      return false;
    }
    if (value.status === "unavailable") {
      return (
        hasOnlyKeys(value, ["status", "reason"]) &&
        (value.reason === "runtime-not-ready" || value.reason === "planner-not-installed")
      );
    }
    return (
      value.status === "available" &&
      hasOnlyKeys(value, ["status", "plan"]) &&
      isReviewIssueCapturePlan(value.plan, params.selection) &&
      value.plan.lanes.screenshot.intent ===
        (params.includeScreenshot === true ? "requested" : "not-requested")
    );
  } catch {
    return false;
  }
}

export function validateReviewCapturePlanRequest(
  request: RpcRequest,
):
  | { ok: true; method: ReviewCapturePlanMethod; params: GetReviewIssueCapturePlanParams }
  | { ok: false; error: RpcError } {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (request.method !== RPC_METHODS.getReviewIssueCapturePlan) {
      return {
        ok: false,
        error: {
          code: RPC_ERROR_CODES.methodNotFound,
          message: "Method is not Review capture-plan retrieval",
        },
      };
    }
    if (!isCanonicalBoundedString(request.sessionId, MAX_IDENTIFIER_LENGTH)) {
      return invalidParamsResult("Review capture-plan RPC requires a canonical sessionId");
    }
    const input = Object.hasOwn(request, "params") ? request.params : undefined;
    if (!isGetReviewIssueCapturePlanParams(input)) {
      return invalidParamsResult("Invalid Review capture-plan params");
    }
    return { ok: true, method: request.method, params: input };
  } catch {
    return invalidParamsResult("Invalid Review capture-plan request");
  }
}

function isReviewIssueCapturePlan(
  value: unknown,
  selection: ReviewSelectionEventPayload,
): value is ReviewIssueCapturePlan {
  if (
    !isPlainRecord(value) ||
    !hasOnlyDataProperties(value) ||
    !hasOnlyKeys(value, ["policyRevision", "evaluatedAt", "target", "lanes", "history"]) ||
    value.policyRevision !== REVIEW_ISSUE_CAPTURE_PLAN_POLICY_REVISION ||
    !isNonNegativeSafeInteger(value.evaluatedAt) ||
    value.evaluatedAt < selection.selectedAt ||
    !isCapturePlanTarget(value.target, selection) ||
    !isCapturePlanLanes(value.lanes) ||
    !isPlainRecord(value.history) ||
    !hasOnlyDataProperties(value.history) ||
    !hasOnlyKeys(value.history, ["mode", "anchor", "lookbackMs", "scope", "limit"]) ||
    value.history.mode !== "causal-default" ||
    value.history.anchor !== "capture-start" ||
    value.history.lookbackMs !== REVIEW_ISSUE_CAPTURE_PLAN_LOOKBACK_MS ||
    !isPositiveSafeInteger(value.history.limit) ||
    value.history.limit > MAX_REVIEW_ISSUE_CAPTURE_PLAN_HISTORY_LIMIT
  ) {
    return false;
  }
  const componentId = selection.target.componentId;
  return (
    value.history.scope === (componentId === undefined ? "current-page" : "selected-component")
  );
}

function isCapturePlanTarget(value: unknown, selection: ReviewSelectionEventPayload): boolean {
  if (
    !isPlainRecord(value) ||
    !hasOnlyDataProperties(value) ||
    !hasOnlyKeys(value, ["selectionKind", "componentId"]) ||
    value.selectionKind !== selection.target.type
  ) {
    return false;
  }
  const componentId = selection.target.componentId;
  if (componentId === undefined) return !Object.hasOwn(value, "componentId");
  return isRuntimeComponentId(value.componentId) && value.componentId === componentId;
}

function isCapturePlanLanes(value: unknown): value is ReviewIssueCapturePlan["lanes"] {
  if (
    !isPlainRecord(value) ||
    !hasOnlyDataProperties(value) ||
    !hasOnlyKeys(value, ISSUE_EVIDENCE_LANES)
  ) {
    return false;
  }
  return ISSUE_EVIDENCE_LANES.every((lane) => isCapturePlanLane(value[lane], lane));
}

function isCapturePlanLane(value: unknown, lane: IssueEvidenceLane): boolean {
  if (
    !isPlainRecord(value) ||
    !hasOnlyDataProperties(value) ||
    !hasOnlyKeys(value, ["intent", "readiness", "semantics", "reason"]) ||
    (value.intent !== "requested" && value.intent !== "not-requested") ||
    (value.readiness !== "ready" &&
      value.readiness !== "unavailable" &&
      value.readiness !== "unknown") ||
    value.semantics !== LANE_SEMANTICS[lane]
  ) {
    return false;
  }
  if (value.readiness === "unavailable") return isEvidenceReason(value.reason);
  return !Object.hasOwn(value, "reason");
}

function isEvidenceReason(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_EVIDENCE_CODE_LENGTH &&
    EVIDENCE_CODE_RE.test(value)
  );
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetReviewIssueCapturePlanParams(value: unknown): value is GetReviewIssueCapturePlanParams {
  try {return checkGetReviewIssueCapturePlanParamsConstraints(value) && GetReviewIssueCapturePlanParamsSchema.safeParse(value).success;} catch {return false;}
}

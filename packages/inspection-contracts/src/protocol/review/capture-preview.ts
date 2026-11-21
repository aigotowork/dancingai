import {checkReviewSelectionEventPayloadConstraints} from "../component/overlay.js";
import {checkReviewPreviewFactsConstraints, isReviewPreviewFacts, type ReviewPreviewFacts} from "../issue/preview-facts.js";
import {CaptureReviewPreviewParamsSchema} from "../schema/review-issue.js";
/** @aiPurpose Define bounded selection-time evidence without Issue creation or caller-supplied scope. */
import type { ScreenshotRole, ScreenshotSampling } from "../../values/index.js";
import {
  isReviewSelectionEventPayload,
  type ReviewSelectionEventPayload,
} from "../component/overlay.js";
import { isIssueEvidenceScope, type EvidenceScope, type IssueEvidenceScope } from "../evidence.js";
import {
  hasOnlyDataProperties,
  hasOnlyKeys,
  isCanonicalBoundedString,
  isNonNegativeSafeInteger,
  isPlainRecord,
  isRuntimeComponentId,
  MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { isGetIssueScreenshotResult } from "../issue/screenshot.js";
import { sameEvidenceTarget } from "../issue/correlation.js";
import { RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import { isJsonValue } from "../transport/json.js";

export const REVIEW_PREVIEW_TTL_MS = 300_000;
export { MAX_REVIEW_PREVIEW_FACT_LENGTH } from "../issue/preview-facts.js";
export type { ReviewPreviewFact } from "../issue/preview-facts.js";

/** @aiPurpose Request original evidence for one selection. @aiUsage Explicit refresh calls again; preview never creates an Issue. */
export type CaptureReviewPreviewParams = import("zod").infer<typeof import("../schema/review-issue.js").CaptureReviewPreviewParamsSchema>;

export type ReviewPreviewScreenshot = import("zod").infer<typeof import("../schema/review-issue.js").ReviewPreviewScreenshotSchema>;

/** @aiPurpose Return frozen facts and original image bytes. @aiUsage Save id via create_review_issue.previewId with the original selection and screenshot option. */
export type ReviewCapturePreview = import("zod").infer<typeof import("../schema/review-issue.js").ReviewCapturePreviewSchema>;

export type CaptureReviewPreviewResult = import("zod").infer<typeof import("../schema/review-issue.js").CaptureReviewPreviewResultSchema>;

/** @aiPurpose Reject authority injection and malformed selections. @aiUsage Validate before dispatch. */
export function checkCaptureReviewPreviewParamsConstraints(value: unknown): value is CaptureReviewPreviewParams {
  try {
    if (!record(value) || !hasOnlyKeys(value, ["selection", "includeScreenshot", "screenshotRoles"]) ||
      !checkReviewSelectionEventPayloadConstraints(value.selection) ||
      (Object.hasOwn(value, "includeScreenshot") && typeof value.includeScreenshot !== "boolean")) return false;
    if (!Object.hasOwn(value, "screenshotRoles")) return true;
    const roles = value.screenshotRoles;
    const allowed = value.selection.target.type === "page" ? ["page"] : value.selection.target.type === "component" ? ["component", "parent", "page"] : ["component", "page"];
    return value.includeScreenshot === true && Array.isArray(roles) && roles.length > 0 && roles.length <= 3 &&
      new Set(roles).size === roles.length && roles.every(role => allowed.includes(role));
  } catch {
    return false;
  }
}

/** @aiPurpose Correlate bounded preview facts/images with the original selection and trusted scope. @aiUsage Validate every result before displaying it. */
export function isCaptureReviewPreviewResult(
  value: unknown,
  params: CaptureReviewPreviewParams,
  scope: EvidenceScope,
): value is CaptureReviewPreviewResult {
  try {
    if (!checkCaptureReviewPreviewParamsConstraints(params) || !isIssueEvidenceScope(scope) || !record(value))
      return false;
    if (value.status === "unavailable")
      return (
        hasOnlyKeys(value, ["status", "reason", "projectId", "sessionId"]) &&
        value.projectId === scope.projectId &&
        value.sessionId === scope.sessionId &&
        [
          "runtime-not-ready",
          "target-unavailable",
          "capture-invalidated",
          "capacity-exhausted",
          "capture-failed",
        ].includes(value.reason as string)
      );
    if (
      value.status !== "captured" ||
      !hasOnlyKeys(value, ["status", "preview"]) ||
      !record(value.preview)
    )
      return false;
    const p = value.preview;
    if (
      !hasOnlyKeys(p, [
        "id",
        "scope",
        "selection",
        "capturedAt",
        "expiresAt",
        "facts",
        "screenshots",
      ]) ||
      !isCanonicalBoundedString(p.id, MAX_IDENTIFIER_LENGTH) ||
      !isIssueEvidenceScope(p.scope) ||
      p.scope.projectId !== scope.projectId ||
      p.scope.sessionId !== scope.sessionId ||
      !checkReviewSelectionEventPayloadConstraints(p.selection) ||
      !sameSelection(p.selection, params.selection) ||
      !isNonNegativeSafeInteger(p.capturedAt) ||
      p.capturedAt < params.selection.selectedAt ||
      !isNonNegativeSafeInteger(p.expiresAt) ||
      p.expiresAt !== p.capturedAt + REVIEW_PREVIEW_TTL_MS ||
      !checkReviewPreviewFactsConstraints(p.facts) ||
      !Array.isArray(p.screenshots) ||
      p.screenshots.length > 3
    )
      return false;
    if (params.includeScreenshot !== true) return p.screenshots.length === 0;
    const roles = (
      params.selection.target.type === "component"
        ? ["component", "parent", "page"]
        : params.selection.target.type === "page"
          ? ["page"]
          : ["component", "page"]).filter(role => !params.screenshotRoles || params.screenshotRoles.includes(role as ScreenshotRole));
    return (
      p.screenshots.length === roles.length &&
      p.screenshots.every((s, i) => screenshot(s, roles[i]!, p, scope))
    );
  } catch {
    return false;
  }
}

/** @aiPurpose Guard the finite preview RPC family. @aiUsage Relay/dispatcher input validation. */
export function validateCaptureReviewPreviewRequest(
  request: RpcRequest,
):
  | { ok: true; method: "capture_review_preview"; params: CaptureReviewPreviewParams }
  | { ok: false; error: RpcError } {
  if (
    !isRpcRequest(request) ||
    !isCanonicalBoundedString(request.sessionId, MAX_IDENTIFIER_LENGTH) ||
    request.method !== RPC_METHODS.captureReviewPreview ||
    !isCaptureReviewPreviewParams(request.params)
  )
    return invalidParamsResult("Invalid capture preview request");
  return { ok: true, method: request.method, params: request.params };
}

function record(value: unknown): value is Record<string, unknown> {
  return isPlainRecord(value) && hasOnlyDataProperties(value) && isJsonValue(value);
}
function sameSelection(a: ReviewSelectionEventPayload, b: ReviewSelectionEventPayload): boolean {
  return (
    a.selectedAt === b.selectedAt &&
    sameEvidenceTarget(a.target, b.target) &&
    a.selectionId === b.selectionId
  );
}
function screenshot(
  value: unknown,
  role: string,
  preview: Record<string, unknown>,
  scope: EvidenceScope,
): boolean {
  if (!record(value) || value.role !== role) return false;
  if (value.status === "unavailable")
    return (
      hasOnlyKeys(value, ["role", "status", "reason"]) &&
      isCanonicalBoundedString(value.reason, 256)
    );
  if (
    value.status !== "captured" ||
    !hasOnlyKeys(value, [
      "role",
      "status",
      "mimeType",
      "width",
      "height",
      "base64",
      "capturedAt",
      "sampling",
      "sourceComponentId",
    ]) ||
    !isNonNegativeSafeInteger(value.capturedAt) ||
    value.capturedAt < (preview.capturedAt as number) ||
    value.capturedAt >= (preview.expiresAt as number)
  )
    return false;
  const selection = preview.selection as ReviewSelectionEventPayload;
  if (role === "page" && Object.hasOwn(value, "sourceComponentId")) return false;
  if (
    Object.hasOwn(value, "sourceComponentId") &&
    (!isRuntimeComponentId(value.sourceComponentId) ||
      (role === "component" && value.sourceComponentId !== selection.target.componentId))
  )
    return false;
  const { role: _role, sourceComponentId: _source, ...image } = value;
  return isGetIssueScreenshotResult(
    { ...image, status: "found", ...scope, issueId: "preview", referenceId: "preview" },
    { issueId: "preview", referenceId: "preview" },
    scope.sessionId,
  );
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isCaptureReviewPreviewParams(value: unknown): value is CaptureReviewPreviewParams {
  try {return checkCaptureReviewPreviewParamsConstraints(value) && CaptureReviewPreviewParamsSchema.safeParse(value).success;} catch {return false;}
}

import {GetIssueScreenshotParamsSchema} from "../schema/review-issue.js";
/** @aiPurpose Read original screenshot bytes with exact component sampling metadata under Issue authority. */
import { isScreenshotSampling, type ScreenshotSampling } from "../../values/index.js";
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
import { RPC_ERROR_CODES, RPC_METHODS } from "../transport/catalog.js";
import { isRpcRequest, type RpcRequest } from "../transport/envelope.js";
import { invalidParamsResult, type RpcError } from "../transport/errors.js";
import { isJsonValue } from "../transport/json.js";

export const MAX_ISSUE_SCREENSHOT_DIMENSION = 4_096;
export const MAX_ISSUE_SCREENSHOT_PIXELS = 4_194_304;
export const MAX_ISSUE_SCREENSHOT_BASE64_LENGTH = 262_144;

const SCREENSHOT_BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

export type GetIssueScreenshotParams = import("zod").infer<typeof import("../schema/review-issue.js").GetIssueScreenshotParamsSchema>;

export type GetIssueScreenshotResult = import("zod").infer<typeof import("../schema/review-issue.js").GetIssueScreenshotResultSchema>;

export type IssueScreenshotMethod = "get_issue_screenshot";

export function checkGetIssueScreenshotParamsConstraints(value: unknown): value is GetIssueScreenshotParams {
  try {
    return (
      isPlainRecord(value) &&
      isJsonValue(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["issueId", "referenceId"]) &&
      isCanonicalBoundedString(value.issueId, MAX_IDENTIFIER_LENGTH) &&
      isCanonicalBoundedString(value.referenceId, MAX_IDENTIFIER_LENGTH)
    );
  } catch {
    return false;
  }
}

export function isGetIssueScreenshotResult(
  value: unknown,
  params: GetIssueScreenshotParams,
  sessionId: string,
): value is GetIssueScreenshotResult {
  try {
    if (
      !checkGetIssueScreenshotParamsConstraints(params) ||
      !isCanonicalBoundedString(sessionId, MAX_IDENTIFIER_LENGTH) ||
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value) ||
      value.issueId !== params.issueId ||
      value.referenceId !== params.referenceId ||
      !isCanonicalBoundedString(value.projectId, MAX_IDENTIFIER_LENGTH) ||
      value.sessionId !== sessionId
    ) {
      return false;
    }
    if (value.status === "found") {
      return (
        hasOnlyKeys(value, [
          "status",
          "issueId",
          "referenceId",
          "projectId",
          "sessionId",
          "mimeType",
          "width",
          "height",
          "base64",
          "capturedAt",
          "sampling", "role", "sourceComponentId",
        ]) &&
        (!Object.hasOwn(value, "role") || ["component", "parent", "page"].includes(value.role as string)) &&
        (!Object.hasOwn(value, "sourceComponentId") || ((value.role === "component" || value.role === "parent") && isRuntimeComponentId(value.sourceComponentId))) &&
        (!Object.hasOwn(value, "sampling") || isScreenshotSampling(value.sampling)) &&
        (value.mimeType === "image/png" || value.mimeType === "image/webp") &&
        isBoundedScreenshotDimension(value.width) &&
        isBoundedScreenshotDimension(value.height) &&
        value.width * value.height <= MAX_ISSUE_SCREENSHOT_PIXELS &&
        isCanonicalScreenshotBase64(value.base64) &&
        isNonNegativeSafeInteger(value.capturedAt)
      );
    }
    if (value.status === "not-found") {
      return hasOnlyKeys(value, ["status", "issueId", "referenceId", "projectId", "sessionId"]);
    }
    return (
      value.status === "unavailable" &&
      hasOnlyKeys(value, [
        "status",
        "reason",
        "issueId",
        "referenceId",
        "projectId",
        "sessionId",
      ]) &&
      (value.reason === "artifact-unavailable" || value.reason === "session-unavailable")
    );
  } catch {
    return false;
  }
}

export function validateIssueScreenshotRequest(
  request: RpcRequest,
):
  | { ok: true; method: IssueScreenshotMethod; params: GetIssueScreenshotParams }
  | { ok: false; error: RpcError } {
  try {
    if (!isRpcRequest(request)) return invalidParamsResult("Request is not valid");
    if (request.method !== RPC_METHODS.getIssueScreenshot) {
      return {
        ok: false,
        error: {
          code: RPC_ERROR_CODES.methodNotFound,
          message: "Method is not Issue Screenshot retrieval",
        },
      };
    }
    if (!isCanonicalBoundedString(request.sessionId, MAX_IDENTIFIER_LENGTH)) {
      return invalidParamsResult("Issue Screenshot RPC requires a canonical sessionId");
    }
    const input = Object.hasOwn(request, "params") ? request.params : undefined;
    if (!isGetIssueScreenshotParams(input)) {
      return invalidParamsResult("Invalid Issue Screenshot params");
    }
    return { ok: true, method: request.method, params: input };
  } catch {
    return invalidParamsResult("Invalid Issue Screenshot request");
  }
}

function isBoundedScreenshotDimension(value: unknown): value is number {
  return isPositiveSafeInteger(value) && value <= MAX_ISSUE_SCREENSHOT_DIMENSION;
}

function isCanonicalScreenshotBase64(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= MAX_ISSUE_SCREENSHOT_BASE64_LENGTH &&
    value.length % 4 === 0 &&
    SCREENSHOT_BASE64_RE.test(value)
  );
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetIssueScreenshotParams(value: unknown): value is GetIssueScreenshotParams {
  try {return checkGetIssueScreenshotParamsConstraints(value) && GetIssueScreenshotParamsSchema.safeParse(value).success;} catch {return false;}
}

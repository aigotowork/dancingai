import {GetIssueReferenceImageParamsSchema} from "../schema/review-issue.js";
/** @aiPurpose Exact on-demand retrieval of original user reference images, separate from screenshot evidence. */
import { isReferenceImage, type ReferenceImageDraft } from "../../values/index.js";
import { hasOnlyDataProperties, hasOnlyKeys, isCanonicalBoundedString, isPlainRecord, isPositiveSafeInteger } from "../internal/validation.js";

export { REFERENCE_IMAGE_LIMITS, isReferenceImage, isReferenceImages, isReferenceImageDrafts, referenceImageMetadata, type ReferenceImage, type ReferenceImageDraft } from "../../values/index.js";
/** @aiPurpose Bind one original image read to an exact Issue revision. @aiUsage Host supplies admitted project and session separately. */
export type GetIssueReferenceImageParams = import("zod").infer<typeof import("../schema/review-issue.js").GetIssueReferenceImageParamsSchema>;
type Identity = GetIssueReferenceImageParams & { projectId: string; sessionId: string };
export type GetIssueReferenceImageResult = import("zod").infer<typeof import("../schema/review-issue.js").GetIssueReferenceImageResultSchema>;

/** @aiPurpose Reject incomplete or ambiguous image selectors. @aiUsage Used by Runtime and original storage readers. */
export function checkGetIssueReferenceImageParamsConstraints(value: unknown): value is GetIssueReferenceImageParams {
  return isPlainRecord(value) && hasOnlyDataProperties(value) && hasOnlyKeys(value, ["issueId", "referenceId", "expectedRevision"]) && isCanonicalBoundedString(value.issueId, 256) && isCanonicalBoundedString(value.referenceId, 128) && isPositiveSafeInteger(value.expectedRevision);
}
/** @aiPurpose Correlate byte replies to the requested original image. @aiUsage A found reply still needs the caller's exact project and metadata comparison. */
export function isGetIssueReferenceImageResult(value: unknown, params: GetIssueReferenceImageParams, sessionId: string): value is GetIssueReferenceImageResult {
  if (!checkGetIssueReferenceImageParamsConstraints(params) || !isPlainRecord(value) || !hasOnlyDataProperties(value) || value.issueId !== params.issueId || value.referenceId !== params.referenceId || value.expectedRevision !== params.expectedRevision || value.sessionId !== sessionId || !isCanonicalBoundedString(value.projectId, 256)) return false;
  const keys = ["status", "issueId", "referenceId", "expectedRevision", "projectId", "sessionId"];
  if (value.status === "found") return hasOnlyKeys(value, [...keys, "image"]) && isReferenceImage(value.image, true) && value.image.id === params.referenceId;
  if (value.status === "not-found") return hasOnlyKeys(value, keys);
  if (value.status === "conflict") return hasOnlyKeys(value, [...keys, "actualRevision"]) && isPositiveSafeInteger(value.actualRevision) && value.actualRevision !== params.expectedRevision;
  return value.status === "unavailable" && hasOnlyKeys(value, [...keys, "reason"]) && ["artifact-unavailable", "session-unavailable"].includes(value.reason as string);
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isGetIssueReferenceImageParams(value: unknown): value is GetIssueReferenceImageParams {
  try {return checkGetIssueReferenceImageParamsConstraints(value) && GetIssueReferenceImageParamsSchema.safeParse(value).success;} catch {return false;}
}

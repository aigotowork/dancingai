/** Original user attachments participate in the same atomic Issue commit. */
import {isDeepStrictEqual} from "node:util";
import {isGetIssueReferenceImageResult, isReferenceImageDrafts, referenceImageMetadata, type IssueRecord} from "@dancingai/inspection-contracts/protocol";
import type {StoredReferenceImage} from "./types.js";

export function validateStoredReferenceImage(value: StoredReferenceImage, issue: IssueRecord): StoredReferenceImage {
  const params = {issueId: issue.id, referenceId: value?.referenceId, expectedRevision: value?.expectedRevision};
  if (!isGetIssueReferenceImageResult(value, params, issue.scope.sessionId) || value.status !== "found" || value.projectId !== issue.scope.projectId || value.expectedRevision > issue.revision ||
      !isDeepStrictEqual(referenceImageMetadata(value.image), issue.referenceImages?.find(image => image.id === value.referenceId)))
    throw new TypeError("User reference image does not belong to the original Issue");
  return structuredClone(value);
}
export function validateStoredReferenceImages(values: readonly StoredReferenceImage[], issue: IssueRecord): StoredReferenceImage[] {
  const images = values.map(value => validateStoredReferenceImage(value, issue));
  if (!isReferenceImageDrafts(images.map(value => value.image)) || images.length !== (issue.referenceImages?.length ?? 0))
    throw new TypeError("Original reference images must be committed completely with their Issue");
  return images;
}

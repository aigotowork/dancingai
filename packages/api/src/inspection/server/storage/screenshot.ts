import {isDeepStrictEqual} from 'node:util';
/** @aiPurpose Validate original image bytes against the retained Issue in the existing storage authority. */
import type { IssueRecord } from "@dancingai/inspection-contracts/protocol";
import { screenshotBytes } from "../application/screenshot-bytes.js";
import type { StoredScreenshot } from "./types.js";

export function validateStoredScreenshot(
  image: StoredScreenshot,
  issue: IssueRecord,
): StoredScreenshot {
  screenshotBytes(image);
  const capture = issue.evidence.screenshot;
  if (
    image.issueId !== issue.id ||
    image.projectId !== issue.scope.projectId ||
    image.sessionId !== issue.scope.sessionId ||
    capture.status !== "captured" ||
    !capture.references.some(
      (ref) =>
        ref.id === image.referenceId &&
        ref.kind === "screenshot" &&
        ref.capturedAt === image.capturedAt &&
        ref.role === image.role && ref.sourceComponentId === image.sourceComponentId &&
        isDeepStrictEqual(ref.sampling, image.sampling),
    )
  )
    throw new TypeError("Screenshot does not belong to the original Issue");
  return structuredClone(image);
}

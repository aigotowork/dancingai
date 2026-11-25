import {
  isJsonValue,
  isResolveIssueResult,
  isTimelineEvent,
  type ResolveIssueParams,
  type IssueRecord,
} from "@dancingai/inspection-contracts/protocol";
import { decodeRetainedAnnotation } from "./annotation.js";
import { StorageError } from "./errors.js";
import type { CanonicalStorageState, MemoryStorageCore } from "./memory-storage.js";
import { validateStoredReferenceImages } from "./reference-images.js";
import { validateStoredScreenshot } from "./screenshot.js";
import { normalizeStorageScope, type StorageScope, type StoredReferenceImage, type StoredScreenshot } from "./types.js";

export const INSPECTION_STORAGE_FILE = "dancingai-storage.json";
export const FILE_STORAGE_VERSION = 2;

export function parseInspectionJson(raw: string, rejectUnknown = false): { version: number; state: Record<string, unknown> } {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (cause) {
    throw new StorageError("STORAGE_CORRUPT", "Persistent storage is not valid JSON", { cause });
  }
  if (!isPlainRecord(value) || typeof value.version !== "number" || !isPlainRecord(value.state) ||
      (rejectUnknown && Object.keys(value).some(key => key !== "version" && key !== "state")))
    throw new StorageError("STORAGE_CORRUPT", "Persistent storage has an unsupported shape");
  return { version: value.version, state: value.state };
}

/** Both envelope versions may contain native records. Only a legacy Issue is converted. */
export function readRetainedFile(
  input: ReturnType<typeof parseInspectionJson>,
  limits: MemoryStorageCore["limits"],
  rejectUnknown = false,
): { state: CanonicalStorageState; legacyIssues: number } {
  const { version, state } = input;
  if ((version !== 1 && version !== FILE_STORAGE_VERSION) ||
      (rejectUnknown && Object.keys(state).some(key => !["issues", "timeline", "resolutionMutations", "screenshots", "referenceImages"].includes(key))))
    throw new StorageError("STORAGE_CORRUPT", "Unsupported Inspection file snapshot");
  const { issues, timeline } = state;
  const resolutionMutations = state.resolutionMutations ?? [];
  const screenshots = state.screenshots ?? [];
  const referenceImages = state.referenceImages ?? [];
  if (!Array.isArray(issues) || issues.length > limits.maxIssues ||
      !Array.isArray(timeline) || timeline.length > limits.maxTimelineRecords ||
      !Array.isArray(resolutionMutations) || resolutionMutations.length > limits.maxIssues * 4 ||
      !Array.isArray(screenshots) || screenshots.length > limits.maxIssues * 3 ||
      !Array.isArray(referenceImages) || referenceImages.length > limits.maxIssues * 4)
    throw new StorageError("STORAGE_CORRUPT", "Invalid Inspection file collections or retention bounds");

  try {
    const issueIndex = new Map<string, IssueRecord>();
    let legacyIssues = 0;
    const annotations = issues.map(value => {
      const { annotation, issue, legacy } = decodeRetainedAnnotation(value);
      const key = scopedKey(issue.scope, issue.id);
      if (issueIndex.has(key) || recordBytes(issue) > limits.maxRecordBytes)
        throw new TypeError("Duplicate or oversized Issue");
      issueIndex.set(key, issue);
      if (legacy) legacyIssues++;
      return annotation;
    });
    const events = new Set<string>();
    for (const value of timeline) {
      if (!isTimelineEvent(value) || recordBytes(value) > limits.maxRecordBytes)
        throw new TypeError("Invalid timeline record");
      addUnique(events, scopedKey(value, value.id));
    }
    const receipts = new Set<string>();
    for (const value of resolutionMutations) {
      if (!isStoredResolutionMutation(value, limits.maxRecordBytes))
        throw new TypeError("Invalid resolution receipt");
      addUnique(receipts, scopedKey(value, value.issueId, value.clientMutationId));
    }
    const seenScreenshots = new Set<string>();
    for (const image of screenshots as StoredScreenshot[]) {
      const issue = issueIndex.get(scopedKey(image, image.issueId));
      if (!issue) throw new TypeError("Orphan screenshot");
      validateStoredScreenshot(image, issue);
      addUnique(seenScreenshots, scopedKey(image, image.issueId, image.referenceId));
    }
    const userImages = new Map<string, StoredReferenceImage[]>();
    for (const image of referenceImages as StoredReferenceImage[]) {
      const key = scopedKey(image, image.issueId);
      if (!issueIndex.has(key)) throw new TypeError("Orphan reference image");
      const group = userImages.get(key) ?? [];
      group.push(image);
      userImages.set(key, group);
    }
    for (const [key, issue] of issueIndex) validateStoredReferenceImages(userImages.get(key) ?? [], issue);
    return { state: { issues: annotations, timeline, resolutionMutations, screenshots, referenceImages }, legacyIssues };
  } catch (cause) {
    throw new StorageError("STORAGE_CORRUPT", "Invalid or conflicting Inspection file records", { cause });
  }
}

function scopedKey(scope: StorageScope, ...ids: string[]): string {
  const { projectId, sessionId } = normalizeStorageScope(scope);
  return JSON.stringify([projectId, sessionId, ...ids]);
}

function addUnique(keys: Set<string>, key: string): void {
  if (keys.has(key)) throw new TypeError("Duplicate scoped record");
  keys.add(key);
}

function recordBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), "utf8");
}

export function isStoredResolutionMutation(value: unknown, maxRecordBytes: number): boolean {
  if (!isPlainRecord(value) || !isJsonValue(value)) return false;
  const candidate = value as Record<string, unknown>;
  const projectId = candidate.projectId;
  const sessionId = candidate.sessionId;
  const issueId = candidate.issueId;
  const clientMutationId = candidate.clientMutationId;
  const expectedRevision = candidate.expectedRevision;
  const action = candidate.action;
  const result = candidate.result;
  if (
    !isNonEmptyString(projectId) ||
    !isNonEmptyString(sessionId) ||
    !isNonEmptyString(issueId) ||
    !isNonEmptyString(clientMutationId) ||
    typeof expectedRevision !== "number" ||
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 1 ||
    (action !== "resolve" && action !== "reopen") ||
    !Object.hasOwn(value, "result")
  ) {
    return false;
  }
  const params: ResolveIssueParams = {
    issueId,
    clientMutationId,
    expectedRevision,
    action,
  };
  return (
    isResolveIssueResult(result, params, sessionId) &&
    (result.status === "updated" || result.status === "unchanged"
      ? result.issue.scope.projectId === projectId
      : result.projectId === projectId) &&
    recordBytes(value) <= maxRecordBytes
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

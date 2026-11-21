import {readRetainedIssue} from './annotation.js';
import {
  isIssueRecord,
  isJsonValue,
  isResolveIssueResult,
  isTimelineEvent,
  type ResolveIssueParams,
} from "@dancingai/inspection-contracts/protocol";
import {validateStoredReferenceImages} from "./reference-images.js";
import type {StoredReferenceImage} from "./types.js";
import { validateStoredScreenshot } from "./screenshot.js";
import type { IssueRecord } from "@dancingai/inspection-contracts/protocol";
import { clonePersistedState } from "./clone.js";
import { StorageError } from "./errors.js";
import type { StorageState } from "./memory-storage.js";

const STORAGE_VERSION = 1;
export function parseLegacyStorage(
  raw: string,
  limits: { maxIssues: number; maxTimelineRecords: number; maxRecordBytes: number },
): StorageState {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    throw new StorageError("STORAGE_CORRUPT", "Persistent storage is not valid JSON", {
      cause: error,
    });
  }
  if (!isPlainRecord(value) || ![STORAGE_VERSION, 2].includes(value.version as number) || !isPlainRecord(value.state)) {
    throw new StorageError("STORAGE_CORRUPT", "Persistent storage has an unsupported shape");
  }
  const state = value.state as {
    issues?: unknown;
    timeline?: unknown;
    resolutionMutations?: unknown;
    screenshots?: unknown;
    referenceImages?: unknown;
  };
  if (!Array.isArray(state.issues) || !Array.isArray(state.timeline)) {
    throw new StorageError("STORAGE_CORRUPT", "Persistent storage is missing record collections");
  }
  const resolutionMutations = state.resolutionMutations ?? [];
  if (!Array.isArray(resolutionMutations)) {
    throw new StorageError("STORAGE_CORRUPT", "Persistent storage has invalid mutation records");
  }
  if (
    state.issues.length > limits.maxIssues ||
    state.timeline.length > limits.maxTimelineRecords ||
    resolutionMutations.length > limits.maxIssues * 4
  ) {
    throw new StorageError(
      "STORAGE_CORRUPT",
      "Persistent storage exceeds configured retention bounds",
    );
  }
  try { state.issues = state.issues.map(readRetainedIssue); } catch (cause) { throw new StorageError("STORAGE_CORRUPT", "Invalid retained Annotation", {cause}); }
  for (const issue of state.issues as unknown[]) {
    if (!isStoredIssue(issue, limits.maxRecordBytes)) {
      throw new StorageError("STORAGE_CORRUPT", "Persistent storage contains an invalid Issue");
    }
  }
  for (const record of state.timeline) {
    if (!isStoredTimeline(record, limits.maxRecordBytes)) {
      throw new StorageError(
        "STORAGE_CORRUPT",
        "Persistent storage contains an invalid timeline record",
      );
    }
  }
  for (const mutation of resolutionMutations) {
    if (!isStoredResolutionMutation(mutation, limits.maxRecordBytes)) {
      throw new StorageError(
        "STORAGE_CORRUPT",
        "Persistent storage contains an invalid resolution mutation",
      );
    }
  }
  const screenshots = state.screenshots ?? [];
  if (!Array.isArray(screenshots) || screenshots.length > limits.maxIssues * 3) throw new StorageError("STORAGE_CORRUPT", "Invalid screenshot retention bounds");
  try {
    const seen = new Set<string>();
    for (const image of screenshots) {
      const issue = (state.issues as IssueRecord[]).find(issue => issue.id === image?.issueId && issue.scope.projectId === image?.projectId && issue.scope.sessionId === image?.sessionId);
      if (!issue) throw new TypeError("Orphan screenshot");
      validateStoredScreenshot(image, issue);
      const key = JSON.stringify([image.projectId, image.sessionId, image.issueId, image.referenceId]);
      if (seen.has(key)) throw new TypeError("Duplicate screenshot");
      seen.add(key);
    }
  } catch (cause) {throw new StorageError("STORAGE_CORRUPT", "Persistent screenshot is invalid", {cause});}
  const referenceImages = state.referenceImages ?? [];
  if (!Array.isArray(referenceImages) || referenceImages.length > limits.maxIssues * 4) throw new StorageError("STORAGE_CORRUPT", "Invalid user image retention bounds");
  try {
    for (const value of referenceImages) {
      if (!(state.issues as IssueRecord[]).some(issue => issue.id === value?.issueId && issue.scope.projectId === value?.projectId && issue.scope.sessionId === value?.sessionId)) throw new TypeError("Orphan reference image");
    }
    for (const issue of state.issues as IssueRecord[]) validateStoredReferenceImages((referenceImages as StoredReferenceImage[]).filter(value => value.issueId === issue.id && value.projectId === issue.scope.projectId && value.sessionId === issue.scope.sessionId), issue);
  } catch (cause) { throw new StorageError("STORAGE_CORRUPT", "Persistent user reference image is invalid", {cause}); }
  return clonePersistedState({
    referenceImages,
    screenshots,
    issues: state.issues,
    timeline: state.timeline,
    resolutionMutations,
  } as StorageState);
}

function isStoredIssue(value: unknown, maxRecordBytes: number): boolean {
  if (!isPlainRecord(value) || !isJsonValue(value) || !isIssueRecord(value)) return false;
  const candidate = value as {
    id?: unknown;
    revision?: unknown;
    scope?: unknown;
    type?: unknown;
    target?: unknown;
    evidence?: unknown;
    resolution?: unknown;
    createdAt?: unknown;
  };
  return (
    isNonEmptyString(candidate.id) &&
    Number.isSafeInteger(candidate.revision) &&
    typeof candidate.revision === "number" &&
    candidate.revision >= 0 &&
    isScope(candidate.scope) &&
    typeof candidate.type === "string" &&
    isPlainRecord(candidate.target) &&
    isPlainRecord(candidate.evidence) &&
    isPlainRecord(candidate.resolution) &&
    typeof candidate.createdAt === "number" &&
    Number.isFinite(candidate.createdAt) &&
    candidate.createdAt >= 0 &&
    Buffer.byteLength(JSON.stringify(value), "utf8") <= maxRecordBytes
  );
}

function isStoredTimeline(value: unknown, maxRecordBytes: number): boolean {
  if (!isPlainRecord(value) || !isJsonValue(value) || !isTimelineEvent(value)) return false;
  const candidate = value as {
    id?: unknown;
    projectId?: unknown;
    sessionId?: unknown;
    type?: unknown;
    occurredAt?: unknown;
    summary?: unknown;
    evidence?: unknown;
  };
  return (
    isNonEmptyString(candidate.id) &&
    isNonEmptyString(candidate.projectId) &&
    isNonEmptyString(candidate.sessionId) &&
    typeof candidate.type === "string" &&
    typeof candidate.occurredAt === "number" &&
    Number.isFinite(candidate.occurredAt) &&
    candidate.occurredAt >= 0 &&
    isNonEmptyString(candidate.summary) &&
    Array.isArray(candidate.evidence) &&
    Buffer.byteLength(JSON.stringify(value), "utf8") <= maxRecordBytes
  );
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
    Buffer.byteLength(JSON.stringify(value), "utf8") <= maxRecordBytes
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isScope(value: unknown): boolean {
  return (
    isPlainRecord(value) && isNonEmptyString(value.projectId) && isNonEmptyString(value.sessionId)
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

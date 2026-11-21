import type {
  CreateReviewIssueResult,
  GetIssuesParams,
  GetIssuesResult,
  GetIssueTraceParams,
  GetIssueReferenceImageParams,
  GetIssueReferenceImageResult,
  GetIssueScreenshotParams,
  GetIssueScreenshotResult,
  GetIssueTraceResult,
  GetRecentTimelineParams,
  GetRecentTimelineResult,
  IssueRecord,
  ResolveIssueParams,
  ResolveIssueResult,
  TimelineEvent,
} from "@dancingai/inspection-contracts/protocol";

export const DEFAULT_STORAGE_MAX_ISSUES = 1_000;
export const DEFAULT_STORAGE_MAX_TIMELINE_RECORDS = 5_000;
export const DEFAULT_STORAGE_MAX_RECORD_BYTES = 256 * 1024;
export const DEFAULT_STORAGE_PAGE_LIMIT = 100;
export const MAX_STORAGE_PAGE_LIMIT = 500;
export const MAX_STORAGE_ID_LENGTH = 256;
export const MAX_STORAGE_PROJECT_LENGTH = 128;
export const MAX_STORAGE_SESSION_LENGTH = 256;

export type StorageMode = "volatile" | "persistent";

export interface StorageScope {
  projectId: string;
  sessionId: string;
}

export interface StorageScopeSummary extends StorageScope {
  issueCount: number;
  oldestIssueAt: number;
  newestIssueAt: number;
}

export interface StorageScopeListOptions extends StorageListOptions {
  cursor?: string;
  excludeSessionIds?: readonly string[];
}

export interface StorageScopePage {
  scopes: StorageScopeSummary[];
  truncated: boolean;
  nextCursor?: string;
}

/** Compatibility snapshot derived from the retained common Annotation authority. */
export type StoredIssue = IssueRecord;

/** A timeline record copied into Server storage and tagged with its project scope. */
export type StoredTimelineRecord = TimelineEvent;

/** Server-private idempotency record for a persisted resolution mutation. */
export interface StoredResolutionMutation {
  projectId: string;
  sessionId: string;
  issueId: string;
  clientMutationId: string;
  expectedRevision: number;
  action: ResolveIssueParams["action"];
  result: ResolveIssueResult;
}

export interface StoragePage<T> {
  records: T[];
  truncated: boolean;
}

export interface StorageListOptions {
  limit?: number;
}

export type StoredReferenceImage = Extract<GetIssueReferenceImageResult, {status: "found"}>;

export type StoredScreenshot = Extract<GetIssueScreenshotResult, {status: "found"}>;

export interface IssueStore {
  replyAnnotation?(scope: StorageScope, issueId: string, input: import('@dancingai/inspection-contracts/values').InspectionReplyRequest): Promise<import('@dancingai/inspection-contracts/values').InspectionReplyResult<import('./annotation.js').RetainedInspectionContext>>;
  handleAnnotation?(scope: StorageScope, issueId: string, input: import('@dancingai/inspection-contracts/values').InspectionHandlingRequest): Promise<import('@dancingai/inspection-contracts/values').InspectionHandlingResult<import('./annotation.js').RetainedInspectionContext>>;
  /** Read the common business authority without losing typed capture context. */
  readAnnotation?(scope: StorageScope, issueId: string): Promise<import("./annotation.js").RetainedAnnotation | undefined>;
  create(
    scope: StorageScope,
    issue: IssueRecord,
    events?: TimelineEvent[],
    screenshots?: readonly StoredScreenshot[],
    referenceImages?: readonly StoredReferenceImage[],
    annotation?: import('./annotation.js').RetainedAnnotation,
  ): Promise<CreateReviewIssueResult>;
  readReferenceImage?(scope: StorageScope, params: GetIssueReferenceImageParams): Promise<GetIssueReferenceImageResult>;
  readScreenshot?(scope: StorageScope, params: GetIssueScreenshotParams): Promise<GetIssueScreenshotResult>;
  list(scope: StorageScope, params: GetIssuesParams): Promise<GetIssuesResult>;
  trace(scope: StorageScope, params: GetIssueTraceParams): Promise<GetIssueTraceResult>;
  resolve(scope: StorageScope, params: ResolveIssueParams): Promise<ResolveIssueResult>;
}

export interface TimelineStore {
  append(scope: StorageScope, record: TimelineEvent): Promise<StoredTimelineRecord>;
  recent(scope: StorageScope, params: GetRecentTimelineParams): Promise<GetRecentTimelineResult>;
}

export interface ServerStorage {
  readonly mode: StorageMode;
  readonly issues: IssueStore;
  readonly timeline: TimelineStore;
  open(): Promise<void>;
  dispose(): Promise<void>;
  hasScope(scope: StorageScope): boolean;
  listScopes(projectId: string, options?: StorageScopeListOptions): Promise<StorageScopePage>;
}

export interface ServerStorageOptions {
  mode?: StorageMode;
  /** Required when `mode` is `persistent`. */
  directory?: string;
  maxIssues?: number;
  maxTimelineRecords?: number;
  maxRecordBytes?: number;
}

export function normalizeStorageScope(scope: StorageScope): StorageScope {
  return {
    projectId: normalizeStorageProjectId(scope?.projectId),
    sessionId: normalizeStorageSessionId(scope?.sessionId),
  };
}

export function normalizeStorageProjectId(value: unknown): string {
  if (!isBoundedId(value, MAX_STORAGE_PROJECT_LENGTH)) {
    throw new TypeError("Storage projectId must be a bounded non-empty string");
  }
  return value;
}

export function normalizeStorageSessionId(value: unknown): string {
  if (!isBoundedId(value, MAX_STORAGE_SESSION_LENGTH)) {
    throw new TypeError("Storage sessionId must be a bounded non-empty string");
  }
  return value;
}

export function normalizeLimit(value: number | undefined, fallback: number): number {
  const limit = value ?? fallback;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_STORAGE_PAGE_LIMIT) {
    throw new TypeError(`Storage limit must be an integer between 1 and ${MAX_STORAGE_PAGE_LIMIT}`);
  }
  return limit;
}

export function normalizeStorageOptions(
  options: ServerStorageOptions = {},
): Required<
  Pick<ServerStorageOptions, "mode" | "maxIssues" | "maxTimelineRecords" | "maxRecordBytes">
> &
  Pick<ServerStorageOptions, "directory"> {
  const mode = options.mode ?? "volatile";
  if (mode !== "volatile" && mode !== "persistent") {
    throw new TypeError("Storage mode must be volatile or persistent");
  }
  if (mode === "persistent" && (!options.directory || !options.directory.trim())) {
    throw new TypeError("Persistent storage requires a directory");
  }
  const maxIssues = normalizeCapacity(options.maxIssues, DEFAULT_STORAGE_MAX_ISSUES, "maxIssues");
  const maxTimelineRecords = normalizeCapacity(
    options.maxTimelineRecords,
    DEFAULT_STORAGE_MAX_TIMELINE_RECORDS,
    "maxTimelineRecords",
  );
  const maxRecordBytes = normalizeCapacity(
    options.maxRecordBytes,
    DEFAULT_STORAGE_MAX_RECORD_BYTES,
    "maxRecordBytes",
  );
  return {
    mode,
    ...(options.directory === undefined ? {} : { directory: options.directory }),
    maxIssues,
    maxTimelineRecords,
    maxRecordBytes,
  };
}

function normalizeCapacity(value: number | undefined, fallback: number, label: string): number {
  const result = value ?? fallback;
  if (!Number.isSafeInteger(result) || result < 1) {
    throw new TypeError(`${label} must be a positive safe integer`);
  }
  return result;
}

function isBoundedId(value: unknown, maxLength: number): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maxLength &&
    value.trim() === value
  );
}

import {InspectionAnnotationAggregate, type InspectionHandlingRequest, type InspectionHandlingResult, type InspectionReplyRequest, type InspectionReplyResult} from '@dancingai/inspection-contracts/values';
import {retainedIssue, readRetainedAnnotation, updateRetainedAnnotation, type RetainedAnnotation} from './annotation.js';
import { isDeepStrictEqual } from "node:util";
import {
  type CreateReviewIssueResult,
  DEFAULT_ISSUE_QUERY_LIMIT,
  DEFAULT_ISSUE_TRACE_LIMIT,
  DEFAULT_TIMELINE_QUERY_LIMIT,
  type GetIssuesParams,
  type GetIssuesResult,
  type GetIssueTraceParams,
  type GetIssueReferenceImageParams,
  type GetIssueReferenceImageResult,
  isGetIssueReferenceImageParams,
  type GetIssueScreenshotParams,
  type GetIssueScreenshotResult,
  type GetIssueTraceResult,
  type GetRecentTimelineParams,
  type GetRecentTimelineResult,
  type IssueRecord,
  type IssueSummary,
  isIssueRecord,
  isTimelineEvent,
  MAX_ISSUE_QUERY_LIMIT,
  MAX_ISSUE_TRACE_LIMIT,
  MAX_TIMELINE_QUERY_LIMIT,
  type ResolveIssueParams,
  type ResolveIssueResult,
  type TimelineEvent,
} from "@dancingai/inspection-contracts/protocol";
import { createId } from "@dancingai/inspection-contracts/values";
import { cloneBoundedJson, clonePersistedState, readLimit, readRecordId } from "./clone.js";
import { validateStoredReferenceImage, validateStoredReferenceImages } from "./reference-images.js";
import { validateStoredScreenshot } from "./screenshot.js";
import { StorageError } from "./errors.js";
import {
  DEFAULT_STORAGE_PAGE_LIMIT,
  type IssueStore,
  normalizeStorageOptions,
  normalizeStorageProjectId,
  normalizeStorageScope,
  normalizeStorageSessionId,
  type ServerStorageOptions,
  type StorageMode,
  type StorageScope,
  type StorageScopeListOptions,
  type StorageScopePage,
  type StorageScopeSummary,
  type StoredIssue,
  type StoredScreenshot,
  type StoredReferenceImage,
  type StoredResolutionMutation,
  type StoredTimelineRecord,
  type TimelineStore,
} from "./types.js";

export interface StorageState {
  screenshots?: StoredScreenshot[];
  referenceImages?: StoredReferenceImage[];
  issues: StoredIssue[];
  timeline: StoredTimelineRecord[];
  resolutionMutations: StoredResolutionMutation[];
}

export interface CanonicalStorageState extends Omit<StorageState, 'issues'> { issues: RetainedAnnotation[]; }

export class MemoryStorageCore {
  readonly mode: StorageMode;
  readonly issues: IssueStore;
  readonly timeline: TimelineStore;
  readonly limits: {
    maxIssues: number;
    maxTimelineRecords: number;
    maxRecordBytes: number;
  };
  #state: CanonicalStorageState = { issues: [], timeline: [], resolutionMutations: [] };
  #open = false;
  readonly #persist: ((state: CanonicalStorageState) => Promise<void>) | undefined;
  #mutationQueue: Promise<void> = Promise.resolve();

  constructor(
    mode: StorageMode,
    options: ServerStorageOptions,
    persist?: (state: CanonicalStorageState) => Promise<void>,
  ) {
    const resolved = normalizeStorageOptions({ ...options, mode });
    this.mode = mode;
    this.limits = {
      maxIssues: resolved.maxIssues,
      maxTimelineRecords: resolved.maxTimelineRecords,
      maxRecordBytes: resolved.maxRecordBytes,
    };
    this.#persist = persist;
    this.issues = new MemoryIssueStore(this);
    this.timeline = new MemoryTimelineStore(this);
  }

  open(state: StorageState | CanonicalStorageState = { issues: [], timeline: [], resolutionMutations: [] }): void {
    this.openCanonical({ ...state, issues: state.issues.map(readRetainedAnnotation) });
  }

  /** Install a snapshot already checked by the owning provider. */
  openCanonical(state: CanonicalStorageState): void {
    this.#state = clonePersistedState(state);
    this.#open = true;
  }

  async close(): Promise<void> {
    await this.#mutationQueue;
    this.#open = false;
    this.#state = { issues: [], timeline: [], resolutionMutations: [] };
  }

  hasScope(scope: StorageScope): boolean {
    const normalized = normalizeStorageScope(scope);
    return this.#state.issues.some((issue) => scopesMatch(issue.context.scope, normalized));
  }

  async listScopes(
    projectId: string,
    options: StorageScopeListOptions = {},
  ): Promise<StorageScopePage> {
    const normalizedProjectId = normalizeStorageProjectId(projectId);
    const limit = readLimit(options, DEFAULT_STORAGE_PAGE_LIMIT);
    const cursor =
      options.cursor === undefined ? undefined : normalizeStorageSessionId(options.cursor);
    const excluded = new Set(
      (options.excludeSessionIds ?? []).map((sessionId) => normalizeStorageSessionId(sessionId)),
    );
    const snapshot = this.snapshot();
    const summaries = new Map<string, StorageScopeSummary>();
    for (const issue of snapshot.issues) {
      if (issue.scope.projectId !== normalizedProjectId || excluded.has(issue.scope.sessionId)) {
        continue;
      }
      recordIssueScope(summaries, issue.scope, issue.createdAt);
    }
    const ordered = [...summaries.values()].sort(
      (left, right) =>
        right.newestIssueAt - left.newestIssueAt || left.sessionId.localeCompare(right.sessionId),
    );
    const start = readScopeCursorOffset(ordered, cursor);
    const available = ordered.slice(start);
    const scopes = available.slice(0, limit).map((scope) => ({ ...scope }));
    const truncated = available.length > limit;
    const nextCursor = truncated ? scopes.at(-1)?.sessionId : undefined;
    return {
      scopes,
      truncated,
      ...(nextCursor === undefined ? {} : { nextCursor }),
    };
  }

  getAnnotation(scope: StorageScope, issueId: string): RetainedAnnotation | undefined {
    const normalized = normalizeStorageScope(scope);
    this.#assertOpen();
    const value = this.#state.issues.find(item => item.annotation.address === issueId && scopesMatch(item.context.scope, normalized));
    return value === undefined ? undefined : structuredClone(value);
  }

  canonicalSnapshot(): CanonicalStorageState {
    this.#assertOpen();
    return clonePersistedState(this.#state);
  }

  snapshot(): StorageState {
    this.#assertOpen();
    return clonePersistedState({...this.#state, issues: this.#state.issues.map(retainedIssue)});
  }

  async replyAnnotation(scope: StorageScope, issueId: string, input: InspectionReplyRequest): Promise<InspectionReplyResult<RetainedAnnotation['context']>> {
    const normalized = normalizeStorageScope(scope);
    return this.#mutateCanonical(state => {
      const index = state.issues.findIndex(item => item.annotation.address === issueId && scopesMatch(item.context.scope, normalized)), current = state.issues[index];
      if (!current) return {status: 'not-found'};
      const result = new InspectionAnnotationAggregate(current).reply(input);
      if (result.status === 'created') state.issues[index] = structuredClone(result.value);
      return result;
    });
  }

  async handleAnnotation(scope: StorageScope, issueId: string, input: InspectionHandlingRequest): Promise<InspectionHandlingResult<RetainedAnnotation['context']>> {
    const normalized = normalizeStorageScope(scope);
    return this.#mutateCanonical(state => {
      const index = state.issues.findIndex(item => item.annotation.address === issueId && scopesMatch(item.context.scope, normalized));
      const current = state.issues[index];
      if (!current) return {status: 'not-found'};
      const result = new InspectionAnnotationAggregate(current).handle(input, Date.now());
      if (result.status === 'updated') state.issues[index] = structuredClone(result.value);
      return result;
    });
  }

  async mutate<T>(operation: (state: StorageState) => T, seed?: RetainedAnnotation): Promise<T> {
    return this.#mutateCanonical(state => {
      const projected = {...state, issues: state.issues.map(retainedIssue)};
      const result = operation(projected);
      const issues = projected.issues.map(issue => updateRetainedAnnotation(
        state.issues.find(previous => previous.annotation.address === issue.id && scopesMatch(previous.context.scope, issue.scope)) ?? (seed?.annotation.address === issue.id ? seed : undefined), issue));
      Object.assign(state, projected, {issues});
      return result;
    });
  }

  async #mutateCanonical<T>(operation: (state: CanonicalStorageState) => T): Promise<T> {
    this.#assertOpen();
    const task = this.#mutationQueue.then(async () => {
      this.#assertOpen();
      const next = clonePersistedState(this.#state);
      const result = operation(next);
      for (const annotation of next.issues) cloneBoundedJson(annotation, this.limits.maxRecordBytes);
      if (this.#persist) await this.#persist(next);
      this.#state = next;
      return result;
    });
    this.#mutationQueue = task.then(() => undefined, () => undefined);
    return task;
  }

  #assertOpen(): void {
    if (!this.#open) throw new StorageError("STORAGE_NOT_READY", "Storage is not open");
  }
}

class MemoryIssueStore implements IssueStore {
  constructor(private readonly storage: MemoryStorageCore) {}

  async replyAnnotation(scope: StorageScope, issueId: string, input: InspectionReplyRequest) {
    return this.storage.replyAnnotation(scope, issueId, input);
  }

  async handleAnnotation(scope: StorageScope, issueId: string, input: InspectionHandlingRequest) {
    return this.storage.handleAnnotation(scope, issueId, input);
  }

  async readAnnotation(scope: StorageScope, issueId: string) {
    return this.storage.getAnnotation(scope, issueId);
  }

  async create(
    scope: StorageScope,
    issue: IssueRecord,
    events: TimelineEvent[] = [],
    screenshots: readonly StoredScreenshot[] = [],
    referenceImages: readonly StoredReferenceImage[] = [],
    annotation?: RetainedAnnotation,
  ): Promise<CreateReviewIssueResult> {
    const normalized = normalizeStorageScope(scope);
    const source = cloneBoundedJson(issue, this.storage.limits.maxRecordBytes);
    if (!isIssueRecord(source, normalized)) {
      throw new TypeError("Stored Issue does not match the Protocol contract");
    }
    if (annotation && !isDeepStrictEqual(retainedIssue(annotation), source)) throw new TypeError("Canonical capture does not match its Issue projection");
    assertRecordId(source.id, "Issue");
    if (!scopesMatch(source.scope, normalized)) {
      throw new StorageError("STORAGE_SCOPE_DENIED", "Issue scope does not match request");
    }
    if (screenshots.length > 3 || new Set(screenshots.map(image => image.referenceId)).size !== screenshots.length) throw new TypeError("Invalid original screenshot batch");

    const copiedScreenshots = screenshots.map(image => validateStoredScreenshot(image, source));
    const frozenReferences = structuredClone(referenceImages);
    const copiedEvents = events.map((event) => {
      const copied = cloneBoundedJson(event, this.storage.limits.maxRecordBytes);
      if (!isTimelineEvent(copied, normalized)) {
        throw new TypeError("Stored Issue timeline event does not match the Protocol contract");
      }
      return copied;
    });
    return this.storage.mutate((state) => {
      for (const event of copiedEvents) {
        const existingEvent = state.timeline.find(
          (candidate) => candidate.id === event.id && scopesMatch(candidate, normalized),
        );
        if (existingEvent) {
          if (!sameTimelineEvent(existingEvent, event)) {
            throw new StorageError(
              "STORAGE_WRITE_FAILED",
              `Timeline event identity conflict: ${event.id}`,
            );
          }
          continue;
        }
        state.timeline.push(event);
      }
      while (state.timeline.length > this.storage.limits.maxTimelineRecords) {
        state.timeline.shift();
      }
      const references = new Set(
        source.evidence.timeline.status === "captured"
          ? source.evidence.timeline.references.map((reference) => reference.id)
          : [],
      );
      for (const referenceId of references) {
        if (
          !state.timeline.some(
            (event) => event.id === referenceId && scopesMatch(event, normalized),
          )
        ) {
          throw new StorageError(
            "STORAGE_WRITE_FAILED",
            `Issue evidence timeline reference is not stored: ${referenceId}`,
          );
        }
      }
      const existing = state.issues.find(
        (candidate) => candidate.id === source.id && scopesMatch(candidate.scope, normalized),
      );
      if (existing) {
        return {
          status: "existing",
          issue: cloneBoundedJson(existing, this.storage.limits.maxRecordBytes),
        };
      }
      if (source.previewId !== undefined && source.evidence.screenshot.status === "captured" && source.evidence.screenshot.references.length !== copiedScreenshots.length) throw new TypeError("Incomplete original preview screenshot batch");
      const copiedReferenceImages = validateStoredReferenceImages(frozenReferences, source);
      state.issues.push(source);
      if (state.issues.length > this.storage.limits.maxIssues) state.issues.shift();
      state.referenceImages = [...(state.referenceImages ?? []), ...copiedReferenceImages].filter(image => state.issues.some(issue => issue.id === image.issueId && scopesMatch(issue.scope, image)));
      state.screenshots = [...(state.screenshots ?? []), ...copiedScreenshots].filter(image => state.issues.some(issue => issue.id === image.issueId && scopesMatch(issue.scope, image)));
      return {
        status: "created",
        issue: cloneBoundedJson(source, this.storage.limits.maxRecordBytes),
      };
    }, annotation);
  }

  async readReferenceImage(scope: StorageScope, params: GetIssueReferenceImageParams): Promise<GetIssueReferenceImageResult> {
    if (!isGetIssueReferenceImageParams(params)) throw new TypeError("Invalid original user image selection");
    const normalized = normalizeStorageScope(scope), state = this.storage.snapshot();
    const identity = {...normalized, ...params};
    const issue = state.issues.find(item => item.id === params.issueId && scopesMatch(item.scope, normalized));
    if (!issue) return {status: "not-found", ...identity};
    if (issue.revision !== params.expectedRevision) return {status: "conflict", actualRevision: issue.revision, ...identity};
    const image = state.referenceImages?.find(item => item.issueId === params.issueId && item.referenceId === params.referenceId && scopesMatch(item, normalized));
    return image ? {...validateStoredReferenceImage(image, issue), ...identity} : {status: "unavailable", reason: "artifact-unavailable", ...identity};
  }

  async readScreenshot(scope: StorageScope, params: GetIssueScreenshotParams): Promise<GetIssueScreenshotResult> {
    const normalized = normalizeStorageScope(scope), state = this.storage.snapshot();
    const identity = {...normalized, issueId: params.issueId, referenceId: params.referenceId};
    const issue = state.issues.find(item => item.id === params.issueId && scopesMatch(item.scope, normalized));
    if (!issue) return {status: "not-found", ...identity};
    const image = state.screenshots?.find(item => item.issueId === params.issueId && item.referenceId === params.referenceId && scopesMatch(item, normalized));
    return image ? validateStoredScreenshot(image, issue) : {status: "unavailable", reason: "artifact-unavailable", ...identity};
  }

  async list(scope: StorageScope, params: GetIssuesParams): Promise<GetIssuesResult> {
    const normalized = normalizeStorageScope(scope);
    const limit = readProtocolLimit(params.limit, DEFAULT_ISSUE_QUERY_LIMIT, MAX_ISSUE_QUERY_LIMIT);
    const matching = this.storage
      .snapshot()
      .issues.filter(
        (issue) =>
          scopesMatch(issue.scope, normalized) &&
          (params.componentId === undefined || issue.component?.id === params.componentId) &&
          (params.status === undefined || issue.resolution.status === params.status) &&
          (params.severity === undefined || issue.annotation?.severity === params.severity),
      )
      .sort(compareIssuesNewestFirst);
    const start = readCursorOffset(matching, params.cursor);
    const available = matching.slice(start);
    const issues = available.slice(0, limit).map(issueSummary);
    const truncated = available.length > limit;
    const nextCursor = truncated ? issues.at(-1)?.id : undefined;
    return {
      projectId: normalized.projectId,
      sessionId: normalized.sessionId,
      status: issues.length === 0 ? "empty" : truncated ? "truncated" : "found",
      limit,
      issues,
      ...(nextCursor === undefined ? {} : { nextCursor }),
      truncated,
    };
  }

  async trace(scope: StorageScope, params: GetIssueTraceParams): Promise<GetIssueTraceResult> {
    const normalized = normalizeStorageScope(scope);
    const snapshot = this.storage.snapshot();
    const issue = snapshot.issues.find(
      (candidate) => candidate.id === params.issueId && scopesMatch(candidate.scope, normalized),
    );
    if (!issue) {
      if (snapshot.issues.some((candidate) => candidate.id === params.issueId)) {
        throw new StorageError("STORAGE_SCOPE_DENIED", "Issue is outside the requested scope");
      }
      return {
        status: "not-found",
        issueId: params.issueId,
        projectId: normalized.projectId,
        sessionId: normalized.sessionId,
      };
    }
    const limit = readProtocolLimit(params.limit, DEFAULT_ISSUE_TRACE_LIMIT, MAX_ISSUE_TRACE_LIMIT);
    const references = new Set(
      issue.evidence.timeline.status === "captured"
        ? issue.evidence.timeline.references.map((reference) => reference.id)
        : [],
    );
    const matching = snapshot.timeline
      .filter((event) => scopesMatch(event, normalized) && references.has(event.id))
      .sort(compareTimelineOldestFirst);
    const selected = matching
      .slice(0, limit)
      .map((event) => cloneBoundedJson(event, this.storage.limits.maxRecordBytes));
    const missingReferences = [...references].filter(
      (referenceId) => !selected.some((event) => event.id === referenceId),
    );
    const truncated = matching.length > limit;
    const partial = missingReferences.length > 0 || truncated;
    const limitations = [
      ...(missingReferences.length === 0
        ? []
        : [
            {
              code: "timeline-retention",
              message: `Some referenced timeline events are no longer retained (${missingReferences.length})`,
            },
          ]),
      ...(truncated
        ? [
            {
              code: "timeline-limit",
              message: `Timeline trace was bounded to ${limit} events`,
            },
          ]
        : []),
    ];
    return {
      status: "found",
      trace: {
        issue: cloneBoundedJson(issue, this.storage.limits.maxRecordBytes),
        events: selected,
        partial,
        truncated,
        limitations,
      },
    };
  }

  async resolve(scope: StorageScope, params: ResolveIssueParams): Promise<ResolveIssueResult> {
    const normalized = normalizeStorageScope(scope);
    return this.storage.mutate((state) => {
      const priorMutation = state.resolutionMutations.find(
        (mutation) =>
          mutation.projectId === normalized.projectId &&
          mutation.sessionId === normalized.sessionId &&
          mutation.issueId === params.issueId &&
          mutation.clientMutationId === params.clientMutationId,
      );
      if (priorMutation) {
        return cloneBoundedJson(priorMutation.result, this.storage.limits.maxRecordBytes);
      }
      const index = state.issues.findIndex(
        (issue) => issue.id === params.issueId && scopesMatch(issue.scope, normalized),
      );
      if (index < 0) {
        if (state.issues.some((issue) => issue.id === params.issueId)) {
          throw new StorageError("STORAGE_SCOPE_DENIED", "Issue is outside the requested scope");
        }
        const result: ResolveIssueResult = {
          status: "not-found",
          issueId: params.issueId,
          projectId: normalized.projectId,
          sessionId: normalized.sessionId,
        };
        rememberResolutionMutation(
          state,
          normalized,
          params,
          result,
          this.storage.limits.maxIssues,
          this.storage.limits.maxRecordBytes,
        );
        return cloneBoundedJson(result, this.storage.limits.maxRecordBytes);
      }
      const current = state.issues[index];
      if (!current) {
        throw new StorageError("STORAGE_NOT_FOUND", `Issue not found: ${params.issueId}`);
      }
      if (current.revision !== params.expectedRevision) {
        const result: ResolveIssueResult = {
          status: "conflict",
          reason: "stale-resolution",
          issueId: current.id,
          currentRevision: current.revision,
          projectId: normalized.projectId,
          sessionId: normalized.sessionId,
        };
        rememberResolutionMutation(
          state,
          normalized,
          params,
          result,
          this.storage.limits.maxIssues,
          this.storage.limits.maxRecordBytes,
        );
        return cloneBoundedJson(result, this.storage.limits.maxRecordBytes);
      }
      const isAlreadyInRequestedState =
        (params.action === "resolve" && current.resolution.status === "resolved") ||
        (params.action === "reopen" && current.resolution.status === "open");
      if (isAlreadyInRequestedState) {
        const result: ResolveIssueResult = {
          status: "unchanged",
          reason: params.action === "resolve" ? "already-resolved" : "already-open",
          issue: cloneBoundedJson(current, this.storage.limits.maxRecordBytes),
        };
        rememberResolutionMutation(
          state,
          normalized,
          params,
          result,
          this.storage.limits.maxIssues,
          this.storage.limits.maxRecordBytes,
        );
        return cloneBoundedJson(result, this.storage.limits.maxRecordBytes);
      }
      const occurredAt = Math.max(Date.now(), current.createdAt);
      const next: IssueRecord = {
        ...current,
        revision: current.revision + 1,
        resolution:
          params.action === "resolve"
            ? {
                status: "resolved",
                resolvedAt: occurredAt,
                ...(params.author === undefined ? {} : { resolvedBy: params.author }),
                ...(params.note === undefined ? {} : { note: params.note }),
              }
            : { status: "open" },
      };
      state.issues[index] = next;
      state.timeline.push({
        id: createId("timeline"),
        projectId: normalized.projectId,
        sessionId: normalized.sessionId,
        type: params.action === "resolve" ? "issue_resolved" : "issue_reopened",
        occurredAt,
        summary: params.action === "resolve" ? "Issue resolved" : "Issue reopened",
        correlationId: current.id,
        evidence: [],
      });
      while (state.timeline.length > this.storage.limits.maxTimelineRecords) {
        state.timeline.shift();
      }
      const result: ResolveIssueResult = {
        status: "updated",
        issue: cloneBoundedJson(next, this.storage.limits.maxRecordBytes),
      };
      rememberResolutionMutation(
        state,
        normalized,
        params,
        result,
        this.storage.limits.maxIssues,
        this.storage.limits.maxRecordBytes,
      );
      return cloneBoundedJson(result, this.storage.limits.maxRecordBytes);
    });
  }
}

class MemoryTimelineStore implements TimelineStore {
  constructor(private readonly storage: MemoryStorageCore) {}

  async append(scope: StorageScope, record: TimelineEvent): Promise<StoredTimelineRecord> {
    const normalized = normalizeStorageScope(scope);
    const source = cloneBoundedJson(record, this.storage.limits.maxRecordBytes);
    if (!isTimelineEvent(source, normalized)) {
      throw new TypeError("Stored timeline event does not match the Protocol contract");
    }
    assertRecordId(source.id, "Timeline event");
    if (!scopesMatch(source, normalized)) {
      throw new StorageError("STORAGE_SCOPE_DENIED", "Timeline scope does not match request");
    }
    return this.storage.mutate((state) => {
      const existing = state.timeline.find(
        (candidate) => candidate.id === source.id && scopesMatch(candidate, normalized),
      );
      if (existing) {
        if (!sameTimelineEvent(existing, source)) {
          throw new StorageError(
            "STORAGE_WRITE_FAILED",
            `Timeline event identity conflict: ${source.id}`,
          );
        }
        return cloneBoundedJson(existing, this.storage.limits.maxRecordBytes);
      }
      state.timeline.push(source);
      while (state.timeline.length > this.storage.limits.maxTimelineRecords) state.timeline.shift();
      return cloneBoundedJson(source, this.storage.limits.maxRecordBytes);
    });
  }

  async recent(
    scope: StorageScope,
    params: GetRecentTimelineParams,
  ): Promise<GetRecentTimelineResult> {
    const normalized = normalizeStorageScope(scope);
    const limit = readProtocolLimit(
      params.limit,
      DEFAULT_TIMELINE_QUERY_LIMIT,
      MAX_TIMELINE_QUERY_LIMIT,
    );
    const events = this.storage
      .snapshot()
      .timeline.filter(
        (event) =>
          scopesMatch(event, normalized) &&
          (params.componentId === undefined || event.componentId === params.componentId) &&
          (params.types === undefined || params.types.includes(event.type)) &&
          (params.before === undefined || event.occurredAt < params.before),
      )
      .sort(compareTimelineNewestFirst);
    const selected = events
      .slice(0, limit)
      .map((event) => cloneBoundedJson(event, this.storage.limits.maxRecordBytes));
    const truncated = events.length > limit;
    const partial = truncated;
    return {
      projectId: normalized.projectId,
      sessionId: normalized.sessionId,
      status: selected.length === 0 ? "empty" : truncated ? "truncated" : "found",
      limit,
      events: selected,
      partial,
      truncated,
      limitations: truncated
        ? [{ code: "timeline-limit", message: `Timeline query was bounded to ${limit} events` }]
        : [],
    };
  }
}

function scopesMatch(
  value: { projectId: string; sessionId: string },
  scope: StorageScope,
): boolean {
  return value.projectId === scope.projectId && value.sessionId === scope.sessionId;
}

function sameTimelineEvent(left: TimelineEvent, right: TimelineEvent): boolean {
  return isDeepStrictEqual(left, right);
}

function assertRecordId(value: unknown, label: string): asserts value is string {
  if (readRecordId({ id: value }) === undefined) {
    throw new TypeError(`${label} id must be a bounded non-empty string`);
  }
}

function readProtocolLimit(value: number | undefined, fallback: number, maximum: number): number {
  const limit = value ?? fallback;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > maximum) {
    throw new TypeError(`Storage limit must be an integer between 1 and ${maximum}`);
  }
  return limit;
}

function readCursorOffset(issues: readonly IssueRecord[], cursor: string | undefined): number {
  if (cursor === undefined) return 0;
  const index = issues.findIndex((issue) => issue.id === cursor);
  return index < 0 ? issues.length : index + 1;
}

function readScopeCursorOffset(
  scopes: readonly StorageScopeSummary[],
  cursor: string | undefined,
): number {
  if (cursor === undefined) return 0;
  const index = scopes.findIndex((scope) => scope.sessionId === cursor);
  return index < 0 ? scopes.length : index + 1;
}

function recordIssueScope(
  summaries: Map<string, StorageScopeSummary>,
  scope: StorageScope,
  createdAt: number,
): void {
  const existing = summaries.get(scope.sessionId);
  summaries.set(scope.sessionId, {
    projectId: scope.projectId,
    sessionId: scope.sessionId,
    issueCount: (existing?.issueCount ?? 0) + 1,
    oldestIssueAt: Math.min(existing?.oldestIssueAt ?? createdAt, createdAt),
    newestIssueAt: Math.max(existing?.newestIssueAt ?? createdAt, createdAt),
  });
}

function compareIssuesNewestFirst(left: IssueRecord, right: IssueRecord): number {
  return (
    right.createdAt - left.createdAt ||
    right.revision - left.revision ||
    left.id.localeCompare(right.id)
  );
}

function compareTimelineNewestFirst(left: TimelineEvent, right: TimelineEvent): number {
  return right.occurredAt - left.occurredAt || left.id.localeCompare(right.id);
}

function compareTimelineOldestFirst(left: TimelineEvent, right: TimelineEvent): number {
  return left.occurredAt - right.occurredAt || left.id.localeCompare(right.id);
}

export function issueSummary(issue: IssueRecord): IssueSummary {
  const statuses = [
    issue.evidence.state,
    issue.evidence.visual,
    issue.evidence.screenshot,
    issue.evidence.operation,
    issue.evidence.browser,
    issue.evidence.anomaly,
    issue.evidence.diff,
    issue.evidence.timeline,
  ].map((entry) => entry.status);
  const captured = statuses.filter((status) => status === "captured").length;
  const evidenceStatus =
    captured === statuses.length ? "complete" : captured === 0 ? "unavailable" : "partial";
  return {
    id: issue.id,
    revision: issue.revision,
    scope: { ...issue.scope },
    type: issue.type,
    target: clonePersistedState(issue.target),
    ...(issue.referenceImages === undefined ? {} : {referenceImages: structuredClone(issue.referenceImages)}),
    ...(issue.component === undefined ? {} : { component: clonePersistedState(issue.component) }),
    ...(issue.annotation === undefined
      ? {}
      : { annotation: clonePersistedState(issue.annotation) }),
    status: issue.resolution.status,
    evidenceStatus,
    createdAt: issue.createdAt,
    ...(issue.resolution.status === "resolved" ? { resolvedAt: issue.resolution.resolvedAt } : {}),
  };
}

function mutationKey(
  params: ResolveIssueParams,
): Pick<StoredResolutionMutation, "issueId" | "clientMutationId" | "expectedRevision" | "action"> {
  return {
    issueId: params.issueId,
    clientMutationId: params.clientMutationId,
    expectedRevision: params.expectedRevision,
    action: params.action,
  };
}

function rememberResolutionMutation(
  state: StorageState,
  scope: StorageScope,
  params: ResolveIssueParams,
  result: ResolveIssueResult,
  maxIssues: number,
  maxRecordBytes: number,
): void {
  state.resolutionMutations.push({
    ...scope,
    ...mutationKey(params),
    result: cloneBoundedJson(result, maxRecordBytes),
  });
  while (state.resolutionMutations.length > maxIssues * 4) state.resolutionMutations.shift();
}

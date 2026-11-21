import type {
  CreateReviewIssueResult,
  GetIssuesParams,
  GetIssuesResult,
  GetIssueTraceParams,
  GetIssueTraceResult,
  GetRecentTimelineParams,
  GetRecentTimelineResult,
  IssueRecord,
  ResolveIssueParams,
  ResolveIssueResult,
  TimelineEvent,
} from "@dancingai/inspection-contracts/protocol";
import { StorageError } from "./errors.js";
import type {
  ServerStorage,
  StorageScope,
  StorageScopeListOptions,
  StorageScopePage,
  StoredTimelineRecord,
  StoredScreenshot,
  StoredReferenceImage,
} from "./types.js";
import { normalizeStorageScope, normalizeStorageSessionId } from "./types.js";

/**
 * Session/project authorization is kept outside each backend so volatile and file
 * storage share exactly the same access rule. Online handlers accept only scopes backed
 * by a currently live Server session; persisted records do not revive stale sessions.
 */
export class StorageCoordinator {
  readonly #storage: ServerStorage;
  readonly #liveScopes = new Map<string, string>();

  constructor(storage: ServerStorage) {
    this.#storage = storage;
  }

  registerSession(sessionId: string, projectId: string): void {
    const scope = normalizeStorageScope({ projectId, sessionId });
    this.#liveScopes.set(scope.sessionId, scope.projectId);
  }

  unregisterSession(sessionId: string): void {
    this.#liveScopes.delete(sessionId);
  }

  clearSessions(): void {
    this.#liveScopes.clear();
  }

  isAuthorized(scope: StorageScope): boolean {
    const normalized = normalizeStorageScope(scope);
    return this.#liveScopes.get(normalized.sessionId) === normalized.projectId;
  }

  assertAuthorized(scope: StorageScope): StorageScope {
    const normalized = normalizeStorageScope(scope);
    if (!this.isAuthorized(normalized)) {
      throw new StorageError("STORAGE_SCOPE_DENIED", "Project/session scope is not authorized");
    }
    return normalized;
  }

  async readAnnotation(scope: StorageScope, issueId: string) {
    return this.#storage.issues.readAnnotation?.(this.assertAuthorized(scope), issueId);
  }
  async handleAnnotation(scope: StorageScope, issueId: string, input: import('@dancingai/inspection-contracts/values').InspectionHandlingRequest) {
    const selected = this.assertAuthorized(scope);
    if (!this.#storage.issues.handleAnnotation) return {status: 'conflict' as const, message: 'Native handling is unavailable'};
    return this.#storage.issues.handleAnnotation(selected, issueId, input);
  }
  async replyAnnotation(scope: StorageScope, issueId: string, input: import('@dancingai/inspection-contracts/values').InspectionReplyRequest) {
    const selected = this.assertAuthorized(scope);
    if (!this.#storage.issues.replyAnnotation) return {status: 'conflict' as const, message: 'Native replies are unavailable'};
    return this.#storage.issues.replyAnnotation(selected, issueId, input);
  }

  async createIssue(
    scope: StorageScope,
    issue: IssueRecord,
    events?: TimelineEvent[],
    screenshots?: readonly StoredScreenshot[],
    referenceImages?: readonly StoredReferenceImage[],
    annotation?: import('./annotation.js').RetainedAnnotation,
  ): Promise<CreateReviewIssueResult> {
    return this.#storage.issues.create(this.assertAuthorized(scope), issue, events, screenshots, referenceImages, annotation);
  }

  async listIssues(scope: StorageScope, params: GetIssuesParams): Promise<GetIssuesResult> {
    return this.#storage.issues.list(this.assertAuthorized(scope), params);
  }

  async getIssueTrace(
    scope: StorageScope,
    params: GetIssueTraceParams,
  ): Promise<GetIssueTraceResult> {
    return this.#storage.issues.trace(this.assertAuthorized(scope), params);
  }

  async resolveIssue(scope: StorageScope, params: ResolveIssueParams): Promise<ResolveIssueResult> {
    return this.#storage.issues.resolve(this.assertAuthorized(scope), params);
  }

  async appendTimeline(scope: StorageScope, record: TimelineEvent): Promise<StoredTimelineRecord> {
    return this.#storage.timeline.append(this.assertAuthorized(scope), record);
  }

  async recentTimeline(
    scope: StorageScope,
    params: GetRecentTimelineParams,
  ): Promise<GetRecentTimelineResult> {
    return this.#storage.timeline.recent(this.assertAuthorized(scope), params);
  }

  async listRecoveryScopes(
    liveScope: StorageScope,
    options: StorageScopeListOptions = {},
  ): Promise<StorageScopePage> {
    const authorized = this.#assertRecoveryAvailable(liveScope);
    return this.#storage.listScopes(authorized.projectId, {
      ...options,
      excludeSessionIds: [...this.#liveScopes.keys()],
    });
  }

  async listRecoveredIssues(
    liveScope: StorageScope,
    retainedSessionId: string,
    params: GetIssuesParams,
  ): Promise<GetIssuesResult> {
    const retainedScope = this.#assertRecoveryScope(liveScope, retainedSessionId);
    return this.#storage.issues.list(retainedScope, params);
  }

  async getRecoveredIssueTrace(
    liveScope: StorageScope,
    retainedSessionId: string,
    params: GetIssueTraceParams,
  ): Promise<GetIssueTraceResult> {
    const retainedScope = this.#assertRecoveryScope(liveScope, retainedSessionId);
    try {
      return await this.#storage.issues.trace(retainedScope, params);
    } catch (error) {
      if (error instanceof StorageError && error.code === "STORAGE_SCOPE_DENIED") {
        return { status: "not-found", issueId: params.issueId, ...retainedScope };
      }
      throw error;
    }
  }

  #assertRecoveryAvailable(liveScope: StorageScope): StorageScope {
    const authorized = this.assertAuthorized(liveScope);
    if (this.#storage.mode !== "persistent") {
      throw new StorageError(
        "STORAGE_RECOVERY_UNAVAILABLE",
        "Retained scope recovery requires persistent storage",
      );
    }
    return authorized;
  }

  #assertRecoveryScope(liveScope: StorageScope, retainedSessionId: string): StorageScope {
    const authorized = this.#assertRecoveryAvailable(liveScope);
    const sessionId = normalizeStorageSessionId(retainedSessionId);
    const retainedScope = { projectId: authorized.projectId, sessionId };
    if (this.#liveScopes.has(sessionId) || !this.#storage.hasScope(retainedScope)) {
      throw new StorageError("STORAGE_NOT_FOUND", "Retained storage scope is not available");
    }
    return retainedScope;
  }
}

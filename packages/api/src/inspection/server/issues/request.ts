import {isInspectionAnnotationMethod, GetInspectionAnnotationParamsSchema, HandleInspectionAnnotationParamsSchema, ReplyInspectionAnnotationParamsSchema, InspectionAnnotationResultSchema} from '@dancingai/inspection-contracts/protocol';
import {
  type CreateReviewIssueCaptureResult,
  type CreateReviewIssueParams,
  type CreateReviewIssueResult,
  DEFAULT_PERSISTENT_ISSUE_SCOPE_LIMIT,
  type GetIssueScreenshotResult,
  isGetIssueScreenshotResult,
  type GetIssueTraceResult,
  type GetPersistentIssueScopesResult,
  type GetPersistentIssuesResult,
  type GetPersistentIssueTraceResult,
  type IssueCaptureReceipt,
  type IssueRecord,
  isCreateReviewIssueCaptureResult,
  isCreateReviewIssueResult,
  isGetIssuesResult,
  isGetIssueTraceResult,
  isGetPersistentIssueScopesResult,
  isGetPersistentIssuesResult,
  isGetPersistentIssueTraceResult,
  isGetRecentTimelineResult,
  isIssueMethod,
  isJsonValue,
  isPersistentIssueMethod,
  isPromoteIssueCaptureResult,
  isPromoteIssueResult,
  isResolveIssueResult,
  type PromoteIssueCaptureResult,
  type PromoteIssueResult,
  type ResolveIssueResult,
  RPC_METHODS,
  type RpcRequest,
  type RpcResponse,
  rpcFailure,
  rpcSuccess,
  validateIssueRequest,
  validatePersistentIssueRequest,
  validateReviewRequest,
} from "@dancingai/inspection-contracts/protocol";
import {validateStoredReferenceImages} from "../storage/reference-images.js";
import {type GetIssueReferenceImageResult, isGetIssueReferenceImageResult} from "@dancingai/inspection-contracts/protocol";
import type {StoredReferenceImage} from "../storage/types.js";
import { validateStoredScreenshot } from "../storage/screenshot.js";
import { StorageError } from "../storage/errors.js";
import type { StoredScreenshot, StorageScope } from "../storage/types.js";
import { isRuntimeCallFailure, type IssueRpcApplication, type IssueRpcApplicationOptions } from "./application.js";
import type { IssueCreationState } from "./creation-state.js";
import {
  createIssueCreateDiagnosticError,
  emitIssueCreateDiagnostic,
  IssueCreateDiagnosticError,
  mapIssueCreateStorageFailure,
} from "./diagnostics.js";

/**
 * @aiPurpose Binds each Issue request to its runtime and storage authority while sharing creation state.
 * @aiUsage Construct once per application; each handle call retains its dependencies across queue waits.
 */
export function createIssueRequestHandler(
  options: IssueRpcApplicationOptions,
  creations: IssueCreationState,
): IssueRpcApplication["handle"] {
  return async function handle(request, runtime, storage = options.storage) {
    if (isInspectionAnnotationMethod(request.method)) return handleAnnotationRequest(request);
    if (request.method === RPC_METHODS.promoteIssue) return handlePromoteIssueRequest(request);
    if (isPersistentIssueMethod(request.method)) return handlePersistentIssueRequest(request);
    if (isIssueMethod(request.method)) return handleIssueRequest(request);
    return rpcFailure(request.id, "METHOD_NOT_FOUND", "Unsupported Server Issue method");

    async function handleAnnotationRequest(request: RpcRequest): Promise<RpcResponse<unknown>> {
      const sessionId = request.sessionId, projectId = sessionId && options.sessions.getProjectId(sessionId);
      if (!sessionId || !projectId) return rpcFailure(request.id, 'SESSION_NOT_FOUND', 'Annotation scope is unavailable');
      const scope = {projectId, sessionId};
      try {
        let issueId: string, result: unknown;
        if (request.method === RPC_METHODS.getInspectionAnnotation) {
          const parsed = GetInspectionAnnotationParamsSchema.safeParse(request.params);
          if (!parsed.success) return rpcFailure(request.id, 'INVALID_PARAMS', 'Invalid Annotation read');
          issueId = parsed.data.issueId;
          if (!storage.readAnnotation) result = {status: 'unavailable', message: 'Native Annotation reads are unavailable'};
          else {const value = await storage.readAnnotation(scope, issueId); result = value ? {status: 'found', value} : {status: 'not-found'};}
        } else if (request.method === RPC_METHODS.handleInspectionAnnotation) {
          const parsed = HandleInspectionAnnotationParamsSchema.safeParse(request.params);
          if (!parsed.success) return rpcFailure(request.id, 'INVALID_PARAMS', 'Invalid Annotation handling');
          issueId = parsed.data.issueId;
          result = storage.handleAnnotation ? await storage.handleAnnotation(scope, issueId, parsed.data.request) : {status: 'unavailable', message: 'Native handling is unavailable'};
        } else {
          const parsed = ReplyInspectionAnnotationParamsSchema.safeParse(request.params);
          if (!parsed.success) return rpcFailure(request.id, 'INVALID_PARAMS', 'Invalid Annotation reply');
          issueId = parsed.data.issueId;
          result = storage.replyAnnotation ? await storage.replyAnnotation(scope, issueId, parsed.data.request) : {status: 'unavailable', message: 'Native replies are unavailable'};
        }
        return rpcSuccess(request.id, InspectionAnnotationResultSchema.parse({scope, issueId, result}));
      } catch (error) {return issueFailure(request.id, error);}
    }

    async function handlePersistentIssueRequest(
      request: RpcRequest,
    ): Promise<RpcResponse<unknown>> {
      const validated = validatePersistentIssueRequest(request);
      if (!validated.ok) {
        return rpcFailure(
          request.id,
          validated.error.code,
          validated.error.message,
          validated.error.data,
        );
      }
      const sessionId = request.sessionId;
      if (!sessionId) return rpcFailure(request.id, "INVALID_PARAMS", "sessionId is required");
      const projectId = options.sessions.getProjectId(sessionId);
      if (!projectId) {
        return rpcFailure(request.id, "SESSION_NOT_FOUND", `Session not found: ${sessionId}`);
      }
      const authorization = { projectId, sessionId };

      try {
        switch (validated.method) {
          case RPC_METHODS.getPersistentIssueScopes: {
            const page = await storage.listRecoveryScopes(authorization, {
              ...(validated.params.limit === undefined ? {} : { limit: validated.params.limit }),
              ...(validated.params.cursor === undefined ? {} : { cursor: validated.params.cursor }),
            });
            const result: GetPersistentIssueScopesResult = {
              status: page.scopes.length === 0 ? "empty" : page.truncated ? "truncated" : "found",
              authorization,
              limit: validated.params.limit ?? DEFAULT_PERSISTENT_ISSUE_SCOPE_LIMIT,
              scopes: page.scopes.map((scope) => ({
                selector: { retainedSessionId: scope.sessionId },
                scope: { projectId: scope.projectId, sessionId: scope.sessionId },
                issueCount: scope.issueCount,
                oldestIssueAt: scope.oldestIssueAt,
                newestIssueAt: scope.newestIssueAt,
              })),
              ...(page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor }),
              truncated: page.truncated,
            };
            if (!isGetPersistentIssueScopesResult(result, validated.params, sessionId)) {
              throw new StorageError(
                "STORAGE_READ_FAILED",
                "Persistent Issue scope list is invalid",
              );
            }
            return rpcSuccess(request.id, result);
          }
          case RPC_METHODS.getPersistentIssues: {
            const { selector, ...params } = validated.params;
            const retainedScope = { projectId, sessionId: selector.retainedSessionId };
            const stored = await storage.listRecoveredIssues(
              authorization,
              selector.retainedSessionId,
              params,
            );
            if (stored.status === "unavailable") {
              throw new StorageError(
                "STORAGE_RECOVERY_UNAVAILABLE",
                "Persistent Issue list is unavailable",
              );
            }
            const result: GetPersistentIssuesResult = {
              status: stored.status,
              authorization,
              selector,
              retainedScope,
              limit: stored.limit,
              issues: stored.issues,
              ...(stored.nextCursor === undefined ? {} : { nextCursor: stored.nextCursor }),
              truncated: stored.truncated,
            };
            if (!isGetPersistentIssuesResult(result, validated.params, sessionId)) {
              throw new StorageError("STORAGE_READ_FAILED", "Persistent Issue list is invalid");
            }
            return rpcSuccess(request.id, result);
          }
          case RPC_METHODS.getPersistentIssueTrace: {
            const { selector, ...params } = validated.params;
            const retainedScope = { projectId, sessionId: selector.retainedSessionId };
            const stored = await storage.getRecoveredIssueTrace(
              authorization,
              selector.retainedSessionId,
              params,
            );
            if (stored.status === "unavailable") {
              throw new StorageError(
                "STORAGE_RECOVERY_UNAVAILABLE",
                "Persistent Issue trace is unavailable",
              );
            }
            const result: GetPersistentIssueTraceResult =
              stored.status === "found"
                ? { status: "found", authorization, selector, retainedScope, trace: stored.trace }
                : {
                    status: "not-found",
                    reason: "issue-not-found",
                    authorization,
                    selector,
                    issueId: params.issueId,
                  };
            if (!isGetPersistentIssueTraceResult(result, validated.params, sessionId)) {
              throw new StorageError("STORAGE_READ_FAILED", "Persistent Issue trace is invalid");
            }
            return rpcSuccess(request.id, result);
          }
        }
      } catch (error) {
        return persistentIssueFailure(request.id, validated, authorization, error);
      }
    }

    function persistentIssueFailure(
      requestId: string,
      validated: ReturnType<typeof validatePersistentIssueRequest> & { ok: true },
      authorization: StorageScope,
      error: unknown,
    ): RpcResponse<unknown> {
      if (error instanceof StorageError && error.code === "STORAGE_SCOPE_DENIED") {
        return rpcFailure(requestId, "SESSION_NOT_FOUND", "Session scope is not available");
      }
      const isRetainedScopeMissing =
        error instanceof StorageError && error.code === "STORAGE_NOT_FOUND";
      const unavailableCode =
        error instanceof StorageError &&
        error.code === "STORAGE_RECOVERY_UNAVAILABLE" &&
        options.storageMode === "volatile"
          ? "persistent-storage-disabled"
          : "persistent-recovery-unavailable";
      const unavailableMessage =
        unavailableCode === "persistent-storage-disabled"
          ? "Persistent storage is disabled"
          : "Persistent Issue recovery is unavailable";

      switch (validated.method) {
        case RPC_METHODS.getPersistentIssueScopes: {
          const result: GetPersistentIssueScopesResult = {
            status: "unavailable",
            code: unavailableCode,
            message: unavailableMessage,
            authorization,
          };
          return isGetPersistentIssueScopesResult(result, validated.params, authorization.sessionId)
            ? rpcSuccess(requestId, result)
            : rpcFailure(requestId, "INTERNAL_ERROR", "Persistent Issue recovery failed");
        }
        case RPC_METHODS.getPersistentIssues: {
          const result: GetPersistentIssuesResult = isRetainedScopeMissing
            ? {
                status: "not-found",
                reason: "retained-scope-not-found",
                authorization,
                selector: validated.params.selector,
              }
            : {
                status: "unavailable",
                code: unavailableCode,
                message: unavailableMessage,
                authorization,
                selector: validated.params.selector,
              };
          return isGetPersistentIssuesResult(result, validated.params, authorization.sessionId)
            ? rpcSuccess(requestId, result)
            : rpcFailure(requestId, "INTERNAL_ERROR", "Persistent Issue recovery failed");
        }
        case RPC_METHODS.getPersistentIssueTrace: {
          const result: GetPersistentIssueTraceResult = isRetainedScopeMissing
            ? {
                status: "not-found",
                reason: "retained-scope-not-found",
                authorization,
                selector: validated.params.selector,
                issueId: validated.params.issueId,
              }
            : {
                status: "unavailable",
                code: unavailableCode,
                message: unavailableMessage,
                authorization,
                selector: validated.params.selector,
              };
          return isGetPersistentIssueTraceResult(result, validated.params, authorization.sessionId)
            ? rpcSuccess(requestId, result)
            : rpcFailure(requestId, "INTERNAL_ERROR", "Persistent Issue recovery failed");
        }
      }
    }

    async function handlePromoteIssueRequest(request: RpcRequest): Promise<RpcResponse<unknown>> {
      const validated = validateReviewRequest(request);
      if (!validated.ok) {
        return rpcFailure(request.id, validated.error.code, validated.error.message);
      }
      if (validated.method !== RPC_METHODS.promoteIssue) {
        return rpcFailure(request.id, "METHOD_NOT_FOUND", "Expected an Issue promotion request");
      }
      const sessionId = request.sessionId;
      const projectId =
        sessionId === undefined ? undefined : options.sessions.getProjectId(sessionId);
      if (sessionId === undefined || projectId === undefined) {
        return rpcFailure(request.id, "SESSION_NOT_FOUND", "Session scope is not available");
      }
      const scope = { projectId, sessionId };
      try {
        const result = await creations.run(scope, async (): Promise<PromoteIssueResult> => {
          const captureResult = await runtime.callRuntime<PromoteIssueCaptureResult>(
            sessionId,
            RPC_METHODS.promoteIssueCapture,
            validated.params,
          );
          if (!isPromoteIssueCaptureResult(captureResult, validated.params, scope))
            throw createIssueCreateDiagnosticError("runtime-create-result", "invalid-result");
          if (!("receipt" in captureResult)) return captureResult.result;
          const promoted = captureResult.result;
          const stored = await storeCapturedIssue(scope, promoted, captureResult.receipt);
          const result = { ...stored, promotion: promoted.promotion };
          if (!isPromoteIssueResult(result, validated.params, scope))
            throw createIssueCreateDiagnosticError("stored-result-validation", "invalid-result");
          return result;
        });
        return rpcSuccess(request.id, result);
      } catch (error) {
        return issueFailure(request.id, error);
      }
    }

    async function handleIssueRequest(request: RpcRequest): Promise<RpcResponse<unknown>> {
      const validated = validateIssueRequest(request);
      if (!validated.ok) {
        return rpcFailure(
          request.id,
          validated.error.code,
          validated.error.message,
          validated.error.data,
        );
      }
      const sessionId = request.sessionId;
      if (!sessionId) return rpcFailure(request.id, "INVALID_PARAMS", "sessionId is required");
      const projectId = options.sessions.getProjectId(sessionId);
      if (!projectId) {
        return rpcFailure(request.id, "SESSION_NOT_FOUND", `Session not found: ${sessionId}`);
      }
      const scope = { projectId, sessionId };

      try {
        switch (validated.method) {
          case RPC_METHODS.createReviewIssue: {
            try {
              return rpcSuccess(
                request.id,
                await creations.run(scope, () =>
                  createAndStoreReviewIssue(scope, validated.params),
                ),
              );
            } catch (error) {
              const response = issueFailure(request.id, error);
              if (isIssueCreateInternalFailure(response, error)) {
                emitIssueCreateDiagnostic(options.issueDiagnosticSink, {
                  requestId: request.id,
                  clientMutationId: validated.params.clientMutationId,
                  sessionId,
                  storageMode: options.storageMode,
                  error,
                  ...(validated.params.selection.target.componentId === undefined
                    ? {}
                    : { componentId: validated.params.selection.target.componentId }),
                });
              }
              return response;
            }
          }
          case RPC_METHODS.getIssues: {
            const result = await storage.listIssues(scope, validated.params);
            assertResultProject(result, projectId);
            if (!isGetIssuesResult(result, validated.params, sessionId)) {
              throw new StorageError("STORAGE_READ_FAILED", "Stored Issue list is invalid");
            }
            return rpcSuccess(request.id, result);
          }
          case RPC_METHODS.getIssueTrace: {
            const result = await storage.getIssueTrace(scope, validated.params);
            assertIssueTraceProject(result, projectId);
            if (!isGetIssueTraceResult(result, validated.params, sessionId)) {
              throw new StorageError("STORAGE_READ_FAILED", "Stored Issue trace is invalid");
            }
            return rpcSuccess(request.id, result);
          }
          case RPC_METHODS.resolveIssue: {
            const result = await storage.resolveIssue(scope, validated.params);
            assertResolutionProject(result, projectId);
            if (!isResolveIssueResult(result, validated.params, sessionId)) {
              throw new StorageError("STORAGE_WRITE_FAILED", "Stored Issue resolution is invalid");
            }
            return rpcSuccess(request.id, result);
          }
          case RPC_METHODS.getRecentTimeline: {
            const result = await storage.recentTimeline(scope, validated.params);
            assertResultProject(result, projectId);
            if (!isGetRecentTimelineResult(result, validated.params, sessionId)) {
              throw new StorageError("STORAGE_READ_FAILED", "Stored timeline result is invalid");
            }
            return rpcSuccess(request.id, result);
          }
        }
      } catch (error) {
        return issueFailure(request.id, error);
      }
    }

    /** Composes Core's ordered Issue and lifecycle facts into one Server storage mutation. */
    async function createAndStoreReviewIssue(
      scope: StorageScope,
      params: CreateReviewIssueParams,
    ): Promise<CreateReviewIssueResult> {
      const captureResult = await runIssueCreateStage("runtime-create-result", () =>
        runtime.callRuntime<CreateReviewIssueCaptureResult>(
          scope.sessionId,
          RPC_METHODS.createReviewIssueCapture,
          params,
        ),
      );
      if (!isCreateReviewIssueCaptureResult(captureResult, params, scope))
        throw createIssueCreateDiagnosticError("runtime-create-result", "invalid-result");
      if (!("receipt" in captureResult)) return captureResult.result;
      const stored = await storeCapturedIssue(scope, captureResult.result, captureResult.receipt);
      if (!isCreateReviewIssueResult(stored, params, scope.sessionId))
        throw createIssueCreateDiagnosticError("stored-result-validation", "invalid-result");
      return stored;
    }

    async function storeCapturedIssue(
      scope: StorageScope,
      result: Extract<CreateReviewIssueResult, { issue: IssueRecord }>,
      receipt: IssueCaptureReceipt,
    ): Promise<CreateReviewIssueResult> {
      // Only read already-captured bytes; never re-collect evidence or reconstruct lifecycle facts.
      const referenceImages = await readOriginalReferenceImages(scope, result.issue);
      const screenshots = await readOriginalScreenshot(scope, result.issue);
      const stored = await runIssueCreateStage("storage-commit", () =>
        storage.createIssue(scope, result.issue, [...receipt.events, receipt.lifecycle], screenshots, referenceImages, receipt.annotation as import("../storage/annotation.js").RetainedAnnotation | undefined),
      );
      if (stored.status === "created" || stored.status === "existing") {
        assertIssueProject(stored.issue, scope.projectId);
        return {
          status: result.status === "existing" ? "existing" : stored.status,
          issue: stored.issue,
        };
      }
      assertResultProject(stored, scope.projectId);
      return stored;
    }

    async function readOriginalReferenceImages(scope: StorageScope, issue: IssueRecord): Promise<StoredReferenceImage[]> {
      if (!issue.referenceImages?.length || await getStoredIssue(scope, issue.id)) return [];
      const images: StoredReferenceImage[] = [];
      for (const image of issue.referenceImages) {
        const params = {issueId: issue.id, referenceId: image.id, expectedRevision: issue.revision};
        const value = await runtime.callRuntime<GetIssueReferenceImageResult>(scope.sessionId, RPC_METHODS.getIssueReferenceImage, params);
        if (!isGetIssueReferenceImageResult(value, params, scope.sessionId) || value.status !== "found" || value.projectId !== scope.projectId) throw new TypeError("Original user image unavailable before Issue persistence; recover the original mutation");
        images.push(value);
      }
      return validateStoredReferenceImages(images, issue);
    }

    async function readOriginalScreenshot(scope: StorageScope, issue: IssueRecord): Promise<StoredScreenshot[]> {
      const capture = issue.evidence.screenshot;
      if (capture.status !== "captured" || await getStoredIssue(scope, issue.id)) return [];
      const images: StoredScreenshot[] = [];
      // Preview references promise original bytes. Missing bytes leave the original create
      // outcome unknown to the caller; neither a partial atomic commit nor recapture is allowed.
      const frozenPreview = capture.references.some(ref => ref.role !== undefined);
      for (const ref of capture.references.slice(0, 3)) {
        try {
          const params = { issueId: issue.id, referenceId: ref.id };
          const value = await runtime.callRuntime<GetIssueScreenshotResult>(scope.sessionId, RPC_METHODS.getIssueScreenshot, params);
          if (!isGetIssueScreenshotResult(value, params, scope.sessionId) || value.status !== "found" || value.projectId !== scope.projectId || value.capturedAt !== ref.capturedAt) throw new TypeError("Original preview screenshot unavailable");
          images.push(validateStoredScreenshot(value, issue));
        } catch (error) { if (frozenPreview) throw error; }
      }
      return images;
    }

    async function getStoredIssue(
      scope: StorageScope,
      issueId: string,
    ): Promise<IssueRecord | undefined> {
      try {
        const result = await storage.getIssueTrace(scope, { issueId, limit: 1 });
        if (!isGetIssueTraceResult(result, { issueId, limit: 1 }, scope.sessionId)) {
          throw createIssueCreateDiagnosticError("storage-validation", "invalid-result");
        }
        assertIssueTraceProject(result, scope.projectId);
        return result.status === "found" ? result.trace.issue : undefined;
      } catch (error) {
        // Realm-local IDs in other scopes must not block creation in this scope.
        if (error instanceof StorageError && error.code === "STORAGE_SCOPE_DENIED")
          return undefined;
        throw error;
      }
    }

    async function runIssueCreateStage<T>(
      stage: "runtime-create-result" | "storage-commit",
      operation: () => Promise<T>,
    ): Promise<T> {
      try {
        return await operation();
      } catch (error) {
        if (
          isRuntimeCallFailure(error) ||
          error instanceof IssueCreateDiagnosticError ||
          (error instanceof StorageError && error.code === "STORAGE_SCOPE_DENIED")
        ) {
          throw error;
        }
        throw mapIssueCreateStorageFailure(stage, error);
      }
    }
  };
}

function issueFailure(requestId: string, error: unknown): RpcResponse<unknown> {
  if (isRuntimeCallFailure(error)) {
    return isJsonValue(error.data)
      ? rpcFailure(requestId, error.code, error.message, error.data)
      : rpcFailure(requestId, error.code, error.message);
  }
  if (error instanceof StorageError) {
    return error.code === "STORAGE_SCOPE_DENIED"
      ? rpcFailure(requestId, "SESSION_NOT_FOUND", "Session scope is not available")
      : rpcFailure(requestId, "INTERNAL_ERROR", "Issue storage operation failed");
  }
  if (error instanceof IssueCreateDiagnosticError) {
    return rpcFailure(requestId, "INTERNAL_ERROR", "Issue storage operation failed");
  }
  if (error instanceof TypeError) return rpcFailure(requestId, "INVALID_PARAMS", error.message);
  return rpcFailure(requestId, "INTERNAL_ERROR", "Issue storage operation failed");
}

function isIssueCreateInternalFailure(response: RpcResponse<unknown>, error: unknown): boolean {
  return (
    !isRuntimeCallFailure(error) &&
    !(error instanceof StorageError && error.code === "STORAGE_SCOPE_DENIED") &&
    !response.ok &&
    response.error.code === "INTERNAL_ERROR" &&
    response.error.message === "Issue storage operation failed"
  );
}

function assertIssueProject(issue: IssueRecord, projectId: string): void {
  if (issue.scope.projectId !== projectId) {
    throw new StorageError("STORAGE_SCOPE_DENIED", "Issue project does not match the session");
  }
}

function assertResultProject(result: { projectId: string }, projectId: string): void {
  if (result.projectId !== projectId) {
    throw new StorageError("STORAGE_SCOPE_DENIED", "Stored project does not match the session");
  }
}

function assertIssueTraceProject(result: GetIssueTraceResult, projectId: string): void {
  if (result.status === "found") assertIssueProject(result.trace.issue, projectId);
  else assertResultProject(result, projectId);
}

function assertResolutionProject(result: ResolveIssueResult, projectId: string): void {
  if (result.status === "updated" || result.status === "unchanged") {
    assertIssueProject(result.issue, projectId);
  } else assertResultProject(result, projectId);
}

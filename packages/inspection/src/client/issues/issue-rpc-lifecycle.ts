import {GetInspectionAnnotationParamsSchema, HandleInspectionAnnotationParamsSchema, ReplyInspectionAnnotationParamsSchema, InspectionAnnotationResultSchema} from '@dancingai/inspection-contracts/protocol';
import {runtimeIssue, type RuntimeAnnotation} from '../../runtime/core/issue/annotation.js';
/** @aiPurpose Bind original Issue mutations and frozen selection previews to one trusted Runtime session. */
import { isGetIssueReferenceImageParams, isGetIssueReferenceImageResult, type GetIssueReferenceImageResult } from "@dancingai/inspection-contracts/protocol";
import {
  isReadNetworkEvidenceParams,
  NETWORK_EVIDENCE_CAPABILITY,
  type CreateReviewIssueParams,
  type CaptureReviewPreviewParams,
  type CaptureReviewPreviewResult,
  isCaptureReviewPreviewParams,
  isCaptureReviewPreviewResult,
  type GetIssuesParams,
  type GetIssueTraceParams,
  type GetRecentTimelineParams,
  type IssueTrace,
  isCreateReviewIssueCaptureResult,
  isCreateReviewIssueParams,
  isCreateReviewIssueResult,
  isGetIssuesParams,
  isGetIssuesResult,
  isGetIssueTraceParams,
  isGetIssueTraceResult,
  isGetRecentTimelineParams,
  isGetRecentTimelineResult,
  isResolveIssueParams,
  isResolveIssueResult,
  MAX_ISSUE_EVIDENCE_REFERENCES,
  MAX_TIMELINE_QUERY_LIMIT,
  type ResolveIssueParams,
  RPC_ERROR_CODES,
  RPC_METHODS,
  type TimelineEventType,
} from "@dancingai/inspection-contracts/protocol";
import {
  type ComponentDebugBus,
  type IssueCreateRequest,
  type IssueMutationResult,
  type IssueScopeSource,
  type IssueTraceResult,
  MAX_ISSUE_LIST_LIMIT,
} from "../../runtime/core/index.js";
import { RuntimeRpcHandlerFailure, type RuntimeWsConnection } from "../../transport/index.js";
import { projectCapturePreview } from "../review/capture-preview-projection.js";
import type { ClientReviewCapturePlanner } from "../review/review-capture-planner.js";
import type { ClientRuntimeReviewSessionLifecycle } from "../review/runtime-review-session-lifecycle.js";
import {
  createIssueProtocolProjection,
  isRepresentableCreateError,
} from "./issue-protocol-projection.js";

import { createNetworkEvidenceReader } from "../evidence/network-evidence-reader.js";

const ISSUE_CAPABILITY = "review-issues";
const TIMELINE_CAPABILITY = "timeline";
const DEFAULT_ISSUE_LIMIT = 50;
const DEFAULT_TRACE_LIMIT = 100;
const DEFAULT_TIMELINE_LIMIT = 50;

export interface ClientIssueRpcLifecycleOptions {
  readonly bus: ComponentDebugBus;
  readonly projectId: string;
  readonly planner?: ClientReviewCapturePlanner;
  readonly sessions?: ClientRuntimeReviewSessionLifecycle;
  readonly captureScope?: IssueScopeSource;
}

export interface ClientIssueRpcLifecycle {
  activate(): unknown;
  bindConnection(connection: RuntimeWsConnection): void;
  unbindConnection(): unknown;
  dispose(): unknown;
}

interface Binding {
  readonly connection: RuntimeWsConnection;
  readonly epoch: number;
  readonly readNetwork: ReturnType<typeof createNetworkEvidenceReader>;
  readonly unregister: Array<() => void>;
  unsubscribeLifecycle: () => void;
  terminal: boolean;
  sessionCleared: boolean;
}

/** Projects Core Issue/timeline behavior onto the accepted Phase 7 wire contracts. */
export function createClientIssueRpcLifecycle(
  options: ClientIssueRpcLifecycleOptions,
): ClientIssueRpcLifecycle {
  const projection = createIssueProtocolProjection(options.projectId);
  let active = false;
  let disposed = false;
  let epoch = 0;
  let binding: Binding | undefined;
  let releaseIssueCapability: (() => void) | undefined;
  let releasePreviewCapability: (() => void) | undefined;
  let releaseNetworkCapability: (() => void) | undefined;
  let releaseTimelineCapability: (() => void) | undefined;

  return { activate, bindConnection, unbindConnection, dispose };

  function activate(): unknown {
    if (disposed) throw new Error("Cannot activate disposed Issue RPC lifecycle");
    if (active) return undefined;
    active = true;
    try {
      releaseIssueCapability = options.bus.registerRuntimeCapability(ISSUE_CAPABILITY);
      releasePreviewCapability = options.bus.registerRuntimeCapability("review-capture-preview");
      releaseTimelineCapability = options.bus.registerRuntimeCapability(TIMELINE_CAPABILITY);
      releaseNetworkCapability = options.bus.registerRuntimeCapability(NETWORK_EVIDENCE_CAPABILITY);
      return undefined;
    } catch (error) {
      releaseNetworkCapability?.();
      releaseNetworkCapability = undefined;
      releasePreviewCapability?.();
      releasePreviewCapability = undefined;
      releaseIssueCapability?.();
      releaseTimelineCapability?.();
      releaseIssueCapability = undefined;
      releaseTimelineCapability = undefined;
      active = false;
      return error;
    }
  }

  function bindConnection(connection: RuntimeWsConnection): void {
    if (disposed) throw new Error("Cannot bind a disposed Issue RPC lifecycle");
    if (binding !== undefined) throw new Error("Issue RPC connection is already bound");
    const current: Binding = {
      connection,
      epoch: ++epoch,
      readNetwork: createNetworkEvidenceReader(options.bus, options.captureScope),
      unregister: [],
      unsubscribeLifecycle: () => undefined,
      terminal: false,
      sessionCleared: false,
    };
    binding = current;
    try {
      for (const method of [RPC_METHODS.getInspectionAnnotation, RPC_METHODS.handleInspectionAnnotation, RPC_METHODS.replyInspectionAnnotation]) {
        current.unregister.push(connection.registerHandler(method, input => {
          const sessionId = requireSession(current);
          let issueId: string, result: unknown;
          const wire = (value: RuntimeAnnotation) => {
            const {id: _id, annotation: _annotation, resolution: _resolution, revision: _revision, createdAt: _createdAt, ...context} = projection.mapIssue(runtimeIssue(value));
            return {...value, context};
          };
          if (method === RPC_METHODS.getInspectionAnnotation) {
            const params = GetInspectionAnnotationParamsSchema.parse(input); issueId = params.issueId;
            const value = options.bus.getAnnotation(issueId); result = value ? {status: 'found', value: wire(value)} : {status: 'not-found'};
          } else if (method === RPC_METHODS.handleInspectionAnnotation) {
            const params = HandleInspectionAnnotationParamsSchema.parse(input); issueId = params.issueId;
            const handled = options.bus.handleAnnotation(issueId, params.request);
            result = 'value' in handled ? {...handled, value: wire(handled.value)} : handled;
          } else {
            const params = ReplyInspectionAnnotationParamsSchema.parse(input); issueId = params.issueId;
            const replied = options.bus.replyAnnotation(issueId, params.request);
            result = 'value' in replied ? {...replied, value: wire(replied.value)} : replied;
          }
          assertCurrentSession(current, sessionId);
          return InspectionAnnotationResultSchema.parse({scope: scope(sessionId), issueId, result});
        }));
      }
      current.unregister.push(connection.registerHandler(RPC_METHODS.readNetworkEvidence, (params) => {
        if (!isReadNetworkEvidenceParams(params)) throw new RuntimeRpcHandlerFailure({ code: RPC_ERROR_CODES.invalidParams, message: "Invalid network evidence params" });
        const sessionId = requireSession(current);
        const result = current.readNetwork(params, scope(sessionId));
        assertCurrentSession(current, sessionId);
        return result;
      }));
      current.unregister.push(
        connection.registerHandler(RPC_METHODS.captureReviewPreview, (params) => captureReviewPreview(current, params)),
      );
      current.unregister.push(
        connection.registerHandler(RPC_METHODS.getIssueReferenceImage, (params) => getReferenceImage(current, params)),
      );
      current.unregister.push(
        connection.registerHandler(RPC_METHODS.createReviewIssue, (params) =>
          createReviewIssue(current, params),
        ),
      );
      current.unregister.push(
        connection.registerHandler(RPC_METHODS.createReviewIssueCapture, (params) =>
          createReviewIssue(current, params, true),
        ),
      );
      current.unregister.push(
        connection.registerHandler(RPC_METHODS.getIssues, (params) => getIssues(current, params)),
      );
      current.unregister.push(
        connection.registerHandler(RPC_METHODS.getIssueTrace, (params) =>
          getIssueTrace(current, params),
        ),
      );
      current.unregister.push(
        connection.registerHandler(RPC_METHODS.resolveIssue, (params) =>
          resolveIssue(current, params),
        ),
      );
      current.unregister.push(
        connection.registerHandler(RPC_METHODS.getRecentTimeline, (params) =>
          getRecentTimeline(current, params),
        ),
      );
      current.unsubscribeLifecycle = connection.subscribeLifecycle((observation) => {
        if (!isCurrentBinding(current)) return;
        if (observation.state === "ready") {
          if (current.terminal) return;
          options.bus.setSession(observation.sessionId);
          options.sessions?.replace(observation.sessionId);
        } else {
          current.terminal = true;
          clearBindingSession(current);
          cleanup(current.unregister);
        }
      });
      if (connection.sessionId !== undefined) {
        options.bus.setSession(connection.sessionId);
        options.sessions?.replace(connection.sessionId);
      }
    } catch (error) {
      const cleanupError = unbindConnection();
      throw cleanupError ?? error;
    }
  }

  function unbindConnection(): unknown {
    const current = binding;
    if (current === undefined) return undefined;
    binding = undefined;
    epoch += 1;
    let firstError: unknown;
    try {
      current.unsubscribeLifecycle();
    } catch (error) {
      firstError = error;
    }
    firstError ??= cleanup(current.unregister);
    firstError ??= clearBindingSession(current);
    return firstError;
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    let firstError = unbindConnection();
    try {
      releaseNetworkCapability?.();
      releaseNetworkCapability = undefined;
      releasePreviewCapability?.();
      releasePreviewCapability = undefined;
      releaseIssueCapability?.();
    } catch (error) {
      firstError ??= error;
    }
    try {
      releaseTimelineCapability?.();
    } catch (error) {
      firstError ??= error;
    }
    releaseIssueCapability = undefined;
    releaseTimelineCapability = undefined;
    active = false;
    try {
      options.bus.disposeIssueLifecycle();
    } catch (error) {
      firstError ??= error;
    }
    return firstError;
  }

  function getReferenceImage(current: Binding, value: unknown): GetIssueReferenceImageResult {
    if (!isGetIssueReferenceImageParams(value)) throw new TypeError("Invalid user image selection");
    const sessionId = requireSession(current);
    const identity = {...value, projectId: options.projectId, sessionId};
    const issue = options.bus.getIssue(value.issueId);
    if (!issue) return {status: "not-found", ...identity};
    if (issue.version + 1 !== value.expectedRevision) return {status: "conflict", actualRevision: issue.version + 1, ...identity};
    const image = options.bus.getIssueReferenceImage(value.issueId, value.referenceId);
    const result: GetIssueReferenceImageResult = image ? {status: "found", ...identity, image} : {status: "unavailable", reason: "artifact-unavailable", ...identity};
    if (!isGetIssueReferenceImageResult(result, value, sessionId)) throw new TypeError("Invalid user image result");
    return result;
  }

  async function captureReviewPreview(current: Binding, value: unknown): Promise<CaptureReviewPreviewResult> {
    if (!isCaptureReviewPreviewParams(value)) throw new TypeError("Invalid capture preview params");
    const params: CaptureReviewPreviewParams = structuredClone(value);
    const sessionId = requireSession(current);
    const target = params.selection.target;
    const plan = options.planner?.evaluate(params.selection, {
      includeScreenshot: params.includeScreenshot === true });
    const result = await options.bus.captureReviewPreview({
      projectId: options.projectId, sessionId,
      selectionId: params.selection.selectionId, selectedAt: params.selection.selectedAt,
      ...(params.screenshotRoles ? {screenshotRoles: params.screenshotRoles} : {}),
      target: target.type === "region" ? { type: "region", rect: target.rect } : target,
      ...(target.componentId === undefined ? {} : { componentId: target.componentId }),
      includeScreenshot: params.includeScreenshot === true,
      ...(plan === undefined ? {} : { evidence: options.planner!.toCoreEvidence(plan) }),
    }, options.captureScope);
    assertCurrentSession(current, sessionId);
    const projected = projectCapturePreview(result, params, scope(sessionId));
    if (!isCaptureReviewPreviewResult(projected, params, scope(sessionId))) throw invalidIssueResult(RPC_METHODS.captureReviewPreview);
    return projected;
  }

  async function createReviewIssue(
    current: Binding,
    value: unknown,
    capture = false,
  ): Promise<unknown> {
    if (!isCreateReviewIssueParams(value)) throw new TypeError("Invalid review Issue params");
    const sessionId = requireSession(current);
    const params: CreateReviewIssueParams = value;
    const selection = params.selection;
    const target = selection.target;
    const planner = options.planner;
    const plan = params.previewId === undefined ? planner?.evaluate(selection, {
      includeScreenshot: params.includeScreenshot === true,
    }) : undefined;
    const request: IssueCreateRequest = {
      clientMutationId: params.clientMutationId,
      ...(params.previewId === undefined ? {} : { previewId: params.previewId, selectionId: selection.selectionId, selectedAt: selection.selectedAt }),
      projectId: options.projectId,
      sessionId,
      type: "manual_review",
      ...(target.componentId === undefined ? {} : { componentId: target.componentId }),
      target: target.type === "region" ? { type: "region", rect: target.rect } : target,
      annotation: params.annotation,
      ...(params.referenceImages === undefined ? {} : {referenceImages: structuredClone(params.referenceImages)}),
      includeScreenshot: params.includeScreenshot === true,
      evidence:
        plan === undefined || planner === undefined
          ? {
              state: true,
              visual: true,
              operations: true,
              timeline: true,
              browser: true,
              timelineLimit: MAX_ISSUE_EVIDENCE_REFERENCES,
            }
          : planner.toCoreEvidence(plan),
    };
    const result = await options.bus.createReviewIssue(request, options.captureScope);
    assertCurrentSession(current, sessionId);
    let projected: unknown;
    if (result.status === "created" || result.status === "existing") {
      projected = { status: result.status, issue: projection.mapIssue(result.issue) };
    } else if (result.status === "not-found") {
      projected = { status: "not-found", componentId: result.componentId, ...scope(sessionId) };
    } else if (result.status === "conflict") {
      throw new RuntimeRpcHandlerFailure({
        code: RPC_ERROR_CODES.internalError,
        message: `Issue mutation conflict: ${result.reason}`,
      });
    } else if (isRepresentableCreateError(result.error.code)) {
      projected = projection.unavailable(sessionId, result.error.code, result.error.message);
    } else {
      throw new Error(`Core Issue creation failed: ${result.error.code}: ${result.error.message}`);
    }
    if (!isCreateReviewIssueResult(projected, params, sessionId)) {
      throw invalidIssueResult(RPC_METHODS.createReviewIssue);
    }
    if (capture) {
      const captured = {
        result: projected,
        ...(result.status === "created" || result.status === "existing"
          ? { receipt: {...projection.mapCaptureReceipt(result.issue, result.lifecycle), ...(options.bus.getCapturedAnnotation(result.issue.id) ? {annotation: projection.mapAnnotation(options.bus.getCapturedAnnotation(result.issue.id)!)} : {})} }
          : {}),
      };
      if (!isCreateReviewIssueCaptureResult(captured, params, scope(sessionId)))
        throw invalidIssueResult(RPC_METHODS.createReviewIssueCapture);
      if (result.status === "created" || result.status === "existing") options.bus.delegateAnnotation(result.issue.id);
      return captured;
    }
    return projected;
  }

  function getIssues(current: Binding, value: unknown): unknown {
    if (!isGetIssuesParams(value)) throw new TypeError("Invalid Issue list params");
    const sessionId = requireSession(current);
    const params: GetIssuesParams = value;
    const limit = params.limit ?? DEFAULT_ISSUE_LIMIT;
    const result = options.bus.getIssues({
      ...(params.componentId === undefined ? {} : { componentId: params.componentId }),
      ...(params.status === undefined ? {} : { resolved: params.status === "resolved" }),
      // Core cannot filter by severity; fetch the bounded Core page before applying
      // the Protocol-only severity filter so a filtered page is still guard-valid.
      limit: Math.max(limit, MAX_ISSUE_LIST_LIMIT),
    });
    const filteredIssues = result.issues
      .filter(
        (issue) => params.severity === undefined || issue.annotation?.severity === params.severity,
      )
      .map(projection.mapIssueSummary);
    const offset = readIssueCursor(params.cursor);
    const issues = filteredIssues.slice(offset, offset + limit);
    const hasLocalMore = offset + issues.length < filteredIssues.length;
    const truncated =
      issues.length === limit && (hasLocalMore || (result.truncated && offset === 0));
    const projected = {
      status: truncated ? "truncated" : issues.length === 0 ? "empty" : "found",
      ...scope(sessionId),
      limit,
      issues,
      ...(truncated ? { nextCursor: `offset:${offset + limit}` } : {}),
      truncated,
    };
    assertCurrentBinding(current);
    if (!isGetIssuesResult(projected, params, sessionId)) {
      throw invalidIssueResult(RPC_METHODS.getIssues);
    }
    return projected;
  }

  function getIssueTrace(current: Binding, value: unknown): unknown {
    if (!isGetIssueTraceParams(value)) throw new TypeError("Invalid Issue trace params");
    const sessionId = requireSession(current);
    const params: GetIssueTraceParams = value;
    const result: IssueTraceResult = options.bus.getIssueTrace(params.issueId);
    if (result.status === "not-found" || result.status === "disposed") {
      const projected =
        result.status === "not-found"
          ? { status: "not-found", issueId: params.issueId, ...scope(sessionId) }
          : projection.unavailable(
              sessionId,
              "disposed",
              "Issue service is disposed",
              params.issueId,
            );
      assertCurrentBinding(current);
      if (!isGetIssueTraceResult(projected, params, sessionId)) {
        throw invalidIssueResult(RPC_METHODS.getIssueTrace);
      }
      return projected;
    }
    const issue = projection.mapIssue(result.issue);
    const sourceRecords = projection.capturedTimeline(result.issue.evidence.timeline);
    const limit = params.limit ?? DEFAULT_TRACE_LIMIT;
    const ordered = [...sourceRecords].sort((left, right) => left.timestamp - right.timestamp);
    const truncated = ordered.length > limit;
    const events = ordered
      .slice(0, limit)
      .map((record) => projection.mapTimelineEvent(record, sessionId));
    const partial = truncated || result.issue.evidence.timeline.status !== "captured";
    const limitations = partial
      ? projection.collectTimelineLimitations(result.issue.evidence.timeline, "timeline")
      : [];
    const trace: IssueTrace = {
      issue,
      events,
      partial,
      truncated,
      limitations:
        limitations.length > 0
          ? limitations
          : partial
            ? [{ code: "timeline-partial", message: "Timeline evidence is partial" }]
            : [],
    };
    const projected = { status: "found", trace };
    assertCurrentBinding(current);
    if (!isGetIssueTraceResult(projected, params, sessionId)) {
      throw invalidIssueResult(RPC_METHODS.getIssueTrace);
    }
    return projected;
  }

  function resolveIssue(current: Binding, value: unknown): unknown {
    if (!isResolveIssueParams(value)) throw new TypeError("Invalid Issue resolution params");
    const sessionId = requireSession(current);
    const params: ResolveIssueParams = value;
    const result: IssueMutationResult =
      params.action === "resolve"
        ? options.bus.resolveIssue(params.issueId, {
            expectedVersion: Math.max(0, params.expectedRevision - 1),
            ...(params.author === undefined ? {} : { resolvedBy: params.author }),
            ...(params.note === undefined ? {} : { note: params.note }),
          })
        : options.bus.reopenIssue(params.issueId, {
            expectedVersion: Math.max(0, params.expectedRevision - 1),
          });
    if (result.status === "not-found") {
      return validateResolveResult(
        { status: "not-found", issueId: result.issueId, ...scope(sessionId) },
        params,
        sessionId,
        current,
      );
    }
    if (result.status === "error") {
      if (result.error.code === "retained-authority") return validateResolveResult(projection.unavailable(sessionId, "collection-invalidated", result.error.message, params.issueId), params, sessionId, current);
      if (result.error.code === "stale-resolution") {
        const currentIssue = options.bus.getIssue(params.issueId);
        return validateResolveResult(
          {
            status: "conflict",
            reason: "stale-resolution",
            issueId: params.issueId,
            currentRevision:
              currentIssue === undefined ? params.expectedRevision + 1 : currentIssue.version + 1,
            ...scope(sessionId),
          },
          params,
          sessionId,
          current,
        );
      }
      return validateResolveResult(
        projection.unavailable(sessionId, "disposed", result.error.message, params.issueId),
        params,
        sessionId,
        current,
      );
    }
    const issue = projection.mapIssue(result.issue);
    if (result.status === "already-resolved" || result.status === "already-open") {
      return validateResolveResult(
        { status: "unchanged", reason: result.status, issue },
        params,
        sessionId,
        current,
      );
    }
    return validateResolveResult({ status: "updated", issue }, params, sessionId, current);
  }

  function getRecentTimeline(current: Binding, value: unknown): unknown {
    if (!isGetRecentTimelineParams(value)) throw new TypeError("Invalid recent timeline params");
    const sessionId = requireSession(current);
    const params: GetRecentTimelineParams = value;
    const limit = params.limit ?? DEFAULT_TIMELINE_LIMIT;
    const query = options.bus.getRecentTimeline({
      ...(params.componentId === undefined ? {} : { componentId: params.componentId }),
      ...(params.before === undefined
        ? {}
        : params.before <= 0
          ? { until: 0 }
          : { until: timelineUntil(params.before) }),
      limit: params.types === undefined ? limit : MAX_TIMELINE_QUERY_LIMIT,
    });
    const types = params.types === undefined ? undefined : new Set(params.types);
    const filteredEvents = query.records
      .filter(
        (record) =>
          (types === undefined || types.has(record.type as TimelineEventType)) &&
          (params.before === undefined || record.timestamp < params.before),
      )
      .map((record) => projection.mapTimelineEvent(record, sessionId));
    const events = filteredEvents.slice(0, limit);
    const truncated =
      filteredEvents.length > limit ||
      (query.truncated && (types === undefined || filteredEvents.length >= limit));
    const partial = query.partial || query.truncated || truncated;
    const limitations =
      partial || truncated
        ? [
            {
              code: query.partial
                ? "timeline-evicted"
                : truncated
                  ? "timeline-truncated"
                  : "timeline-source-bounded",
              message: "Timeline result is bounded",
            },
          ]
        : [];
    const projected = {
      status: truncated ? "truncated" : events.length === 0 ? "empty" : "found",
      ...scope(sessionId),
      limit,
      events,
      partial,
      truncated,
      limitations,
    };
    assertCurrentBinding(current);
    if (!isGetRecentTimelineResult(projected, params, sessionId)) {
      throw invalidIssueResult(RPC_METHODS.getRecentTimeline);
    }
    return projected;
  }

  function requireSession(current: Binding): string {
    assertCurrentBinding(current);
    const sessionId = current.connection.sessionId;
    if (typeof sessionId !== "string" || sessionId.trim().length === 0) {
      throw new Error("Runtime session is unavailable");
    }
    return sessionId;
  }

  function isCurrentBinding(current: Binding): boolean {
    return !disposed && binding === current && current.epoch === epoch && !current.terminal;
  }

  function assertCurrentBinding(current: Binding): void {
    if (!isCurrentBinding(current)) {
      throw new Error("Issue request belongs to an inactive connection");
    }
  }

  function assertCurrentSession(current: Binding, sessionId: string): void {
    assertCurrentBinding(current);
    if (current.connection.sessionId !== sessionId) {
      throw new Error("Issue request session was replaced");
    }
  }

  function clearBindingSession(current: Binding): unknown {
    if (current.sessionCleared) return undefined;
    current.sessionCleared = true;
    let firstError: unknown;
    try {
      options.bus.setSession(undefined);
    } catch (error) {
      firstError = error;
    }
    try {
      options.sessions?.replace(undefined);
    } catch (error) {
      firstError ??= error;
    }
    return firstError;
  }

  function validateResolveResult(
    projected: unknown,
    params: ResolveIssueParams,
    sessionId: string,
    current: Binding,
  ): unknown {
    assertCurrentBinding(current);
    if (!isResolveIssueResult(projected, params, sessionId)) {
      throw invalidIssueResult(RPC_METHODS.resolveIssue);
    }
    return projected;
  }

  function scope(sessionId: string): { projectId: string; sessionId: string } {
    return { projectId: options.projectId, sessionId };
  }
}

function cleanup(cleanups: Array<() => void>): unknown {
  let firstError: unknown;
  for (const remove of cleanups.splice(0).reverse()) {
    try {
      remove();
    } catch (error) {
      firstError ??= error;
    }
  }
  return firstError;
}

function invalidIssueResult(method: string): TypeError {
  return new TypeError(`Invalid result for ${method}`);
}

function readIssueCursor(cursor: string | undefined): number {
  if (cursor === undefined) return 0;
  const match = /^offset:([1-9][0-9]*)$/.exec(cursor);
  if (match === null) return 0;
  const offset = Number(match[1]);
  return Number.isSafeInteger(offset) ? offset : 0;
}

function timelineUntil(before: number): number {
  return Math.min(Math.max(0, Math.ceil(before) - 1), Number.MAX_SAFE_INTEGER);
}

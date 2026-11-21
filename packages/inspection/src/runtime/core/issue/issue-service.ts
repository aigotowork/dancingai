/** @aiPurpose Coordinate immutable Issues and selection previews under original session and Document authority. */
import { referenceImageMetadata } from "@dancingai/inspection-contracts/values";
import { ReferenceImageStore } from "./reference-image-store.js";
import type { ComponentIndexRecord, IssuePromotionRequest, ReviewScope } from "@dancingai/inspection-contracts/values";
import { createId } from "@dancingai/inspection-contracts/values";
import {
  cloneComponentIndexRecord,
  cloneSourceLocation,
} from "../component/component-index-snapshot.js";
import type { ComponentRegistry } from "../component/component-registry.js";
import {
  cloneTimelineRecord,
  TimelineStore,
  type TimelineStoreOptions,
} from "../timeline-store.js";
import {
  assertIssueOptionalFieldsDefined,
  assertPlainIssueRecord,
  cloneIssue,
  cloneIssueMutationIdentity,
  cloneIssueViewport,
  readIssueId,
  readOptionalIssueText,
  readOptionalIssueLocation,
  sameIssueMutationScope,
} from "./issue-clone.js";
import type {
  ComponentIssueOptions,
  IssueCreateConflictReason,
  IssueCreateRequest,
  IssueCreateResult,
  IssueListFilter,
  IssueListResult,
  IssueMutationIdentity,
  IssueMutationResult,
  IssueMutationScope,
  IssueResolutionRequest,
  IssueScopeCapture,
  IssueScopeSource,
  IssueScreenshotCapturePort,
  IssueScreenshotGetRequest,
  IssueScreenshotGetResult,
  IssueTraceResult,
  IssueType,
  IssueViewport,
  RuntimeIssue,
} from "./issue-contracts.js";
import { captureIssueEvidence, type IssueEvidenceCollectionInput } from "./issue-evidence.js";
import { IssueMutationStore } from "./issue-mutation-store.js";
import {
  fingerprintIssueRequest,
  type NormalizedIssueRequest,
  normalizeIssueRequest,
  normalizeIssueResolutionRequest,
  type PreparedIssueRequest,
  prepareIssueRequest,
} from "./issue-request.js";
import { captureIssueScreenshot, IssueScreenshotStore, type StagedIssueScreenshot } from "./issue-screenshot.js";
import type {
  AuditRunLookupRequest,
  AuditRunLookupResult,
  IssuePromotionCapture,
  IssuePromotionResult,
  RetainAuditRunRequest,
  RetainedAnomaliesResult,
  RetainedAnomalyResult,
  RetainVisualAnomaliesRequest,
  SourceCaptureResult,
  SourceCaptureStamp,
  SourceUnavailableResult,
} from "./retained-source/retained-source-contracts.js";
import { RetainedSourceStore } from "./retained-source/retained-source-store.js";
import {
  cloneSourceCapture,
  cloneSourceScope,
  fingerprintSourcePromotion,
  normalizeSourcePromotion,
  sourceIssueRequest,
} from "./retained-source/retained-source-value.js";
import {
  projectReviewContext,
  type ReviewContextQueryOptions,
  type ReviewContextResult,
} from "./review-context.js";

/**
 * @aiPurpose Add internal Timeline composition to the public scalar Issue options.
 * @aiUsage Construct IssueService privately; external callers configure ComponentDebugBus.issues.
 */
export interface IssueServiceOptions extends ComponentIssueOptions {
  readonly timeline?: TimelineStore;
  readonly timelineOptions?: TimelineStoreOptions;
}

import { IssuePreviewStore, type IssuePreviewRequest, type IssuePreviewResult, type IssuePreviewScreenshot, type RetainedIssuePreview } from "./issue-preview.js";

interface PromotionCommit {
  readonly capture: IssuePromotionCapture;
  readonly fingerprint: string;
  readonly isCurrent: () => boolean;
}

interface InFlightIssueMutation {
  readonly identity: IssueMutationIdentity;
  readonly fingerprint: string;
  readonly promise: Promise<IssueCreateResult>;
}

/**
 * @aiPurpose Own Issue mutation, session lifetime and immutable evidence commit.
 * @aiUsage Compose privately in the Bus with the Registry and narrowly scoped evidence readers.
 */
export class IssueService {
  readonly #registry: ComponentRegistry;
  readonly #stateService: IssueEvidenceCollectionInput["stateService"];
  readonly #operationService: IssueEvidenceCollectionInput["operationService"];
  readonly #visualService: IssueEvidenceCollectionInput["visualService"];
  readonly #timeline: TimelineStore;
  readonly #issues: IssueMutationStore;
  readonly #sources: RetainedSourceStore;
  readonly #referenceImages = new ReferenceImageStore();
  readonly #screenshots = new IssueScreenshotStore();
  readonly #previews: IssuePreviewStore;
  readonly #previewCaptures = new Set<AbortController>();
  readonly #clock: () => number;
  readonly #projectId: string | undefined;
  readonly #route: string | undefined;
  readonly #url: string | undefined;
  readonly #viewport: IssueViewport | undefined;
  readonly #inFlight = new Map<string, InFlightIssueMutation>();
  readonly #screenshotCaptures = new Set<AbortController>();
  #screenshotPort: IssueScreenshotCapturePort | undefined;
  #screenshotPortGeneration = 0;
  #sessionId: string | undefined;
  #sessionEpoch = 0;
  #disposed = false;

  constructor(
    registry: ComponentRegistry,
    stateService?: IssueEvidenceCollectionInput["stateService"],
    operationService?: IssueEvidenceCollectionInput["operationService"],
    visualService?: IssueEvidenceCollectionInput["visualService"],
    options: IssueServiceOptions = {},
  ) {
    this.#registry = registry;
    this.#stateService = stateService;
    this.#operationService = operationService;
    this.#visualService = visualService;
    this.#timeline = options.timeline ?? new TimelineStore(options.timelineOptions);
    this.#issues = new IssueMutationStore(
      options.issueLimit === undefined ? {} : { limit: options.issueLimit },
    );
    this.#clock = options.clock ?? Date.now;
    this.#previews = new IssuePreviewStore(() => this.#now());
    this.#sources = new RetainedSourceStore(options.sources ?? {}, () => this.#now());
    this.#projectId = readOptionalIssueText(options.projectId, "projectId");
    this.#route = readOptionalIssueLocation(options.route, "route");
    this.#url = readOptionalIssueLocation(options.url, "url");
    this.#viewport =
      options.viewport === undefined ? undefined : cloneIssueViewport(options.viewport);
    this.#sessionId = readOptionalIssueText(options.sessionId, "sessionId");
  }

  get timeline(): TimelineStore {
    return this.#timeline;
  }

  get sessionId(): string | undefined {
    return this.#sessionId;
  }

  get disposed(): boolean {
    return this.#disposed;
  }

  setSession(sessionId: string | undefined): void {
    if (this.#disposed) return;
    const next = readOptionalIssueText(sessionId, "sessionId");
    if (next === this.#sessionId) return;
    this.#sessionId = next;
    this.#sessionEpoch += 1;
    this.#timeline.clear();
    this.#issues.expireActive();
    this.#sources.clear();
    this.#abortScreenshotCaptures();
    this.#screenshots.clear();
    this.#referenceImages.clear();
    this.#previews.clear();
    for (const capture of this.#previewCaptures) capture.abort();
  }

  createIssue(
    request: IssueCreateRequest,
    captureScope?: IssueScopeSource,
  ): Promise<IssueCreateResult> {
    return this.#createIssue(request, undefined, undefined, captureScope);
  }

  createReviewIssue(
    request: IssueCreateRequest,
    captureScope?: IssueScopeSource,
  ): Promise<IssueCreateResult> {
    return this.#createIssue(request, "manual_review", undefined, captureScope);
  }

  /** Capture once without claiming a mutation, allocating an Issue or emitting lifecycle history. */
  async captureReviewPreview(input: IssuePreviewRequest, captureScope?: IssueScopeSource): Promise<IssuePreviewResult> {
    if (this.#disposed || this.#sessionId === undefined || this.#projectId === undefined) return { status: "unavailable", reason: "runtime-not-ready" };
    if (this.#previewCaptures.size >= 2) return { status: "unavailable", reason: "capacity-exhausted" };
    const controller = new AbortController();
    const started = this.#now();
    const epoch = this.#sessionEpoch;
    const sessionId = this.#sessionId;
    const generation = this.#registry.generation;
    const portGeneration = this.#screenshotPortGeneration;
    const port = this.#screenshotPort;
    let scope: IssueScopeCapture | undefined;
    this.#previewCaptures.add(controller);
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      // This is a capture request, never a caller-authored mutation or reference image upload.
      assertPlainIssueRecord(input, ["selectionId", "selectedAt", "sessionId", "projectId", "route", "url", "viewport", "type", "componentId", "target", "evidence", "includeScreenshot", "screenshotRoles"], "Preview request");
      const {screenshotRoles, ...previewInput} = input;
      if (Object.hasOwn(input, "screenshotRoles") && (input.includeScreenshot !== true || !Array.isArray(screenshotRoles) || !screenshotRoles.length || screenshotRoles.length > 3 || new Set(screenshotRoles).size !== screenshotRoles.length)) throw new TypeError("Invalid screenshot roles");
      const normalized = normalizeIssueRequest({ ...previewInput, clientMutationId: "preview-capture" });
      if (normalized.selectionId === undefined || normalized.selectedAt === undefined || normalized.selectedAt > started || (normalized.sessionId !== undefined && normalized.sessionId !== sessionId) || (normalized.projectId !== undefined && normalized.projectId !== this.#projectId)) throw new TypeError("Invalid preview selection or scope");
      scope = captureScope?.();
      const request = prepareIssueRequest(normalized, { projectId: this.#projectId, sessionId }, { route: readOptionalIssueLocation(scope?.route ?? this.#route, "route"), url: readOptionalIssueLocation(scope?.url ?? this.#url, "url"), viewport: this.#viewport });
      if (!request.target || !isScopeCurrent(scope)) return { status: "unavailable", reason: "capture-invalidated" };
      if (screenshotRoles?.some(role => !(request.target!.type === "page" ? ["page"] : request.target!.type === "component" ? ["component", "parent", "page"] : ["component", "page"]).includes(role))) throw new TypeError("Invalid screenshot roles");
      let component: ComponentIndexRecord | undefined;
      if (request.componentId !== undefined) {
        const found = this.#registry.getComponentSummary(request.componentId);
        if (found.status !== "found") return { status: "unavailable", reason: "target-unavailable" };
        component = cloneComponentIndexRecord(found.component);
      }
      const evidencePromise = captureIssueEvidence({
        request: { ...request, includeScreenshot: false },
        ...(this.#stateService === undefined ? {} : { stateService: this.#stateService }),
        ...(this.#visualService === undefined ? {} : { visualService: this.#visualService }),
        ...(this.#operationService === undefined ? {} : { operationService: this.#operationService }),
        timeline: this.#timeline, captureStartedAt: started, now: () => this.#now(),
      });
      let imageQueue: Promise<unknown> = Promise.resolve();
      const captureImage = async (role: "component" | "parent" | "page", target: NonNullable<IssueCreateRequest["target"]>, sourceComponentId?: string): Promise<IssuePreviewScreenshot> => {
        const capturedAt = this.#now();
        const captured = await captureIssueScreenshot({ port, projectId: request.projectId, sessionId, target,
          ...(sourceComponentId === undefined ? {} : { componentId: sourceComponentId }),
          ...(request.viewport === undefined ? {} : { viewport: request.viewport }),
          captureStartedAt: capturedAt, signal: controller.signal, now: () => this.#now() });
        return captured.status === "captured"
          ? { role, status: "captured", artifact: captured.artifact, capturedAt, ...(sourceComponentId === undefined ? {} : { sourceComponentId }) }
          : { role, status: "unavailable", reason: captured.status === "unavailable" ? captured.reason : captured.code };
      };
      const image = (...args: Parameters<typeof captureImage>): Promise<IssuePreviewScreenshot> => {
        const next = imageQueue.then(() => captureImage(...args));
        imageQueue = next;
        return next;
      };
      const images: Promise<IssuePreviewScreenshot>[] = [];
      if (request.includeScreenshot) {
        if (request.target.type !== "page" && (!screenshotRoles || screenshotRoles.includes("component"))) images.push(image("component", request.target, request.componentId));
        if (request.target.type === "component" && (!screenshotRoles || screenshotRoles.includes("parent"))) {
          const parent = component?.parentId;
          images.push(parent === undefined ? Promise.resolve({ role: "parent", status: "unavailable", reason: "parent-unavailable" }) : image("parent", { type: "component", componentId: parent }, parent));
        }
        if (!screenshotRoles || screenshotRoles.includes("page")) {
          const location = request.url ?? request.route ?? "current-page";
          // A screenshot target label has its own 512-character contract. The
          // full page location remains unchanged in the retained request scope.
          const anchor = location.length <= 512 ? location : request.target.type === "page" ? request.target.anchor : "current-page";
          images.push(image("page", {type: "page", anchor}));
        }
      }
      const complete = Promise.all([evidencePromise, Promise.all(images)] as const);
      const captured = await Promise.race([complete, new Promise<undefined>(resolve => {
        if (controller.signal.aborted) resolve(undefined);
        else controller.signal.addEventListener("abort", () => resolve(undefined), { once: true });
      })]);
      const documentScope = scope;
      const current = () => !this.#disposed && this.#sessionEpoch === epoch && this.#sessionId === sessionId && isScopeCurrent(documentScope);
      if (captured === undefined || controller.signal.aborted || !current() || this.#registry.generation !== generation || (request.includeScreenshot && this.#screenshotPortGeneration !== portGeneration)) return { status: "unavailable", reason: "capture-invalidated" };
      const [evidence, screenshots] = captured;
      return this.#previews.retain({ capturedAt: started, request, ...(component === undefined ? {} : { component }), evidence, screenshots }, current);
    } catch { return { status: "unavailable", reason: "capture-failed" }; }
    finally { clearTimeout(timeout); this.#previewCaptures.delete(controller); controller.abort(); }
  }

  beginSourceCapture(scope: ReviewScope): SourceCaptureResult {
    const unavailable = this.#sourceScope(scope);
    return (
      unavailable ?? {
        status: "ready",
        capture: {
          scope: cloneSourceScope(scope),
          sessionEpoch: this.#sessionEpoch,
          registryGeneration: this.#registry.generation,
        },
      }
    );
  }

  retainAuditRun(request: RetainAuditRunRequest): AuditRunLookupResult {
    try {
      assertPlainIssueRecord(request, ["capture", "run", "findings"], "Audit retention");
      return this.#sourceCapture(request.capture) ?? this.#sources.retainAudit(request);
    } catch {
      return { status: "unavailable", reason: "invalid-request" };
    }
  }

  getAuditRun(request: AuditRunLookupRequest): AuditRunLookupResult {
    try {
      assertPlainIssueRecord(request, ["scope", "runId", "limit"], "Audit lookup");
      return (
        this.#sourceScope(request.scope) ?? this.#sources.getAudit(request.runId, request.limit)
      );
    } catch {
      return { status: "unavailable", reason: "invalid-request" };
    }
  }

  retainVisualAnomalies(request: RetainVisualAnomaliesRequest): RetainedAnomaliesResult {
    try {
      assertPlainIssueRecord(
        request,
        ["capture", "anomalies", "truncated", "limitations"],
        "Anomaly retention",
      );
      return this.#sourceCapture(request.capture) ?? this.#sources.retainAnomalies(request);
    } catch {
      return { status: "unavailable", reason: "invalid-request" };
    }
  }

  getRetainedAnomaly(scope: ReviewScope, findingId: string): RetainedAnomalyResult {
    try {
      return this.#sourceScope(scope) ?? this.#sources.getAnomaly(findingId);
    } catch {
      return { status: "unavailable", reason: "invalid-request" };
    }
  }

  async promoteIssue(request: IssuePromotionRequest): Promise<IssuePromotionResult> {
    let promotion: IssuePromotionRequest;
    try {
      promotion = normalizeSourcePromotion(request);
    } catch {
      return { status: "unavailable", reason: "invalid-request" };
    }
    const unavailable = this.#sourceScope(promotion.scope);
    if (unavailable !== undefined) return unavailable;
    const fingerprint = fingerprintSourcePromotion(promotion);
    const replay = this.#replay(
      { ...promotion.scope, clientMutationId: promotion.requestId },
      fingerprint,
    );
    if (replay !== undefined) return replay;
    const resolved = this.#sources.resolve(promotion);
    if (resolved.status !== "found") return resolved;
    const issueRequest = sourceIssueRequest(resolved.capture);
    if (issueRequest === undefined)
      return { status: "unavailable", reason: "component-unavailable" };
    return this.#createIssue(issueRequest, undefined, {
      capture: resolved.capture,
      fingerprint,
      isCurrent: resolved.isCurrent,
    });
  }

  #sourceScope(scope: ReviewScope): SourceUnavailableResult | undefined {
    if (this.#disposed) return { status: "unavailable", reason: "disposed" };
    try {
      cloneSourceScope(scope);
    } catch {
      return { status: "unavailable", reason: "invalid-request" };
    }
    if (this.#projectId === undefined)
      return { status: "unavailable", reason: "project-unavailable" };
    if (this.#sessionId === undefined)
      return { status: "unavailable", reason: "session-unavailable" };
    if (scope.projectId !== this.#projectId || scope.sessionId !== this.#sessionId)
      return { status: "unavailable", reason: "scope-mismatch" };
    return undefined;
  }

  #sourceCapture(capture: SourceCaptureStamp): SourceUnavailableResult | undefined {
    const stamp = cloneSourceCapture(capture);
    const unavailable = this.#sourceScope(stamp.scope);
    if (unavailable !== undefined) return unavailable;
    if (
      stamp.sessionEpoch !== this.#sessionEpoch ||
      stamp.registryGeneration !== this.#registry.generation
    )
      return { status: "unavailable", reason: "capture-invalidated" };
    return undefined;
  }

  registerIssueScreenshotCapturePort(port: IssueScreenshotCapturePort): () => void {
    if (port === null || typeof port !== "object" || typeof port.capture !== "function") {
      throw new TypeError("Invalid Issue Screenshot capture port");
    }
    const generation = ++this.#screenshotPortGeneration;
    this.#screenshotPort = port;
    this.#abortScreenshotCaptures();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (this.#screenshotPortGeneration !== generation) return;
      this.#screenshotPort = undefined;
      this.#screenshotPortGeneration += 1;
      this.#abortScreenshotCaptures();
    };
  }

  #createIssue(
    request: IssueCreateRequest,
    typeOverride?: IssueType,
    promotion?: PromotionCommit,
    captureScope?: IssueScopeSource,
  ): Promise<IssueCreateResult> {
    if (this.#disposed) {
      return Promise.resolve(issueError("disposed", "Issue service is disposed"));
    }
    let normalized: NormalizedIssueRequest;
    try {
      normalized = normalizeIssueRequest(request);
      if (typeOverride !== undefined) normalized = { ...normalized, type: typeOverride };
    } catch (error) {
      return Promise.resolve(issueError("invalid-request", messageFor(error)));
    }
    const scope = this.#resolveScope(normalized.projectId, normalized.sessionId);
    if (scope.status !== "ok") return Promise.resolve(scope.result);
    const prepared = prepareIssueRequest(normalized, scope.scope, {
      route: this.#route,
      url: this.#url,
      viewport: this.#viewport,
    });
    const identity: IssueMutationIdentity = {
      clientMutationId: prepared.clientMutationId,
      projectId: prepared.projectId,
      sessionId: prepared.sessionId,
    };
    const fingerprint = promotion?.fingerprint ?? fingerprintIssueRequest(prepared);
    const replay = this.#replay(identity, fingerprint);
    if (replay !== undefined) return replay;
    const preview = prepared.previewId === undefined ? undefined : this.#previews.get(prepared);
    if (prepared.previewId !== undefined && preview === undefined) return Promise.resolve(issueError("preview-unavailable", "Original capture preview is unavailable; explicitly capture a new preview"));
    // The original caller request owns replay identity. Environment defaults are
    // captured once, after replay, and never become a second mutation ledger.
    let capturedScope: IssueScopeCapture | undefined;
    let captureRequest = prepared;
    if (captureScope !== undefined && preview === undefined) {
      try {
        capturedScope = captureScope();
        if (capturedScope.isCurrent() !== true) throw new Error("Issue scope is unavailable");
        captureRequest = prepareIssueRequest(normalized, scope.scope, {
          route: readOptionalIssueLocation(capturedScope.route, "route"),
          url: readOptionalIssueLocation(capturedScope.url, "url"),
          viewport: this.#viewport,
        });
      } catch (error) {
        return Promise.resolve(issueError("collection-invalidated", messageFor(error)));
      }
    }
    if (preview !== undefined) {
      const original = preview.preview.request;
      captureRequest = { ...original, clientMutationId: prepared.clientMutationId,
        ...(prepared.previewId === undefined ? {} : { previewId: prepared.previewId }),
        ...(prepared.annotation === undefined ? {} : { annotation: prepared.annotation }),
        ...(prepared.referenceImages === undefined ? {} : { referenceImages: prepared.referenceImages }) };
    }
    const claim = this.#issues.claim(identity, fingerprint);
    if (!claim.claimed) {
      return Promise.resolve(
        issueError("mutation-capacity", "Issue mutation capacity is fully in flight"),
      );
    }
    for (const issueId of claim.evictedIssueIds) { this.#screenshots.releaseIssue(issueId); this.#referenceImages.release(issueId); }
    const token = {
      // An explicit page Review has no component identity dependency. Preserve
      // session lifetime and screenshot freshness; component/region and retained
      // promotions keep the original registry-generation fence.
      generation:
        preview !== undefined || prepared.target?.type === "page" &&
        prepared.componentId === undefined &&
        promotion === undefined
          ? undefined
          : this.#registry.generation,
      sessionEpoch: this.#sessionEpoch,
      sessionId: scope.scope.sessionId,
      capturedScope,
    };
    const promise = this.#captureAndCommit(captureRequest, identity, token, promotion, preview);
    const inFlight: InFlightIssueMutation = { identity, fingerprint, promise };
    this.#inFlight.set(identity.clientMutationId, inFlight);
    void promise.finally(() => {
      if (this.#inFlight.get(identity.clientMutationId) === inFlight) {
        this.#inFlight.delete(identity.clientMutationId);
      }
    });
    return promise;
  }

  async #captureAndCommit(
    request: PreparedIssueRequest,
    identity: IssueMutationIdentity,
    token: {
      readonly generation: number | undefined;
      readonly sessionEpoch: number;
      readonly sessionId: string;
      readonly capturedScope: IssueScopeCapture | undefined;
    },
    promotion?: PromotionCommit,
    preview?: RetainedIssuePreview,
  ): Promise<IssueCreateResult> {
    const captureStartedAt = preview?.preview.capturedAt ?? this.#now();
    let component: ComponentIndexRecord | undefined = preview?.preview.component;
    if (request.componentId !== undefined && preview === undefined) {
      const summary = this.#registry.getComponentSummary(request.componentId);
      if (summary.status === "not-found") {
        this.#issues.release(identity.clientMutationId);
        return { status: "not-found", componentId: request.componentId };
      }
      component = summary.component;
    }

    const screenshotPort = this.#screenshotPort;
    const screenshotPortGeneration = this.#screenshotPortGeneration;
    const screenshotController = request.includeScreenshot && preview === undefined ? new AbortController() : undefined;
    if (screenshotController !== undefined) this.#screenshotCaptures.add(screenshotController);
    let evidence: Awaited<ReturnType<typeof captureIssueEvidence>>;
    try {
      evidence = preview?.preview.evidence ?? await captureIssueEvidence({
        request,
        ...(this.#stateService === undefined ? {} : { stateService: this.#stateService }),
        ...(this.#visualService === undefined ? {} : { visualService: this.#visualService }),
        ...(this.#operationService === undefined
          ? {}
          : { operationService: this.#operationService }),
        timeline: this.#timeline,
        ...(screenshotPort === undefined ? {} : { screenshotPort }),
        ...(screenshotController === undefined
          ? {}
          : { screenshotSignal: screenshotController.signal }),
        captureStartedAt,
        now: () => this.#now(),
      });
    } finally {
      if (screenshotController !== undefined) this.#screenshotCaptures.delete(screenshotController);
    }
    if (
      !this.#isCurrent(token) ||
      !isScopeCurrent(token.capturedScope) ||
      (promotion !== undefined && !promotion.isCurrent()) ||
      (preview !== undefined && !preview.isCurrent())
    ) {
      if (!this.#disposed && this.#sessionEpoch === token.sessionEpoch) {
        this.#issues.release(identity.clientMutationId);
      }
      return this.#disposed
        ? issueError("disposed", "Issue service is disposed")
        : issueError("collection-invalidated", "Issue evidence changed before commit");
    }
    let screenshot: RuntimeIssue["evidence"]["screenshot"];
    const stagedScreenshots: StagedIssueScreenshot[] = [];
    if (preview !== undefined) {
      for (const image of preview.preview.screenshots) {
        if (image.status !== "captured") continue;
        const stage = this.#screenshots.stage(image.artifact, image.capturedAt, { role: image.role, ...(image.sourceComponentId === undefined ? {} : { sourceComponentId: image.sourceComponentId }) });
        if (stage.status !== "staged") { this.#issues.release(identity.clientMutationId); return issueError("preview-unavailable", "Original preview images cannot be retained"); }
        stagedScreenshots.push(stage.stage);
      }
      if (!this.#screenshots.canCommit(stagedScreenshots)) { this.#issues.release(identity.clientMutationId); return issueError("preview-unavailable", "Original preview image capacity is exhausted"); }
      const missing = preview.preview.screenshots.filter(image => image.status === "unavailable");
      screenshot = !request.includeScreenshot ? { status: "not-requested" } : stagedScreenshots.length === 0
        ? { status: "unavailable", reason: missing[0]?.reason ?? "capture-unavailable" }
        : { status: "captured", value: stagedScreenshots.map(stage => stage.reference), capturedAt: captureStartedAt,
            ...(missing.length ? { partial: true, limitations: missing.map(image => `${image.role}-${image.reason}`) } : {}) };
    } else {
      const preparedScreenshot = this.#prepareScreenshotEvidence(request.includeScreenshot, evidence.screenshot, captureStartedAt,
        screenshotController?.signal.aborted === true || screenshotPortGeneration !== this.#screenshotPortGeneration);
      screenshot = preparedScreenshot.evidence;
      if (preparedScreenshot.stage) stagedScreenshots.push(preparedScreenshot.stage);
    }
    const issue: RuntimeIssue = {
      id: this.#issues.allocateIssueId(),
      ...(preview === undefined ? {} : { previewId: preview.preview.id }),
      mutation: cloneIssueMutationIdentity(identity),
      ...(request.referenceImages?.length ? { referenceImages: request.referenceImages.map(referenceImageMetadata) } : {}),
      sessionId: token.sessionId,
      projectId: request.projectId,
      ...(request.route === undefined ? {} : { route: request.route }),
      ...(request.url === undefined ? {} : { url: request.url }),
      ...(request.viewport === undefined ? {} : { viewport: request.viewport }),
      type: request.type,
      ...(request.target === undefined ? {} : { target: request.target }),
      ...(component === undefined
        ? {}
        : {
            component: cloneComponentIndexRecord(component),
            ...(component.source === undefined
              ? {}
              : { source: cloneSourceLocation(component.source) }),
          }),
      evidence: {
        component:
          component === undefined
            ? { status: "not-requested" }
            : { status: "captured", component: cloneComponentIndexRecord(component) },
        state: evidence.state,
        visual: evidence.visual,
        operations: evidence.operations,
        timeline: evidence.timeline,
        browser: evidence.browser,
        screenshot,
      },
      ...(request.annotation === undefined ? {} : { annotation: request.annotation }),
      timestamp: this.#now(),
      resolved: false,
      resolution: { status: "open" },
      version: 0,
      ...(promotion === undefined ? {} : { promotion: structuredClone(promotion.capture) }),
    };
    if (this.#timeline.disposed) {
      this.#issues.release(identity.clientMutationId);
      return issueError("collection-invalidated", "Issue timeline is disposed");
    }
    const lifecycle = cloneTimelineRecord({
      id: createTimelineId(this.#timeline),
      type: "issue_created",
      ...(request.componentId === undefined ? {} : { componentId: request.componentId }),
      timestamp: issue.timestamp,
      payload: { issueId: issue.id, type: issue.type },
    });
    if (!this.#issues.commit(identity.clientMutationId, issue, lifecycle)) {
      return this.#disposed
        ? issueError("disposed", "Issue service is disposed")
        : issueError("collection-invalidated", "Issue mutation changed before commit");
    }
    for (const stage of stagedScreenshots) this.#screenshots.commit(issue.id, stage);
    this.#referenceImages.commit(issue.id, request.referenceImages ?? []);
    this.#timeline.append(lifecycle);
    return {
      status: "created",
      issue: cloneIssue(issue),
      lifecycle: cloneTimelineRecord(lifecycle),
    };
  }

  #replay(
    identity: IssueMutationIdentity,
    fingerprint: string,
  ): Promise<IssueCreateResult> | undefined {
    const stored = this.#issues.getMutation(identity.clientMutationId);
    if (stored === undefined) return undefined;
    if (!sameIssueMutationScope(stored.identity, identity)) {
      return Promise.resolve(
        mutationConflict("mutation-scope-mismatch", identity.clientMutationId),
      );
    }
    if (stored.fingerprint !== fingerprint) {
      return Promise.resolve(
        mutationConflict("mutation-request-mismatch", identity.clientMutationId),
      );
    }
    if (
      stored.state === "committed" &&
      stored.issue !== undefined &&
      stored.lifecycle !== undefined
    ) {
      return Promise.resolve({
        status: "existing",
        issue: cloneIssue(stored.issue),
        lifecycle: cloneTimelineRecord(stored.lifecycle),
      });
    }
    if (stored.state === "expired") {
      return Promise.resolve(
        mutationConflict("mutation-result-expired", identity.clientMutationId),
      );
    }
    const inFlight = this.#inFlight.get(identity.clientMutationId);
    if (
      inFlight === undefined ||
      inFlight.fingerprint !== fingerprint ||
      !sameIssueMutationScope(inFlight.identity, identity)
    ) {
      return Promise.resolve(
        mutationConflict("mutation-result-expired", identity.clientMutationId),
      );
    }
    return inFlight.promise.then((result) => {
      if (result.status !== "created" && result.status !== "existing") return result;
      return {
        status: "existing",
        issue: cloneIssue(result.issue),
        lifecycle: cloneTimelineRecord(result.lifecycle),
      };
    });
  }

  getCapturedAnnotation(issueId: string) { return this.#issues.getCapturedAnnotation(readIssueId(issueId, 'issueId')); }
  delegateAnnotation(issueId: string) { this.#issues.delegateAnnotation(readIssueId(issueId, 'issueId')); }
  replyAnnotation(issueId: string, input: import('@dancingai/inspection-contracts/values').InspectionReplyRequest) {
    return this.#issues.replyAnnotation(readIssueId(issueId, 'issueId'), input);
  }

  handleAnnotation(issueId: string, input: import('@dancingai/inspection-contracts/values').InspectionHandlingRequest) {
    return this.#issues.handleAnnotation(readIssueId(issueId, "issueId"), input, this.#now());
  }

  /** Common Annotation authority; Runtime session remains capture provenance. */
  getAnnotation(issueId: string) {
    if (this.#disposed) return undefined;
    return this.#issues.getAnnotation(readIssueId(issueId, "issueId"));
  }

  getIssue(issueId: string): RuntimeIssue | undefined {
    if (this.#disposed) return undefined;
    const id = readIssueId(issueId, "issueId");
    return this.#issues.get(id);
  }

  getIssueTrace(issueId: string): IssueTraceResult {
    const id = readIssueId(issueId, "issueId");
    if (this.#disposed) return { status: "disposed", issueId: id };
    const issue = this.#issues.get(id);
    return issue === undefined ? { status: "not-found", issueId: id } : { status: "found", issue };
  }

  /** Return a bounded, read-only projection over the retained Issue/evidence authority. */
  getReviewContext(issueId: string, options?: ReviewContextQueryOptions): ReviewContextResult {
    const id = readIssueId(issueId, "issueId");
    if (this.#disposed) return { status: "unavailable", issueId: id, reason: "disposed" };
    if (this.#projectId === undefined) {
      return { status: "unavailable", issueId: id, reason: "project-unavailable" };
    }
    if (this.#sessionId === undefined) {
      return {
        status: "unavailable",
        issueId: id,
        projectId: this.#projectId,
        reason: "session-unavailable",
      };
    }
    const issue = this.#issues.get(id);
    if (issue === undefined) {
      return {
        status: "not-found",
        issueId: id,
        projectId: this.#projectId,
        sessionId: this.#sessionId,
      };
    }
    if (issue.projectId !== this.#projectId || issue.sessionId !== this.#sessionId) {
      return {
        status: "unavailable",
        issueId: id,
        projectId: this.#projectId,
        sessionId: this.#sessionId,
        reason: "session-mismatch",
      };
    }
    return projectReviewContext(issue, options);
  }

  getIssueReferenceImage(issueId: string, referenceId: string) {
    if (this.#disposed) return undefined;
    return this.#referenceImages.get(readIssueId(issueId, "issueId"), readIssueId(referenceId, "referenceId"));
  }

  getIssueScreenshot(request: IssueScreenshotGetRequest): IssueScreenshotGetResult {
    assertPlainIssueRecord(request, ["issueId", "referenceId"], "Screenshot read request");
    assertIssueOptionalFieldsDefined(request, ["issueId", "referenceId"]);
    const issueId = readIssueId(request.issueId, "issueId");
    const referenceId = readIssueId(request.referenceId, "referenceId");
    if (this.#disposed) return { status: "disposed", issueId, referenceId };
    if (this.#sessionId === undefined) {
      return { status: "unavailable", issueId, referenceId, reason: "session-unavailable" };
    }
    if (this.#issues.get(issueId) === undefined)
      return { status: "not-found", issueId, referenceId };
    const artifact = this.#screenshots.get(issueId, referenceId);
    return artifact === undefined
      ? { status: "not-found", issueId, referenceId }
      : { status: "found", artifact };
  }

  listIssues(filter?: IssueListFilter): IssueListResult {
    if (this.#disposed) return { issues: [], truncated: false };
    return this.#issues.list(filter);
  }

  getIssues(filter?: IssueListFilter): IssueListResult {
    return this.listIssues(filter);
  }

  resolveIssue(issueId: string, options?: IssueResolutionRequest | string): IssueMutationResult {
    return this.#mutateResolution(issueId, true, options);
  }

  reopenIssue(issueId: string, options?: IssueResolutionRequest | string): IssueMutationResult {
    return this.#mutateResolution(issueId, false, options);
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#sessionEpoch += 1;
    this.#abortScreenshotCaptures();
    this.#timeline.dispose();
    this.#sources.dispose();
    this.#issues.dispose();
    this.#screenshots.clear();
    this.#referenceImages.clear();
    this.#previews.clear();
    for (const capture of this.#previewCaptures) capture.abort();
  }

  #mutateResolution(
    issueId: string,
    resolved: boolean,
    options?: IssueResolutionRequest | string,
  ): IssueMutationResult {
    if (this.#disposed) return mutationError("disposed", "Issue service is disposed");
    const id = readIssueId(issueId, "issueId");
    const issue = this.#issues.get(id);
    if (issue === undefined) return { status: "not-found", issueId: id };
    if (this.#issues.isDelegated(id)) return mutationError("retained-authority", "Handling belongs to retained authority");
    const normalized = normalizeIssueResolutionRequest(options);
    if (normalized.expectedVersion !== undefined && normalized.expectedVersion !== issue.version) {
      return mutationError("stale-resolution", "Issue resolution version is stale");
    }
    const already = issue.resolved === resolved;
    if (already) {
      return { status: resolved ? "already-resolved" : "already-open", issue };
    }
    const at = this.#now();
    const updated: RuntimeIssue = {
      ...issue,
      resolved,
      resolution: resolved
        ? {
            status: "resolved",
            resolvedAt: at,
            ...(normalized.resolvedBy === undefined ? {} : { resolvedBy: normalized.resolvedBy }),
            ...(normalized.note === undefined ? {} : { note: normalized.note }),
          }
        : { status: "open" },
      version: issue.version + 1,
    };
    if (!this.#issues.replace(updated))
      return mutationError("disposed", "Issue service is disposed");
    return { status: resolved ? "resolved" : "reopened", issue: cloneIssue(updated) };
  }

  #resolveScope(
    requestedProjectId: string | undefined,
    requestedSessionId: string | undefined,
  ):
    | { readonly status: "ok"; readonly scope: IssueMutationScope }
    | { readonly status: "error"; readonly result: IssueCreateResult } {
    if (this.#projectId === undefined) {
      return {
        status: "error",
        result: issueError("project-unavailable", "Issue project is not available"),
      };
    }
    if (requestedProjectId !== undefined && requestedProjectId !== this.#projectId) {
      return {
        status: "error",
        result: issueError("project-mismatch", "Issue project does not match the runtime"),
      };
    }
    if (
      requestedSessionId !== undefined &&
      this.#sessionId !== undefined &&
      requestedSessionId !== this.#sessionId
    ) {
      return {
        status: "error",
        result: issueError("session-mismatch", "Issue session does not match the active runtime"),
      };
    }
    if (this.#sessionId === undefined && requestedSessionId !== undefined) {
      this.setSession(requestedSessionId);
    }
    if (this.#sessionId === undefined) {
      return {
        status: "error",
        result: issueError("session-unavailable", "Issue session is not available"),
      };
    }
    return {
      status: "ok",
      scope: { projectId: this.#projectId, sessionId: this.#sessionId },
    };
  }

  #isCurrent(token: {
    readonly generation: number | undefined;
    readonly sessionEpoch: number;
    readonly sessionId: string;
  }): boolean {
    return (
      !this.#disposed &&
      (token.generation === undefined || this.#registry.generation === token.generation) &&
      this.#sessionEpoch === token.sessionEpoch &&
      this.#sessionId === token.sessionId
    );
  }

  #now(): number {
    const value = this.#clock();
    return Number.isSafeInteger(value) && value >= 0 ? value : Date.now();
  }

  #abortScreenshotCaptures(): void {
    for (const controller of this.#screenshotCaptures) controller.abort();
    this.#screenshotCaptures.clear();
  }

  #prepareScreenshotEvidence(
    requested: boolean,
    capture: Awaited<ReturnType<typeof captureIssueEvidence>>["screenshot"],
    capturedAt: number,
    stale: boolean,
  ): {
    readonly evidence: RuntimeIssue["evidence"]["screenshot"];
    readonly stage?: StagedIssueScreenshot;
  } {
    if (!requested || capture.status === "not-requested") {
      return { evidence: { status: "not-requested" } };
    }
    if (stale) return { evidence: { status: "unavailable", reason: "stale-capture" } };
    if (capture.status === "unavailable") return { evidence: capture };
    if (capture.status === "error") {
      return { evidence: { status: "error", code: capture.code, message: capture.message } };
    }
    const staged = this.#screenshots.stage(capture.artifact, capturedAt);
    if (staged.status === "capacity") {
      return { evidence: { status: "unavailable", reason: "capacity-exhausted" } };
    }
    if (staged.status === "invalid") {
      return { evidence: { status: "error", code: staged.code, message: staged.message } };
    }
    return {
      evidence: { status: "captured", value: [staged.stage.reference], capturedAt },
      stage: staged.stage,
    };
  }
}

function createTimelineId(store: TimelineStore): string {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const id = createId("timeline");
    if (store.get(id).status === "not-found") return id;
  }
  throw new Error("Unable to allocate a unique Timeline id");
}

function issueError(
  code: Extract<IssueCreateResult, { status: "error" }>["error"]["code"],
  message: string,
): IssueCreateResult {
  return { status: "error", error: { code, message } };
}

function mutationConflict(
  reason: IssueCreateConflictReason,
  clientMutationId: string,
): IssueCreateResult {
  return { status: "conflict", reason, clientMutationId };
}

function mutationError(
  code: "stale-resolution" | "retained-authority" | "disposed",
  message: string,
): IssueMutationResult {
  return { status: "error", error: { code, message } };
}

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown Issue error";
}

function isScopeCurrent(scope: IssueScopeCapture | undefined): boolean {
  try {
    return scope === undefined || scope.isCurrent() === true;
  } catch {
    return false;
  }
}

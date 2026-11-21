/** @aiPurpose Compose neutral runtime services behind the canonical component facade. */
import type { IssuePromotionRequest, ReviewScope, TimelineRecord } from "@dancingai/inspection-contracts/values";
import type { TimelineReadRequest, TimelineReadResult } from "./timeline-read.js";
import type {
  ComponentIndexReplaceResult,
  ComponentIndexSnapshotInput,
} from "./component/component-index-snapshot.js";
import {
  type ComponentDiveOptions,
  type ComponentDiveResult,
  ComponentRegistry,
  type ComponentSearchQuery,
  type ComponentSearchResult,
  type ComponentSourceResult,
  type ComponentSummaryResult,
  type PageSnapshot,
  type PageSnapshotOptions,
} from "./component/component-registry.js";
import type {
  ComponentIssueOptions,
  IssueCreateRequest,
  IssueCreateResult,
  IssueListFilter,
  IssueListResult,
  IssueMutationResult,
  IssueResolutionRequest,
  IssueScopeSource,
  IssueScreenshotCapturePort,
  IssueScreenshotGetRequest,
  IssueScreenshotGetResult,
  IssueTraceResult,
  RuntimeIssue,
} from "./issue/issue-contracts.js";
import { IssueService } from "./issue/issue-service.js";
import type {
  AuditRunLookupRequest,
  AuditRunLookupResult,
  IssuePromotionResult,
  RetainAuditRunRequest,
  RetainedAnomaliesResult,
  RetainedAnomalyResult,
  RetainVisualAnomaliesRequest,
  SourceCaptureResult,
} from "./issue/retained-source/retained-source-contracts.js";
import type { ReviewContextQueryOptions, ReviewContextResult } from "./issue/review-context.js";
import { ComponentOperationService } from "./operation/component-operation-service.js";
import type {
  ComponentOperationInvocationRequest,
  ComponentOperationInvokeResult,
  ComponentOperationProviderDescriptor,
  ComponentOperationProviderRegistration,
  ComponentOperationQueryOptions,
  ComponentOperationQueryResult,
  ComponentOperationServiceOptions,
  OperationEvidenceProviderDescriptor,
  OperationEvidenceProviderRegistration,
  OperationTraceQueryOptions,
  OperationTraceResult,
  RecentOperationTraceResult,
} from "./operation/operation-contracts.js";
import { ComponentStateService } from "./state/component-state-service.js";
import type {
  ComponentStateAdapterSlotRegistration,
  ComponentStateCollector,
  ComponentStateCollectorRegistration,
  ComponentStateQueryResult,
  ComponentStateServiceOptions,
  StateAdapterSlotDescriptor,
} from "./state/state-contracts.js";
import {
  type TimelineAppendResult,
  type TimelineFilter,
  type TimelineQueryResult,
  TimelineStore,
  type TimelineStoreOptions,
  type TimelineStoreResult,
} from "./timeline-store.js";
import { ComponentVisualService } from "./visual/component-visual-service.js";
import type {
  ComponentVisualBoxQueryResult,
  ComponentVisualComputedStyleOptions,
  ComponentVisualComputedStyleQueryResult,
  ComponentVisualContextOptions,
  ComponentVisualContextQueryResult,
  ComponentVisualProviderDescriptor,
  ComponentVisualProviderRegistration,
  ComponentVisualServiceOptions,
  ComponentVisualSnapshotQueryResult,
  ComponentVisualStyleSourceOptions,
  ComponentVisualStyleSourceQueryResult,
} from "./visual/visual-contracts.js";

export interface ComponentDebugBusOptions {
  readonly appName: string;
  readonly route?: string;
  readonly url?: string;
  readonly capabilities?: readonly string[];
  readonly state?: ComponentStateServiceOptions;
  readonly operations?: ComponentOperationServiceOptions;
  readonly visual?: ComponentVisualServiceOptions;
  readonly sessionId?: string;
  readonly projectId?: string;
  readonly timeline?: TimelineStoreOptions;
  readonly issues?: ComponentIssueOptions;
}

/** Runtime capability names are advertised over the bounded RuntimeInfo contract. */
export const MAX_RUNTIME_CAPABILITY_NAME_LENGTH = 256;

const DEFAULT_RUNTIME_CAPABILITIES = ["runtime-info", "component-index"] as const;

export interface RuntimeDescriptor {
  readonly appName: string;
  readonly route?: string;
  readonly url?: string;
  readonly componentCount: number;
  readonly capabilities: string[];
}

export interface ComponentIndexStatus {
  readonly generation: number;
  readonly componentCount: number;
}

export class ComponentDebugBus {
  readonly #registry: ComponentRegistry;
  readonly #stateService: ComponentStateService;
  readonly #operationService: ComponentOperationService;
  readonly #visualService: ComponentVisualService;
  readonly #timelineStore: TimelineStore;
  readonly #issueService: IssueService;
  readonly #appName: string;
  readonly #route: string | undefined;
  readonly #url: string | undefined;
  readonly #capabilities: readonly string[];
  readonly #runtimeCapabilityOwners = new Map<string, Set<symbol>>();

  constructor(options: ComponentDebugBusOptions) {
    this.#appName = options.appName;
    this.#route = options.route;
    this.#url = options.url;
    this.#capabilities = [...(options.capabilities ?? DEFAULT_RUNTIME_CAPABILITIES)];
    this.#registry = new ComponentRegistry();
    this.#stateService = new ComponentStateService(this.#registry, options.state);
    this.#operationService = new ComponentOperationService(
      this.#registry,
      this.#stateService,
      options.operations,
    );
    this.#visualService = new ComponentVisualService(this.#registry, options.visual);
    this.#timelineStore = new TimelineStore(options.timeline);
    this.#issueService = new IssueService(
      this.#registry,
      this.#stateService,
      this.#operationService,
      this.#visualService,
      {
        ...options.issues,
        ...(options.sessionId === undefined ? {} : { sessionId: options.sessionId }),
        projectId: options.projectId ?? options.issues?.projectId ?? options.appName,
        ...(options.route === undefined ? {} : { route: options.route }),
        ...(options.url === undefined ? {} : { url: options.url }),
        timeline: this.#timelineStore,
      },
    );
  }

  replaceComponentIndex(snapshot: ComponentIndexSnapshotInput): ComponentIndexReplaceResult {
    const result = this.#registry.replaceAll(snapshot);
    if (result.status === "committed") {
      this.#stateService.invalidateAllComponentState();
      this.#operationService.invalidateAllComponentOperations();
      this.#visualService.invalidateAllComponentVisuals();
    }
    return result;
  }

  getRuntimeInfo(): RuntimeDescriptor {
    const dynamicCapabilities = [...this.#runtimeCapabilityOwners.keys()]
      .filter((capability) => !this.#capabilities.includes(capability))
      .sort();
    return {
      appName: this.#appName,
      componentCount: this.#registry.size,
      capabilities: [...this.#capabilities, ...dynamicCapabilities],
      ...(this.#route === undefined ? {} : { route: this.#route }),
      ...(this.#url === undefined ? {} : { url: this.#url }),
    };
  }

  getComponentIndexStatus(): ComponentIndexStatus {
    return {
      generation: this.#registry.generation,
      componentCount: this.#registry.size,
    };
  }

  beginSourceCapture(scope: ReviewScope): SourceCaptureResult {
    return this.#issueService.beginSourceCapture(scope);
  }

  retainAuditRun(request: RetainAuditRunRequest): AuditRunLookupResult {
    return this.#issueService.retainAuditRun(request);
  }

  getAuditRun(request: AuditRunLookupRequest): AuditRunLookupResult {
    return this.#issueService.getAuditRun(request);
  }

  retainVisualAnomalies(request: RetainVisualAnomaliesRequest): RetainedAnomaliesResult {
    return this.#issueService.retainVisualAnomalies(request);
  }

  getRetainedAnomaly(scope: ReviewScope, findingId: string): RetainedAnomalyResult {
    return this.#issueService.getRetainedAnomaly(scope, findingId);
  }

  promoteIssue(request: IssuePromotionRequest): Promise<IssuePromotionResult> {
    return this.#issueService.promoteIssue(request);
  }

  /**
   * Advertise one capability while the caller's registration remains live.
   * Each call owns an independent lease, so duplicate registrations coalesce in
   * the descriptor while releases remain caller-scoped and idempotent.
   */
  registerRuntimeCapability(name: string): () => void {
    assertRuntimeCapabilityName(name);
    const owner = Symbol(name);
    const owners = this.#runtimeCapabilityOwners.get(name);
    if (owners === undefined) {
      this.#runtimeCapabilityOwners.set(name, new Set([owner]));
    } else {
      owners.add(owner);
    }

    let released = false;
    return () => {
      if (released) return;
      released = true;
      const currentOwners = this.#runtimeCapabilityOwners.get(name);
      if (currentOwners === undefined) return;
      currentOwners.delete(owner);
      if (currentOwners.size === 0) this.#runtimeCapabilityOwners.delete(name);
    };
  }

  getPageSnapshot(options?: PageSnapshotOptions): PageSnapshot {
    return this.#registry.getPageSnapshot(options);
  }

  diveIntoComponent(componentId: string, options?: ComponentDiveOptions): ComponentDiveResult {
    return this.#registry.diveIntoComponent(componentId, options);
  }

  searchComponents(query?: ComponentSearchQuery): ComponentSearchResult {
    return this.#registry.searchComponents(query);
  }

  getComponentSummary(componentId: string): ComponentSummaryResult {
    return this.#registry.getComponentSummary(componentId);
  }

  getComponentSource(componentId: string): ComponentSourceResult {
    return this.#registry.getComponentSource(componentId);
  }

  registerStateCollector(
    registration: ComponentStateCollectorRegistration | ComponentStateCollector,
  ): () => void {
    return this.#stateService.registerStateCollector(registration);
  }

  registerStateAdapterSlot(registration: ComponentStateAdapterSlotRegistration): () => void {
    return this.#stateService.registerStateAdapterSlot(registration);
  }

  listStateAdapterSlots(): StateAdapterSlotDescriptor[] {
    return this.#stateService.listStateAdapterSlots();
  }

  getComponentState(componentId: string): Promise<ComponentStateQueryResult> {
    return this.#stateService.getComponentState(componentId);
  }

  notifyComponentRendered(componentId: string): number {
    const revision = this.#stateService.notifyComponentRendered(componentId);
    this.#operationService.notifyComponentOperationsChanged(componentId);
    this.#visualService.notifyComponentVisualChanged(componentId);
    return revision;
  }

  invalidateComponentState(componentId: string): number {
    return this.#stateService.invalidateComponentState(componentId);
  }

  invalidateStateCacheTag(tag: string): number {
    return this.#stateService.invalidateStateCacheTag(tag);
  }

  invalidateAllComponentState(): number {
    return this.#stateService.invalidateAllComponentState();
  }

  registerOperationProvider(registration: ComponentOperationProviderRegistration): () => void {
    return this.#operationService.registerOperationProvider(registration);
  }

  listOperationProviders(): ComponentOperationProviderDescriptor[] {
    return this.#operationService.listOperationProviders();
  }

  registerOperationEvidenceProvider(
    registration: OperationEvidenceProviderRegistration,
  ): () => void {
    return this.#operationService.registerOperationEvidenceProvider(registration);
  }

  listOperationEvidenceProviders(): OperationEvidenceProviderDescriptor[] {
    return this.#operationService.listOperationEvidenceProviders();
  }

  getComponentOperations(
    componentId: string,
    options?: ComponentOperationQueryOptions,
  ): Promise<ComponentOperationQueryResult> {
    return this.#operationService.getComponentOperations(componentId, options);
  }

  invokeComponentOperation(
    request: ComponentOperationInvocationRequest,
  ): Promise<ComponentOperationInvokeResult> {
    return this.#operationService.invokeComponentOperation(request);
  }

  getOperationTrace(traceId: string): OperationTraceResult {
    return this.#operationService.getOperationTrace(traceId);
  }

  getRecentOperationTraces(options?: OperationTraceQueryOptions): RecentOperationTraceResult {
    return this.#operationService.getRecentOperationTraces(options);
  }

  notifyComponentOperationsChanged(componentId: string): number {
    return this.#operationService.notifyComponentOperationsChanged(componentId);
  }

  invalidateOperationCacheTag(tag: string): number {
    return this.#operationService.invalidateOperationCacheTag(tag);
  }

  invalidateAllComponentOperations(): number {
    return this.#operationService.invalidateAllComponentOperations();
  }

  registerVisualProvider(registration: ComponentVisualProviderRegistration): () => void {
    return this.#visualService.registerVisualProvider(registration);
  }

  getVisualProvider(): ComponentVisualProviderDescriptor | undefined {
    return this.#visualService.getVisualProvider();
  }

  getComponentBox(componentId: string): Promise<ComponentVisualBoxQueryResult> {
    return this.#visualService.getComponentBox(componentId);
  }

  captureComponentVisualContext(
    componentId: string,
    options?: ComponentVisualContextOptions,
  ): Promise<ComponentVisualContextQueryResult> {
    return this.#visualService.captureComponentVisualContext(componentId, options);
  }

  getComponentComputedStyle(
    componentId: string,
    options?: ComponentVisualComputedStyleOptions,
  ): Promise<ComponentVisualComputedStyleQueryResult> {
    return this.#visualService.getComponentComputedStyle(componentId, options);
  }

  getComponentStyleSources(
    componentId: string,
    options?: ComponentVisualStyleSourceOptions,
  ): Promise<ComponentVisualStyleSourceQueryResult> {
    return this.#visualService.getComponentStyleSources(componentId, options);
  }

  getVisualSnapshot(snapshotId: string): ComponentVisualSnapshotQueryResult {
    return this.#visualService.getVisualSnapshot(snapshotId);
  }

  notifyComponentVisualChanged(componentId: string): number {
    return this.#visualService.notifyComponentVisualChanged(componentId);
  }

  invalidateComponentVisual(componentId: string): number {
    return this.#visualService.invalidateComponentVisual(componentId);
  }

  invalidateVisualCacheTag(tag: string): number {
    return this.#visualService.invalidateVisualCacheTag(tag);
  }

  invalidateAllComponentVisuals(): number {
    return this.#visualService.invalidateAllComponentVisuals();
  }

  appendTimelineRecord(record: TimelineRecord): TimelineAppendResult {
    return this.#timelineStore.append(record);
  }

  appendTimeline(record: TimelineRecord): TimelineAppendResult {
    return this.appendTimelineRecord(record);
  }

  emitTimelineRecord(record: TimelineRecord): TimelineAppendResult {
    return this.appendTimelineRecord(record);
  }

  getRecentTimeline(options?: TimelineFilter): TimelineQueryResult {
    return this.#timelineStore.recent(options);
  }

  /** @aiPurpose Read retained facts in append order. @aiUsage Use original source cursors; reads invoke no collector. */
  readTimeline(options?: TimelineReadRequest): TimelineReadResult {
    return this.#timelineStore.read(options);
  }

  getTimelineRecord(recordId: string): TimelineStoreResult {
    return this.#timelineStore.get(recordId);
  }

  clearTimeline(): number {
    return this.#timelineStore.clear();
  }

  createIssue(
    request: IssueCreateRequest,
    captureScope?: IssueScopeSource,
  ): Promise<IssueCreateResult> {
    return this.#issueService.createIssue(request, captureScope);
  }

  /** @aiPurpose Acquire frozen selection evidence without creating an Issue. @aiUsage Supply original host scope and selection identity. */
  captureReviewPreview(request: import("./issue/issue-preview.js").IssuePreviewRequest, captureScope?: IssueScopeSource): Promise<import("./issue/issue-preview.js").IssuePreviewResult> {
    return this.#issueService.captureReviewPreview(request, captureScope);
  }

  createReviewIssue(
    request: IssueCreateRequest,
    captureScope?: IssueScopeSource,
  ): Promise<IssueCreateResult> {
    return this.#issueService.createReviewIssue(request, captureScope);
  }

  getCapturedAnnotation(issueId: string) { return this.#issueService.getCapturedAnnotation(issueId); }
  delegateAnnotation(issueId: string) { this.#issueService.delegateAnnotation(issueId); }
  replyAnnotation(issueId: string, input: import('@dancingai/inspection-contracts/values').InspectionReplyRequest) {
    return this.#issueService.replyAnnotation(issueId, input);
  }

  handleAnnotation(issueId: string, input: import('@dancingai/inspection-contracts/values').InspectionHandlingRequest) {
    return this.#issueService.handleAnnotation(issueId, input);
  }

  getAnnotation(issueId: string) {
    return this.#issueService.getAnnotation(issueId);
  }

  getIssue(issueId: string): RuntimeIssue | undefined {
    return this.#issueService.getIssue(issueId);
  }

  getIssueTrace(issueId: string): IssueTraceResult {
    return this.#issueService.getIssueTrace(issueId);
  }

  getReviewContext(issueId: string, options?: ReviewContextQueryOptions): ReviewContextResult {
    return this.#issueService.getReviewContext(issueId, options);
  }

  registerIssueScreenshotCapturePort(port: IssueScreenshotCapturePort): () => void {
    return this.#issueService.registerIssueScreenshotCapturePort(port);
  }

  getIssueReferenceImage(issueId: string, referenceId: string) {
    return this.#issueService.getIssueReferenceImage(issueId, referenceId);
  }

  getIssueScreenshot(request: IssueScreenshotGetRequest): IssueScreenshotGetResult {
    return this.#issueService.getIssueScreenshot(request);
  }

  getIssues(filter?: IssueListFilter): IssueListResult {
    return this.#issueService.listIssues(filter);
  }

  listIssues(filter?: IssueListFilter): IssueListResult {
    return this.getIssues(filter);
  }

  resolveIssue(issueId: string, options?: IssueResolutionRequest | string): IssueMutationResult {
    return this.#issueService.resolveIssue(issueId, options);
  }

  reopenIssue(issueId: string, options?: IssueResolutionRequest | string): IssueMutationResult {
    return this.#issueService.reopenIssue(issueId, options);
  }

  setSession(sessionId: string | undefined): void {
    this.#issueService.setSession(sessionId);
  }

  notifySessionChanged(sessionId: string | undefined): void {
    this.setSession(sessionId);
  }

  disposeIssueLifecycle(): void {
    this.#issueService.dispose();
  }

  dispose(): void {
    this.disposeIssueLifecycle();
    this.#stateService.invalidateAllComponentState();
    this.#operationService.invalidateAllComponentOperations();
    this.#visualService.invalidateAllComponentVisuals();
  }
}

function assertRuntimeCapabilityName(value: unknown): asserts value is string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_RUNTIME_CAPABILITY_NAME_LENGTH ||
    value.trim() !== value ||
    value.includes("\0")
  ) {
    throw new TypeError(
      `Runtime capability name must be a canonical non-empty string of at most ${MAX_RUNTIME_CAPABILITY_NAME_LENGTH} characters`,
    );
  }
}

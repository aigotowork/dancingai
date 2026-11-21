import type { ComponentStateSnapshot, TimelineRecord } from "@dancingai/inspection-contracts/values";
import type { ComponentOperationService } from "../operation/component-operation-service.js";
import type { OperationTerminalTrace } from "../operation/operation-contracts.js";
import { cloneOperationTrace } from "../operation/operation-snapshot.js";
import type { ComponentStateService } from "../state/component-state-service.js";
import { cloneAndValidateComponentStateSnapshot } from "../state/state-snapshot.js";
import type { TimelineStore } from "../timeline-store.js";
import { cloneTimelineRecord, MAX_TIMELINE_QUERY_LIMIT } from "../timeline-store.js";
import type { ComponentVisualService } from "../visual/component-visual-service.js";
import type { ComponentVisualContextValue } from "../visual/component-visual-value.js";
import { cloneComponentVisualProviderValue } from "../visual/component-visual-value.js";
import type { EvidenceCapture, IssueScreenshotCapturePort } from "./issue-contracts.js";
import { DEFAULT_ISSUE_LIST_LIMIT } from "./issue-contracts.js";
import { chronologicalTimelineRecords, createIssueCausalTimelineFilter } from "./issue-history.js";
import type { PreparedIssueRequest } from "./issue-request.js";
import { captureIssueScreenshot, type IssueScreenshotCaptureResult } from "./issue-screenshot.js";

export interface IssueEvidenceCaptureResult {
  readonly state: EvidenceCapture<ComponentStateSnapshot>;
  readonly visual: EvidenceCapture<ComponentVisualContextValue>;
  readonly operations: EvidenceCapture<readonly OperationTerminalTrace[]>;
  readonly timeline: EvidenceCapture<readonly TimelineRecord[]>;
  readonly browser: EvidenceCapture<readonly TimelineRecord[]>;
  readonly screenshot: IssueScreenshotCaptureResult | { readonly status: "not-requested" };
}

export interface IssueEvidenceCollectionInput {
  readonly request: PreparedIssueRequest;
  readonly stateService?: Pick<ComponentStateService, "getComponentState">;
  readonly visualService?: Pick<
    ComponentVisualService,
    "captureComponentVisualContext" | "getVisualSnapshot"
  >;
  readonly operationService?: Pick<ComponentOperationService, "getRecentOperationTraces">;
  readonly timeline: Pick<TimelineStore, "disposed" | "recent">;
  readonly screenshotPort?: IssueScreenshotCapturePort;
  readonly screenshotSignal?: AbortSignal;
  readonly captureStartedAt: number;
  readonly now: () => number;
}

export async function captureIssueEvidence(
  input: IssueEvidenceCollectionInput,
): Promise<IssueEvidenceCaptureResult> {
  const { request } = input;
  const [state, visual, operations, capturedTimeline, screenshot] = await Promise.all([
    request.evidence.state
      ? captureState(request.componentId, input.stateService)
      : Promise.resolve<EvidenceCapture<ComponentStateSnapshot>>({ status: "not-requested" }),
    request.evidence.visual
      ? captureVisual(request.componentId, input.visualService)
      : Promise.resolve<EvidenceCapture<ComponentVisualContextValue>>({ status: "not-requested" }),
    request.evidence.operations
      ? Promise.resolve(
          captureOperations(
            request.componentId,
            request.evidence.timelineLimit ?? DEFAULT_ISSUE_LIST_LIMIT,
            input.operationService,
            input.now,
          ),
        )
      : Promise.resolve<EvidenceCapture<readonly OperationTerminalTrace[]>>({
          status: "not-requested",
        }),
    request.evidence.timeline || request.evidence.browser
      ? Promise.resolve(captureTimeline(request, input.timeline, input.captureStartedAt))
      : Promise.resolve<EvidenceCapture<readonly TimelineRecord[]>>({ status: "not-requested" }),
    request.includeScreenshot
      ? captureIssueScreenshot({
          port: input.screenshotPort,
          projectId: request.projectId,
          sessionId: request.sessionId,
          ...(request.componentId === undefined ? {} : { componentId: request.componentId }),
          ...(request.target === undefined ? {} : { target: request.target }),
          ...(request.viewport === undefined ? {} : { viewport: request.viewport }),
          captureStartedAt: input.captureStartedAt,
          signal: input.screenshotSignal ?? new AbortController().signal,
          now: input.now,
        })
      : Promise.resolve({ status: "not-requested" } as const),
  ]);
  return {
    state,
    visual,
    operations,
    timeline: request.evidence.timeline ? capturedTimeline : { status: "not-requested" },
    browser: request.evidence.browser
      ? captureBrowserEvidence(capturedTimeline)
      : { status: "not-requested" },
    screenshot,
  };
}

async function captureState(
  componentId: string | undefined,
  service: Pick<ComponentStateService, "getComponentState"> | undefined,
): Promise<EvidenceCapture<ComponentStateSnapshot>> {
  if (componentId === undefined) return { status: "unavailable", reason: "component-not-selected" };
  if (service === undefined) return { status: "unavailable", reason: "collector-not-registered" };
  const result = await service.getComponentState(componentId);
  if (result.status === "found") {
    return {
      status: "captured",
      value: cloneAndValidateComponentStateSnapshot(result.snapshot, result.componentId),
      capturedAt: result.snapshot.capturedAt,
    };
  }
  if (result.status === "unavailable") return { status: "unavailable", reason: result.reason };
  if (result.status === "not-found")
    return { status: "unavailable", reason: "component-not-found" };
  return { status: "error", message: result.error.message };
}

async function captureVisual(
  componentId: string | undefined,
  service:
    | Pick<ComponentVisualService, "captureComponentVisualContext" | "getVisualSnapshot">
    | undefined,
): Promise<EvidenceCapture<ComponentVisualContextValue>> {
  if (componentId === undefined) return { status: "unavailable", reason: "component-not-selected" };
  if (service === undefined) return { status: "unavailable", reason: "provider-not-registered" };
  const result = await service.captureComponentVisualContext(componentId);
  if (result.status !== "found") {
    if (result.status === "unavailable") return { status: "unavailable", reason: result.reason };
    if (result.status === "not-found")
      return { status: "unavailable", reason: "component-not-found" };
    return { status: "error", message: result.error.message };
  }
  const snapshot = service.getVisualSnapshot(result.snapshotId);
  if (snapshot.status !== "found") return { status: "unavailable", reason: "snapshot-evicted" };
  return {
    status: "captured",
    value: cloneComponentVisualProviderValue(snapshot.value) as ComponentVisualContextValue,
    capturedAt: snapshot.value.capturedAt,
    snapshotId: result.snapshotId,
  };
}

function captureOperations(
  componentId: string | undefined,
  limit: number,
  service: Pick<ComponentOperationService, "getRecentOperationTraces"> | undefined,
  now: () => number,
): EvidenceCapture<readonly OperationTerminalTrace[]> {
  if (componentId === undefined) return { status: "unavailable", reason: "component-not-selected" };
  if (service === undefined) return { status: "unavailable", reason: "provider-not-registered" };
  try {
    const result = service.getRecentOperationTraces({ componentId, limit });
    return {
      status: "captured",
      value: result.traces.map(cloneOperationTrace),
      capturedAt: now(),
      truncated: result.truncated,
      partial: result.truncated,
      ...(result.truncated ? { limitations: ["operation-query-truncated"] } : {}),
    };
  } catch (error) {
    return { status: "error", message: messageFor(error) };
  }
}

function captureTimeline(
  request: PreparedIssueRequest,
  timeline: Pick<TimelineStore, "disposed" | "recent">,
  captureStartedAt: number,
): EvidenceCapture<readonly TimelineRecord[]> {
  if (timeline.disposed) return { status: "unavailable", reason: "timeline-disposed" };
  const selection = createIssueCausalTimelineFilter(request, captureStartedAt);
  const limit = request.evidence.timelineLimit ?? DEFAULT_ISSUE_LIST_LIMIT;
  // Read the bounded maximum before the Issue-only exclusion, then apply the effective
  // Issue limit so prior lifecycle `issue_created` records cannot consume evidence capacity.
  const result = timeline.recent({ ...selection.filter, limit: MAX_TIMELINE_QUERY_LIMIT });
  const records = result.records.filter((record) => record.type !== "issue_created");
  const truncated = result.truncated || records.length > limit;
  const selected = records.slice(0, limit);
  return {
    status: "captured",
    value: chronologicalTimelineRecords(selected).map(cloneTimelineRecord),
    capturedAt: captureStartedAt,
    truncated,
    partial: result.partial || truncated,
    ...(result.partial || truncated
      ? {
          limitations: [
            ...(result.partial ? [`timeline-evicted:${result.evicted}`] : []),
            ...(truncated ? ["timeline-query-truncated"] : []),
            ...(selection.pageScoped ? ["timeline-page-scope"] : []),
          ],
        }
      : selection.pageScoped
        ? { limitations: ["timeline-page-scope"] }
        : {}),
  };
}

function captureBrowserEvidence(
  timeline: EvidenceCapture<readonly TimelineRecord[]>,
): EvidenceCapture<readonly TimelineRecord[]> {
  if (timeline.status !== "captured") return timeline;
  const records = timeline.value.filter(
    ({ type }) => type === "interaction" || type === "network" || type === "error",
  );
  return {
    status: "captured",
    value: records.map(cloneTimelineRecord),
    capturedAt: timeline.capturedAt,
    ...(timeline.truncated === undefined ? {} : { truncated: timeline.truncated }),
    ...(timeline.partial === undefined ? {} : { partial: timeline.partial }),
    ...(timeline.limitations === undefined ? {} : { limitations: [...timeline.limitations] }),
  };
}

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown Issue error";
}

import {runtimeIssue, type RuntimeAnnotation} from '../../runtime/core/issue/annotation.js';
import { projectPreviewFacts } from "../review/capture-preview-projection.js";
import { projectAuditFinding } from "../review/audit-finding-projection.js";
import type {
  EvidenceAvailability,
  EvidenceLimitation,
  EvidenceReferenceKind,
  EvidenceTarget,
  IssueCaptureReceipt,
  IssueRecord,
  IssueServiceUnavailableCode,
  IssueSummary,
  TimelineEvent,
  TimelineEventType,
} from "@dancingai/inspection-contracts/protocol";
import type { EvidenceCapture, RuntimeIssue } from "../../runtime/core/index.js";
import type { TimelineRecord, TimelineRecordType } from "@dancingai/inspection-contracts/values";

export interface IssueProtocolProjection {
  mapIssue(issue: RuntimeIssue): IssueRecord;
  mapAnnotation(value: RuntimeAnnotation): import('@dancingai/inspection-contracts/values').InspectionAnnotation<Omit<IssueRecord, 'id'|'annotation'|'resolution'|'revision'|'createdAt'>>;
  mapIssueSummary(issue: RuntimeIssue): IssueSummary;
  mapTimelineEvent(record: TimelineRecord, sessionId: string): TimelineEvent;
  mapCaptureReceipt(issue: RuntimeIssue, lifecycle: TimelineRecord): IssueCaptureReceipt;
  mapTimelineCapture(
    capture: RuntimeIssue["evidence"]["timeline"],
  ): IssueRecord["evidence"]["timeline"];
  capturedTimeline(capture: RuntimeIssue["evidence"]["timeline"]): readonly TimelineRecord[];
  collectTimelineLimitations(
    capture: RuntimeIssue["evidence"]["timeline"],
    name: string,
  ): EvidenceLimitation[];
  unavailable(
    sessionId: string,
    code: IssueServiceUnavailableCode,
    message: string,
    issueId?: string,
  ): unknown;
}

export function isRepresentableCreateError(code: string): code is IssueServiceUnavailableCode {
  return (
    code === "preview-unavailable" ||
    code === "session-unavailable" ||
    code === "session-mismatch" ||
    code === "collection-invalidated" ||
    code === "disposed"
  );
}

export function createIssueProtocolProjection(projectId: string): IssueProtocolProjection {
  return {
    mapIssue,
    mapAnnotation,
    mapIssueSummary,
    mapTimelineEvent,
    mapCaptureReceipt,
    mapTimelineCapture,
    capturedTimeline,
    collectTimelineLimitations,
    unavailable,
  };

  function mapAnnotation(value: RuntimeAnnotation) {
    const {id: _id, annotation: _annotation, resolution: _resolution, revision, createdAt: _createdAt, ...context} = mapIssue(runtimeIssue(value));
    return structuredClone({...value, context, revision});
  }

  function mapIssue(issue: RuntimeIssue): IssueRecord {
    const sessionId = issue.sessionId;
    const component =
      issue.component === undefined
        ? undefined
        : {
            id: issue.component.id,
            ...(issue.component.locator === undefined ? {} : { locator: { version: 1 as const, path: [...issue.component.locator.path] } }),
            useSiteId: issue.component.useSiteId,
            displayName: issue.component.displayName,
            ...(issue.component.meta?.name === undefined
              ? {}
              : { metaName: issue.component.meta.name }),
            ...(issue.component.source === undefined
              ? {}
              : { source: { ...issue.component.source } }),
          };
    const target = mapTarget(issue.target, issue.component?.id);
    const resolution =
      issue.resolution.status === "resolved"
        ? {
            status: "resolved" as const,
            resolvedAt: issue.resolution.resolvedAt ?? issue.timestamp,
            ...(issue.resolution.resolvedBy === undefined
              ? {}
              : { resolvedBy: issue.resolution.resolvedBy }),
            ...(issue.resolution.note === undefined ? {} : { note: issue.resolution.note }),
          }
        : { status: "open" as const };
    return {
      id: issue.id,
      ...(issue.previewId === undefined ? {} : { previewId: issue.previewId, previewFacts: projectPreviewFacts(issue.evidence) }),
      ...(issue.referenceImages === undefined ? {} : {referenceImages: structuredClone(issue.referenceImages)}),
      revision: Math.max(1, issue.version + 1),
      scope: {
        projectId,
        sessionId,
        ...(issue.route === undefined ? {} : { route: issue.route }),
        ...(issue.url === undefined ? {} : { url: issue.url }),
      },
      type: issue.type,
      target,
      ...(issue.promotion?.origin === "audit" ? { auditSource: projectAuditFinding(issue.promotion.finding) } : {}),
      ...(component === undefined ? {} : { component }),
      ...(issue.annotation === undefined ? {} : { annotation: issue.annotation }),
      evidence: mapEvidence(issue, sessionId),
      resolution,
      createdAt: issue.timestamp,
    };
  }

  function mapIssueSummary(issue: RuntimeIssue): IssueSummary {
    const record = mapIssue(issue);
    return {
      id: record.id,
      ...(record.referenceImages === undefined ? {} : {referenceImages: structuredClone(record.referenceImages)}),
      revision: record.revision,
      scope: record.scope,
      type: record.type,
      target: record.target,
      ...(record.component === undefined ? {} : { component: record.component }),
      ...(record.annotation === undefined ? {} : { annotation: record.annotation }),
      status: record.resolution.status === "resolved" ? "resolved" : "open",
      evidenceStatus: evidenceStatus(record.evidence),
      createdAt: record.createdAt,
      ...(record.resolution.status === "resolved"
        ? { resolvedAt: record.resolution.resolvedAt }
        : {}),
    };
  }

  function mapCaptureReceipt(issue: RuntimeIssue, lifecycle: TimelineRecord): IssueCaptureReceipt {
    const payload = lifecycle.payload;
    if (
      lifecycle.type !== "issue_created" ||
      payload === null ||
      typeof payload !== "object" ||
      Array.isArray(payload) ||
      payload.issueId !== issue.id
    )
      throw new TypeError("Lifecycle does not identify the captured Issue");
    return {
      clientMutationId: issue.mutation.clientMutationId,
      events: capturedTimeline(issue.evidence.timeline).map((record) =>
        mapTimelineEvent(record, issue.sessionId),
      ),
      lifecycle: { ...mapTimelineEvent(lifecycle, issue.sessionId), correlationId: issue.id },
    };
  }

  function mapTimelineEvent(record: TimelineRecord, sessionId: string): TimelineEvent {
    const evidence =
      record.type === "issue_created"
        ? []
        : [
            {
              kind: timelineKind(record.type),
              id: record.id,
              ...scope(sessionId),
              capturedAt: record.timestamp,
              ...(record.componentId === undefined ? {} : { componentId: record.componentId }),
            },
          ];
    return {
      id: record.id,
      type: timelineType(record.type),
      occurredAt: record.timestamp,
      summary: `${record.type} evidence`,
      ...scope(sessionId),
      ...(record.componentId === undefined ? {} : { componentId: record.componentId }),
      evidence,
    };
  }

  function mapTimelineCapture(
    capture: RuntimeIssue["evidence"]["timeline"],
  ): IssueRecord["evidence"]["timeline"] {
    if (capture.status === "not-requested") return { status: "not-requested" };
    if (capture.status === "unavailable")
      return { status: "unavailable", reason: missingReason(capture.reason) };
    if (capture.status === "error")
      return { status: "error", code: "collection-failed", message: capture.message };
    return {
      status: "captured",
      capturedAt: capture.capturedAt,
      references: capture.value.map((record) => ({
        id: record.id,
        type: timelineType(record.type),
        occurredAt: record.timestamp,
      })),
      partial: capture.partial === true || capture.truncated === true,
      truncated: capture.truncated === true,
      limitations: captureLimitations(capture, "timeline"),
    };
  }

  function capturedTimeline(
    capture: RuntimeIssue["evidence"]["timeline"],
  ): readonly TimelineRecord[] {
    return capture.status === "captured" ? capture.value : [];
  }

  function collectTimelineLimitations(
    capture: RuntimeIssue["evidence"]["timeline"],
    name: string,
  ): EvidenceLimitation[] {
    if (capture.status === "captured")
      return uniqueLimitations([
        ...(capture.partial
          ? [{ code: `${name}-partial`, message: `${name} evidence is partial` }]
          : []),
        ...(capture.truncated
          ? [{ code: `${name}-truncated`, message: `${name} evidence is truncated` }]
          : []),
      ]);
    return [
      {
        code: `${name}-unavailable`,
        message:
          capture.status === "unavailable"
            ? capture.reason
            : capture.status === "error"
              ? capture.message
              : "not requested",
      },
    ];
  }

  function unavailable(
    sessionId: string,
    code: IssueServiceUnavailableCode,
    message: string,
    issueId?: string,
  ): unknown {
    return {
      status: "unavailable",
      code,
      message: boundedMessage(message, 2_048),
      ...scope(sessionId),
      ...(issueId === undefined ? {} : { issueId }),
    };
  }

  function scope(sessionId: string) {
    return { projectId, sessionId };
  }

  function mapTarget(target: RuntimeIssue["target"], componentId?: string): IssueRecord["target"] {
    if (target?.type === "page") return { type: "page", anchor: target.anchor };
    if (target?.type === "region") {
      return {
        type: "region",
        rect: { ...target.rect },
        ...(componentId === undefined ? {} : { componentId }),
      };
    }
    const id = target?.type === "component" ? target.componentId : componentId;
    if (id === undefined) throw new Error("Issue target is unavailable");
    return { type: "component", componentId: id };
  }

  function mapEvidence(issue: RuntimeIssue, sessionId: string) {
    return {
      state: mapCapture(
        issue.evidence.state,
        "state-snapshot",
        sessionId,
        issue.component?.id,
        `${issue.id}:state`,
      ),
      visual: mapCapture(
        issue.evidence.visual,
        "visual-snapshot",
        sessionId,
        issue.component?.id,
        `${issue.id}:visual`,
      ),
      screenshot: mapScreenshotCapture(issue.evidence.screenshot, sessionId, issue.component?.id),
      operation: mapOperationCapture(issue.evidence.operations, sessionId, issue.component?.id),
      browser: mapBrowserCapture(issue.evidence.browser, sessionId, issue.component?.id),
      anomaly: { status: "unavailable" as const, reason: "not-available" },
      diff: { status: "unavailable" as const, reason: "not-available" },
      timeline: mapTimelineCapture(issue.evidence.timeline),
      limitations: collectAllLimitations(issue),
    };
  }

  function mapCapture<T>(
    capture: EvidenceCapture<T>,
    kind: EvidenceReferenceKind,
    sessionId: string,
    componentId: string | undefined,
    id: string,
  ): EvidenceAvailability {
    if (capture.status === "captured")
      return {
        status: "captured",
        capturedAt: capture.capturedAt,
        references: [
          {
            kind,
            id,
            ...scope(sessionId),
            capturedAt: capture.capturedAt,
            ...(componentId === undefined ? {} : { componentId }),
          },
        ],
        partial: capture.partial === true || capture.truncated === true,
        truncated: capture.truncated === true,
        limitations: captureLimitations(capture, "capture"),
      };
    if (capture.status === "not-requested") return { status: "not-requested" };
    if (capture.status === "unavailable")
      return { status: "unavailable", reason: missingReason(capture.reason) };
    return {
      status: "error",
      code: "collection-failed",
      message: boundedMessage(capture.message),
    };
  }

  function mapOperationCapture(
    capture: RuntimeIssue["evidence"]["operations"],
    sessionId: string,
    componentId: string | undefined,
  ): EvidenceAvailability {
    if (capture.status !== "captured")
      return mapCapture(
        capture,
        "operation-trace",
        sessionId,
        componentId,
        `${capture.status}:operations`,
      );
    const references = capture.value.map((trace) => ({
      kind: "operation-trace" as const,
      id: trace.id,
      ...scope(sessionId),
      capturedAt: trace.completedAt,
      ...(componentId === undefined ? {} : { componentId }),
    }));
    return {
      status: "captured",
      capturedAt: capture.capturedAt,
      references,
      partial: capture.partial === true || capture.truncated === true,
      truncated: capture.truncated === true,
      limitations: captureLimitations(capture, "operation"),
    };
  }

  function mapScreenshotCapture(
    capture: RuntimeIssue["evidence"]["screenshot"],
    sessionId: string,
    componentId: string | undefined,
  ): EvidenceAvailability {
    if (capture.status === "not-requested") return { status: "not-requested" };
    if (capture.status === "unavailable") {
      return { status: "unavailable", reason: capture.reason };
    }
    if (capture.status === "error") {
      return {
        status: "error",
        code: capture.code ?? "screenshot-capture-failed",
        message: boundedMessage(capture.message),
      };
    }
    return {
      status: "captured",
      capturedAt: capture.capturedAt,
      references: capture.value.map((reference) => ({
        kind: "screenshot" as const,
        id: reference.id,
        ...scope(sessionId),
        capturedAt: reference.capturedAt,
        ...(reference.role === undefined ? {} : { role: reference.role }),
        ...(reference.sourceComponentId === undefined ? {} : { sourceComponentId: reference.sourceComponentId }),
        ...(reference.sampling === undefined ? {} : { sampling: reference.sampling }),
        ...(componentId === undefined ? {} : { componentId }),
      })),
      partial: capture.partial === true || capture.truncated === true,
      truncated: capture.truncated === true,
      limitations: captureLimitations(capture, "screenshot"),
    };
  }

  function mapBrowserCapture(
    capture: RuntimeIssue["evidence"]["browser"],
    sessionId: string,
    componentId: string | undefined,
  ): EvidenceAvailability {
    if (capture.status !== "captured")
      return mapCapture(
        capture,
        "interaction-record",
        sessionId,
        undefined,
        `${capture.status}:browser`,
      );
    const references = capture.value
      .filter(
        (record) =>
          record.type === "interaction" || record.type === "network" || record.type === "error",
      )
      .map((record) => ({
        kind: browserKind(record),
        id: record.id,
        ...scope(sessionId),
        capturedAt: record.timestamp,
        ...(record.componentId === undefined ? {} : { componentId: record.componentId }),
      }));
    return {
      status: "captured",
      capturedAt: capture.capturedAt,
      references,
      partial: capture.partial === true || capture.truncated === true,
      truncated: capture.truncated === true,
      limitations: uniqueLimitations([
        ...(references.length === 0
          ? [
              {
                code: "browser-no-correlated-records",
                message:
                  componentId === undefined
                    ? "No browser records matched this page in the capture window. This does not prove no browser activity occurred."
                    : "No browser records were associated with this component in the capture window. Page-level network requests and errors are not automatically attributed to a component.",
              },
            ]
          : []),
        ...captureLimitations(capture, "browser"),
      ]),
    };
  }

  function collectAllLimitations(issue: RuntimeIssue): EvidenceLimitation[] {
    const result: EvidenceLimitation[] = [];
    for (const [name, capture] of Object.entries(issue.evidence)) {
      if (capture.status === "captured") {
        if (capture.partial)
          result.push({ code: `${name}-partial`, message: `${name} evidence is partial` });
        if (capture.truncated)
          result.push({ code: `${name}-truncated`, message: `${name} evidence is truncated` });
      } else if (capture.status === "unavailable")
        result.push({ code: `${name}-unavailable`, message: capture.reason });
      else if (capture.status === "error")
        result.push({ code: `${name}-failed`, message: capture.message });
    }
    return uniqueLimitations(result);
  }
}

function boundedMessage(message: string, maximum = 1_024): string {
  const value = message.trim().slice(0, maximum);
  return value.length > 0 ? value : "Evidence collection failed";
}

function missingReason(
  reason: string,
):
  | "not-available"
  | "collector-not-registered"
  | "component-not-found"
  | "evicted"
  | "unsupported"
  | "not-requested" {
  if (reason.includes("collector")) return "collector-not-registered";
  if (reason.includes("component")) return "component-not-found";
  if (reason.includes("evict")) return "evicted";
  if (reason.includes("unsupported")) return "unsupported";
  if (reason === "not-requested") return "not-requested";
  return "not-available";
}

function evidenceStatus(evidence: IssueRecord["evidence"]): "complete" | "partial" | "unavailable" {
  const slots = [evidence.state, evidence.visual, evidence.operation, evidence.browser];
  const timelineCaptured = evidence.timeline.status === "captured";
  if (slots.every((slot) => slot.status === "captured") && timelineCaptured) return "complete";
  if (slots.some((slot) => slot.status === "captured") || timelineCaptured) return "partial";
  return "unavailable";
}

function timelineType(type: TimelineRecordType): TimelineEventType {
  return type;
}

function timelineKind(type: TimelineRecordType): EvidenceReferenceKind {
  switch (type) {
    case "interaction":
      return "interaction-record";
    case "network":
      return "network-record";
    case "error":
      return "error-record";
    case "operation":
      return "operation-trace";
    case "state_snapshot":
      return "state-snapshot";
    case "visual_snapshot":
      return "visual-snapshot";
    default:
      return "interaction-record";
  }
}

function browserKind(
  record: TimelineRecord,
): "interaction-record" | "network-record" | "error-record" {
  return record.type === "network"
    ? "network-record"
    : record.type === "error"
      ? "error-record"
      : "interaction-record";
}

function uniqueLimitations(values: readonly EvidenceLimitation[]): EvidenceLimitation[] {
  const seen = new Set<string>();
  const result: EvidenceLimitation[] = [];
  for (const value of values) {
    const key = `${value.code}:${value.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result.slice(0, 16);
}

function captureLimitations(
  capture: Extract<EvidenceCapture<unknown>, { status: "captured" }>,
  prefix: string,
): EvidenceLimitation[] {
  const values =
    capture.limitations?.map((message, index) => ({
      code: `${prefix}-limitation-${index + 1}`,
      message,
    })) ?? [];
  if ((capture.partial || capture.truncated) && values.length === 0)
    values.push({ code: `${prefix}-partial`, message: `${prefix} evidence is bounded` });
  return uniqueLimitations(values);
}

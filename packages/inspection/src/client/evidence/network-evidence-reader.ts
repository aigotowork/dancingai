/** @aiPurpose Project bounded original timeline facts under a Client-owned Document/session lease. */
import {
  DEFAULT_NETWORK_EVIDENCE_LIMIT,
  type EvidenceScope,
  isNetworkEvidencePayload,
  isReadNetworkEvidenceResult,
  MAX_NETWORK_EVIDENCE_PAGE_BYTES,
  MAX_NETWORK_EVIDENCE_PAYLOAD_BYTES,
  NETWORK_BODY_EVIDENCE_SCHEMA,
  NETWORK_EVIDENCE_SCHEMA,
  type NetworkEvidenceCoverage,
  type NetworkEvidenceEvent,
  type ReadNetworkEvidenceParams,
  type ReadNetworkEvidenceResult,
} from "@dancingai/inspection-contracts/protocol";
import type {
  ComponentDebugBus,
  IssueScopeCapture,
  IssueScopeSource,
} from "../../runtime/core/index.js";
import { createId, type TimelineRecord } from "@dancingai/inspection-contracts/values";

/** @aiPurpose Own one connection's finite read source. @aiUsage Discard the reader on unbind; captureScope borrows the original Document and navigation fence. */
export function createNetworkEvidenceReader(
  bus: ComponentDebugBus,
  captureScope?: IssueScopeSource,
) {
  let source:
    | { id: string; coreId: string; sessionId: string; document: IssueScopeCapture }
    | undefined;
  return (
    params: ReadNetworkEvidenceParams,
    authority: EvidenceScope,
  ): ReadNetworkEvidenceResult => {
    const unavailable = (
      reason: Extract<ReadNetworkEvidenceResult, { status: "unavailable" }>["reason"],
    ): ReadNetworkEvidenceResult => ({ status: "unavailable", ...authority, reason });
    if (
      source !== undefined &&
      (source.sessionId !== authority.sessionId || !current(source.document))
    )
      source = undefined;
    if (params.cursor !== undefined && params.cursor.sourceId !== source?.id)
      return unavailable("source-changed");
    let document: IssueScopeCapture;
    try {
      const sampled = source?.document ?? captureScope?.();
      if (sampled === undefined || !current(sampled)) return unavailable("document-unavailable");
      document = sampled;
    } catch {
      return unavailable("document-unavailable");
    }
    const limit = params.limit ?? DEFAULT_NETWORK_EVIDENCE_LIMIT;
    const original =
      params.cursor === undefined || source === undefined
        ? undefined
        : {
            sourceId: source.coreId,
            afterSequence: params.cursor.afterSequence,
            ...(params.cursor.throughSequence === undefined
              ? {}
              : { throughSequence: params.cursor.throughSequence }),
          };
    const query = bus.readTimeline({
      type: "network",
      limit,
      ...(params.scope.type === "component" ? { componentId: params.scope.componentId } : {}),
      ...(original === undefined ? {} : { cursor: original }),
    });
    if (query.status === "unavailable")
      return unavailable(query.reason === "disposed" ? "runtime-not-ready" : query.reason);
    if (!current(document)) {
      source = undefined;
      return unavailable("source-changed");
    }
    if (source === undefined || source.coreId !== query.sourceId)
      source = {
        id: createId("network"),
        coreId: query.sourceId,
        document,
        sessionId: authority.sessionId,
      };
    const events: NetworkEvidenceEvent[] = [];
    for (const entry of query.entries) {
      const event = projectEvent(entry.sequence, entry.record);
      if (byteLength([...events, event]) > MAX_NETWORK_EVIDENCE_PAGE_BYTES) break;
      events.push(event);
    }
    const truncated = events.length < query.entries.length || query.nextCursor !== null;
    const last = events[events.length - 1]?.sequence ?? query.afterSequence;
    const selection = structuredClone(params.scope);
    const nextCursor = truncated
      ? {
          sourceId: source.id,
          scope: selection,
          afterSequence: last,
          throughSequence: query.throughSequence,
        }
      : null;
    const evicted = query.evicted > 0 && query.afterSequence < query.oldestRetainedSequence - 1;
    const omitted = events.some((event) => event.payload.status === "unavailable");
    const coverage: NetworkEvidenceCoverage = {
      partial: evicted || truncated || omitted,
      truncated,
      evicted: query.evicted,
      oldestRetainedSequence: query.oldestRetainedSequence,
      limitations: [
        events.some(
          (event) =>
            event.payload.status === "available" && event.payload.value.bodyCapture !== undefined,
        )
          ? "fetch-xhr-configured-bodies"
          : "fetch-xhr-metadata-only",
        "producer-redacted-and-bounded",
        ...(selection.type === "component" ? ["unattributed-page-network-excluded" as const] : []),
        ...(evicted ? ["timeline-evicted" as const] : []),
        ...(truncated ? ["page-limit" as const] : []),
        ...(omitted ? ["payload-unavailable" as const] : []),
      ],
    };
    const result: ReadNetworkEvidenceResult = {
      status: "read",
      ...authority,
      scope: selection,
      sourceId: source.id,
      afterSequence: query.afterSequence,
      throughSequence: query.throughSequence,
      limit,
      events,
      coverage,
      nextCursor,
      resumeCursor: {
        sourceId: source.id,
        scope: selection,
        afterSequence: truncated ? last : query.throughSequence,
      },
    };
    if (!isReadNetworkEvidenceResult(result, params, authority))
      throw new TypeError("Invalid network evidence projection");
    return result;
  };
}

function projectEvent(sequence: number, record: TimelineRecord): NetworkEvidenceEvent {
  const base = {
    id: record.id,
    sequence,
    occurredAt: record.timestamp,
    ...(record.componentId === undefined ? {} : { componentId: record.componentId }),
  };
  if (byteLength(record.payload) > MAX_NETWORK_EVIDENCE_PAYLOAD_BYTES)
    return { ...base, payload: { status: "unavailable", reason: "payload-too-large" } };
  if (
    !isNetworkEvidencePayload(record.payload) ||
    record.payload.id !== record.id ||
    record.payload.startedAt !== record.timestamp ||
    record.payload.componentId !== record.componentId
  )
    return { ...base, payload: { status: "unavailable", reason: "payload-invalid" } };
  return {
    ...base,
    payload: {
      status: "available",
      schema: record.payload.bodyCapture ? NETWORK_BODY_EVIDENCE_SCHEMA : NETWORK_EVIDENCE_SCHEMA,
      value: structuredClone(record.payload),
    },
  };
}
function current(document: IssueScopeCapture): boolean {
  try {
    return document.isCurrent();
  } catch {
    return false;
  }
}
function byteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

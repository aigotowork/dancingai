import type { TimelineRecord } from "@dancingai/inspection-contracts/values";
import type { TimelineFilter } from "../timeline-store.js";
import { DEFAULT_ISSUE_CAUSAL_WINDOW_MS } from "./issue-contracts.js";
import type { PreparedIssueRequest } from "./issue-request.js";

/** Pure causal selection policy. Timeline retention and Issue commits stay with their owners. */
export function createIssueCausalTimelineFilter(
  request: PreparedIssueRequest,
  captureStartedAt: number,
): { readonly filter: TimelineFilter; readonly pageScoped: boolean } {
  const hasExplicitRange =
    request.evidence.timelineSince !== undefined || request.evidence.timelineUntil !== undefined;
  const componentId = request.componentId;
  return {
    filter: {
      ...(componentId === undefined ? {} : { componentId }),
      ...(hasExplicitRange
        ? {
            ...(request.evidence.timelineSince === undefined
              ? {}
              : { since: request.evidence.timelineSince }),
            ...(request.evidence.timelineUntil === undefined
              ? {}
              : { until: request.evidence.timelineUntil }),
          }
        : {
            since: Math.max(0, captureStartedAt - DEFAULT_ISSUE_CAUSAL_WINDOW_MS),
            until: captureStartedAt,
          }),
      ...(request.evidence.timelineLimit === undefined
        ? {}
        : { limit: request.evidence.timelineLimit }),
    },
    pageScoped: componentId === undefined && request.target?.type === "region",
  };
}

/** `TimelineStore.recent` is newest-first; Issue history is immutable ascending chronology. */
export function chronologicalTimelineRecords(
  records: readonly TimelineRecord[],
): readonly TimelineRecord[] {
  return [...records].reverse();
}

/** Durable selectors wrap canonical records without replacing original runtime scope. */

import { isIssueSummary, isIssueTrace } from "../issue/correlation.js";
import type { IssueSummary } from "../issue/model.js";
import { isTimelineEvent, type TimelineEvent } from "../issue/timeline.js";
import { RPC_METHODS } from "../transport/catalog.js";
import type { SaasMethod, SaasPageParams, SaasResultContext } from "./model.js";
import { id, limit, ordered, page, pageParams, record } from "./validation.js";

export function isSaasHistoryParams(method: SaasMethod, value: unknown): boolean {
  const trace = method === RPC_METHODS.getReviewTrace;
  if (!trace && method !== RPC_METHODS.getReviewIssues && method !== RPC_METHODS.getReviewTimeline)
    return false;
  return (
    record(value, [
      "projectId",
      "reviewSessionId",
      ...(trace ? ["runtimeSessionId", "issueId", "limit"] : ["limit", "cursor"]),
    ]) &&
    id(value.projectId) &&
    id(value.reviewSessionId) &&
    (trace
      ? id(value.runtimeSessionId) && id(value.issueId) && limit(value.limit)
      : pageParams(value))
  );
}
export function isSaasHistoryResult(
  method: SaasMethod,
  value: unknown,
  p: Record<string, unknown>,
  context: SaasResultContext,
): boolean {
  if (
    !isSaasHistoryParams(method, p) ||
    !id(context.projectId) ||
    p.projectId !== context.projectId
  )
    return false;
  if (method === RPC_METHODS.getReviewTrace) {
    return (
      record(value, ["projectId", "reviewSessionId", "runtimeSessionId", "issueId", "trace"]) &&
      value.projectId === context.projectId &&
      value.reviewSessionId === p.reviewSessionId &&
      value.runtimeSessionId === p.runtimeSessionId &&
      value.issueId === p.issueId &&
      isIssueTrace(
        value.trace,
        { projectId: context.projectId, sessionId: p.runtimeSessionId as string },
        p.limit as number,
      ) &&
      value.trace.issue.id === p.issueId
    );
  }
  if (method !== RPC_METHODS.getReviewIssues && method !== RPC_METHODS.getReviewTimeline)
    return false;
  if (
    !record(value, [
      "projectId",
      "reviewSessionId",
      "items",
      "limit",
      "cursor",
      "snapshotAt",
      "nextCursor",
      "limitations",
    ]) ||
    value.projectId !== context.projectId ||
    value.reviewSessionId !== p.reviewSessionId ||
    !page(value, p as unknown as SaasPageParams)
  )
    return false;
  const items = value.items as unknown[];
  if (method === RPC_METHODS.getReviewIssues) {
    return (
      items.every((item) => isIssueSummary(item) && item.scope.projectId === context.projectId) &&
      ordered(
        items as IssueSummary[],
        (item) => [item.createdAt, item.scope.sessionId, item.id],
        value.snapshotAt as number,
      )
    );
  }
  return (
    items.every((item) => isTimelineEvent(item) && item.projectId === context.projectId) &&
    ordered(
      items as TimelineEvent[],
      (item) => [item.occurredAt, item.sessionId, item.id],
      value.snapshotAt as number,
    )
  );
}

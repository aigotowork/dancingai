import type { IssueRecord, TimelineEvent } from "@dancingai/inspection-contracts/protocol";
import type { EvidenceHistoryRecords, ServiceTransaction } from "../storage/repository-ports.js";
import type { HistoryPageOptions } from "./contracts.js";
import { historyComparator, historyPageRequest, historyPageResult } from "./history-pagination.js";

/**
 * @aiPurpose Query offline Review history through a bounded port while supporting older adapters/cursors.
 * @aiUsage Call after authorizing the project and Review, inside the callback that owns the final auth check.
 */
export async function issueHistory<K extends keyof EvidenceHistoryRecords>(
  tx: ServiceTransaction,
  kind: K,
  projectId: string,
  reviewId: string,
  options: HistoryPageOptions,
  now: number,
) {
  const request = historyPageRequest(
    options,
    JSON.stringify([projectId, reviewId, kind]),
    now,
    true,
  );
  const key = (value: IssueRecord | TimelineEvent): [number, string, string] =>
    "scope" in value
      ? [value.createdAt, value.scope.sessionId, value.id]
      : [value.occurredAt, value.sessionId, value.id];
  let records: EvidenceHistoryRecords[K][];
  if (tx.queryHistory && request.order === "binary-v1") {
    records = await tx.queryHistory(kind, {
      projectId,
      reviewSessionId: reviewId,
      cutoff: request.cutoff,
      limit: request.limit + 1,
      ...(request.after === undefined ? {} : { after: request.after }),
    });
  } else {
    const bindings = new Set(
      (await tx.list("bindings", projectId))
        .filter((binding) => binding.reviewSessionId === reviewId)
        .map((binding) => binding.id),
    );
    const evidence = (await tx.evidence(projectId)).records();
    const compare = historyComparator(request);
    records = (evidence[kind] as EvidenceHistoryRecords[K][])
      .filter((value) => {
        const current = key(value);
        return (
          bindings.has(current[1]) &&
          current[0] <= request.cutoff &&
          (!request.after || compare(current, request.after) > 0)
        );
      })
      .sort((a, b) => compare(key(a), key(b)));
  }
  return historyPageResult(records, request, key);
}

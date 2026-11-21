/** @aiPurpose Preserve cutoff, order, composite identity and cursor bounds across explicit page reads. */
import type { SaasParams, SaasResult } from "@dancingai/inspection-contracts/protocol";
import { applicationValidationError } from "../failure.js";
import type { DevtoolsResource } from "../model.js";
import type {
  ReviewHistoryContext,
  ReviewHistoryPage,
  ReviewHistoryPageMethod,
} from "./contracts.js";
import { historyItemKey, historyItemOrder } from "./projection.js";
import { requestReviewHistory } from "./request.js";

interface HistoryPageRead<M extends ReviewHistoryPageMethod> {
  readonly method: M;
  readonly readResource: () => DevtoolsResource<SaasResult<M>>;
  readonly params: SaasParams<M>;
  readonly previous: ReviewHistoryPage<M>;
  readonly append: boolean;
  readonly selected: () => boolean;
  readonly commit: (query: ReviewHistoryPage<M>) => void;
}
/** One bounded pagination policy for Review, Issue and timeline traversal. */
export async function requestHistoryPage<M extends ReviewHistoryPageMethod>(
  context: ReviewHistoryContext,
  spec: HistoryPageRead<M>,
): Promise<void> {
  const pages = spec.append ? spec.previous.pages : [];
  await requestReviewHistory(context, {
    ...spec,
    commit(resource) {
      if (resource.status !== "ready" && resource.status !== "empty") {
        spec.commit({ params: spec.params, pages, resource });
        return;
      }
      const result = resource.data;
      if (!canAppendHistoryPage(pages, result))
        throw applicationValidationError(
          "Review History page changed cutoff, order, identity or cursor; refresh this list.",
        );
      spec.commit({
        params: spec.params,
        pages: [...pages, result],
        resource: { status: result.items.length === 0 ? "empty" : "ready", data: result },
      });
    },
  });
}
function canAppendHistoryPage<M extends ReviewHistoryPageMethod>(
  pages: readonly SaasResult<M>[],
  result: SaasResult<M>,
): boolean {
  const last = pages.at(-1);
  if (!last) return result.cursor === undefined;
  if (result.snapshotAt !== last.snapshotAt || result.cursor !== last.nextCursor) return false;
  if (
    result.nextCursor &&
    pages.some((page) => page.cursor === result.nextCursor || page.nextCursor === result.nextCursor)
  )
    return false;
  const keys = new Set(pages.flatMap((page) => page.items.map(historyItemKey)));
  if (result.items.some((item) => keys.has(historyItemKey(item)))) return false;
  const previousItem = last.items.at(-1);
  const nextItem = result.items[0];
  if (!previousItem || !nextItem) return true;
  const left = historyItemOrder(previousItem);
  const right = historyItemOrder(nextItem);
  return (
    right[0] > left[0] ||
    (right[0] === left[0] && (right[1] > left[1] || (right[1] === left[1] && right[2] > left[2])))
  );
}

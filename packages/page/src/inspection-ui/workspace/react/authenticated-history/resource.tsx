/** @aiPurpose Render canonical read and bounded-page states for authenticated Review history. */
import { Button } from "../../../presentation/foundation/index.js";
import type {
  ReviewHistoryPage,
  ReviewHistoryPageMethod,
} from "../../authenticated-history/contracts.js";
import { historyNextCursor } from "../../authenticated-history/projection.js";
import type { DevtoolsResource } from "../../model.js";
import { formatTimestamp, ResourceState } from "../resource.js";

/**
 * @aiPurpose Explain read progress and canonical failures without turning missing data into success.
 * @aiUsage Render beside retained rows; explicit retry belongs to the owning command.
 */
export function ReviewReadState({
  resource,
  label,
}: {
  readonly resource: DevtoolsResource<unknown>;
  readonly label: string;
}) {
  if (resource.status === "ready" || resource.status === "empty") return null;
  const message =
    resource.status === "error"
      ? `${label}: ${resource.failure.message} (${resource.failure.code})`
      : resource.status === "loading"
        ? `Loading ${label.toLowerCase()}…`
        : resource.status === "disconnected"
          ? `${label} requires current authenticated access.`
          : `${label} has not been requested.`;
  return <ResourceState status={resource.status} message={message} />;
}

/**
 * @aiPurpose Show loaded page bounds, retained cutoff, limitations and deliberate continuation.
 * @aiUsage Pass canonical accepted pages; this component never fetches or estimates a server total.
 */
export function ReviewPageStatus<M extends ReviewHistoryPageMethod>({
  query,
  label,
  onMore,
}: {
  readonly query: ReviewHistoryPage<M>;
  readonly label: string;
  readonly onMore: () => void;
}) {
  const count = query.pages.reduce((total, page) => total + page.items.length, 0);
  const last = query.pages.at(-1);
  const more = historyNextCursor(query) !== undefined;
  const limitations = [...new Set(query.pages.flatMap((page) => page.limitations))].join(" · ");
  const stale = query.resource.status === "error" && count > 0;
  return (
    <div className="dai-standalone-feature-stack">
      <ReviewReadState resource={query.resource} label={label} />
      {last && (
        <p>
          {count} loaded · {query.pages.length}/10 pages · cutoff {formatTimestamp(last.snapshotAt)}
        </p>
      )}
      {last && count === 0 && <p>No retained {label.toLowerCase()} in this result.</p>}
      {stale && <p>Showing previously accepted rows; the last page request failed.</p>}
      {limitations && <p>Limitations: {limitations}</p>}
      {last?.nextCursor && !more && (
        <p>Ten-page limit reached. Refresh to start a new traversal.</p>
      )}
      {more && (
        <Button disabled={query.resource.status === "loading"} onClick={onMore}>
          Load more {label.toLowerCase()}
        </Button>
      )}
    </div>
  );
}

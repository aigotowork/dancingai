/** @aiPurpose Validates scoped Review and Packet discovery responses against canonical Core pages and original requests. */
import * as C from "../model/index.js";

function invalid(message: string): C.DomainResult<never> { return { ok: false, error: { code: "validation", message, retryable: false } }; }
function matches(page: C.ReviewQueryPage | C.PacketQueryPage, request: C.ListReviewsQuery, projectId: C.ProjectId): boolean {
  return page.items.length <= request.pageSize && page.items.every(item => item.projectId === projectId)
    && (!request.page || (page.snapshotId === request.page.snapshotId && page.nextCursor !== request.page.cursor));
}

/** @aiPurpose Checks a Review catalogue page's identity, bounds, order and project. @aiUsage Pass the unchanged query and bound Client project to callClientQuery or parseClientQueryResult. */
export function parseReviewQueryPage(input: unknown, request: C.ListReviewsQuery, projectId: C.ProjectId): C.DomainResult<C.ReviewQueryPage> {
  const query = C.parseContract("listReviewsQuery", request);
  if (!query.ok) return query;
  const parsed = C.parseContract("reviewQueryPage", input);
  return parsed.ok && !matches(parsed.value, query.value, projectId) ? invalid("Review page changed query scope, bounds or cursor.") : parsed;
}

/** @aiPurpose Checks Packet discovery metadata without treating expiry as absence. @aiUsage Keep the original optional Review filter; successful parsing does not authorize Packet reads. */
export function parsePacketQueryPage(input: unknown, request: C.ListPacketsQuery, projectId: C.ProjectId): C.DomainResult<C.PacketQueryPage> {
  const query = C.parseContract("listPacketsQuery", request);
  if (!query.ok) return query;
  const parsed = C.parseContract("packetQueryPage", input);
  return parsed.ok && (!matches(parsed.value, query.value, projectId) || (query.value.reviewId !== undefined && parsed.value.items.some(packet => packet.reviewId !== query.value.reviewId)))
    ? invalid("Packet page changed query scope, filter, bounds or cursor.") : parsed;
}

import { ServerServiceError } from "../domain/service-failure.js";
import type { EvidenceHistoryQuery } from "./repository-ports.js";

/**
 * @aiPurpose Match SQLite BINARY ordering for equal-time history records across local adapters.
 * @aiUsage Compare time, UTF-8 runtime identity, then UTF-8 record identity.
 */
export function compareHistoryKeys(
  a: [number, string, string],
  b: [number, string, string],
): number {
  return (
    a[0] - b[0] ||
    Buffer.compare(Buffer.from(a[1]), Buffer.from(b[1])) ||
    Buffer.compare(Buffer.from(a[2]), Buffer.from(b[2]))
  );
}

/**
 * @aiPurpose Reject unbounded or malformed repository history reads before adapter work.
 * @aiUsage Pass a decoded query; the maximum 101 includes one lookahead row for 100-item pages.
 */
export function assertHistoryQuery(query: EvidenceHistoryQuery): void {
  if (
    !Number.isSafeInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > 101 ||
    !Number.isSafeInteger(query.cutoff) ||
    query.cutoff < 0 ||
    (query.after !== undefined &&
      (!Array.isArray(query.after) ||
        query.after.length !== 3 ||
        !Number.isSafeInteger(query.after[0]) ||
        query.after[0] < 0 ||
        typeof query.after[1] !== "string" ||
        typeof query.after[2] !== "string"))
  )
    throw new ServerServiceError("invalid-input");
}

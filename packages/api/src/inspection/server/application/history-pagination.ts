import { ServerServiceError } from "../domain/service-failure.js";
import { compareHistoryKeys } from "../storage/history-query.js";
import type { HistoryPage, HistoryPageOptions } from "./contracts.js";

type Key = [number, string, string];
interface PageRequest {
  selector: string;
  cutoff: number;
  after?: Key;
  order?: "binary-v1";
  limit: number;
  cursor?: string;
}

/**
 * @aiPurpose Decode selector-bound cursors before issuing bounded history queries.
 * @aiUsage Enable binary order for new evidence traversals; unversioned cursors keep legacy order.
 */
export function historyPageRequest(
  options: HistoryPageOptions,
  selector: string,
  now: number,
  binary = false,
): PageRequest {
  const limit = options.limit ?? 50;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    throw new ServerServiceError("invalid-input");
  if (options.cursor === undefined)
    return { selector, limit, cutoff: now, ...(binary ? { order: "binary-v1" } : {}) };
  try {
    if (typeof options.cursor !== "string" || options.cursor.length > 2048) throw new Error();
    const cursor = JSON.parse(Buffer.from(options.cursor, "base64url").toString());
    if (
      cursor.selector !== selector ||
      !Number.isSafeInteger(cursor.cutoff) ||
      cursor.cutoff < 0 ||
      cursor.cutoff > now ||
      (cursor.order !== undefined && (!binary || cursor.order !== "binary-v1")) ||
      !Array.isArray(cursor.after) ||
      cursor.after.length !== 3 ||
      !Number.isSafeInteger(cursor.after[0]) ||
      cursor.after[0] < 0 ||
      typeof cursor.after[1] !== "string" ||
      typeof cursor.after[2] !== "string"
    )
      throw new Error();
    return {
      selector,
      cutoff: cursor.cutoff,
      after: cursor.after,
      limit,
      cursor: options.cursor,
      ...(cursor.order === undefined ? {} : { order: cursor.order }),
    };
  } catch {
    throw new ServerServiceError("invalid-input", "Invalid history cursor");
  }
}

/**
 * @aiPurpose Preserve legacy locale order while new evidence cursors use explicit UTF-8 ordering.
 * @aiUsage Use the comparator associated with the decoded traversal, including fallback adapters.
 */
export function historyComparator(request: PageRequest): (a: Key, b: Key) => number {
  return request.order === "binary-v1"
    ? compareHistoryKeys
    : (a, b) => a[0] - b[0] || a[1].localeCompare(b[1]) || a[2].localeCompare(b[2]);
}

/**
 * @aiPurpose Encode a history page from ordered rows including an optional lookahead row.
 * @aiUsage Provide only rows already filtered by the request cutoff, selector and after key.
 */
export function historyPageResult<T>(
  available: T[],
  request: PageRequest,
  key: (value: T) => Key,
): HistoryPage<T> {
  const records = available.slice(0, request.limit);
  const truncated = available.length > request.limit;
  const last = records.at(-1);
  return {
    records,
    truncated,
    snapshotAt: request.cutoff,
    limit: request.limit,
    ...(request.cursor === undefined ? {} : { cursor: request.cursor }),
    ...(truncated && last
      ? {
          nextCursor: Buffer.from(
            JSON.stringify({
              selector: request.selector,
              cutoff: request.cutoff,
              after: key(last),
              ...(request.order === undefined ? {} : { order: request.order }),
            }),
          ).toString("base64url"),
        }
      : {}),
  };
}

/**
 * @aiPurpose Page existing metadata traversals with their original locale-based ordering.
 * @aiUsage Supply immutable creation keys; cursor selectors never grant authority.
 */
export function page<T>(
  values: T[],
  options: HistoryPageOptions,
  selector: string,
  now: number,
  key: (value: T) => Key,
): HistoryPage<T> {
  const request = historyPageRequest(options, selector, now);
  const compare = historyComparator(request);
  const available = values
    .filter(
      (value) =>
        key(value)[0] <= request.cutoff &&
        (!request.after || compare(key(value), request.after) > 0),
    )
    .sort((a, b) => compare(key(a), key(b)));
  return historyPageResult(available, request, key);
}

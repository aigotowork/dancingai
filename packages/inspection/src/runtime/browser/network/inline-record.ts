/** @aiPurpose Fit configured inline bodies to the existing encoded Network evidence payload budget. */
import type { NetworkBodyResult, NetworkRecord } from "@dancingai/inspection-contracts/values";

const MAX_PAYLOAD_BYTES = 65_536;

// Bodies are already bounded UTF-8 samples. Budget the actual JSON representation too,
// since control characters may expand sixfold and both directions share one payload.
export function fitInlineRecord(record: NetworkRecord): NetworkRecord {
  if (!record.bodyCapture || size(record) <= MAX_PAYLOAD_BYTES) return record;
  const capture = { ...record.bodyCapture };
  const bounded = { ...record, bodyCapture: capture };
  const directions: Array<"request" | "response"> = ["request", "response"];
  directions.sort((a, b) => (capture[b].text?.length ?? 0) - (capture[a].text?.length ?? 0));
  for (const direction of directions) {
    if (size(bounded) <= MAX_PAYLOAD_BYTES) break;
    const body = capture[direction];
    if (!body.text) continue;
    let low = 0;
    let high = body.text.length;
    capture[direction] = truncate(body, 0);
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      capture[direction] = truncate(body, mid);
      if (size(bounded) <= MAX_PAYLOAD_BYTES) low = mid;
      else high = mid - 1;
    }
    capture[direction] = truncate(body, low);
  }
  return bounded;
}
function truncate(body: NetworkBodyResult, length: number): NetworkBodyResult {
  let text = body.text?.slice(0, length) ?? "";
  const last = text.charCodeAt(text.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) text = text.slice(0, -1);
  return {
    ...body,
    state: "truncated",
    text,
    capturedBytes: new TextEncoder().encode(text).length,
    reason: "transport-byte-budget",
  };
}
function size(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

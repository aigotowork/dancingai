import { type SerializedValue, safeSerialize } from "@dancingai/inspection-contracts/values";

/** One bounded serialization; React element ownership and debug internals never become props facts. */
export function serializeComponentProps(props: unknown): SerializedValue {
  const value = safeSerialize(props, {
    maxDepth: 4,
    maxTotalNodes: 400,
    maxStringLength: 2000,
    redactKeys: [
      /password/i,
      /passcode/i,
      /secret/i,
      /token/i,
      /api[-_]?key/i,
      /authorization/i,
      /cookie/i,
      /^_(owner|store|debug.*)$/,
      /^__react/,
      /^(__dancingai|data-dancingai-)/,
      /^ref$/,
    ],
  });
  const pending = [{ value, depth: 0 }];
  let nodes = 0;
  while (pending.length) {
    const entry = pending.pop()!;
    if (++nodes > 600 || entry.depth > 8) return truncated();
    if (typeof entry.value === "string" && entry.value.length > 2020) return truncated();
    if (entry.value && typeof entry.value === "object") {
      const entries = Object.entries(entry.value);
      if (entries.length > 51 || entries.some(([key]) => key.length > 2000)) return truncated();
      for (const [, child] of entries) pending.push({ value: child, depth: entry.depth + 1 });
    }
  }
  return JSON.stringify(value).length <= 32_768 ? value : truncated();
}
function truncated(): SerializedValue {
  return { $type: "truncated", value: "Props preview exceeded the bounded detail budget." };
}

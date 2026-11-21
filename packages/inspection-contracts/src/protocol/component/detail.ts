import {feedbackPageAnchorSchema} from "../../context/contract/schema.js";
import type { SerializedValue } from "../../values/index.js";
import { hasOnlyKeys, isPlainRecord } from "../internal/validation.js";

/** Independent request-time observations; source and Hook state retain their own APIs. */
export type ComponentDetailLane<T> =
  | { status: "found"; value: T }
  | { status: "unavailable"; reason: string };
export type ComponentRenderedRoot = import("zod").infer<typeof import("../schema/component.js").ComponentRenderedRootSchema>;
export type ComponentDomDetail = import("zod").infer<typeof import("../schema/component.js").ComponentDomDetailSchema>;
export type ComponentDetailResult = import("zod").infer<typeof import("../schema/component.js").ComponentDetailResultSchema>;

export function isComponentDetailResult(
  value: Record<string, unknown>,
  componentId: string,
): value is Record<string, unknown> & ComponentDetailResult {
  return (
    hasOnlyKeys(value, ["kind", "componentId", "capturedAt", "props", "dom"]) &&
    value.kind === "detail" &&
    value.componentId === componentId &&
    Number.isSafeInteger(value.capturedAt) &&
    (value.capturedAt as number) >= 0 &&
    lane(value.props, props) &&
    lane(value.dom, dom)
  );
}
function lane(value: unknown, check: (value: unknown) => boolean): boolean {
  if (!isPlainRecord(value)) return false;
  return value.status === "found"
    ? hasOnlyKeys(value, ["status", "value"]) && check(value.value)
    : value.status === "unavailable" &&
        hasOnlyKeys(value, ["status", "reason"]) &&
        text(value.reason, 256) &&
        value.reason.length > 0;
}
function text(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max;
}
function dom(value: unknown): boolean {
  return (
    isPlainRecord(value) &&
    hasOnlyKeys(value, ["roots", "truncated", "gaps", "feedbackAnchor"]) &&
    (value.feedbackAnchor === undefined || feedbackPageAnchorSchema.safeParse(value.feedbackAnchor).success) &&
    typeof value.truncated === "boolean" &&
    Array.isArray(value.gaps) &&
    value.gaps.length <= 32 &&
    value.gaps.every((gap) => text(gap, 512)) &&
    Array.isArray(value.roots) &&
    value.roots.length <= 16 &&
    value.roots.every(
      (root) =>
        isPlainRecord(root) &&
        hasOnlyKeys(root, ["tag", "role", "name", "description", "text"]) &&
        text(root.tag, 128) &&
        root.tag.length > 0 &&
        text(root.text, 4000) &&
        ["role", "name", "description"].every(
          (key) => root[key] === undefined || text(root[key], 512),
        ),
    ) &&
    value.roots.reduce((length, root) => length + (root as { text: string }).text.length, 0) <= 4000
  );
}
function props(value: unknown): boolean {
  const encoded = JSON.stringify(value);
  if (encoded === undefined || encoded.length > 32_768) return false;
  const stack = [{ value, depth: 0 }];
  let count = 0;
  while (stack.length) {
    const entry = stack.pop()!;
    if (++count > 600 || entry.depth > 8) return false;
    if (entry.value === null || typeof entry.value === "boolean") continue;
    if (typeof entry.value === "number") {
      if (!Number.isFinite(entry.value)) return false;
      continue;
    }
    if (typeof entry.value === "string") {
      if (entry.value.length > 2020) return false;
      continue;
    }
    if (!Array.isArray(entry.value) && !isPlainRecord(entry.value)) return false;
    const entries = Object.entries(entry.value);
    if (entries.length > 51 || entries.some(([key]) => key.length > 2000)) return false;
    for (const [, child] of entries) stack.push({ value: child, depth: entry.depth + 1 });
  }
  return true;
}

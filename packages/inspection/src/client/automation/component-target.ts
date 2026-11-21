/** @aiPurpose Resolve exact semantic intent against one complete producer snapshot. */
import type { ComponentIndexRecord } from "@dancingai/inspection-contracts/values";
import type { ComponentAutomationTargetInput } from "./component-automation-contract.js";

export type TargetMatch =
  | { status: "matched"; component: ComponentIndexRecord }
  | {
      status: "not-found" | "ambiguous" | "unsupported";
      reason: string;
      matches: readonly ComponentIndexRecord[];
    };

/** @aiPurpose Bound and detach an author target before matching or waiting. @aiUsage Invalid descriptions return unsupported; never broaden an incomplete selector. */
export function copyTarget<Target extends ComponentAutomationTargetInput>(
  target: Target,
  depth = 0,
): Target {
  if (depth > 16 || !target || typeof target !== "object" || Array.isArray(target))
    throw new TypeError("Target scope is invalid or too deep");
  if ("componentId" in target) {
    const keys = Object.keys(target);
    const descriptor = Object.getOwnPropertyDescriptor(target, "componentId");
    if (
      keys.length !== 1 ||
      keys[0] !== "componentId" ||
      !descriptor ||
      !("value" in descriptor) ||
      typeof descriptor.value !== "string" ||
      !descriptor.value.length ||
      descriptor.value.length > 256
    ) {
      throw new TypeError("A component ID target requires one bounded exact ID");
    }
    return { componentId: descriptor.value } as Target;
  }
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(target)) {
    if (!["name", "domain", "role", "key", "scope", "description"].includes(key))
      throw new TypeError("Unknown target condition");
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    if (!descriptor || !("value" in descriptor))
      throw new TypeError("Target accessors are unsupported");
    const value: unknown = descriptor.value;
    if (key === "scope")
      result.scope = copyTarget(value as ComponentAutomationTargetInput, depth + 1);
    else {
      if (
        typeof value !== "string" ||
        !value.length ||
        value.length > (key === "description" ? 2000 : 256)
      )
        throw new TypeError("Target conditions must be bounded nonempty strings");
      result[key] = value;
    }
  }
  if (typeof result.name !== "string") throw new TypeError("A semantic meta.name is required");
  return result as unknown as Target;
}

/** @aiPurpose Match semantic descendants independently of incidental wrappers and child order. @aiUsage Supply committed complete records only; missing key evidence is unsupported. */
export function matchTarget(
  records: readonly ComponentIndexRecord[],
  target: ComponentAutomationTargetInput,
): TargetMatch {
  if ("componentId" in target) {
    const component = records.find((record) => record.id === target.componentId);
    return component
      ? { status: "matched", component }
      : { status: "not-found", reason: "component-id-not-current", matches: [] };
  }
  let scope: ComponentIndexRecord | undefined;
  if (target.scope) {
    const parent = matchTarget(records, target.scope);
    if (parent.status !== "matched") return { ...parent, reason: `scope: ${parent.reason}` };
    scope = parent.component;
  }
  const byId = new Map(records.map((record) => [record.id, record]));
  const candidates = records.filter(
    (record) =>
      record.meta?.name === target.name &&
      (target.domain === undefined || record.meta.domain === target.domain) &&
      (target.role === undefined || record.meta.role === target.role) &&
      (!scope || isDescendant(record, scope.id, byId)),
  );
  if (target.key !== undefined && candidates.some((record) => !record.locator))
    return { status: "unsupported", reason: "key-evidence-unavailable", matches: candidates };
  const matches = candidates.filter(
    (record) => target.key === undefined || ownKey(record) === target.key,
  );
  if (matches.length === 1) return { status: "matched", component: matches[0]! };
  return {
    status: matches.length ? "ambiguous" : "not-found",
    reason: matches.length ? "multiple-semantic-matches" : "no-semantic-match",
    matches,
  };
}

function ownKey(record: ComponentIndexRecord): string | undefined {
  const path = record.locator?.path ?? [];
  for (let index = path.length - 2; index >= 0; index--) {
    const segment = path[index]!;
    if (segment.startsWith("site:")) break;
    if (segment.startsWith("key:")) return segment.slice(4);
  }
  return undefined;
}

function isDescendant(
  record: ComponentIndexRecord,
  scopeId: string,
  byId: ReadonlyMap<string, ComponentIndexRecord>,
): boolean {
  const seen = new Set<string>();
  let id = record.parentId;
  while (id && !seen.has(id)) {
    if (id === scopeId) return true;
    seen.add(id);
    id = byId.get(id)?.parentId;
  }
  return false;
}

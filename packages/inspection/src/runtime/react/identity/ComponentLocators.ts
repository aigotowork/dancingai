/** @aiPurpose Derive bounded location clues inside the single committed React producer. */
import { type ComponentLocator, isComponentLocator } from "@dancingai/inspection-contracts/values";

/** @aiPurpose Append a verified Fiber's scalar key without exposing its private handle. @aiUsage Carry the path through committed traversal, never through return pointers. */
export function keyedLocatorPath(path: readonly string[], key: unknown): readonly string[] {
  if (path.length >= 64 || path[0] === "invalid") return ["invalid"];
  if (key == null) return path;
  if (typeof key !== "string" || !key.length || key.length > 256) return ["invalid"];
  return [...path, `key:${key}`];
}

/** @aiPurpose Withhold duplicate ancestry instead of assigning occurrence numbers. @aiUsage Use one complete staged producer view; absent values cannot be guessed later. */
export function uniqueComponentLocators(
  paths: readonly string[][],
): (ComponentLocator | undefined)[] {
  const counts = new Map<string, number>();
  for (const path of paths) {
    const value = JSON.stringify(path);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return paths.map((path) => {
    const locator: ComponentLocator = { version: 1, path: [...path] };
    if (!isComponentLocator(locator)) return undefined;
    for (let end = 1; end <= path.length; end++) {
      if ((counts.get(JSON.stringify(path.slice(0, end))) ?? 0) > 1) return undefined;
    }
    return locator;
  });
}

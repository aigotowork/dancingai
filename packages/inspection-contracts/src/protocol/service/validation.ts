import {
  hasOnlyKeys,
  isCanonicalBoundedString,
  isNonNegativeSafeInteger,
  isPlainRecord,
} from "../internal/validation.js";
import { isJsonValue } from "../transport/json.js";
import { SAAS_LIMITS, type SaasPageParams } from "./model.js";
import { isSaasOrigin } from "./origin.js";

export const id = (value: unknown): value is string =>
  isCanonicalBoundedString(value, SAAS_LIMITS.identifier);
export const label = (value: unknown): value is string =>
  isCanonicalBoundedString(value, SAAS_LIMITS.label);
export const time = isNonNegativeSafeInteger;
export const revision = (value: unknown): value is number => time(value) && value > 0;
export const secret = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length >= 32 &&
  value.length <= SAAS_LIMITS.secret &&
  /^[\x21-\x7e]+$/.test(value);
export const limit = (value: unknown): value is number =>
  time(value) && value >= 1 && value <= SAAS_LIMITS.page;
export const cursor = (value: unknown): value is string =>
  isCanonicalBoundedString(value, SAAS_LIMITS.cursor);
/** Reject accessors, symbols, hidden fields and decorated arrays without invoking getters. */
export function data(value: unknown): boolean {
  if (!isJsonValue(value)) return false;
  if (value === null || typeof value !== "object") return true;
  if (Array.isArray(value)) {
    return Reflect.ownKeys(value).length === value.length + 1 && value.every(data);
  }
  return Reflect.ownKeys(value).every((key) => {
    const field = Object.getOwnPropertyDescriptor(value, key);
    return (
      typeof key === "string" && field?.enumerable === true && "value" in field && data(field.value)
    );
  });
}
export function record(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  try {
    return isPlainRecord(value) && data(value) && hasOnlyKeys(value, keys);
  } catch {
    return false;
  }
}
export function optional(
  value: Record<string, unknown>,
  key: string,
  guard: (v: unknown) => boolean,
): boolean {
  return !Object.hasOwn(value, key) || guard(value[key]);
}
export function origin(value: unknown): value is string {
  return isSaasOrigin(value, "runtime");
}
export function origins(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= SAAS_LIMITS.origins &&
    value.every((value) => isSaasOrigin(value, "client")) &&
    new Set(value).size === value.length
  );
}
export function pageParams(value: Record<string, unknown>): boolean {
  return limit(value.limit) && optional(value, "cursor", cursor);
}
export function page(value: Record<string, unknown>, params: SaasPageParams): boolean {
  return (
    value.limit === params.limit &&
    value.cursor === params.cursor &&
    time(value.snapshotAt) &&
    Array.isArray(value.items) &&
    value.items.length <= params.limit &&
    optional(value, "nextCursor", cursor) &&
    (!Object.hasOwn(value, "nextCursor") || value.nextCursor !== params.cursor) &&
    (!Object.hasOwn(value, "nextCursor") || value.items.length > 0) &&
    Array.isArray(value.limitations) &&
    value.limitations.length <= SAAS_LIMITS.limitations &&
    value.limitations.every(label) &&
    new Set(value.limitations).size === value.limitations.length
  );
}
/** Stable tuple ordering; JSON tuple identity avoids delimiter collisions. */
export function ordered<T>(
  items: T[],
  key: (item: T) => [number, string, string],
  cutoff: number,
): boolean {
  let previous: [number, string, string] | undefined;
  const ids = new Set<string>();
  for (const item of items) {
    const current = key(item);
    const identity = JSON.stringify(current.slice(1));
    if (current[0] > cutoff || ids.has(identity)) return false;
    if (
      previous &&
      (current[0] < previous[0] ||
        (current[0] === previous[0] &&
          (current[1] < previous[1] || (current[1] === previous[1] && current[2] <= previous[2]))))
    )
      return false;
    ids.add(identity);
    previous = current;
  }
  return true;
}

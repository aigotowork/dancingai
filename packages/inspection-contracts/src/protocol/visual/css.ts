import { hasOnlyArrayDataProperties, isPlainRecord } from "../internal/validation.js";

const CSS_PROPERTY_RE = /^(?:--[a-z0-9_-]+|[a-z][a-z0-9-]*)$/;

export function isCanonicalCssProperty(value: unknown, maximumLength: number): value is string {
  return (
    Number.isSafeInteger(maximumLength) &&
    maximumLength >= 1 &&
    typeof value === "string" &&
    value.length <= maximumLength &&
    CSS_PROPERTY_RE.test(value)
  );
}

export function isCanonicalCssPropertyCollection(
  value: unknown,
  maximumItems: number,
  maximumLength: number,
): value is string[] {
  return (
    Number.isSafeInteger(maximumItems) &&
    maximumItems >= 0 &&
    Array.isArray(value) &&
    hasOnlyArrayDataProperties(value) &&
    value.length <= maximumItems &&
    value.every((property) => isCanonicalCssProperty(property, maximumLength)) &&
    new Set(value).size === value.length
  );
}

export function hasOnlyRequestedCssProperties(
  value: unknown,
  requestedProperties: readonly string[] | undefined,
): boolean {
  if (requestedProperties === undefined || value === undefined) return true;
  if (!isPlainRecord(value)) return false;
  const requested = new Set(requestedProperties);
  return Object.keys(value).every((property) => requested.has(property));
}

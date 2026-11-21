export const MAX_IDENTIFIER_LENGTH = 256;
export const MAX_METHOD_LENGTH = 256;
export const MAX_METADATA_STRING_LENGTH = 4_096;
export const MAX_ERROR_MESSAGE_LENGTH = 4_096;
export const MAX_COMPONENT_ID_LENGTH = 256;

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  try {
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  } catch {
    return false;
  }
}

export function isBoundedNonEmptyString(value: unknown, maximumLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maximumLength;
}

export function isCanonicalBoundedString(value: unknown, maximumLength: number): value is string {
  return (
    isBoundedNonEmptyString(value, maximumLength) && value.trim() === value && !value.includes("\0")
  );
}

export function hasOptionalBoundedString(
  record: Record<string, unknown>,
  key: string,
  maximumLength: number,
): boolean {
  return !Object.hasOwn(record, key) || isBoundedNonEmptyString(record[key], maximumLength);
}

export function hasOptionalBoolean(record: Record<string, unknown>, key: string): boolean {
  return !Object.hasOwn(record, key) || typeof record[key] === "boolean";
}

export function hasOptionalLimit(
  record: Record<string, unknown>,
  key: string,
  maximum: number,
): boolean {
  return (
    !Object.hasOwn(record, key) ||
    (typeof record[key] === "number" &&
      Number.isSafeInteger(record[key]) &&
      (record[key] as number) >= 1 &&
      (record[key] as number) <= maximum)
  );
}

export function hasOnlyKeys(
  record: Record<string, unknown>,
  allowedKeys: readonly string[],
): boolean {
  const allowed = new Set(allowedKeys);
  return Object.keys(record).every((key) => allowed.has(key));
}

export function hasOnlyDataProperties(record: Record<string, unknown>): boolean {
  try {
    return Reflect.ownKeys(record).every((key) => {
      if (typeof key !== "string") return false;
      const descriptor = Object.getOwnPropertyDescriptor(record, key);
      if (descriptor === undefined) return false;
      return descriptor.enumerable && "value" in descriptor;
    });
  } catch {
    return false;
  }
}

export function hasOnlyArrayDataProperties(value: readonly unknown[]): boolean {
  try {
    let indexedProperties = 0;
    for (const key of Reflect.ownKeys(value)) {
      if (key === "length") continue;
      if (typeof key !== "string" || !/^(?:0|[1-9][0-9]*)$/.test(key)) return false;
      const index = Number(key);
      if (!Number.isSafeInteger(index) || index < 0 || index >= value.length) return false;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (descriptor === undefined || !descriptor.enumerable || !("value" in descriptor)) {
        return false;
      }
      indexedProperties += 1;
    }
    return indexedProperties === value.length;
  } catch {
    return false;
  }
}

export function isRuntimeComponentId(value: unknown): value is string {
  return (
    isBoundedNonEmptyString(value, MAX_COMPONENT_ID_LENGTH) &&
    value.trim() === value &&
    !value.startsWith("dus_")
  );
}

export function isComponentIdInput(value: unknown): value is string {
  return (
    isBoundedNonEmptyString(value, MAX_COMPONENT_ID_LENGTH) && !value.trim().startsWith("dus_")
  );
}

export function normalizeComponentIdParams<T extends { componentId: string }>(value: T): T {
  return { ...value, componentId: value.componentId.trim() };
}

export function isExactComponentParams(value: unknown): value is { componentId: string } {
  try {
    return (
      isPlainRecord(value) &&
      hasOnlyKeys(value, ["componentId"]) &&
      isComponentIdInput(value.componentId)
    );
  } catch {
    return false;
  }
}

export function normalizedComponentId(value: { componentId: string }): string | undefined {
  return isComponentIdInput(value.componentId) ? value.componentId.trim() : undefined;
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isNonNegativeFiniteNumber(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0;
}

export function isPositiveFiniteNumber(value: unknown): value is number {
  return isFiniteNumber(value) && value > 0;
}

export function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

export function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function assertIdentifier(value: string, label: string): void {
  if (!isBoundedNonEmptyString(value, MAX_IDENTIFIER_LENGTH)) {
    throw new TypeError(`${label} must be a non-empty bounded string`);
  }
}

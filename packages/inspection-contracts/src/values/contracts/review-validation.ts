/** Shared, host-neutral validation primitives for review contracts. */

export const MAX_REVIEW_IDENTIFIER_LENGTH = 256;
export const MAX_REVIEW_STRING_LENGTH = 4_096;
export const MAX_REVIEW_SOURCE_FILE_LENGTH = 1_024;
export const MAX_REVIEW_TAGS = 32;
export const MAX_REVIEW_TAG_LENGTH = 128;
export const MAX_REVIEW_ITEMS = 100;
export const MAX_REVIEW_LIMITATIONS = 32;
export const MAX_REVIEW_METADATA_KEYS = 64;
export const MAX_REVIEW_JSON_DEPTH = 16;
export const MAX_REVIEW_JSON_VALUES = 2_048;

const SENSITIVE_KEY_PATTERN =
  /(?:pass(?:word|phrase)?|token|secret|credential|authorization|cookie|api[-_]?key|private[-_]?key|access[-_]?key|client[-_]?secret)/i;

export function isReviewIdentifier(value: unknown): value is string {
  return isBoundedString(value, MAX_REVIEW_IDENTIFIER_LENGTH);
}

export function isReviewString(
  value: unknown,
  maximum = MAX_REVIEW_STRING_LENGTH,
): value is string {
  return isBoundedString(value, maximum);
}

export function isBoundedString(value: unknown, maximum: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= maximum;
}

export function isReviewNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function isReviewFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isReviewInteger(
  value: unknown,
  maximum = Number.MAX_SAFE_INTEGER,
): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= maximum;
}

export function isReviewPlainRecord(value: unknown): value is Record<string, unknown> {
  try {
    return (
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      Object.getPrototypeOf(value) === Object.prototype
    );
  } catch {
    return false;
  }
}

export function hasOnlyReviewKeys(
  value: Record<string, unknown>,
  keys: readonly string[],
): boolean {
  try {
    const allowed = new Set(keys);
    return Object.keys(value).every((key) => allowed.has(key));
  } catch {
    return false;
  }
}

export function hasReviewDataProperties(value: Record<string, unknown>): boolean {
  try {
    for (const key of Object.keys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (descriptor === undefined || !descriptor.enumerable || !("value" in descriptor))
        return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function hasReviewKey(value: Record<string, unknown>, key: string): boolean {
  try {
    return Object.hasOwn(value, key);
  } catch {
    return false;
  }
}

export function isSensitiveReviewKey(value: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(value);
}

/** Rejects accessors, cycles, non-JSON values and sensitive field names. */
export function isSafeReviewJson(value: unknown): boolean {
  const active = new WeakSet<object>();
  const stack: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
  let count = 0;
  try {
    while (stack.length > 0) {
      const frame = stack.pop();
      if (frame === undefined) break;
      count += 1;
      if (count > MAX_REVIEW_JSON_VALUES || frame.depth > MAX_REVIEW_JSON_DEPTH) return false;
      if (frame.value === null || typeof frame.value === "boolean") continue;
      if (typeof frame.value === "number") {
        if (!Number.isFinite(frame.value)) return false;
        continue;
      }
      if (typeof frame.value === "string") {
        if (frame.value.length > MAX_REVIEW_STRING_LENGTH) return false;
        continue;
      }
      if (typeof frame.value !== "object") return false;
      const container = frame.value;
      if (active.has(container)) return false;
      active.add(container);
      if (Array.isArray(container)) {
        if (
          container.length > MAX_REVIEW_ITEMS ||
          !hasReviewDataProperties(container as unknown as Record<string, unknown>)
        )
          return false;
        for (let index = container.length - 1; index >= 0; index -= 1) {
          const descriptor = Object.getOwnPropertyDescriptor(container, String(index));
          if (descriptor === undefined || !("value" in descriptor)) return false;
          stack.push({ value: descriptor.value, depth: frame.depth + 1 });
        }
      } else {
        if (
          !isReviewPlainRecord(container) ||
          Object.keys(container).length > MAX_REVIEW_METADATA_KEYS
        )
          return false;
        for (const key of Object.keys(container)) {
          if (isSensitiveReviewKey(key)) return false;
          const descriptor = Object.getOwnPropertyDescriptor(container, key);
          if (descriptor === undefined || !descriptor.enumerable || !("value" in descriptor))
            return false;
          stack.push({ value: descriptor.value, depth: frame.depth + 1 });
        }
      }
      active.delete(container);
    }
  } catch {
    return false;
  }
  return true;
}

export function isReviewStringCollection(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_REVIEW_TAGS &&
    value.every((item) => isBoundedString(item, MAX_REVIEW_TAG_LENGTH)) &&
    new Set(value).size === value.length
  );
}

export function isReviewLimit(value: unknown, maximum = MAX_REVIEW_ITEMS): value is number {
  return isReviewInteger(value, maximum) && value > 0;
}

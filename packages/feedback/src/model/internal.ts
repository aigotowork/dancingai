import type { DomainErrorCode, DomainResult, JsonValue } from "./types.js";

/** @aiPurpose Constructs a pure domain failure. @aiUsage Internal operation helper. */
export function rejected(code: DomainErrorCode, message: string, details?: JsonValue): DomainResult<never> {
  return { ok: false, error: { code, message, retryable: false, ...(details === undefined ? {} : { details }) } };
}

// Copy before freezing: Core must never freeze or modify caller-owned values.
/** @aiPurpose Copies and freezes immutable domain output. @aiUsage Internal helper for outputs without Maps or SDK values. */
export function snapshot<T>(value: T): T {
  if (Array.isArray(value)) return Object.freeze(value.map(snapshot)) as T;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).filter(([, child]) => child !== undefined).map(([key, child]) => [key, snapshot(child)]);
    return Object.freeze(Object.fromEntries(entries)) as T;
  }
  return value;
}

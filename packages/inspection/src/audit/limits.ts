import type { AuditLimits, AuditOptions } from "./types.js";

export const DEFAULT_AUDIT_LIMITS: AuditLimits = {
  maxFindings: 32,
  maxSelectorsPerFinding: 3,
  maxSelectorDepth: 8,
  maxSelectorLength: 180,
  maxTextLength: 120,
  maxMessageLength: 240,
  maxSerializedBytes: 32_768,
  maxLimitations: 12,
};

const MIN_LIMIT = 1;

export function normalizeLimits(options: AuditOptions = {}): AuditLimits {
  const value = (key: keyof AuditLimits, fallback: number): number => {
    const candidate = options[key];
    return typeof candidate === "number" && Number.isFinite(candidate)
      ? Math.max(MIN_LIMIT, Math.floor(candidate))
      : fallback;
  };

  return {
    maxFindings: value("maxFindings", DEFAULT_AUDIT_LIMITS.maxFindings),
    maxSelectorsPerFinding: value(
      "maxSelectorsPerFinding",
      DEFAULT_AUDIT_LIMITS.maxSelectorsPerFinding,
    ),
    maxSelectorDepth: value("maxSelectorDepth", DEFAULT_AUDIT_LIMITS.maxSelectorDepth),
    maxSelectorLength: value("maxSelectorLength", DEFAULT_AUDIT_LIMITS.maxSelectorLength),
    maxTextLength: value("maxTextLength", DEFAULT_AUDIT_LIMITS.maxTextLength),
    maxMessageLength: value("maxMessageLength", DEFAULT_AUDIT_LIMITS.maxMessageLength),
    maxSerializedBytes: value("maxSerializedBytes", DEFAULT_AUDIT_LIMITS.maxSerializedBytes),
    maxLimitations: value("maxLimitations", DEFAULT_AUDIT_LIMITS.maxLimitations),
  };
}

export function boundedText(value: string, maximum: number): { value: string; truncated: boolean } {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maximum) {
    return { value: normalized, truncated: false };
  }
  return { value: `${normalized.slice(0, Math.max(0, maximum - 1)).trimEnd()}…`, truncated: true };
}

export function utf8ByteLength(value: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(value).byteLength;
  }
  return encodeURIComponent(value).replace(/%[0-9A-F]{2}|./g, "x").length;
}

import type { AuditLocator, AuditOutcome, AuditSeverity } from "../types.js";

/**
 * @aiPurpose Describe producer-supplied confidence independently from audit severity.
 * @aiUsage Omit confidence when the producer has supplied no confidence evidence.
 */
export type AuditConfidence = "high" | "medium" | "low";

/**
 * @aiPurpose Carry validated audit facts, including legacy selector compatibility.
 * @aiUsage Prefer auditLocator for complete evidence; locator is only a selector hint.
 */
export interface AuditEvidenceFinding {
  readonly id: string;
  readonly category: string;
  readonly severity: AuditSeverity;
  readonly confidence?: AuditConfidence;
  readonly message: string;
  readonly help?: string;
  readonly measurements: readonly { readonly name: string; readonly value: number }[];
  readonly limitations: readonly string[];
  readonly locator?: string;
  readonly auditLocator?: AuditLocator;
}

/**
 * @aiPurpose Carry copied, bounded audit evidence without deriving visual judgments.
 * @aiUsage Retain findings through the caller's own scope and identity authority.
 */
export interface AuditEvidenceResult {
  readonly status: AuditOutcome;
  readonly findings: readonly AuditEvidenceFinding[];
  readonly confidence?: AuditConfidence;
  readonly measurements: readonly { readonly name: string; readonly value: number }[];
  readonly limitations: readonly string[];
  readonly truncated: boolean;
  readonly reason?: string;
}

/**
 * @aiPurpose Bound one synchronous audit request and its cancellation intent.
 * @aiUsage Check the signal before and after invoking an AuditRunner.
 */
export interface AuditRequest {
  readonly maxFindings?: number;
  readonly signal?: AbortSignal;
}

/**
 * @aiPurpose Define the synchronous caller-owned Document boundary for audit producers.
 * @aiUsage Validate returned unknown data with normalizeAuditResult before retaining it.
 */
export type AuditRunner = (
  document: Document,
  options: { readonly maxFindings: number },
) => unknown;

const MAX_FINDINGS = 64;
const MAX_INPUT_FINDINGS = 256;
const MAX_LIMITATIONS = 16;
const MAX_MEASUREMENTS = 16;
const INVALID = Symbol("invalid-audit-locator");
const SEVERITIES = new Set(["critical", "serious", "moderate", "minor"]);
const STATUSES = new Set(["unavailable", "empty", "found", "truncated"]);

/**
 * @aiPurpose Normalize raw or previously normalized audit facts at an untrusted boundary.
 * @aiUsage Pass producer output and an optional narrower finding limit; invalid data fails closed.
 */
export function normalizeAuditResult(value: unknown, maximum = MAX_FINDINGS): AuditEvidenceResult {
  try {
    if (!isBoundedJson(value) || !isRecord(value)) return unavailableAudit("audit-result-invalid");
    return (
      normalizeResult(value, auditFindingLimit(maximum)) ?? unavailableAudit("audit-result-invalid")
    );
  } catch {
    return unavailableAudit("audit-result-invalid");
  }
}

/**
 * @aiPurpose Clamp caller-selected findings to the audit evidence ceiling.
 * @aiUsage Apply before calling a producer as well as when validating its output.
 */
export function auditFindingLimit(value?: number): number {
  if (value === undefined) return MAX_FINDINGS;
  return Number.isFinite(value) ? Math.max(1, Math.min(MAX_FINDINGS, Math.floor(value))) : 1;
}

/**
 * @aiPurpose Express missing audit evidence without inventing a confidence value.
 * @aiUsage Supply a bounded reason for disposed, aborted, missing or invalid producers.
 */
export function unavailableAudit(reason: string): AuditEvidenceResult {
  const boundedReason = text(reason, 256) ?? "audit-unavailable";
  return {
    status: "unavailable",
    findings: [],
    measurements: [],
    limitations: [boundedReason],
    truncated: false,
    reason: boundedReason,
  };
}

function normalizeResult(
  value: Record<string, unknown>,
  maximum: number,
): AuditEvidenceResult | undefined {
  if (typeof value.status !== "string" || !STATUSES.has(value.status)) return undefined;
  if (Object.hasOwn(value, "truncated") && typeof value.truncated !== "boolean") return undefined;
  if (Object.hasOwn(value, "confidence") && !isConfidence(value.confidence)) return undefined;
  const limitations = readLimitations(value.limitations);
  const measurements = readMeasurements(value);
  if (limitations === undefined || measurements === undefined) return undefined;
  if (!Array.isArray(value.findings) || value.findings.length > MAX_INPUT_FINDINGS)
    return undefined;
  const findings: AuditEvidenceFinding[] = [];
  const ids = new Set<string>();
  for (const candidate of value.findings) {
    const finding = normalizeFinding(candidate);
    if (finding === undefined || ids.has(finding.id)) return undefined;
    ids.add(finding.id);
    findings.push(finding);
  }
  if (value.status === "unavailable") {
    if (findings.length !== 0) return undefined;
    return unavailableAudit(text(value.reason, 256) ?? limitations[0] ?? "audit-unavailable");
  }
  const sourceTruncated = value.truncated === true;
  if (sourceTruncated && limitations.length === 0) return undefined;
  if (value.status === "empty" && (findings.length !== 0 || sourceTruncated)) return undefined;
  if (value.status === "found" && findings.length === 0) return undefined;
  if (value.status === "truncated" && !sourceTruncated) return undefined;
  const truncated = sourceTruncated || findings.length > maximum;
  if (truncated && limitations.length === 0) limitations.push("audit-findings-truncated");
  return {
    status: truncated ? "truncated" : (value.status as AuditOutcome),
    findings: findings.slice(0, maximum),
    ...(isConfidence(value.confidence) ? { confidence: value.confidence } : {}),
    measurements,
    limitations,
    truncated,
  };
}

function normalizeFinding(value: unknown): AuditEvidenceFinding | undefined {
  if (!isRecord(value)) return undefined;
  const id = text(value.id, 256);
  const category = text(value.category, 128);
  const message = text(value.message, 512);
  if (id === undefined || category === undefined || message === undefined) return undefined;
  if (typeof value.severity !== "string" || !SEVERITIES.has(value.severity)) return undefined;
  if (Object.hasOwn(value, "confidence") && !isConfidence(value.confidence)) return undefined;
  const help = text(value.help, 1_024);
  if (Object.hasOwn(value, "help") && help === undefined) return undefined;
  const rawLocator = readLocator(value.locator);
  const structuredLocator = readLocator(value.auditLocator);
  if (
    rawLocator === INVALID ||
    structuredLocator === INVALID ||
    typeof structuredLocator === "string"
  )
    return undefined;
  const auditLocator =
    structuredLocator ?? (typeof rawLocator === "object" ? rawLocator : undefined);
  const locator =
    typeof rawLocator === "string"
      ? rawLocator
      : auditLocator?.scope === "element"
        ? auditLocator.primarySelector
        : undefined;
  if (
    structuredLocator !== undefined &&
    rawLocator !== undefined &&
    (typeof rawLocator !== "string" ||
      structuredLocator.scope !== "element" ||
      structuredLocator.primarySelector !== rawLocator)
  )
    return undefined;
  const measurements = readMeasurements(value);
  const limitations = readLimitations(value.limitations);
  if (measurements === undefined || limitations === undefined) return undefined;
  if (Object.hasOwn(value, "weight")) {
    if (
      typeof value.weight !== "number" ||
      !Number.isFinite(value.weight) ||
      value.weight < 0 ||
      measurements.length >= MAX_MEASUREMENTS
    )
      return undefined;
    measurements.push({ name: "weight", value: value.weight });
  }
  return {
    id,
    category,
    severity: value.severity as AuditSeverity,
    message,
    measurements,
    limitations,
    ...(isConfidence(value.confidence) ? { confidence: value.confidence } : {}),
    ...(help === undefined ? {} : { help }),
    ...(locator === undefined ? {} : { locator }),
    ...(auditLocator === undefined ? {} : { auditLocator }),
  };
}

function readLocator(value: unknown): AuditLocator | string | undefined | typeof INVALID {
  if (value === undefined) return undefined;
  if (typeof value === "string") return text(value, 512) ?? INVALID;
  if (!isRecord(value)) return INVALID;
  if (value.scope === "page") {
    const anchor = text(value.anchor, 512);
    return hasOnlyKeys(value, ["scope", "anchor"]) && anchor !== undefined
      ? { scope: "page", anchor }
      : INVALID;
  }
  if (
    value.scope !== "element" ||
    !hasOnlyKeys(value, ["scope", "selectors", "primarySelector", "tagName", "textSnippet"])
  )
    return INVALID;
  const primarySelector = text(value.primarySelector, 512);
  const tagName = text(value.tagName, 64);
  const textSnippet = text(value.textSnippet, 120);
  if (
    primarySelector === undefined ||
    tagName === undefined ||
    (Object.hasOwn(value, "textSnippet") && textSnippet === undefined)
  )
    return INVALID;
  if (
    !Array.isArray(value.selectors) ||
    value.selectors.length === 0 ||
    value.selectors.length > 3 ||
    value.selectors.some((selector) => text(selector, 512) === undefined)
  )
    return INVALID;
  const selectors = value.selectors as string[];
  if (new Set(selectors).size !== selectors.length || !selectors.includes(primarySelector))
    return INVALID;
  return {
    scope: "element",
    selectors: [...selectors],
    primarySelector,
    tagName,
    ...(textSnippet === undefined ? {} : { textSnippet }),
  };
}

function readMeasurements(
  value: Record<string, unknown>,
): Array<{ name: string; value: number }> | undefined {
  const result: Array<{ name: string; value: number }> = [];
  if (Object.hasOwn(value, "measurements")) {
    if (!Array.isArray(value.measurements) || value.measurements.length > MAX_MEASUREMENTS)
      return undefined;
    for (const measurement of value.measurements) {
      if (
        !isRecord(measurement) ||
        text(measurement.name, 128) === undefined ||
        typeof measurement.value !== "number" ||
        !Number.isFinite(measurement.value)
      )
        return undefined;
      result.push({ name: measurement.name as string, value: measurement.value });
    }
  }
  if (Object.hasOwn(value, "checks")) {
    if (!Array.isArray(value.checks) || value.checks.length > MAX_MEASUREMENTS) return undefined;
    for (const check of value.checks) {
      if (
        !isRecord(check) ||
        text(check.id, 96) === undefined ||
        typeof check.score !== "number" ||
        !Number.isFinite(check.score)
      )
        return undefined;
      result.push({ name: `check.${check.id}.score`, value: check.score });
    }
  }
  if (Object.hasOwn(value, "scores")) {
    if (
      !isRecord(value.scores) ||
      typeof value.scores.overall !== "number" ||
      !Number.isFinite(value.scores.overall)
    )
      return undefined;
    result.push({ name: "score.overall", value: value.scores.overall });
  }
  return result.length <= MAX_MEASUREMENTS ? result : undefined;
}

function readLimitations(value: unknown): string[] | undefined {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_LIMITATIONS) return undefined;
  const result: string[] = [];
  for (const item of value) {
    const message = text(isRecord(item) ? item.message : item, 256);
    if (message === undefined) return undefined;
    if (!result.includes(message)) result.push(message);
  }
  return result;
}

function isConfidence(value: unknown): value is AuditConfidence {
  return value === "high" || value === "medium" || value === "low";
}

function text(value: unknown, maximum: number): string | undefined {
  return typeof value === "string" &&
    value.length > 0 &&
    value.length <= maximum &&
    value.trim() === value &&
    !value.includes("\0")
    ? value
    : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

// Bound traversal before reading fields or serializing: accessors and DOM handles never run.
function isBoundedJson(value: unknown): boolean {
  const active = new Set<object>();
  let nodes = 0;
  function visit(candidate: unknown, depth: number): boolean {
    if (++nodes > 8_192 || depth > 12) return false;
    if (candidate === null || typeof candidate === "boolean") return true;
    if (typeof candidate === "string") return candidate.length <= 4_096;
    if (typeof candidate === "number") return Number.isFinite(candidate);
    if (typeof candidate !== "object" || active.has(candidate)) return false;
    const array = Array.isArray(candidate);
    if (!array && Object.getPrototypeOf(candidate) !== Object.prototype) return false;
    if (array && candidate.length > MAX_INPUT_FINDINGS) return false;
    const keys = Reflect.ownKeys(candidate);
    if (keys.length > (array ? MAX_INPUT_FINDINGS + 1 : 32)) return false;
    if (array && keys.length !== candidate.length + 1) return false;
    active.add(candidate);
    for (const key of keys) {
      if (array && key === "length") continue;
      if (typeof key !== "string" || key.length > 128 || (array && !/^(0|[1-9]\d*)$/.test(key)))
        return false;
      const descriptor = Object.getOwnPropertyDescriptor(candidate, key);
      if (
        descriptor === undefined ||
        !descriptor.enumerable ||
        !("value" in descriptor) ||
        !visit(descriptor.value, depth + 1)
      )
        return false;
    }
    active.delete(candidate);
    return true;
  }
  return visit(value, 0) && new TextEncoder().encode(JSON.stringify(value)).byteLength <= 262_144;
}

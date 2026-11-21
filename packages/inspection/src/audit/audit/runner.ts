import type { LocatorOptions } from "../evidence/locator.js";
import { normalizeLimits, utf8ByteLength } from "../limits.js";
import {
  AUDIT_SCHEMA_VERSION,
  type AuditCategory,
  type AuditCheckSummary,
  type AuditFinding,
  type AuditLimitation,
  type AuditOptions,
  type AuditReport,
  type AuditScore,
  type AuditScores,
} from "../types.js";
import { collectRules, type RuleResult } from "./rules.js";

const CATEGORIES: readonly AuditCategory[] = ["seo", "structure", "best-practice"];

function zeroScore(): AuditScore {
  return { score: 0, passed: 0, failed: 0, totalWeight: 0, passWeight: 0 };
}

function scoreRules(rules: RuleResult[]): { summaries: AuditCheckSummary[]; scores: AuditScores } {
  const summaries: AuditCheckSummary[] = [];
  const scores = {} as Record<AuditCategory, AuditScore>;
  for (const category of CATEGORIES) {
    const categoryRules = rules.filter((rule) => rule.category === category);
    const passed = categoryRules.filter((rule) => rule.passed).length;
    const failed = categoryRules.length - passed;
    const totalWeight = categoryRules.reduce((sum, rule) => sum + rule.weight, 0);
    const passWeight = categoryRules
      .filter((rule) => rule.passed)
      .reduce((sum, rule) => sum + rule.weight, 0);
    const score = totalWeight === 0 ? 100 : Math.round((passWeight / totalWeight) * 100);
    const summary = { id: category, passed, failed, totalWeight, passWeight, score };
    summaries.push(summary);
    scores[category] = summary;
  }
  const overall = Math.round(
    scores.seo.score * 0.4 + scores.structure.score * 0.35 + scores["best-practice"].score * 0.25,
  );
  return { summaries, scores: { ...scores, overall } };
}

function addLimitation(
  limitations: AuditLimitation[],
  limitation: AuditLimitation,
  maximum: number,
): void {
  if (limitations.some((entry) => entry.code === limitation.code) || limitations.length >= maximum)
    return;
  limitations.push(limitation);
}

function urlFor(root: Document, options: AuditOptions, maxLength: number): string {
  const value = options.url ?? root.location?.href ?? root.URL ?? "";
  return value.slice(0, maxLength);
}

function isDocumentLike(value: unknown): value is Document {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<Document>;
  return (
    typeof candidate.querySelector === "function" &&
    typeof candidate.querySelectorAll === "function"
  );
}

function hasInspectableContent(root: Document): boolean {
  if (!root.documentElement) return false;
  const body = root.body;
  const head = root.head;
  if (body?.children.length || body?.textContent?.trim() || head?.children.length) return true;
  try {
    return root.querySelectorAll("*:not(html):not(head):not(body)").length > 0;
  } catch {
    return false;
  }
}

function reportBytes(report: AuditReport): number {
  return utf8ByteLength(JSON.stringify(report));
}

function compactToLimit(report: AuditReport, maximum: number): AuditReport {
  if (reportBytes(report) <= maximum) return report;
  const reduced: AuditReport = {
    ...report,
    status: "truncated",
    truncated: true,
    checks: [],
    findings: [],
    limitations: [
      { code: "serialized-size", message: "Report was reduced to its serialized byte limit." },
    ],
  };
  if (reportBytes(reduced) <= maximum) return reduced;
  return {
    schemaVersion: AUDIT_SCHEMA_VERSION,
    status: "unavailable",
    url: "",
    checks: [],
    findings: [],
    scores: { seo: zeroScore(), structure: zeroScore(), "best-practice": zeroScore(), overall: 0 },
    limitations: [
      { code: "serialized-size", message: "Report exceeded its serialized byte limit." },
    ],
    truncated: true,
  };
}

export function runAudit(root: Document | undefined, options: AuditOptions = {}): AuditReport {
  const limits = normalizeLimits(options);
  if (!isDocumentLike(root) || !root.documentElement) {
    return compactToLimit(
      {
        schemaVersion: AUDIT_SCHEMA_VERSION,
        status: "unavailable",
        url: "",
        checks: [],
        findings: [],
        scores: {
          seo: zeroScore(),
          structure: zeroScore(),
          "best-practice": zeroScore(),
          overall: 0,
        },
        limitations: [
          { code: "document-unavailable", message: "A usable Document was not provided." },
        ],
        truncated: false,
      },
      limits.maxSerializedBytes,
    );
  }

  const url = urlFor(root, options, limits.maxSelectorLength);
  if (!hasInspectableContent(root)) {
    return compactToLimit(
      {
        schemaVersion: AUDIT_SCHEMA_VERSION,
        status: "empty",
        url,
        checks: [],
        findings: [],
        scores: {
          seo: zeroScore(),
          structure: zeroScore(),
          "best-practice": zeroScore(),
          overall: 0,
        },
        limitations: [
          {
            code: "document-unavailable",
            message: "The Document contains no inspectable page content.",
          },
        ],
        truncated: false,
      },
      limits.maxSerializedBytes,
    );
  }

  const locatorOptions: LocatorOptions = {
    maxSelectorsPerFinding: limits.maxSelectorsPerFinding,
    maxSelectorDepth: limits.maxSelectorDepth,
    maxSelectorLength: limits.maxSelectorLength,
    maxTextLength: limits.maxTextLength,
  };
  const limitations: AuditLimitation[] = [];
  let rules: RuleResult[];
  try {
    rules = collectRules(root, locatorOptions);
  } catch {
    return compactToLimit(
      {
        schemaVersion: AUDIT_SCHEMA_VERSION,
        status: "unavailable",
        url,
        checks: [],
        findings: [],
        scores: {
          seo: zeroScore(),
          structure: zeroScore(),
          "best-practice": zeroScore(),
          overall: 0,
        },
        limitations: [
          { code: "audit-exception", message: "The Document could not be audited safely." },
        ],
        truncated: false,
      },
      limits.maxSerializedBytes,
    );
  }

  const scored = scoreRules(rules);
  const allFindings = rules
    .filter((rule) => !rule.passed)
    .map(
      (rule): AuditFinding => ({
        id: rule.id,
        category: rule.category,
        severity: rule.severity,
        message: rule.message.slice(0, limits.maxMessageLength),
        help: rule.help.slice(0, limits.maxMessageLength),
        weight: rule.weight,
        ...(rule.locator ? { locator: rule.locator } : {}),
      }),
    );
  let findings = allFindings.slice(0, limits.maxFindings);
  let truncated = allFindings.length > findings.length;
  if (truncated)
    addLimitation(
      limitations,
      { code: "finding-limit", message: `Findings were limited to ${limits.maxFindings}.` },
      limits.maxLimitations,
    );
  if (limits.maxSelectorsPerFinding < 3)
    addLimitation(
      limitations,
      {
        code: "locator-limit",
        message: `Each locator is limited to ${limits.maxSelectorsPerFinding} selector(s).`,
      },
      limits.maxLimitations,
    );
  if (limits.maxSelectorDepth < 8)
    addLimitation(
      limitations,
      {
        code: "selector-depth",
        message: `Selectors are limited to ${limits.maxSelectorDepth} ancestor level(s).`,
      },
      limits.maxLimitations,
    );
  if (limits.maxTextLength < 120)
    addLimitation(
      limitations,
      {
        code: "text-limit",
        message: `Locator text is limited to ${limits.maxTextLength} character(s).`,
      },
      limits.maxLimitations,
    );

  let report: AuditReport = {
    schemaVersion: AUDIT_SCHEMA_VERSION,
    status: truncated ? "truncated" : allFindings.length > 0 ? "found" : "empty",
    url,
    checks: scored.summaries,
    findings,
    scores: scored.scores,
    limitations,
    truncated,
  };
  while (reportBytes(report) > limits.maxSerializedBytes && findings.length > 0) {
    findings = findings.slice(0, -1);
    truncated = true;
    addLimitation(
      limitations,
      {
        code: "serialized-size",
        message: `Report was limited to ${limits.maxSerializedBytes} serialized bytes.`,
      },
      limits.maxLimitations,
    );
    report = { ...report, status: "truncated", findings, limitations, truncated };
  }
  return compactToLimit(report, limits.maxSerializedBytes);
}

export const runPageAudit = runAudit;

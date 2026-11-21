import { describe, expect, it, vi } from "vitest";
import { normalizeAuditResult } from "../../src/audit/index.js";

const finding = {
  id: "seo-title",
  category: "seo",
  severity: "serious",
  message: "Missing title",
  help: "Add a descriptive title.",
  weight: 8,
  locator: { scope: "page", anchor: "document:title" },
};

function report(overrides: Record<string, unknown> = {}) {
  return { status: "found", findings: [finding], limitations: [], truncated: false, ...overrides };
}

describe("audit evidence boundary", () => {
  it("normalizes raw report measurements and bounds findings without inventing confidence", () => {
    expect(
      normalizeAuditResult(
        report({
          findings: [finding, { ...finding, id: "seo-description", weight: 2 }],
          checks: [{ id: "seo", score: 50 }],
          scores: { overall: 50 },
        }),
        1,
      ),
    ).toMatchObject({
      status: "truncated",
      truncated: true,
      findings: [{ id: "seo-title", measurements: [{ name: "weight", value: 8 }] }],
      measurements: [
        { name: "check.seo.score", value: 50 },
        { name: "score.overall", value: 50 },
      ],
    });
    const empty = normalizeAuditResult(report({ status: "empty", findings: [] }));
    expect(empty).toMatchObject({ status: "empty", findings: [] });
    expect(empty).not.toHaveProperty("confidence");
  });

  it.each(["critical", "serious", "moderate", "minor"])(
    "does not infer confidence from %s severity",
    (severity) => {
      const normalized = normalizeAuditResult(report({ findings: [{ ...finding, severity }] }));
      expect(normalized.status).toBe("found");
      expect(normalized).not.toHaveProperty("confidence");
      expect(normalized.findings[0]).not.toHaveProperty("confidence");
      expect(normalized.findings[0]).toMatchObject({
        severity,
        help: finding.help,
        auditLocator: finding.locator,
        measurements: [{ name: "weight", value: 8 }],
      });
    },
  );

  it("copies only explicit confidence and preserves normalized evidence on compatibility round-trip", () => {
    const normalized = normalizeAuditResult(
      report({ findings: [{ ...finding, confidence: "low" }] }),
    );
    expect(normalized.findings[0]?.confidence).toBe("low");
    expect(normalized).not.toHaveProperty("confidence");
    expect(normalizeAuditResult(normalized)).toEqual(normalized);
    expect(normalizeAuditResult(report({ confidence: "medium" })).confidence).toBe("medium");
  });

  it("copies complete element evidence and explicitly truncates valid findings", () => {
    const locator = {
      scope: "element",
      selectors: ["#app", "main"],
      primarySelector: "#app",
      tagName: "main",
      textSnippet: "Checkout",
    };
    const normalized = normalizeAuditResult(
      report({
        findings: [
          { ...finding, locator },
          { ...finding, id: "seo-description" },
        ],
      }),
      1,
    );
    expect(normalized).toMatchObject({
      status: "truncated",
      truncated: true,
      limitations: ["audit-findings-truncated"],
      findings: [{ locator: "#app", auditLocator: locator }],
    });
    locator.selectors.push("article");
    expect(normalized.findings[0]?.auditLocator).toMatchObject({ selectors: ["#app", "main"] });
    expect(normalizeAuditResult(normalized)).toEqual(normalized);
  });

  it.each([
    ["malformed findings", { findings: "bad" }],
    ["unexplained empty truncation", { status: "truncated", findings: [], truncated: true }],
    ["duplicate IDs", { findings: [finding, finding] }],
    [
      "oversized input",
      { findings: Array.from({ length: 257 }, (_, id) => ({ ...finding, id: String(id) })) },
    ],
    ["oversized help", { findings: [{ ...finding, help: "x".repeat(1_025) }] }],
    ["oversized retained title", { findings: [{ ...finding, message: "x".repeat(513) }] }],
    ["invalid confidence", { findings: [{ ...finding, confidence: "certain" }] }],
    ["non-finite weight", { findings: [{ ...finding, weight: Number.NaN }] }],
    ["bad page anchor", { findings: [{ ...finding, locator: { scope: "page", anchor: 42 } }] }],
    [
      "long page anchor",
      { findings: [{ ...finding, locator: { scope: "page", anchor: "x".repeat(513) } }] },
    ],
    [
      "unknown page key",
      {
        findings: [
          { ...finding, locator: { scope: "page", anchor: "document", componentId: "fake" } },
        ],
      },
    ],
    [
      "oversized selectors",
      {
        findings: [
          {
            ...finding,
            locator: {
              scope: "element",
              primarySelector: "a",
              selectors: ["a", "b", "c", "d"],
              tagName: "a",
            },
          },
        ],
      },
    ],
    [
      "inconsistent primary selector",
      {
        findings: [
          {
            ...finding,
            locator: { scope: "element", primarySelector: "a", selectors: ["b"], tagName: "a" },
          },
        ],
      },
    ],
    ["oversized limitations", { limitations: Array(17).fill("limit") }],
    ["malformed limitations", { limitations: [{ message: 3 }] }],
    ["oversized checks", { checks: Array(17).fill({ id: "seo", score: 50 }) }],
    ["inconsistent empty", { status: "empty" }],
    ["inconsistent unavailable", { status: "unavailable" }],
    ["unexplained truncation", { truncated: true }],
  ])("rejects %s without retaining partial facts", (_name, overrides) => {
    expect(normalizeAuditResult(report(overrides))).toMatchObject({
      status: "unavailable",
      reason: "audit-result-invalid",
      findings: [],
    });
  });

  it("rejects accessors without executing them, cycles, sparse arrays and oversize serialized data", () => {
    const getter = vi.fn(() => "found");
    const hostile = Object.defineProperty(report(), "status", { get: getter });
    expect(normalizeAuditResult(hostile).status).toBe("unavailable");
    expect(getter).not.toHaveBeenCalled();
    const cyclic: Record<string, unknown> = report();
    cyclic.self = cyclic;
    expect(normalizeAuditResult(cyclic).status).toBe("unavailable");
    expect(normalizeAuditResult(report({ findings: Array(2) })).status).toBe("unavailable");
    const large = Array.from({ length: 200 }, (_, id) => ({
      ...finding,
      id: String(id),
      help: "漢".repeat(1_024),
    }));
    expect(normalizeAuditResult(report({ findings: large })).status).toBe("unavailable");
  });

  it("rejects oversized arrays before enumerating external entries", () => {
    const ownKeys = vi.fn(Reflect.ownKeys);
    const findings = new Proxy(Array(1_000_000), { ownKeys });
    expect(normalizeAuditResult(report({ findings })).status).toBe("unavailable");
    expect(ownKeys).not.toHaveBeenCalled();
  });
});

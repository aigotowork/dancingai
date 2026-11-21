import { describe, expect, it } from "vitest";
import {
  isAnomalyEvidence,
  isAuditFinding,
  isAuditRun,
  isIssuePromotionRequest,
  isReviewContextProjection,
  isReviewSourceMetadata,
  isReviewTaxonomy,
} from "../../src/values/index.js";

const scope = { projectId: "project:one", sessionId: "session:one" };

const taxonomy = {
  domain: "accessibility" as const,
  source: "audit" as const,
  category: "color",
  severity: "serious" as const,
  tags: ["wcag"],
};

describe("shared review contracts", () => {
  it("accepts bounded source and taxonomy metadata and rejects sensitive keys", () => {
    expect(isReviewSourceMetadata({ file: "src/App.tsx", line: 12, componentName: "App" })).toBe(
      true,
    );
    expect(isReviewTaxonomy(taxonomy)).toBe(true);
    expect(isReviewSourceMetadata({ file: "src/App.tsx", token: "must not cross" })).toBe(false);
    expect(isReviewTaxonomy({ ...taxonomy, tags: ["x".repeat(129)] })).toBe(false);
  });

  it("rejects malformed, oversized and fabricated audit records", () => {
    const run = {
      id: "audit:one",
      scope,
      status: "completed" as const,
      startedAt: 10,
      finishedAt: 20,
      findingCount: 1,
      truncated: false,
      limitations: [],
    };
    const finding = {
      id: "finding:one",
      runId: run.id,
      scope,
      category: "accessibility",
      ruleId: "contrast",
      severity: "serious" as const,
      title: "Contrast",
      description: "Contrast is too low",
      status: "open" as const,
      taxonomy,
      observedAt: 20,
    };
    expect(isAuditRun(run)).toBe(true);
    expect(isAuditFinding(finding)).toBe(true);
    expect(isAuditFinding({ ...finding, description: "x".repeat(4097) })).toBe(false);
    expect(isAuditRun({ ...run, findingCount: 101 })).toBe(false);
  });

  it("models anomaly evidence and explicit promotion only", () => {
    const anomaly = {
      id: "anomaly:one",
      scope,
      type: "overflow" as const,
      severity: "warning" as const,
      confidence: "high" as const,
      message: "Content overflows its region",
      target: { type: "selector" as const, selector: "#content" },
      measurements: [{ name: "overflowPx", value: 8, unit: "px" }],
      limitations: [],
      observedAt: 20,
    };
    expect(isAnomalyEvidence(anomaly)).toBe(true);
    expect(isAnomalyEvidence({ ...anomaly, target: { type: "selector", selector: "" } })).toBe(
      false,
    );
    expect(
      isIssuePromotionRequest({
        requestId: "promotion:one",
        scope,
        origin: "audit",
        findingId: "finding:one",
        runId: "audit:one",
        taxonomy,
        issueType: "visual_anomaly",
        explicit: true,
        requestedAt: 20,
      }),
    ).toBe(true);
    expect(
      isIssuePromotionRequest({
        requestId: "promotion:auto",
        scope,
        origin: "audit",
        findingId: "finding:one",
        taxonomy,
        issueType: "visual_anomaly",
        explicit: false,
        requestedAt: 20,
      }),
    ).toBe(false);
  });

  it("requires limitations when a review projection is truncated", () => {
    const context = {
      version: 1 as const,
      scope,
      issueId: "issue:one",
      title: "Review issue",
      sections: [{ key: "summary", title: "Summary", content: "Available" }],
      limitations: ["state provider unavailable"],
      generatedAt: 20,
      truncated: true,
    };
    expect(isReviewContextProjection(context)).toBe(true);
    expect(isReviewContextProjection({ ...context, limitations: [] })).toBe(false);
  });
});

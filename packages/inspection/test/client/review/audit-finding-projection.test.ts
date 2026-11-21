import type {AuditFinding} from "@dancingai/inspection-contracts/values";
import {describe, expect, it} from "vitest";
import {projectAuditFinding} from "../../../src/client/review/audit-finding-projection.js";

function finding(metadata?: Record<string, unknown>): AuditFinding {
  return {
    id: "finding", runId: "run", scope: {projectId: "project", sessionId: "session"},
    category: "accessibility", ruleId: "original-rule", severity: "minor",
    title: "Original finding", description: "Original details", status: "open", observedAt: 1,
    ...(metadata === undefined ? {} : {metadata}),
  };
}

describe("Audit finding wire projection", () => {
  it("retains valid nested metadata in an independent wire snapshot", () => {
    const original = finding({details: {values: [null, true, 2, "original", {source: "provider"}]}});
    const projected = projectAuditFinding(original);
    expect(projected).toEqual(original);
    expect(projected).not.toBe(original);
    expect(projected.metadata).not.toBe(original.metadata);
    expect(projected.metadata?.details).not.toBe(original.metadata?.details);
    expect(Object.hasOwn(projectAuditFinding(finding()), "metadata")).toBe(false);
  });

  it.each([undefined, () => "unsupported", Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects a non-JSON nested fact without deleting it (%s)", value => {
      const original = finding({nested: {value}});
      expect(() => projectAuditFinding(original)).toThrow(TypeError);
      expect(original.metadata).toEqual({nested: {value}});
    },
  );

  it("adds the admitted scope to a provider finding after checking its original facts", () => {
    const {scope, ...providerFinding} = finding({details: ["original"]});
    expect(projectAuditFinding(providerFinding, scope)).toEqual(finding({details: ["original"]}));
    expect(Object.hasOwn(providerFinding, "scope")).toBe(false);
    let reads = 0;
    const invalid = Object.defineProperty({...providerFinding}, "title", {
      enumerable: true, get() {reads++; return "hidden";},
    });
    expect(() => projectAuditFinding(invalid, scope)).toThrow(TypeError);
    expect(reads).toBe(0);
  });

  it("refuses cycles, accessors and over-budget metadata before reading values", () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(() => projectAuditFinding(finding(cycle))).toThrow(TypeError);
    let reads = 0;
    const metadata = Object.defineProperty({}, "original", {
      enumerable: true, get() {reads++; return "hidden";},
    });
    expect(() => projectAuditFinding(finding({nested: metadata}))).toThrow(TypeError);
    expect(reads).toBe(0);
    const oversized = Object.fromEntries(Array.from({length: 33}, (_, index) => [String(index), index]));
    expect(() => projectAuditFinding(finding(oversized))).toThrow(TypeError);
  });
});

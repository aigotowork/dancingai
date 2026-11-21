import { describe, expect, it } from "vitest";
import {
  evaluateAdapterCompatibility,
  satisfiesAdapterVersion,
} from "../../src/adapters/registry/adapter-compatibility.js";
import type { AdapterManifest } from "../../src/adapters/contracts.js";

describe("adapter compatibility", () => {
  it("evaluates supported, incompatible, and unknown versions", () => {
    expect(satisfiesAdapterVersion("4.5.2", ">=4 <6")).toBe(true);
    expect(satisfiesAdapterVersion("6.0.0", ">=4 <6")).toBe(false);
    expect(satisfiesAdapterVersion("4.5.2", "^4.2 || 5.x")).toBe(true);
    expect(satisfiesAdapterVersion("5.7.0", "^4.2 || 5.x")).toBe(true);
    expect(satisfiesAdapterVersion("6.0.0", "^4.2 || 5.x")).toBe(false);
    expect(satisfiesAdapterVersion("canary", ">=4 <6")).toBeUndefined();
    expect(satisfiesAdapterVersion("1", "living-standard")).toBe(true);
  });

  it("identifies only known incompatible required entries", () => {
    const manifest: AdapterManifest = {
      id: "fixture",
      name: "Fixture",
      kind: "state",
      compatibility: [
        { packageName: "required", versionRange: ">=4 <6", required: true },
        { packageName: "optional", versionRange: "2.x" },
        { packageName: "missing", versionRange: ">=1", required: true },
      ],
    };
    expect(
      evaluateAdapterCompatibility(manifest, {
        required: "3.9.0",
        optional: "next-canary",
      }),
    ).toEqual({
      requiredIncompatible: true,
      evidence: [
        {
          packageName: "required",
          declaredRange: ">=4 <6",
          detectedVersion: "3.9.0",
          status: "incompatible",
        },
        {
          packageName: "optional",
          declaredRange: "2.x",
          detectedVersion: "next-canary",
          status: "unknown",
        },
        {
          packageName: "missing",
          declaredRange: ">=1",
          status: "unknown",
        },
      ],
    });

    expect(
      evaluateAdapterCompatibility(manifest, {
        required: "4.1.0",
        optional: "1.0.0",
      }).requiredIncompatible,
    ).toBe(false);
  });
});

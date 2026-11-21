import { describe, expect, it } from "vitest";
import {
  isChromeExtensionOrigin,
  isSaasBinding,
  isSaasOrigin,
  isSaasParams,
  isSaasResult,
  RPC_METHODS,
  type SaasBinding,
} from "../../../src/protocol/index.js";

const extension = `chrome-extension://${"a".repeat(32)}`;
const binding: SaasBinding = {
  profile: "durable-v1",
  projectId: "project:one",
  role: "client",
  origin: extension,
};
describe("measured client Chrome extension origin", () => {
  it("accepts only canonical installed IDs and keeps runtime non-null origins HTTP(S)", () => {
    expect(isChromeExtensionOrigin(extension)).toBe(true);
    expect(isSaasOrigin(extension, "client")).toBe(true);
    expect(isSaasOrigin(extension, "runtime")).toBe(false);
    expect(isSaasBinding(binding)).toBe(true);
    expect(isSaasBinding({ ...binding, role: "runtime", reviewSessionId: "review:one" })).toBe(
      false,
    );
    for (const origin of ["https://app.example", "http://localhost:5179"]) {
      expect(isSaasOrigin(origin, "runtime")).toBe(true);
      expect(isSaasBinding({ ...binding, origin })).toBe(true);
    }
    for (const origin of [
      `${extension}/`,
      `${extension}:80`,
      `${extension}?query`,
      `${extension}#fragment`,
      extension.replace("//", "//user@"),
      extension.toUpperCase(),
      `chrome-extension://${"z".repeat(32)}`,
      `chrome-extension://${"a".repeat(31)}`,
      `moz-extension://${"a".repeat(32)}`,
      "null",
      null,
    ])
      expect(isSaasOrigin(origin, "client")).toBe(false);
    // Existing wire shape remains representable; Server still restricts native eligibility to clients.
    expect(isSaasBinding({ ...binding, origin: null })).toBe(true);
    expect(
      isSaasBinding({ ...binding, role: "runtime", reviewSessionId: "review:one", origin: null }),
    ).toBe(true);
  });
  it("allows explicit project configuration without wildcard or duplicate origin normalization", () => {
    const input = {
      mutationId: "m",
      name: "Project",
      allowedOrigins: ["https://app.example", extension],
    };
    expect(isSaasParams(RPC_METHODS.createProject, input)).toBe(true);
    for (const allowedOrigins of [
      [extension, extension],
      [`${extension}/`],
      ["chrome-extension://*"],
      [null],
    ])
      expect(isSaasParams(RPC_METHODS.createProject, { ...input, allowedOrigins })).toBe(false);
  });
  it("correlates ticket result to exact independently captured origin/role/project/target", () => {
    const result = { binding, ticket: "a".repeat(43), issuedAt: 1000, expiresAt: 31000 };
    const context = { projectId: binding.projectId };
    expect(isSaasResult(RPC_METHODS.issueConnectionTicket, result, binding, context)).toBe(true);
    for (const change of [
      { origin: "https://page.example" },
      { origin: `chrome-extension://${"b".repeat(32)}` },
      { projectId: "foreign" },
      { targetSessionId: "unexpected" },
      { role: "runtime", reviewSessionId: "review:one" },
    ])
      expect(
        isSaasResult(
          RPC_METHODS.issueConnectionTicket,
          { ...result, binding: { ...binding, ...change } },
          binding,
          context,
        ),
      ).toBe(false);
  });
});

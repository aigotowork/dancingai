/** @aiPurpose Verify whole-ID round trips and reject shortened or noncanonical identity claims. */
import { describe, expect, it } from "vitest";
import { compactOpaqueId, expandOpaqueId } from "../../src/values/compact-identity.js";

describe("compact identity references", () => {
  it("preserves all 128 bits and the exact canonical original format", () => {
    const ids = [
      "issue_d1414d9f8cb141138bb7f93f54d3844c",
      "session_20f5524575754315bd2562386f8daaab",
      "component_00000000000000000000000000000000",
      "dus_ffffffffffffffffffffffffffffffff",
      "d1414d9f-8cb1-4113-8bb7-f93f54d3844c",
    ];
    for (const id of ids) {
      const compact = compactOpaqueId(id);
      expect(compact).toHaveLength(24);
      expect(expandOpaqueId(compact)).toBe(id);
    }
    expect(compactOpaqueId("component_00000000000000000000000000000000")).toBe(
      "~cAAAAAAAAAAAAAAAAAAAAAA",
    );
  });
  it("preserves arbitrary IDs, uppercase and literal compact-looking legacy IDs", () => {
    for (const id of [
      "~iAAAAAAAAAAAAAAAAAAAAAA",
      "~~opaque",
      "~unknown",
      "custom:id",
      "ISSUE_ABC",
      "D1414D9F-8CB1-4113-8BB7-F93F54D3844C",
      "",
    ]) {
      expect(expandOpaqueId(compactOpaqueId(id))).toBe(id);
    }
  });
  it("rejects prefixes, padding, unknown types and nonzero trailing padding bits", () => {
    for (const ref of [
      "~iAAA",
      "~xAAAAAAAAAAAAAAAAAAAAAA",
      "~iAAAAAAAAAAAAAAAAAAAAAA==",
      "~iAAAAAAAAAAAAAAAAAAAAAB",
      "~h",
      "~",
    ]) {
      expect(expandOpaqueId(ref)).toBeUndefined();
    }
  });
});

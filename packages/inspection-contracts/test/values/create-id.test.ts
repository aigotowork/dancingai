import { afterEach, describe, expect, it, vi } from "vitest";
import { createId } from "../../src/values/index.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createId", () => {
  it("creates distinct opaque IDs with the requested prefix", () => {
    const first = createId("session");
    const second = createId("session");

    expect(first).toMatch(/^session_[a-z0-9]+$/);
    expect(second).toMatch(/^session_[a-z0-9]+$/);
    expect(second).not.toBe(first);
  });

  it("falls back when a runtime exposes an unusable randomUUID", () => {
    vi.stubGlobal("crypto", {
      randomUUID() {
        throw new Error("not implemented");
      },
    });

    expect(createId()).toMatch(/^id_[a-z0-9]+$/);
  });
});

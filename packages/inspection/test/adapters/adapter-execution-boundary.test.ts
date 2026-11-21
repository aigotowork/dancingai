import { describe, expect, it } from "vitest";
import {
  AdapterRunError,
  disposedFailure,
  errorMessage,
  failedAt,
  invalidResult,
  runFailure,
  unsupported,
} from "../../src/adapters/registry/adapter-execution-boundary.js";

const record = { adapterId: "fixture", kind: "state" as const };

describe("adapter execution boundary", () => {
  it("owns pure failure and diagnostic mapping", async () => {
    expect(errorMessage(new Error("broken"))).toBe("broken");
    expect(failedAt(record, "lookup", "ADAPTER_NOT_FOUND", "missing")).toMatchObject({
      ok: false,
      error: { adapterId: "fixture", kind: "state", stage: "lookup", code: "ADAPTER_NOT_FOUND" },
    });
    expect(unsupported("OPERATION_CHANGED", "changed")).toEqual({
      status: "unsupported",
      diagnostic: { code: "OPERATION_CHANGED", message: "changed" },
    });
    expect(disposedFailure(record, "execute")).toMatchObject({
      adapterId: "fixture",
      code: "ADAPTER_DISPOSED",
      stage: "execute",
    });
  });

  it("classifies runner errors without owning timers or lifecycle state", () => {
    expect(
      runFailure(record, "execute", new AdapterRunError("timed-out", "slow", "execute"), 3),
    ).toMatchObject({
      code: "ADAPTER_TIMED_OUT",
      stage: "execute",
      durationMs: 3,
    });
    expect(() =>
      invalidResult(() => {
        throw new Error("invalid");
      }),
    ).toThrow(expect.objectContaining({ code: "invalid-result", message: "invalid" }));
  });
});

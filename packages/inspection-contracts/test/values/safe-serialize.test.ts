import { describe, expect, it } from "vitest";
import { safeSerialize } from "../../src/values/index.js";

describe("safeSerialize", () => {
  it("redacts sensitive fields and marks circular references", () => {
    const value: Record<string, unknown> = { name: "refund", accessToken: "private" };
    value.self = value;

    expect(safeSerialize(value)).toEqual({
      accessToken: { $type: "redacted" },
      name: "refund",
      self: { $type: "circular" },
    });
  });

  it("redacts sensitive getters before reading them", () => {
    let reads = 0;
    const value = {
      get authorization(): string {
        reads += 1;
        throw new Error("must not run");
      },
      visible: true,
    };

    expect(safeSerialize(value)).toEqual({
      authorization: { $type: "redacted" },
      visible: true,
    });
    expect(reads).toBe(0);
  });

  it("bounds depth, arrays, strings, and object keys", () => {
    expect(
      safeSerialize(
        { alpha: { nested: true }, beta: "abcdef", list: [1, 2, 3] },
        { maxDepth: 1, maxArrayLength: 2, maxObjectKeys: 2, maxStringLength: 3 },
      ),
    ).toEqual({
      $truncated: "1 keys",
      alpha: { $type: "max-depth" },
      beta: "abc...[truncated]",
    });
  });

  it("keeps non-JSON primitives and invalid dates JSON-safe", () => {
    const result = safeSerialize({
      bigint: 123n,
      infinity: Number.POSITIVE_INFINITY,
      invalidDate: new Date(Number.NaN),
      nan: Number.NaN,
      negativeZero: -0,
      undefined,
    });

    expect(result).toEqual({
      bigint: { $type: "bigint", value: "123" },
      infinity: { $type: "number", value: "Infinity" },
      invalidDate: { $type: "date", value: "Invalid Date" },
      nan: { $type: "number", value: "NaN" },
      negativeZero: 0,
      undefined: { $type: "undefined" },
    });
    expect(() => JSON.stringify(result)).not.toThrow();
  });

  it("filters DOM-like values and functions with explicit markers", () => {
    function submitRefund(): void {}

    expect(
      safeSerialize({
        dom: { nodeName: "DIV", nodeType: 1, textContent: "private" },
        fn: submitRefund,
      }),
    ).toEqual({
      dom: { $type: "dom-node" },
      fn: { $type: "function", value: "submitRefund" },
    });
  });

  it("previews callable proxies without reading properties or invoking them", () => {
    let reads = 0;
    let calls = 0;
    function translator() {}
    const name = Object.getOwnPropertyDescriptor(translator, "name")?.value as string;
    const message = new Proxy(translator, {
      get() {
        reads += 1;
        return message;
      },
      apply() {
        calls += 1;
        return "unexpected translation";
      },
    });

    const result = safeSerialize(message);
    expect(result).toEqual({ $type: "function", value: name });
    expect(JSON.stringify(result)).toBe(JSON.stringify({ $type: "function", value: name }));
    expect(reads).toBe(0);
    expect(calls).toBe(0);
  });

  it("does not invoke function-name accessors or coerce non-string names", () => {
    let reads = 0;
    function accessorName() {}
    Object.defineProperty(accessorName, "name", {
      get() {
        reads += 1;
        return "unexpected name";
      },
    });
    function malformedName() {}
    Object.defineProperty(malformedName, "name", { value: accessorName });

    expect(safeSerialize(accessorName)).toEqual({ $type: "function", value: "anonymous" });
    expect(safeSerialize(malformedName)).toEqual({ $type: "function", value: "anonymous" });
    expect(reads).toBe(0);
  });

  it("isolates throwing function metadata without discarding siblings", () => {
    const unreadable = new Proxy(function callable() {}, {
      getOwnPropertyDescriptor() {
        throw new Error("private descriptor failure");
      },
    });

    expect(safeSerialize({ fn: unreadable, ok: true })).toEqual({
      fn: { $type: "unreadable" },
      ok: true,
    });
  });

  it("marks unsupported object kinds instead of silently flattening them", () => {
    class PrivateState {
      readonly value = "private";
    }

    expect(
      safeSerialize({
        instance: new PrivateState(),
        map: new Map([["token", "private"]]),
        set: new Set(["private"]),
      }),
    ).toEqual({
      instance: { $type: "unsupported" },
      map: { $type: "unsupported" },
      set: { $type: "unsupported" },
    });
  });

  it("isolates unreadable objects and properties without exposing thrown messages", () => {
    const value = {
      get broken(): never {
        throw new Error("secret from getter");
      },
      ok: true,
    };
    const unreadable = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error("secret from proxy");
        },
      },
    );

    expect(safeSerialize(value)).toEqual({ broken: { $type: "unreadable" }, ok: true });
    expect(safeSerialize(unreadable)).toEqual({ $type: "unreadable" });
  });

  it("stops aggregate traversal at the total-node budget", () => {
    expect(safeSerialize([1, 2, 3, 4], { maxTotalNodes: 3 })).toEqual([
      1,
      2,
      { $type: "max-total" },
    ]);

    let reads = 0;
    const wide = new Proxy<Record<string, unknown>>(
      {},
      {
        get(_target, key) {
          if (key === "nodeType" || key === "nodeName") return undefined;
          reads += 1;
          return key;
        },
        getOwnPropertyDescriptor() {
          return { configurable: true, enumerable: true };
        },
        ownKeys() {
          return Array.from({ length: 100 }, (_, index) => `key${String(index).padStart(3, "0")}`);
        },
      },
    );

    expect(safeSerialize(wide, { maxObjectKeys: 100, maxTotalNodes: 3 })).toEqual({
      $truncated: { $type: "max-total" },
      key000: "key000",
      key001: "key001",
    });
    expect(reads).toBe(2);
  });

  it("serializes special object keys as own data properties", () => {
    const value = JSON.parse('{"__proto__":{"polluted":true},"safe":1}') as Record<string, unknown>;
    const result = safeSerialize(value) as Record<string, unknown>;

    expect(Object.hasOwn(result, "__proto__")).toBe(true);
    expect(result.__proto__).toEqual({ polluted: true });
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
  });

  it("escapes raw records containing reserved serializer keys", () => {
    const result = safeSerialize({ $truncated: "caller-data", $type: "domain-record", zebra: 1 });

    expect(result).toEqual({
      $type: "record",
      entries: [
        { key: "$truncated", value: "caller-data" },
        { key: "$type", value: "domain-record" },
        { key: "zebra", value: 1 },
      ],
    });
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it("keeps serializer metadata distinct from truncated caller records", () => {
    expect(safeSerialize({ $truncated: "caller-data", alpha: 1 }, { maxObjectKeys: 1 })).toEqual({
      $type: "record",
      entries: [{ key: "$truncated", value: "caller-data" }],
      truncated: "1 keys",
    });

    expect(safeSerialize({ $type: "caller-data", alpha: 1 }, { maxTotalNodes: 2 })).toEqual({
      $type: "record",
      entries: [{ key: "$type", value: "caller-data" }],
      truncated: { $type: "max-total" },
    });
  });

  it("treats marker-looking input as raw data instead of an existing preview", () => {
    const marker = safeSerialize(undefined);

    expect(safeSerialize(marker)).toEqual({
      $type: "record",
      entries: [{ key: "$type", value: "undefined" }],
    });
  });

  it("uses custom stateful redaction patterns deterministically", () => {
    const pattern = /token/gi;
    pattern.lastIndex = 4;

    expect(
      safeSerialize({ accessToken: "one", refreshToken: "two" }, { redactKeys: [pattern] }),
    ).toEqual({
      accessToken: { $type: "redacted" },
      refreshToken: { $type: "redacted" },
    });
    expect(pattern.lastIndex).toBe(4);
  });

  it("sorts record keys deterministically", () => {
    const input = { zebra: 1, alpha: 2, middle: 3 };
    const first = JSON.stringify(safeSerialize(input));
    const second = JSON.stringify(safeSerialize(input));

    expect(first).toBe('{"alpha":2,"middle":3,"zebra":1}');
    expect(second).toBe(first);
  });

  it("normalizes fractional and negative limits", () => {
    expect(safeSerialize([1, 2, 3], { maxArrayLength: 1.9 })).toEqual([
      1,
      { $type: "truncated", value: "2 items" },
    ]);
    expect(safeSerialize("value", { maxStringLength: -1 })).toBe("...[truncated]");
    expect(safeSerialize([1, 2], { maxTotalNodes: 2.9 })).toEqual([1, { $type: "max-total" }]);
    expect(safeSerialize({ visible: true }, { maxTotalNodes: -1 })).toEqual({
      $type: "max-total",
    });
  });
});

import type { ComponentIndexRecord, ComponentOperation } from "@dancingai/inspection-contracts/values";
import { describe, expect, it } from "vitest";
import {
  cloneManifest,
  componentOperationDescriptorsEqual,
  normalizeComponentOperation,
  validateComponentContext,
  validateDesignTokens,
  validateInvocation,
  validateInvocationResult,
  validateLoadedAdapter,
  validateManifest,
  validateStateSnapshot,
  validateStyleSources,
} from "../../src/adapters/registry/adapter-contract-boundary.js";
import type { AdapterManifest, ComponentAdapterContext, StateAdapter } from "../../src/adapters/contracts.js";

const component: ComponentIndexRecord = {
  id: "component-1",
  displayName: "Example",
  childrenIds: [],
  flags: {},
  lastSeenAt: 1,
};

const operation: ComponentOperation = {
  id: "component-1:save",
  componentId: "component-1",
  name: "save",
  source: "adapter",
  safety: "mutation",
  description: "Save the public value.",
  parameters: [
    { name: "value", type: "object", required: true, description: "Serializable value." },
  ],
  sourceLocation: { file: "Example.tsx", line: 7, column: 2 },
};

describe("adapter contract boundary", () => {
  it("validates and clones supported boundary values", () => {
    const manifest: AdapterManifest<"state"> = {
      id: "store",
      name: "Store",
      kind: "state",
      compatibility: [{ packageName: "store", versionRange: ">=1 <3", required: true }],
      limitations: ["Public values only."],
    };
    const clonedManifest = cloneManifest(manifest);
    expect(clonedManifest).toEqual(manifest);
    expect(clonedManifest).not.toBe(manifest);
    expect(clonedManifest.compatibility).not.toBe(manifest.compatibility);

    const args = [{ nested: ["original"] }];
    const invocation = validateInvocation({
      componentId: component.id,
      operation,
      expectedRevision: 3,
      args,
    });
    const firstArg = args[0];
    if (!firstArg) throw new Error("expected invocation argument");
    firstArg.nested[0] = "changed";
    expect(invocation).toEqual({
      componentId: component.id,
      operation,
      expectedRevision: 3,
      args: [{ nested: ["original"] }],
    });
    expect(invocation.operation).not.toBe(operation);
  });

  it("compares every normalized component operation descriptor field", () => {
    expect(componentOperationDescriptorsEqual(operation, { ...operation })).toBe(true);
    const changed = [
      { ...operation, name: "submit" },
      { ...operation, safety: "read" as const },
      { ...operation, description: "Changed." },
      { ...operation, parameters: [{ name: "value", type: "array" as const, required: true }] },
      { ...operation, sourceLocation: { file: "Example.tsx", line: 8, column: 2 } },
    ];
    for (const candidate of changed) {
      expect(componentOperationDescriptorsEqual(operation, candidate)).toBe(false);
    }
  });

  it("fails closed on invalid contexts, descriptors, adapters, and results", () => {
    const context: ComponentAdapterContext = {
      component,
      lifecycle: { revision: 1, state: "mounted" },
      publicApis: [{ id: "public", kind: "official-api", handle: {} }],
      libraryVersions: { store: "2.0.0" },
    };
    expect(() => validateComponentContext(context)).not.toThrow();
    const publicApi = context.publicApis[0];
    if (!publicApi) throw new Error("expected public API fixture");
    expect(() =>
      validateComponentContext({
        ...context,
        publicApis: [publicApi, publicApi],
      }),
    ).toThrow("public API ids must be unique");
    expect(() => normalizeComponentOperation({ ...operation, source: "prop" })).toThrow(
      "source must be adapter",
    );
    expect(() =>
      validateInvocation({
        componentId: component.id,
        operation,
        expectedRevision: 1,
        args: [(() => undefined) as never],
      }),
    ).toThrow("args must be serialized values");

    const adapter: StateAdapter = {
      id: "store",
      name: "Store",
      kind: "state",
      detect: () => true,
      getGlobalState: () => ({ adapter: "store", value: null, capturedAt: 1 }),
    };
    expect(validateLoadedAdapter({ id: "store", name: "Store", kind: "state" }, adapter)).toBe(
      adapter,
    );
    expect(() =>
      validateLoadedAdapter(
        { id: "store", name: "Store", kind: "state" },
        { ...adapter, id: "other" },
      ),
    ).toThrow("identity must match");
    expect(() =>
      validateManifest({
        id: "oversize",
        name: "Oversize",
        kind: "style",
        limitations: Array.from({ length: 65 }, (_, index) => `limitation-${index}`),
      }),
    ).toThrow("limitations exceed their limit");

    expect(validateStateSnapshot("store", adapter.getGlobalState())).toEqual({
      adapter: "store",
      value: null,
      capturedAt: 1,
    });
    expect(validateInvocationResult({ status: "succeeded", value: { ok: true } })).toEqual({
      status: "succeeded",
      value: { ok: true },
    });
    expect(validateStyleSources([{ type: "class", className: "button" }])).toEqual([
      { type: "class", className: "button" },
    ]);
    expect(validateDesignTokens([{ id: "space", name: "space", value: 8 }])).toEqual([
      { id: "space", name: "space", value: 8 },
    ]);
  });
});

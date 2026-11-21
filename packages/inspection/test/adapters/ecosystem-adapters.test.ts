import type { ComponentIndexRecord, StateAdapterSnapshot } from "@dancingai/inspection-contracts/values";
import { describe, expect, it } from "vitest";
import {
  AdapterRegistry,
  type ComponentAdapterContext,
  cssModulesAdapterRegistration,
  mediaElementAdapterRegistration,
  reactQueryAdapterRegistration,
  representativeAdapterRegistrations,
  type StateAdapter,
  tailwindAdapterRegistration,
  zustandAdapterRegistration,
} from "../../src/adapters/index.js";

const component: ComponentIndexRecord = {
  id: "fixture-form",
  displayName: "Form",
  childrenIds: [],
  flags: {},
  lastSeenAt: 1,
};

function stateSnapshot(adapter: string): StateAdapterSnapshot {
  return { adapter, value: null, capturedAt: 1 };
}

describe("Phase 8 ecosystem adapters", () => {
  it("lists representative manifests without loading and exposes truthful metadata", () => {
    const registry = new AdapterRegistry();
    let loads = 0;
    for (const registration of representativeAdapterRegistrations) {
      registry.register({
        manifest: registration.manifest,
        load: () => {
          loads += 1;
          return registration.load();
        },
      });
    }

    const listed = registry.list();
    expect(loads).toBe(0);
    expect(listed.map((manifest) => manifest.id)).toEqual([
      "ecosystem.zustand",
      "ecosystem.react-query",
      "ecosystem.antd-form",
      "ecosystem.tailwind",
      "ecosystem.css-modules",
    ]);
    expect(listed.every((manifest) => (manifest.limitations?.length ?? 0) > 0)).toBe(true);
    expect(listed.every((manifest) => (manifest.requiredContext?.length ?? 0) > 0)).toBe(true);
  });

  it("reports version evidence and skips a required incompatible adapter", async () => {
    const registry = new AdapterRegistry();
    registry.register(zustandAdapterRegistration());
    registry.register(reactQueryAdapterRegistration());
    const results = await registry.discover({
      kind: "state",
      context: {
        libraryVersions: { zustand: "4.5.0", "@tanstack/react-query": "3.39.0" },
        publicApis: [
          { id: "store", kind: "zustand-store", handle: { getState: () => ({ ok: true }) } },
        ],
      },
    });

    expect(results[0]).toMatchObject({
      compatibility: [{ status: "supported", detectedVersion: "4.5.0" }],
      status: "matched",
    });
    expect(results[1]).toMatchObject({
      compatibility: [{ status: "incompatible", detectedVersion: "3.39.0" }],
      status: "not-matched",
    });
  });

  it("rejects known incompatible typed execution before load and permits unknown evidence", async () => {
    const registration = zustandAdapterRegistration();
    const registry = new AdapterRegistry();
    let loads = 0;
    registry.register({
      manifest: registration.manifest,
      load: () => {
        loads += 1;
        return registration.load();
      },
    });
    const publicApis = [
      { id: "store", kind: "zustand-store", handle: { getState: () => ({ count: 2 }) } },
    ];

    await expect(
      registry.getGlobalState("ecosystem.zustand", {
        publicApis,
        libraryVersions: { zustand: "2.0.0" },
      }),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: "ADAPTER_VERSION_UNSUPPORTED", stage: "execute" },
    });
    expect(loads).toBe(0);

    await expect(
      registry.getGlobalState("ecosystem.zustand", {
        publicApis,
        libraryVersions: { zustand: "next-canary" },
      }),
    ).resolves.toMatchObject({
      ok: true,
      value: { adapter: "ecosystem.zustand", value: { count: 2 } },
    });
    expect(loads).toBe(1);
  });

  it("captures bounded health evidence for timeout, recovery, and disposal", async () => {
    const registry = new AdapterRegistry({ timeouts: { executeMs: 10 } });
    let resolve: (() => void) | undefined;
    const pending = new Promise<void>((done) => {
      resolve = done;
    });
    const adapter: StateAdapter = {
      id: "health-fixture",
      name: "health-fixture",
      kind: "state",
      detect: () => true,
      getGlobalState: async () => {
        await pending;
        return stateSnapshot("health-fixture");
      },
    };
    registry.register({ manifest: adapter, load: () => adapter });
    const timedOut = await registry.getGlobalState("health-fixture");
    expect(timedOut).toMatchObject({ ok: false, error: { code: "ADAPTER_TIMED_OUT" } });
    resolve?.();
    const recovered = await registry.getGlobalState("health-fixture");
    expect(recovered).toMatchObject({ ok: true, value: { adapter: "health-fixture" } });
    expect(registry.health("health-fixture")[0]).toMatchObject({
      calls: 2,
      failures: 1,
      successes: 1,
      status: "healthy",
    });
    registry.dispose();
    await expect(registry.getGlobalState("health-fixture")).resolves.toMatchObject({
      ok: false,
      error: { code: "ADAPTER_DISPOSED" },
    });
  });

  it("normalizes malformed state snapshots at the typed registry boundary", async () => {
    const malformed: StateAdapter = {
      id: "malformed-state",
      name: "malformed-state",
      kind: "state",
      detect: () => true,
      getGlobalState: () => ({ adapter: "other", value: () => undefined, capturedAt: 1 }) as never,
    };
    const registry = new AdapterRegistry();
    registry.register({ manifest: malformed, load: () => malformed });
    await expect(registry.getGlobalState("malformed-state")).resolves.toMatchObject({
      ok: false,
      error: { code: "ADAPTER_INVALID_RESULT", stage: "execute" },
    });
  });

  it("reads Zustand and React Query through injected public APIs", async () => {
    const registry = new AdapterRegistry();
    registry.register(zustandAdapterRegistration());
    registry.register(reactQueryAdapterRegistration());
    const zustand = await registry.getGlobalState("ecosystem.zustand", {
      publicApis: [
        { id: "store", kind: "zustand-store", handle: { getState: () => ({ count: 2 }) } },
      ],
    });
    expect(zustand).toMatchObject({
      ok: true,
      value: { adapter: "ecosystem.zustand", value: { count: 2 } },
    });
    const reactQuery = await registry.getGlobalState("ecosystem.react-query", {
      publicApis: [
        {
          id: "query-client",
          kind: "react-query-client",
          handle: {
            getQueryCache: () => ({
              getAll: () => [
                { queryKey: ["todos"], state: { status: "success", data: [{ id: 1 }] } },
              ],
            }),
          },
        },
      ],
    });
    expect(reactQuery).toMatchObject({
      ok: true,
      value: { adapter: "ecosystem.react-query", value: { queries: [{ status: "success" }] } },
    });
  });

  it("discovers and invokes AntD Form public operations", async () => {
    const values = { email: "dev@example.test" };
    const form = {
      getFieldsValue: () => values,
      setFieldsValue: (next: unknown) => Object.assign(values, next),
      submit: () => undefined,
    };
    const context: ComponentAdapterContext = {
      component,
      lifecycle: { revision: 3, state: "mounted" },
      publicApis: [
        {
          id: `${component.id}:runtime-ref`,
          kind: "ref",
          handle: form,
        },
      ],
      libraryVersions: { antd: "5.27.0" },
    };
    const registry = new AdapterRegistry();
    registry.register((await import("../../src/adapters/index.js")).antdFormAdapterRegistration());
    const discovered = await registry.discoverComponentOperations("ecosystem.antd-form", context);
    expect(discovered).toMatchObject({ ok: true, value: { status: "supported" } });
    if (!discovered.ok || discovered.value.status !== "supported")
      throw new Error("expected form operations");
    const read = discovered.value.operations.find(
      (operation) => operation.name === "getFieldsValue",
    );
    if (!read) throw new Error("expected getFieldsValue operation");
    const result = await registry.invokeComponentOperation(
      "ecosystem.antd-form",
      { componentId: component.id, operation: read, expectedRevision: 3 },
      context,
    );
    expect(result).toMatchObject({
      ok: true,
      value: { status: "succeeded", value: { email: "dev@example.test" } },
    });
  });

  it("declares and invokes media seek with a serialized position argument", async () => {
    const media = {
      paused: true,
      currentTime: 0,
      play: async () => undefined,
      pause: () => undefined,
    };
    const context: ComponentAdapterContext = {
      component,
      lifecycle: { revision: 4, state: "mounted" },
      publicApis: [{ id: "media-ref", kind: "ref", handle: media }],
    };
    const registry = new AdapterRegistry();
    registry.register(mediaElementAdapterRegistration());
    const discovered = await registry.discoverComponentOperations(
      "reference.web-html-media-element",
      context,
    );
    if (!discovered.ok || discovered.value.status !== "supported") {
      throw new Error("expected media operations");
    }
    const seek = discovered.value.operations.find((operation) => operation.name === "seek");
    if (!seek) throw new Error("expected seek operation");
    expect(seek.parameters).toEqual([{ name: "position", type: "number", required: true }]);

    await expect(
      registry.invokeComponentOperation(
        "reference.web-html-media-element",
        { componentId: component.id, operation: seek, expectedRevision: 4, args: [12.5] },
        context,
      ),
    ).resolves.toEqual({ ok: true, value: { status: "succeeded", value: 12.5 } });
    expect(media.currentTime).toBe(12.5);
  });

  it("requires supported AntD version evidence and rejects ambiguous FormInstances", async () => {
    const form = { getFieldsValue: () => ({ ready: true }) };
    const registry = new AdapterRegistry();
    registry.register((await import("../../src/adapters/index.js")).antdFormAdapterRegistration());

    await expect(
      registry.discoverComponentOperations("ecosystem.antd-form", {
        component,
        lifecycle: { revision: 3, state: "mounted" },
        publicApis: [{ id: "application-form-unknown", kind: "official-api", handle: form }],
      }),
    ).resolves.toMatchObject({
      ok: true,
      value: { status: "unsupported", diagnostic: { code: "PUBLIC_API_INCOMPATIBLE" } },
    });

    await expect(
      registry.discoverComponentOperations("ecosystem.antd-form", {
        component,
        lifecycle: { revision: 3, state: "mounted" },
        publicApis: [
          {
            id: "application-form-incompatible",
            kind: "official-api",
            handle: form,
            version: "5.27.0",
          },
        ],
        libraryVersions: { antd: "6.0.0" },
      }),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: "ADAPTER_VERSION_UNSUPPORTED", stage: "detect" },
    });

    await expect(
      registry.discoverComponentOperations("ecosystem.antd-form", {
        component,
        lifecycle: { revision: 3, state: "mounted" },
        publicApis: [
          {
            id: "application-form-version-fallback",
            kind: "official-api",
            handle: form,
            version: "4.24.0",
          },
        ],
      }),
    ).resolves.toMatchObject({ ok: true, value: { status: "supported" } });

    await expect(
      registry.discoverComponentOperations("ecosystem.antd-form", {
        component,
        lifecycle: { revision: 3, state: "mounted" },
        publicApis: [
          { id: "application-form-a", kind: "official-api", handle: form },
          { id: "application-form-b", kind: "ref", handle: form },
        ],
        libraryVersions: { antd: "5.27.0" },
      }),
    ).resolves.toMatchObject({
      ok: true,
      value: { status: "unsupported", diagnostic: { code: "PUBLIC_API_AMBIGUOUS" } },
    });
  });

  it("resolves Tailwind and CSS Module source-authorized hints", async () => {
    const registry = new AdapterRegistry();
    registry.register(tailwindAdapterRegistration());
    registry.register(cssModulesAdapterRegistration());
    const element = {} as Element;
    const tailwind = await registry.resolveStyleSources("ecosystem.tailwind", element, {
      sourceHints: [
        { kind: "tailwind", className: "text-sm", declarations: { fontSize: "0.875rem" } },
      ],
    });
    expect(tailwind).toMatchObject({
      ok: true,
      value: [{ type: "tailwind", className: "text-sm" }],
    });
    const cssModules = await registry.resolveStyleSources("ecosystem.css-modules", element, {
      sourceHints: [
        { kind: "css-module", className: "button_hash", moduleName: "Button.module.css" },
      ],
    });
    expect(cssModules).toMatchObject({
      ok: true,
      value: [{ type: "css-module", className: "button_hash" }],
    });
  });
});

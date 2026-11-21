import {
  AdapterRegistry,
  type StyleAdapter,
  tailwindAdapterRegistration,
} from "@dancingai/inspection/adapters";
import { isGetStyleAttributionResult } from "@dancingai/inspection-contracts/protocol";
import type { ReactProviderPortLease } from "@dancingai/inspection/react";
import { describe, expect, it, vi } from "vitest";
import {
  type ClientStyleHintSnapshot,
  createClientStyleHintLifecycle,
} from "../../../src/client/evidence/style-hint-lifecycle.js";
import { createClientAdapterContextLifecycle } from "../../../src/client/providers/adapter-context-lifecycle.js";
import { createClientRuntimeReviewSessionLifecycle } from "../../../src/client/review/runtime-review-session-lifecycle.js";
import { createClientStyleAttributionLifecycle } from "../../../src/client/review/style-attribution-lifecycle.js";

const COMPONENT = {
  id: "component_checkout",
  useSiteId: `dus_${"a".repeat(32)}`,
  displayName: "Checkout",
  childrenIds: [],
  flags: {},
  lastSeenAt: 1,
};

describe("Client style attribution lifecycle", () => {
  it("projects exact inline, hint, and healthy Adapter provenance while isolating a sibling", async () => {
    const registry = new AdapterRegistry();
    registry.register(tailwindAdapterRegistration());
    const failing = failingStyleAdapter();
    registry.register({ manifest: failing, load: () => failing });
    const hintSource = mutableHintSource(hintSnapshot(1, "text-red-500"));
    const styleHints = createClientStyleHintLifecycle(hintSource);
    const adapterContext = createClientAdapterContextLifecycle({
      initial: { libraryVersions: { tailwindcss: "4.0.0" } },
    });
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const lifecycle = createClientStyleAttributionLifecycle({
      bus: styleBus(),
      identity: { acquireProviderPorts: () => providerLease() },
      registry,
      styleHints,
      adapterContext,
      sessions,
      visualFreshness: { ensureFresh: vi.fn(), getVisualRevision: () => 7 },
      now: () => 200,
    });
    const params = { componentId: COMPONENT.id, properties: ["color"] };

    const result = await lifecycle.capture(params, new AbortController().signal);

    expect(isGetStyleAttributionResult(result, params)).toBe(true);
    expect(result).toMatchObject({
      status: "captured",
      componentId: COMPONENT.id,
      capturedAt: 200,
      partial: true,
      sources: [
        expect.objectContaining({
          tier: "runtime-declaration",
          kind: "inline",
          componentId: COMPONENT.id,
          visualRevision: 7,
          elementId: expect.stringContaining("style-capture"),
        }),
        expect.objectContaining({
          tier: "adapter-attribution",
          adapterId: "ecosystem.tailwind",
          adapterVersion: "1.0.0",
          inputHintIds: ["hint:1:0"],
        }),
        expect.objectContaining({
          tier: "generated-hint",
          kind: "tailwind-token",
          hintId: "hint:1:0",
          source: { file: "Checkout.tsx", line: 8, column: 4 },
        }),
      ],
      limitations: expect.arrayContaining([
        expect.objectContaining({ code: "adapter-unavailable" }),
      ]),
    });
    expect(JSON.stringify(result)).not.toContain("unknown");

    lifecycle.dispose();
    styleHints.dispose();
    adapterContext.dispose();
    registry.dispose();
    sessions.dispose();
  });

  it("rejects the whole result when visual freshness drifts", async () => {
    let visualRevision = 3;
    const registry = {
      adapterEpoch: 1,
      resolveStyleAttributions: vi.fn(async () => {
        visualRevision += 1;
        return [];
      }),
    } as unknown as AdapterRegistry;
    const styleHints = createClientStyleHintLifecycle();
    const adapterContext = createClientAdapterContextLifecycle();
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const lifecycle = createClientStyleAttributionLifecycle({
      bus: styleBus(),
      identity: { acquireProviderPorts: () => providerLease() },
      registry,
      styleHints,
      adapterContext,
      sessions,
      visualFreshness: { ensureFresh: vi.fn(), getVisualRevision: () => visualRevision },
    });

    await expect(
      lifecycle.capture(
        { componentId: COMPONENT.id, properties: ["color"] },
        new AbortController().signal,
      ),
    ).resolves.toEqual({
      status: "unavailable",
      componentId: COMPONENT.id,
      reason: "evidence-stale",
    });

    lifecycle.dispose();
    styleHints.dispose();
    adapterContext.dispose();
    sessions.dispose();
  });

  it("aborts an in-flight attribution on hint replacement and uses no stale fallback", async () => {
    const pending = deferred<[]>();
    let requestSignal: AbortSignal | undefined;
    const registry = {
      adapterEpoch: 1,
      resolveStyleAttributions: vi.fn((context: { signal?: AbortSignal }) => {
        requestSignal = context.signal;
        return pending.promise;
      }),
    } as unknown as AdapterRegistry;
    const source = mutableHintSource(hintSnapshot(1, "text-red-500"));
    const styleHints = createClientStyleHintLifecycle(source);
    const adapterContext = createClientAdapterContextLifecycle();
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const lifecycle = createClientStyleAttributionLifecycle({
      bus: styleBus(),
      identity: { acquireProviderPorts: () => providerLease() },
      registry,
      styleHints,
      adapterContext,
      sessions,
      visualFreshness: { ensureFresh: vi.fn(), getVisualRevision: () => 1 },
    });
    const capture = lifecycle.capture(
      { componentId: COMPONENT.id, properties: ["color"] },
      new AbortController().signal,
    );
    await vi.waitFor(() => expect(registry.resolveStyleAttributions).toHaveBeenCalledTimes(1));

    source.emit(hintSnapshot(2, "text-blue-500"));
    expect(requestSignal?.aborted).toBe(true);
    pending.resolve([]);
    await expect(capture).resolves.toEqual({
      status: "unavailable",
      componentId: COMPONENT.id,
      reason: "evidence-stale",
    });

    lifecycle.dispose();
    styleHints.dispose();
    adapterContext.dispose();
    sessions.dispose();
  });
});

function styleBus() {
  return {
    getComponentSummary: vi.fn(() => ({ status: "found" as const, component: COMPONENT })),
    getComponentIndexStatus: vi.fn(() => ({ generation: 5 })),
    getComponentComputedStyle: vi.fn(async () => ({
      status: "found" as const,
      value: {
        computedStyle: { color: "rgb(239, 68, 68)" },
        capturedAt: 100,
      },
    })),
    getComponentStyleSources: vi.fn(async () => ({
      status: "found" as const,
      value: {
        styleSources: [
          {
            type: "inline" as const,
            provenance: "evidenced" as const,
            declarations: { color: "rgb(239, 68, 68)" },
          },
        ],
        capturedAt: 100,
      },
    })),
  };
}

function providerLease(): ReactProviderPortLease {
  return {
    publicContext: {
      resolve: vi.fn((context) => ({
        capability: "component-operation-provider",
        status: "ok",
        value: {
          component: context.component,
          lifecycle: { revision: 1, state: "mounted" },
          publicApis: [],
          signal: context.signal,
        },
        producerEpoch: 1,
        mountedRevision: 2,
      })),
    },
  } as unknown as ReactProviderPortLease;
}

function failingStyleAdapter(): StyleAdapter {
  return {
    id: "failing-style",
    name: "Failing style",
    kind: "style",
    version: "1.0.0",
    detect: () => true,
    resolveStyleSources: () => [],
    resolveStyleAttribution: () => {
      throw new Error("adapter failed");
    },
  };
}

function hintSnapshot(generation: number, className: string): ClientStyleHintSnapshot {
  return {
    generation,
    hintsByUseSite: {
      [COMPONENT.useSiteId]: [
        {
          kind: "tailwind",
          className,
          declarations: { color: "rgb(239, 68, 68)" },
          source: { file: "Checkout.tsx", line: 8, column: 4 },
        },
      ],
    },
    diagnosticsByModule: {},
  };
}

function mutableHintSource(initial: ClientStyleHintSnapshot) {
  let snapshot = initial;
  const listeners = new Set<(value: ClientStyleHintSnapshot) => void>();
  return {
    getSnapshot: vi.fn(() => snapshot),
    getStyleSourceHints: vi.fn((useSiteId: string) => snapshot.hintsByUseSite[useSiteId] ?? []),
    getDiagnostics: vi.fn(() => []),
    subscribe: vi.fn((listener: (value: ClientStyleHintSnapshot) => void) => {
      listeners.add(listener);
      return vi.fn(() => listeners.delete(listener));
    }),
    emit(value: ClientStyleHintSnapshot) {
      snapshot = value;
      for (const listener of [...listeners]) listener(value);
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

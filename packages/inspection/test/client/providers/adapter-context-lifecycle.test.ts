import { describe, expect, it, vi } from "vitest";
import {
  type ClientAdapterContextSnapshot,
  type ClientAdapterContextSource,
  createClientAdapterContextAuthority,
  createClientAdapterContextLifecycle,
} from "../../../src/client/providers/adapter-context-lifecycle.js";

describe("Client adapter context lifecycle", () => {
  it("aggregates registration leases transactionally and removes only disposed ownership", () => {
    const authority = createClientAdapterContextAuthority();
    const healthyListener = vi.fn();
    authority.subscribe(() => {
      throw new Error("listener failed");
    });
    authority.subscribe(healthyListener);
    const zustand = { getState: () => ({ count: 1 }) };
    const query = { getQueryCache: () => ({ getAll: () => [] }) };

    const state = authority.register({
      publicApis: [{ id: "state-main", kind: "zustand-store", handle: zustand }],
      libraryVersions: { zustand: "5.0.0" },
    });
    const queryRegistration = authority.register({
      publicApis: [{ id: "query-main", kind: "react-query-client", handle: query }],
      libraryVersions: { "@tanstack/react-query": "5.0.0" },
    });

    expect(authority.getSnapshot()).toMatchObject({
      generation: 2,
      publicApis: [{ handle: zustand }, { handle: query }],
      libraryVersions: { zustand: "5.0.0", "@tanstack/react-query": "5.0.0" },
    });
    expect(healthyListener).toHaveBeenCalledTimes(2);

    const generation = authority.getSnapshot().generation;
    expect(() =>
      authority.register({
        publicApis: [{ id: "state-main", kind: "zustand-store", handle: {} }],
      }),
    ).toThrow("public API id is already registered");
    expect(() => authority.register({ libraryVersions: { zustand: "4.0.0" } })).toThrow(
      "library version conflicts",
    );
    expect(authority.getSnapshot().generation).toBe(generation);

    state.update({
      publicApis: [{ id: "state-main", kind: "zustand-store", handle: zustand }],
      libraryVersions: { zustand: "5.1.0" },
    });
    expect(authority.getSnapshot()).toMatchObject({
      generation: 3,
      libraryVersions: { zustand: "5.1.0" },
    });

    state.dispose();
    expect(authority.getSnapshot().publicApis).toEqual([
      expect.objectContaining({ id: "query-main" }),
    ]);
    expect(authority.getSnapshot().libraryVersions).toEqual({
      "@tanstack/react-query": "5.0.0",
    });
    queryRegistration.dispose();
    expect(authority.getSnapshot()).toMatchObject({ publicApis: [], libraryVersions: {} });

    authority.dispose();
    authority.dispose();
    expect(() => authority.register({})).toThrow("disposed adapter context authority");
  });

  it("subscribes before reading and retains the newest copied full snapshot", () => {
    const order: string[] = [];
    const oldHandle = {};
    const currentHandle = {};
    let listener: ((snapshot: ClientAdapterContextSnapshot) => void) | undefined;
    const unsubscribe = vi.fn();
    const source: ClientAdapterContextSource = {
      subscribe(next) {
        order.push("subscribe");
        listener = next;
        return unsubscribe;
      },
      getSnapshot() {
        order.push("read");
        listener?.(snapshot(2, currentHandle, "5.0.0"));
        return snapshot(1, oldHandle, "4.0.0");
      },
    };

    const lifecycle = createClientAdapterContextLifecycle({ source });

    expect(order).toEqual(["subscribe", "read"]);
    expect(lifecycle.getSnapshot()).toMatchObject({
      generation: 2,
      publicApis: [{ handle: currentHandle }],
      libraryVersions: { zustand: "5.0.0" },
    });
    expect(lifecycle.getSnapshot().publicApis[0]?.handle).not.toBe(oldHandle);

    listener?.({ generation: 3 } as never);
    expect(lifecycle.getSnapshot().generation).toBe(2);
    listener?.(snapshot(3, oldHandle, "5.1.0"));
    expect(lifecycle.getSnapshot()).toMatchObject({
      generation: 3,
      publicApis: [{ handle: oldHandle }],
    });

    expect(lifecycle.dispose()).toBeUndefined();
    expect(lifecycle.dispose()).toBeUndefined();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(lifecycle.getSnapshot()).toMatchObject({
      generation: 0,
      publicApis: [],
      libraryVersions: {},
    });
  });

  it("drives a copied lifecycle from registration updates without retaining removed handles", () => {
    const authority = createClientAdapterContextAuthority();
    const firstHandle = {};
    const secondHandle = {};
    const registration = authority.register({
      publicApis: [{ id: "store", kind: "zustand-store", handle: firstHandle }],
    });
    const lifecycle = createClientAdapterContextLifecycle({ source: authority });
    const updates = vi.fn();
    lifecycle.subscribe(updates);

    registration.update({
      publicApis: [{ id: "store", kind: "zustand-store", handle: secondHandle }],
    });
    expect(lifecycle.getSnapshot().publicApis[0]?.handle).toBe(secondHandle);
    expect(lifecycle.getSnapshot().publicApis[0]?.handle).not.toBe(firstHandle);
    expect(updates).toHaveBeenCalledTimes(1);

    registration.dispose();
    expect(lifecycle.getSnapshot().publicApis).toEqual([]);
    expect(updates).toHaveBeenCalledTimes(2);
    lifecycle.dispose();
  });

  it("enforces registration and aggregate bounds before committing a generation", () => {
    const authority = createClientAdapterContextAuthority();
    const leases = Array.from({ length: 64 }, () => authority.register({}));
    expect(() => authority.register({})).toThrow("registration limit exceeded");
    expect(() =>
      createClientAdapterContextAuthority().register({
        publicApis: Array.from({ length: 65 }, (_, index) => ({
          id: `api-${index}`,
          kind: "test-api",
          handle: {},
        })),
      }),
    ).toThrow("publicApis are invalid");
    for (const lease of leases) lease.dispose();
    authority.dispose();
  });
});

function snapshot(
  generation: number,
  handle: object,
  version: string,
): ClientAdapterContextSnapshot {
  return {
    generation,
    publicApis: [{ id: "store", kind: "zustand-store", handle }],
    libraryVersions: { zustand: version },
  };
}

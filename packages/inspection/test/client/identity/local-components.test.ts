import assert from "node:assert/strict";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import type {
  ReactAssociationPort,
  ReactIdentityProducer,
  ReactProviderPortLease,
} from "@dancingai/inspection/react";
import type { ComponentIndexRecord, DebugDefinitionSnapshot } from "@dancingai/inspection-contracts/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createIdentityLifecycle,
  type IdentityLifecycle,
} from "../../../src/client/identity/identity-lifecycle.js";

const useSiteId = `dus_${"a".repeat(32)}`;
const record: ComponentIndexRecord = {
  id: "component_original",
  useSiteId,
  displayName: "Button",
  source: { file: "src/App.tsx", line: 4, column: 2 },
  childrenIds: [],
  flags: {},
  lastSeenAt: 100,
};
let owners: IdentityLifecycle[];
beforeEach(() => {
  vi.useFakeTimers();
  owners = [];
});
afterEach(() => {
  for (const owner of owners) {
    owner.beginDispose();
    owner.finishDispose();
  }
  vi.useRealTimers();
});

function fixture() {
  const document = { nodeType: 9 } as Document;
  const element = { ownerDocument: document } as Element;
  let snapshot: DebugDefinitionSnapshot = {
    generation: 1,
    definitions: [
      { useSiteId, displayName: record.displayName, source: { ...record.source, column: 2 } },
    ],
  };
  let definitions!: (snapshot: DebugDefinitionSnapshot) => void;
  let invalidation!: (reason: "commit" | "definitions") => void;
  const sourceUnsubscribe = vi.fn(),
    producerUnsubscribe = vi.fn(),
    release = vi.fn(),
    dispose = vi.fn();
  const association: ReactAssociationPort = {
    resolveComponentFromElement: vi.fn(() => ({
      capability: "component-association",
      status: "ok",
      value: record,
    })),
    withComponentDomRoots: vi.fn((_id, visit) => {
      try {
        visit(element);
        visit(element);
      } catch {
        return { capability: "component-association", status: "error", reason: "callback-failure" };
      }
      return {
        capability: "component-association",
        status: "ok",
        value: { visited: 2, truncated: false },
      };
    }),
  };
  const provider = { association, release } as unknown as ReactProviderPortLease;
  const producer: ReactIdentityProducer = {
    acquireProviderPorts: vi.fn(() => provider),
    replaceDefinitions: vi.fn(),
    refresh: vi.fn((input) => ({
      capability: "component-indexing",
      status: "ok",
      value: {
        ...input,
        capturedAt: 100,
        records: [record],
      },
    })),
    subscribeInvalidation(listener) {
      invalidation = listener;
      return producerUnsubscribe;
    },
    dispose,
  };
  const bus = new ComponentDebugBus({ appName: "original" });
  const owner = createIdentityLifecycle({
    scope: document,
    bus,
    producerFactory: () => producer,
    source: {
      getSnapshot: () => snapshot,
      subscribe(listener) {
        definitions = listener;
        return sourceUnsubscribe;
      },
    },
  });
  owners.push(owner);
  return {
    owner,
    document,
    element,
    producer,
    association,
    bus,
    release,
    dispose,
    sourceUnsubscribe,
    producerUnsubscribe,
    invalidate: () => invalidation("commit"),
    update: () => {
      snapshot = { ...snapshot, generation: snapshot.generation + 1 };
      definitions(snapshot);
    },
  };
}

describe("Client local component borrowing", () => {
  it("reads detached committed records without any transport and refuses another Document or Element", async () => {
    const f = fixture();
    expect(f.owner.acquireLocalComponents({ nodeType: 9 } as Document)).toBeUndefined();
    const lease = required(f.owner.acquireLocalComponents(f.document));
    expect(lease.getSnapshot()).toMatchObject({ status: "pending", records: [] });
    await vi.advanceTimersByTimeAsync(0);
    const first = lease.getSnapshot();
    expect(first).toMatchObject({
      status: "ready",
      definitionGeneration: 1,
      indexGeneration: 1,
      records: [record],
    });
    required(required(first.records[0]).source).file = "mutated";
    expect(lease.getSnapshot().records[0]?.source?.file).toBe("src/App.tsx");
    expect(lease.resolveComponentFromElement({ ownerDocument: {} } as Element).status).toBe(
      "not-found",
    );
    expect(f.association.resolveComponentFromElement).not.toHaveBeenCalled();
    const resolved = lease.resolveComponentFromElement(f.element);
    expect(resolved.status).toBe("ok");
    if (resolved.status === "ok") resolved.value.displayName = "mutated";
    expect(record.displayName).toBe("Button");
    expect(f.producer.refresh).toHaveBeenCalledTimes(1);
  });

  it("withdraws old records before HMR/commit notification and publishes only a new committed capture", async () => {
    const f = fixture(),
      lease = required(f.owner.acquireLocalComponents(f.document));
    await vi.advanceTimersByTimeAsync(0);
    const observed: string[] = [];
    lease.subscribe(() => {
      observed.push(lease.getSnapshot().status);
    });
    lease.subscribe(() => {
      throw new Error("consumer failure");
    });
    const revision = lease.getSnapshot().revision;
    f.update();
    expect(lease.getSnapshot()).toMatchObject({ status: "pending", records: [] });
    expect(lease.resolveComponentFromElement(f.element).status).toBe("unavailable");
    expect(observed[0]).toBe("pending");
    await vi.advanceTimersByTimeAsync(0);
    expect(lease.getSnapshot()).toMatchObject({
      status: "ready",
      definitionGeneration: 2,
      indexGeneration: 2,
    });
    expect(lease.getSnapshot().revision).toBeGreaterThan(revision);
    f.invalidate();
    expect(lease.getSnapshot().records).toEqual([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(observed.at(-1)).toBe("ready");
    expect(f.producer.acquireProviderPorts).not.toHaveBeenCalled();
  });

  it("borrower disposal never releases the original provider, producer or sibling lease", async () => {
    const f = fixture(),
      a = required(f.owner.acquireLocalComponents(f.document)),
      b = required(f.owner.acquireLocalComponents(f.document));
    await vi.advanceTimersByTimeAsync(0);
    expect(a.resolveComponentFromElement(f.element).status).toBe("ok");
    const changed = vi.fn();
    a.subscribe(changed);
    a.dispose();
    a.dispose();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(a.getSnapshot()).toMatchObject({ status: "revoked", records: [] });
    expect(a.resolveComponentFromElement(f.element).status).toBe("released");
    expect(b.resolveComponentFromElement(f.element).status).toBe("ok");
    expect(f.release).not.toHaveBeenCalled();
    expect(f.dispose).not.toHaveBeenCalled();
    f.owner.beginDispose();
    f.owner.finishDispose();
    expect(b.getSnapshot()).toMatchObject({
      status: "revoked",
      records: [],
      identityStatus: { status: "disposed" },
    });
    expect(b.resolveComponentFromElement(f.element).status).toBe("disposed");
    expect(f.owner.acquireLocalComponents(f.document)).toBeUndefined();
    expect(f.release).toHaveBeenCalledTimes(1);
    expect(f.dispose).toHaveBeenCalledTimes(1);
    expect(f.sourceUnsubscribe).toHaveBeenCalledTimes(1);
    expect(f.producerUnsubscribe).toHaveBeenCalledTimes(1);
  });

  it("stops synchronous DOM borrowing on reentrant release, and rejects foreign DOM roots", async () => {
    const f = fixture(),
      a = required(f.owner.acquireLocalComponents(f.document));
    await vi.advanceTimersByTimeAsync(0);
    const visit = vi.fn(() => a.dispose());
    expect(a.withComponentDomRoots(record.id, visit).status).toBe("released");
    expect(visit).toHaveBeenCalledTimes(1);
    const b = required(f.owner.acquireLocalComponents(f.document));
    vi.mocked(f.association.withComponentDomRoots).mockImplementation((_id, callback) => {
      callback({ ownerDocument: {} } as Element);
      return {
        capability: "component-association",
        status: "ok",
        value: { visited: 1, truncated: false },
      };
    });
    const foreign = vi.fn();
    expect(b.withComponentDomRoots(record.id, foreign)).toMatchObject({
      status: "unavailable",
      reason: "portal-root-unsupported",
    });
    expect(foreign).not.toHaveBeenCalled();
  });

  it("reports stale when a synchronous root callback invalidates its capture", async () => {
    const f = fixture(),
      lease = required(f.owner.acquireLocalComponents(f.document));
    await vi.advanceTimersByTimeAsync(0);
    const visit = vi.fn(f.invalidate);
    expect(lease.withComponentDomRoots(record.id, visit).status).toBe("stale");
    expect(visit).toHaveBeenCalledTimes(1);
    expect(lease.getSnapshot()).toMatchObject({ status: "pending", records: [] });
  });

  it("does not expose a capture if Core rejected its generation", async () => {
    const f = fixture(),
      lease = required(f.owner.acquireLocalComponents(f.document));
    f.bus.replaceComponentIndex({ generation: 100, capturedAt: 100, records: [] });
    await vi.advanceTimersByTimeAsync(0);
    expect(lease.getSnapshot()).toMatchObject({ status: "pending", records: [] });
    expect(lease.resolveComponentFromElement(f.element).status).toBe("unavailable");
  });
});

function required<T>(value: T | undefined): T {
  assert(value !== undefined);
  return value;
}

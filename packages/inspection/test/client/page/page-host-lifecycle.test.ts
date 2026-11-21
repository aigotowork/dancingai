/** @aiPurpose Verify page-host mount admission and original interaction cleanup. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClientInteractionControlLifecycle } from "../../../src/client/page/interaction-control-lifecycle.js";
import {
  type ClientPageHostBridge,
  createClientPageHostLifecycle,
  isClientReviewPageHostActivation,
} from "../../../src/client/page/page-host-lifecycle.js";
import { createClientRuntimeReviewSessionLifecycle } from "../../../src/client/review/runtime-review-session-lifecycle.js";

afterEach(() => vi.unstubAllGlobals());

describe("Client Review page-host lifecycle", () => {
  it("reopens from persistence after close, while explicit off refuses a new mount", () => {
    const values = new Map<string, string>();
    const browser = {
      location: { search: "?dancingai=true" },
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => {
          values.set(key, value);
        },
      },
    };
    vi.stubGlobal("window", browser);
    const sessions = createClientRuntimeReviewSessionLifecycle();
    const interactions = createClientInteractionControlLifecycle(sessions);
    const lifecycle = createClientPageHostLifecycle(sessions, interactions);
    const mount = vi.fn(() => ({ dispose: vi.fn() }));
    const first = lifecycle.openReviewHost({ mount });
    expect(first).toBeDefined();
    first?.close();
    browser.location.search = "";
    const second = lifecycle.openReviewHost({ mount });
    expect(second).toBeDefined();
    expect(second).not.toBe(first);
    expect(mount).toHaveBeenCalledTimes(2);
    second?.close();
    browser.location.search = "?dancingai=false";
    expect(lifecycle.openReviewHost({ mount })).toBeUndefined();
    browser.location.search = "";
    expect(lifecycle.openReviewHost({ mount })).toBeUndefined();
    expect(mount).toHaveBeenCalledTimes(2);
    lifecycle.dispose();
    interactions.dispose();
    sessions.dispose();
  });

  it("does not mount without opt-in, including after settlement", async () => {
    const inertSearches = [
      "",
      "?dai-p=review",
      "?dancingai=false",
      "?dancingai=TRUE",
      "?other=true",
    ];
    expect(isClientReviewPageHostActivation("?dancingai=true")).toBe(true);
    for (const search of inertSearches) {
      expect(isClientReviewPageHostActivation(search), search).toBe(false);
    }

    const sessions = createClientRuntimeReviewSessionLifecycle();
    const interactions = createClientInteractionControlLifecycle(sessions);
    const lifecycle = createClientPageHostLifecycle(sessions, interactions);
    const mount = vi.fn(() => ({ dispose: vi.fn() }));
    for (const search of inertSearches) {
      expect(lifecycle.openReviewHost({ search, mount }), search).toBeUndefined();
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(mount).not.toHaveBeenCalled();

    const lease = lifecycle.openReviewHost({ search: "?dancingai=true", mount });
    expect(lease).toBeDefined();
    expect(mount).toHaveBeenCalledTimes(1);
    lease?.close();
    lifecycle.dispose();
    interactions.dispose();
    sessions.dispose();
  });

  it("activates for explicit opt-in and orders close cleanup", () => {
    const sessions = createClientRuntimeReviewSessionLifecycle();
    const interactions = createClientInteractionControlLifecycle(sessions);
    const order: string[] = [];
    const lifecycle = createClientPageHostLifecycle(sessions, interactions, {
      onInteractionReleased: () => {
        order.push("reset");
        return undefined;
      },
    });
    const mount = vi.fn((bridge: ClientPageHostBridge) => {
      expect(bridge.getSnapshot()).toEqual({ status: "waiting", sessionEpoch: 0 });
      return { dispose: () => order.push("mount") };
    });

    const lease = lifecycle.openReviewHost({ search: "?dancingai=true", mount });
    expect(lease).toBeDefined();
    expect(mount).toHaveBeenCalledTimes(1);
    const bridge = mount.mock.calls[0]?.[0];
    if (bridge === undefined) throw new Error("Expected a page-host bridge");
    const listener = vi.fn();
    bridge.subscribe(listener);

    sessions.replace("session-1");
    expect(listener).toHaveBeenCalledWith({
      status: "ready",
      sessionEpoch: 1,
      sessionId: "session-1",
    });
    const acquired = bridge.acquireInteractionControl("page-host-1");
    expect(acquired).toMatchObject({ status: "acquired", leaseId: expect.any(String) });

    lease?.close();
    expect(order).toEqual(["reset", "mount"]);
    expect(bridge.getSnapshot()).toEqual({ status: "disposed", sessionEpoch: 1 });
    expect(bridge.acquireInteractionControl("stale-host")).toEqual({
      status: "controlled-elsewhere",
    });
    expect(listener).toHaveBeenCalledTimes(1);

    lifecycle.dispose();
    interactions.dispose();
    sessions.dispose();
  });

  it("rolls back interaction ownership when mount fails and rejects stale bridges", () => {
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const interactions = createClientInteractionControlLifecycle(sessions);
    const reset = vi.fn();
    const lifecycle = createClientPageHostLifecycle(sessions, interactions, {
      onInteractionReleased: reset,
    });
    let failedBridge: ClientPageHostBridge | undefined;
    let failedLeaseId: string | undefined;
    const sharedListener = vi.fn();
    let staleUnsubscribe: (() => void) | undefined;

    expect(() =>
      lifecycle.openReviewHost({
        search: "?dancingai=true",
        mount(bridge) {
          failedBridge = bridge;
          const result = bridge.acquireInteractionControl("failed-mount");
          if (result.status === "acquired") failedLeaseId = result.leaseId;
          staleUnsubscribe = bridge.subscribe(sharedListener);
          throw new Error("mount failed");
        },
      }),
    ).toThrow("mount failed");
    expect(reset).toHaveBeenCalledTimes(1);
    expect(interactions.isCurrentLease(failedLeaseId)).toBe(false);
    expect(failedBridge?.acquireInteractionControl("stale-mount")).toEqual({
      status: "controlled-elsewhere",
    });

    let replacementBridge: ClientPageHostBridge | undefined;
    const replacement = lifecycle.openReviewHost({
      search: "?dancingai=true",
      mount(bridge) {
        replacementBridge = bridge;
        return { dispose: vi.fn() };
      },
    });
    expect(replacementBridge).not.toBe(failedBridge);
    expect(replacementBridge?.acquireInteractionControl("replacement")).toMatchObject({
      status: "acquired",
    });
    replacementBridge?.subscribe(sharedListener);
    staleUnsubscribe?.();
    sessions.replace("session-2");
    expect(sharedListener).toHaveBeenCalledTimes(1);
    expect(failedBridge?.acquireInteractionControl("old-bridge")).toEqual({
      status: "controlled-elsewhere",
    });

    replacement?.dispose();
    lifecycle.dispose();
    interactions.dispose();
    sessions.dispose();
  });

  it("invalidates the owned lease when the session epoch changes", () => {
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const interactions = createClientInteractionControlLifecycle(sessions);
    const reset = vi.fn();
    const lifecycle = createClientPageHostLifecycle(sessions, interactions, {
      onInteractionReleased: reset,
    });
    let bridge: ClientPageHostBridge | undefined;
    lifecycle.openReviewHost({
      search: "?dancingai=true",
      mount(value) {
        bridge = value;
      },
    });
    const acquired = bridge?.acquireInteractionControl("session-1-control");
    if (acquired?.status !== "acquired") throw new Error("Expected interaction control");

    sessions.replace(undefined);
    expect(interactions.isCurrentLease(acquired.leaseId)).toBe(false);
    expect(bridge?.getSnapshot()).toEqual({ status: "waiting", sessionEpoch: 2 });
    expect(reset).not.toHaveBeenCalled();
    sessions.replace("session-2");
    expect(bridge?.acquireInteractionControl("session-2-control")).toMatchObject({
      status: "acquired",
    });

    lifecycle.dispose();
    interactions.dispose();
    sessions.dispose();
  });

  it("defers mounting until a body exists for head-injected generated entries", () => {
    const sessions = createClientRuntimeReviewSessionLifecycle();
    const interactions = createClientInteractionControlLifecycle(sessions);
    const listeners = new Map<string, EventListenerOrEventListenerObject>();
    const document = {
      body: null,
      addEventListener: vi.fn((type: string, listener: EventListenerOrEventListenerObject) => {
        listeners.set(type, listener);
      }),
      removeEventListener: vi.fn((type: string, listener: EventListenerOrEventListenerObject) => {
        if (listeners.get(type) === listener) listeners.delete(type);
      }),
    } as unknown as Document;
    const lifecycle = createClientPageHostLifecycle(sessions, interactions, { document });
    const mount = vi.fn(() => ({ dispose: vi.fn() }));
    const lease = lifecycle.openReviewHost({ search: "?dancingai=true", mount });
    expect(lease).toBeDefined();
    expect(mount).not.toHaveBeenCalled();
    const listener = listeners.get("DOMContentLoaded");
    if (typeof listener !== "function") throw new Error("Expected DOMContentLoaded listener");
    Object.defineProperty(document, "body", { value: {} });
    listener(new Event("DOMContentLoaded"));
    expect(mount).toHaveBeenCalledTimes(1);
    lease?.close();
    lifecycle.dispose();
    interactions.dispose();
    sessions.dispose();
  });
});

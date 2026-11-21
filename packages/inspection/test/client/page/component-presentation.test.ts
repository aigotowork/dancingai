import { describe, expect, it, vi } from "vitest";
import { createClientInteractionControlLifecycle } from "../../../src/client/page/interaction-control-lifecycle.js";
import {
  type ClientPageComponentPresentation,
  type ClientPageHostBridge,
  createClientPageHostLifecycle,
} from "../../../src/client/page/page-host-lifecycle.js";
import { createClientRuntimeReviewSessionLifecycle } from "../../../src/client/review/runtime-review-session-lifecycle.js";

function setup(acquire?: () => ClientPageComponentPresentation | undefined) {
  const sessions = createClientRuntimeReviewSessionLifecycle();
  const interactions = createClientInteractionControlLifecycle(sessions);
  const lifecycle = createClientPageHostLifecycle(sessions, interactions, {
    ...(acquire === undefined ? {} : { acquireComponentPresentation: acquire }),
  });
  let bridge: ClientPageHostBridge | undefined;
  const mountDispose = vi.fn();
  const host = lifecycle.openReviewHost({
    search: "?dancingai=true",
    mount(value) {
      bridge = value;
      return { dispose: mountDispose };
    },
  });
  if (!host || !bridge) throw new Error("Missing host");
  return { sessions, interactions, lifecycle, host, bridge, mountDispose };
}

describe("Page-owned component presentation", () => {
  it("does not claim support on an old host or acquire geometry before session readiness", () => {
    const old = setup();
    expect(old.bridge.acquireComponentPresentation).toBeUndefined();
    old.lifecycle.dispose();
    old.interactions.dispose();
    old.sessions.dispose();
    const acquire = vi.fn();
    const f = setup(acquire);
    expect(f.bridge.acquireComponentPresentation?.()).toBeUndefined();
    expect(acquire).not.toHaveBeenCalled();
    f.sessions.replace("first");
    expect(f.bridge.acquireComponentPresentation?.()).toBeUndefined();
    expect(acquire).toHaveBeenCalledOnce();
    f.lifecycle.dispose();
    f.interactions.dispose();
    f.sessions.dispose();
  });

  it("releases a completed Page intent on host close even after picker control was released", async () => {
    const native = { highlightComponent: vi.fn(async () => {}), dispose: vi.fn() };
    const f = setup(() => native);
    f.sessions.replace("first");
    const input = f.bridge.acquireInteractionControl("pick");
    if (input.status !== "acquired") throw new Error("Expected input ownership");
    f.bridge.releaseInteractionControl(input.leaseId);
    const owned = f.bridge.acquireComponentPresentation?.();
    if (!owned) throw new Error("Expected owned presentation");
    await owned.highlightComponent("form");
    f.host.close();
    expect(native.dispose).toHaveBeenCalledOnce();
    expect(f.mountDispose).toHaveBeenCalledOnce();
    await expect(owned.highlightComponent("form")).rejects.toThrow("unavailable");
    expect(f.bridge.acquireComponentPresentation?.()).toBeUndefined();
    owned.dispose();
    expect(native.dispose).toHaveBeenCalledOnce();
    f.lifecycle.dispose();
    f.interactions.dispose();
    f.sessions.dispose();
  });

  it("withdraws an in-flight intent before publishing a replacement session", async () => {
    let complete: () => void = () => {
      throw new Error("Pending highlight not initialized");
    };
    const native = {
      highlightComponent: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            complete = resolve;
          }),
      ),
      dispose: vi.fn(),
    };
    const f = setup(() => native);
    f.sessions.replace("first");
    const owned = f.bridge.acquireComponentPresentation?.();
    if (!owned) throw new Error("Expected owned presentation");
    const outcome = owned.highlightComponent("form").then(
      () => "accepted",
      () => "withdrawn",
    );
    f.sessions.replace("second");
    expect(native.dispose).toHaveBeenCalledOnce();
    complete();
    expect(await outcome).toBe("withdrawn");
    expect(f.bridge.getSnapshot().sessionId).toBe("second");
    f.lifecycle.dispose();
    f.interactions.dispose();
    f.sessions.dispose();
  });

  it("refuses an acquisition whose factory synchronously changes the host session", () => {
    const native = { highlightComponent: vi.fn(async () => {}), dispose: vi.fn() };
    let replace: () => void = () => {};
    const f = setup(() => {
      replace();
      return native;
    });
    f.sessions.replace("first");
    replace = () => f.sessions.replace("second");
    expect(f.bridge.acquireComponentPresentation?.()).toBeUndefined();
    expect(native.dispose).toHaveBeenCalledOnce();
    f.lifecycle.dispose();
    f.interactions.dispose();
    f.sessions.dispose();
  });

  it("finishes owned cleanup and mount disposal even when one presentation release throws", () => {
    const first = {
      highlightComponent: vi.fn(async () => {}),
      dispose: vi.fn(() => {
        throw new Error("release failed");
      }),
    };
    const second = { highlightComponent: vi.fn(async () => {}), dispose: vi.fn() };
    const acquire = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
    const f = setup(acquire);
    f.sessions.replace("first");
    f.bridge.acquireComponentPresentation?.();
    f.bridge.acquireComponentPresentation?.();
    expect(() => f.host.close()).toThrow("release failed");
    expect(first.dispose).toHaveBeenCalledOnce();
    expect(second.dispose).toHaveBeenCalledOnce();
    expect(f.mountDispose).toHaveBeenCalledOnce();
    f.host.close();
    f.lifecycle.dispose();
    f.interactions.dispose();
    f.sessions.dispose();
  });
});

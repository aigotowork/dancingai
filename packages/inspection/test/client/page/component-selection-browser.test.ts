// @vitest-environment jsdom

import {
  isComponentSelectedEventPayload,
  type RpcEvent,
  type RpcResponse,
  rpcFailure,
  rpcSuccess,
} from "@dancingai/inspection-contracts/protocol";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClientOverlayLifecycle } from "../../../src/client/page/overlay-lifecycle.js";
import { createRuntimeWsWireHarness } from "../connection/runtime-ws-wire-harness.js";

const COMPONENT_ID = "component_checkout";

afterEach(() => {
  document.body.replaceChildren();
});

describe("Client browser component selection", () => {
  it("waits for association readiness before enabling current-session component selection", async () => {
    const business = document.createElement("button");
    document.body.append(business);
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: vi.fn(() => business),
    });

    let associationReleased = false;
    const association = {
      resolveComponentFromElement: vi.fn(() =>
        associationReleased
          ? ({
              capability: "component-association",
              status: "released",
              reason: "lease-released",
            } as const)
          : ({
              capability: "component-association",
              status: "ok",
              value: {
                id: COMPONENT_ID,
                useSiteId: `dus_${"a".repeat(32)}`,
                displayName: "Checkout",
                childrenIds: [],
                flags: {},
                lastSeenAt: 1,
              },
            } as const),
      ),
      withComponentDomRoots: vi.fn(),
    };
    const release = vi.fn();
    let associationReady = false;
    let resolveIdentity: ((outcome: { status: "committed" }) => void) | undefined;
    const identityReady = new Promise<{ status: "committed" }>((resolve) => {
      resolveIdentity = resolve;
    });
    const bus = new ComponentDebugBus({ appName: "checkout" });
    const wire = createRuntimeWsWireHarness(bus, "session-current");
    const acquireProviderPorts = vi.fn(() =>
      associationReady ? ({ association, release } as never) : undefined,
    );
    const lifecycle = createClientOverlayLifecycle({
      bus,
      document,
      identity: {
        identityReady,
        acquireProviderPorts,
      },
    });
    lifecycle.bindConnection(wire.connection);
    await wire.register();

    wire.receive({
      id: "inspect",
      type: "request",
      method: "overlay.set_inspect_mode",
      params: { enabled: true },
      sessionId: "session-current",
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(acquireProviderPorts).not.toHaveBeenCalled();
    associationReady = true;
    resolveIdentity?.({ status: "committed" });
    lifecycle.activate();
    await wire.waitForSent(2);
    expect(wire.read<RpcResponse>(1)).toEqual(rpcSuccess("inspect", { enabled: true }));

    business.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 10, clientY: 20 }));
    await wire.waitForSent(3);
    const selected = wire.read<RpcEvent>(2);
    expect(selected.type).toBe("event");
    expect(selected.event).toBe("component_selected");
    expect(selected.sessionId).toBe("session-current");
    expect(isComponentSelectedEventPayload(selected.payload)).toBe(true);
    expect(selected.payload).toEqual({ componentId: COMPONENT_ID });
    expect(association.resolveComponentFromElement).toHaveBeenCalledWith(business);

    wire.receive({
      id: "inspect-again",
      type: "request",
      method: "overlay.set_inspect_mode",
      params: { enabled: true },
      sessionId: "session-current",
    });
    await wire.waitForSent(4);
    expect(wire.read<RpcResponse>(3)).toEqual(rpcSuccess("inspect-again", { enabled: true }));
    expect(document.querySelectorAll("[data-dancingai-overlay-root]")).toHaveLength(1);

    associationReleased = true;
    business.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 10, clientY: 20 }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(() => wire.read(4)).toThrow("Missing wire message");

    lifecycle.dispose();
    wire.connection.dispose();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("preserves the public handler failure when identity cannot provide association", async () => {
    const acquireProviderPorts = vi.fn();
    const bus = new ComponentDebugBus({ appName: "checkout" });
    const wire = createRuntimeWsWireHarness(bus, "session-current");
    const lifecycle = createClientOverlayLifecycle({
      bus,
      document,
      identity: {
        identityReady: Promise.resolve({ status: "failed" }),
        acquireProviderPorts,
      },
    });
    lifecycle.bindConnection(wire.connection);
    await wire.register();

    wire.receive({
      id: "inspect-failed",
      type: "request",
      method: "overlay.set_inspect_mode",
      params: { enabled: true },
      sessionId: "session-current",
    });
    await wire.waitForSent(2);

    expect(wire.read<RpcResponse>(1)).toEqual(
      rpcFailure("inspect-failed", "INTERNAL_ERROR", "Runtime handler failed"),
    );
    expect(acquireProviderPorts).not.toHaveBeenCalled();
    expect(document.querySelector("[data-dancingai-overlay-root]")).toBeNull();

    lifecycle.dispose();
    wire.connection.dispose();
  });
});

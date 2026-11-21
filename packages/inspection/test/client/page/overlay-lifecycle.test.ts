import { type RpcResponse, rpcFailure } from "@dancingai/inspection-contracts/protocol";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClientInteractionControlLifecycle } from "../../../src/client/page/interaction-control-lifecycle.js";
import { createClientOverlayLifecycle } from "../../../src/client/page/overlay-lifecycle.js";
import { createClientRuntimeReviewSessionLifecycle } from "../../../src/client/review/runtime-review-session-lifecycle.js";
import { createRuntimeWsWireHarness } from "../connection/runtime-ws-wire-harness.js";

const COMPONENT_ID = "component_checkout";
const RECORD = {
  id: COMPONENT_ID,
  useSiteId: `dus_${"a".repeat(32)}`,
  displayName: "Checkout",
  childrenIds: [],
  flags: {},
  lastSeenAt: 1,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Client overlay composition", () => {
  it("separates input release from full connection-terminal presentation withdrawal", () => {
    const connection = fakeConnection("presentation-release");
    const overlay = { ...fakeOverlay(), releaseInteraction: vi.fn() };
    const lifecycle = createClientOverlayLifecycle({
      bus: createBus(),
      document: { defaultView: null } as unknown as Document,
      identity: {
        acquireProviderPorts: () => ({
          association: {
            resolveComponentFromElement: vi.fn(),
            withComponentDomRoots: vi.fn(),
          },
          release: vi.fn(),
        }),
      },
      overlayFactory: () => overlay,
    });
    lifecycle.bindConnection(connection);
    lifecycle.acquireComponentPresentation("presentation-release");
    expect(lifecycle.resetInteractionSurface()).toBeUndefined();
    expect(overlay.releaseInteraction).toHaveBeenCalledOnce();
    expect(overlay.reset).not.toHaveBeenCalled();
    connection.emitLifecycle({ state: "closed" });
    expect(overlay.reset).toHaveBeenCalledOnce();
    lifecycle.unbindConnection();
    expect(overlay.reset).toHaveBeenCalledOnce();
    lifecycle.dispose();
  });

  it("borrows a current component presentation without changing the legacy RPC or accepting a missing target", async () => {
    const connection = fakeConnection("presentation");
    const native = { highlightComponent: vi.fn(async () => {}), dispose: vi.fn() };
    const lifecycle = createClientOverlayLifecycle({
      bus: createBus(),
      document: { defaultView: null } as unknown as Document,
      identity: {
        acquireProviderPorts: () => ({
          association: {
            resolveComponentFromElement: vi.fn(),
            withComponentDomRoots: vi.fn(),
          },
          release: vi.fn(),
        }),
      },
      overlayFactory: () => ({ ...fakeOverlay(), acquireComponentPresentation: () => native }),
    });
    expect(lifecycle.acquireComponentPresentation("presentation")).toBeUndefined();
    lifecycle.bindConnection(connection);
    expect(lifecycle.acquireComponentPresentation("other-session")).toBeUndefined();
    const owned = lifecycle.acquireComponentPresentation("presentation");
    if (!owned) throw new Error("Expected presentation support");
    await expect(owned.highlightComponent("missing")).rejects.toThrow("not found");
    expect(native.highlightComponent).not.toHaveBeenCalled();
    await owned.highlightComponent(COMPONENT_ID);
    expect(native.highlightComponent).toHaveBeenCalledWith(COMPONENT_ID);
    owned.dispose();
    await expect(owned.highlightComponent(COMPONENT_ID)).rejects.toThrow("disposed");
    expect(native.dispose).toHaveBeenCalledOnce();
    lifecycle.dispose();
  });

  it("rejects old presentation calls after binding replacement and does not claim an old adapter supports ownership", async () => {
    const first = fakeConnection("first"),
      second = fakeConnection("second");
    const native = { highlightComponent: vi.fn(async () => {}), dispose: vi.fn() };
    const lifecycle = createClientOverlayLifecycle({
      bus: createBus(),
      document: { defaultView: null } as unknown as Document,
      identity: {
        acquireProviderPorts: () => ({
          association: {
            resolveComponentFromElement: vi.fn(),
            withComponentDomRoots: vi.fn(),
          },
          release: vi.fn(),
        }),
      },
      overlayFactory: () => ({ ...fakeOverlay(), acquireComponentPresentation: () => native }),
    });
    lifecycle.bindConnection(first);
    const owned = lifecycle.acquireComponentPresentation("first");
    if (!owned) throw new Error("Expected presentation support");
    lifecycle.unbindConnection();
    lifecycle.bindConnection(second);
    await expect(owned.highlightComponent(COMPONENT_ID)).rejects.toThrow();
    expect(native.highlightComponent).not.toHaveBeenCalled();
    owned.dispose();
    lifecycle.dispose();

    const old = createClientOverlayLifecycle({
      bus: createBus(),
      document: { defaultView: null } as unknown as Document,
      identity: {
        acquireProviderPorts: () => ({
          association: {
            resolveComponentFromElement: vi.fn(),
            withComponentDomRoots: vi.fn(),
          },
          release: vi.fn(),
        }),
      },
      overlayFactory: () => fakeOverlay(),
    });
    old.bindConnection(fakeConnection("old-adapter"));
    expect(old.acquireComponentPresentation("old-adapter")).toBeUndefined();
    old.dispose();
  });

  it("serves native props independently of DOM and Hook failures and rejects a changed detail generation", async () => {
    const bus = createBus(),
      connection = fakeConnection("detail");
    const hooks = vi.spyOn(bus, "getComponentState");
    const readComponentProps = vi.fn(() => ({
      capability: "component-association",
      status: "ok",
      value: { title: "Original" },
    }));
    const association = {
      readComponentProps,
      resolveComponentFromElement: vi.fn(),
      withComponentDomRoots: vi.fn(),
    };
    const lifecycle = createClientOverlayLifecycle({
      bus,
      identity: { acquireProviderPorts: () => ({ association, release: vi.fn() }) },
    });
    lifecycle.bindConnection(connection);
    const detail = connection.handlers.get("get_component_exploration")!;
    await expect(detail({ kind: "detail", componentId: COMPONENT_ID })).resolves.toMatchObject({
      kind: "detail",
      componentId: COMPONENT_ID,
      props: { status: "found", value: { title: "Original" } },
      dom: { status: "unavailable" },
    });
    expect(hooks).not.toHaveBeenCalled();
    readComponentProps.mockImplementationOnce(() => {
      bus.replaceComponentIndex({ generation: 2, capturedAt: 2, records: [RECORD] });
      return { capability: "component-association", status: "ok", value: { title: "Late" } };
    });
    await expect(detail({ kind: "detail", componentId: COMPONENT_ID })).rejects.toThrow(
      "Component index changed",
    );
    lifecycle.dispose();
  });
  it("queries only after the current capture completes and rejects a replaced connection while waiting", async () => {
    const connection = fakeConnection("s");
    let finish!: (ready: boolean) => void;
    const association = {
      resolveComponentFromElement: vi.fn(() => ({ status: "ok", value: RECORD })),
      withComponentDomRoots: vi.fn(),
    };
    const lifecycle = createClientOverlayLifecycle({
      bus: createBus(),
      document: { elementFromPoint: () => ({}) } as unknown as Document,
      identity: {
        acquireProviderPorts: () => ({ association, release: vi.fn() }),
        waitForCurrentCapture: () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      },
    });
    lifecycle.bindConnection(connection);
    const point = connection.handlers.get("get_component_at_point")!;
    const pending = point({ x: 4, y: 8 });
    expect(association.resolveComponentFromElement).not.toHaveBeenCalled();
    finish(true);
    await expect(pending).resolves.toMatchObject({ componentId: COMPONENT_ID });
    const old = point({ x: 4, y: 8 });
    connection.emitLifecycle({ state: "closed" });
    finish(true);
    await expect(old).rejects.toThrow("inactive connection");
    expect(association.resolveComponentFromElement).toHaveBeenCalledTimes(1);
    lifecycle.dispose();
  });

  it("serves point reads through Runtime WS without creating an interaction surface", async () => {
    const bus = createBus(),
      overlayFactory = vi.fn();
    const element = {} as Element;
    const association = {
      resolveComponentFromElement: vi.fn(() => ({
        capability: "component-association",
        status: "ok",
        value: RECORD,
      })),
      withComponentDomRoots: vi.fn(),
    };
    const lifecycle = createClientOverlayLifecycle({
      bus,
      document: { defaultView: null, elementFromPoint: () => element } as unknown as Document,
      identity: { acquireProviderPorts: () => ({ association, release: vi.fn() }) },
      overlayFactory,
    });
    const wire = createRuntimeWsWireHarness(bus, "session-point");
    lifecycle.activate();
    lifecycle.bindConnection(wire.connection);
    await wire.register();
    expect(bus.getRuntimeInfo().capabilities).toContain("component-at-point");
    wire.receive({
      type: "request",
      id: "point",
      method: "get_component_at_point",
      sessionId: "session-point",
      params: { x: 4, y: 8 },
    });
    await wire.waitForSent(2);
    expect(wire.read<RpcResponse>(1)).toMatchObject({
      id: "point",
      result: { x: 4, y: 8, componentId: COMPONENT_ID },
    });
    expect(overlayFactory).not.toHaveBeenCalled();
    expect(association.resolveComponentFromElement).toHaveBeenCalledWith(element);
    lifecycle.dispose();
    wire.connection.dispose();
    expect(bus.getRuntimeInfo().capabilities).not.toContain("component-at-point");
  });
  it("withdraws an in-flight point response when its original connection closes", async () => {
    const connection = fakeConnection("s");
    const lifecycle = createClientOverlayLifecycle({
      bus: createBus(),
      document: { elementFromPoint: () => ({}) } as unknown as Document,
      identity: {
        acquireProviderPorts: () => ({
          association: {
            resolveComponentFromElement: () => ({ status: "ok", value: RECORD }),
            withComponentDomRoots: vi.fn(),
          },
          release: vi.fn(),
        }),
      },
    });
    lifecycle.bindConnection(connection);
    const query = connection.handlers.get("get_component_at_point");
    if (!query) throw new Error("Point handler missing");
    const pending = query({ x: 4, y: 8 });
    connection.emitLifecycle({ state: "closed" });
    await expect(pending).rejects.toThrow("inactive connection");
    lifecycle.dispose();
  });

  it("rejects stale producer association instead of claiming an empty point", async () => {
    const connection = fakeConnection("s");
    const lifecycle = createClientOverlayLifecycle({
      bus: createBus(),
      document: { elementFromPoint: () => ({}) } as unknown as Document,
      identity: {
        acquireProviderPorts: () => ({
          association: {
            resolveComponentFromElement: () => ({
              status: "stale",
              reason: "association-invalidated",
            }),
            withComponentDomRoots: vi.fn(),
          },
          release: vi.fn(),
        }),
      },
    });
    lifecycle.bindConnection(connection);
    await expect(
      connection.handlers.get("get_component_at_point")?.({ x: 1, y: 2 }),
    ).rejects.toThrow("association is unavailable");
    lifecycle.dispose();
  });
  it("adapts point lookup and copies bounded viewport roots", async () => {
    const element = { nodeType: 1 } as unknown as Element;
    const root = {
      getBoundingClientRect: vi.fn(() => ({
        x: 10,
        y: 20,
        width: 120,
        height: 30,
      })),
    } as unknown as Element;
    const association = {
      resolveComponentFromElement: vi.fn(() => ({
        capability: "component-association",
        status: "ok",
        value: { ...RECORD, childrenIds: [], flags: {} },
      })),
      withComponentDomRoots: vi.fn((_id: string, visit: (root: Element) => void) => {
        visit(root);
        return {
          capability: "component-association",
          status: "ok",
          value: { visited: 1, truncated: false },
        };
      }),
    };
    const lease = { association, release: vi.fn() };
    const document = {
      defaultView: null,
      elementFromPoint: vi.fn(() => element),
    } as unknown as Document;
    let query:
      | {
          componentAtPoint(point: { x: number; y: number }): Promise<string | undefined>;
          componentHighlight(componentId: string): Promise<unknown>;
        }
      | undefined;
    const overlay = fakeOverlay();
    const isToolUiTarget = vi.fn(() => false);
    const bus = createBus();
    const inventory = vi.spyOn(bus, "getPageSnapshot");
    const children = vi.spyOn(bus, "diveIntoComponent");
    const connection = fakeConnection("session-1");
    const lifecycle = createClientOverlayLifecycle({
      bus,
      document,
      isToolUiTarget,
      identity: { acquireProviderPorts: vi.fn(() => lease) },
      overlayFactory(options) {
        query = options.query;
        expect(options.hoverDelayMs ?? 0).toBe(0);
        // Runtime selected paint must remain below the injected Page host (2147483001).
        expect(options.zIndex).toBeLessThan(2147483001);
        expect(options.isToolUiTarget).toBeTypeOf("function");
        return overlay;
      },
    });
    lifecycle.activate();
    expect(bus.getRuntimeInfo().capabilities).toContain("overlay-inspect");
    lifecycle.bindConnection(connection);
    await expect(
      connection.handlers.get("overlay.set_inspect_mode")?.({ enabled: true }),
    ).resolves.toEqual({ enabled: true });

    expect(inventory).not.toHaveBeenCalled();
    expect(children).not.toHaveBeenCalled();
    expect(association.withComponentDomRoots).not.toHaveBeenCalled();
    await connection.handlers.get("overlay.set_review_mode")?.({ enabled: true });
    expect(inventory).not.toHaveBeenCalled();
    expect(children).not.toHaveBeenCalled();
    await expect(query?.componentAtPoint({ x: 4, y: 8 })).resolves.toBe(COMPONENT_ID);
    const highlight = await query?.componentHighlight(COMPONENT_ID);
    expect(highlight).toEqual({
      componentId: COMPONENT_ID,
      boxes: [{ x: 10, y: 20, width: 120, height: 30 }],
      label: "Checkout",
    });
    expect((highlight as { boxes: Array<unknown> }).boxes[0]).not.toBe(root);
    expect(document.elementFromPoint).toHaveBeenCalledWith(4, 8);
    expect(lease.association.withComponentDomRoots).toHaveBeenCalledWith(
      COMPONENT_ID,
      expect.any(Function),
    );

    lifecycle.dispose();
    expect(bus.getRuntimeInfo().capabilities).not.toContain("overlay-inspect");
  });

  it("fails closed for stale association and missing component targets", async () => {
    const association = {
      resolveComponentFromElement: vi.fn(() => ({
        capability: "component-association",
        status: "stale",
        reason: "association-invalidated",
      })),
      withComponentDomRoots: vi.fn(() => ({
        capability: "component-association",
        status: "stale",
        reason: "association-invalidated",
      })),
    };
    const lease = { association, release: vi.fn() };
    let query:
      | {
          componentAtPoint(point: { x: number; y: number }): Promise<string | undefined>;
          componentHighlight(componentId: string): Promise<unknown>;
        }
      | undefined;
    const connection = fakeConnection("session-1");
    const lifecycle = createClientOverlayLifecycle({
      bus: createBus(),
      document: {
        defaultView: null,
        elementFromPoint: () => ({ nodeType: 1 }),
      } as unknown as Document,
      identity: { acquireProviderPorts: vi.fn(() => lease) },
      overlayFactory(options) {
        query = options.query;
        return fakeOverlay();
      },
    });
    lifecycle.bindConnection(connection);
    const setInspectMode = connection.handlers.get("overlay.set_inspect_mode");
    const highlight = connection.handlers.get("overlay.highlight_component");
    await expect(setInspectMode?.({ enabled: true })).resolves.toEqual({ enabled: true });
    await expect(query?.componentAtPoint({ x: 1, y: 1 })).resolves.toBeUndefined();
    await expect(query?.componentHighlight(COMPONENT_ID)).resolves.toBeUndefined();
    await expect(highlight?.({ componentId: "missing_component" })).rejects.toThrow(
      "Component not found",
    );
    lifecycle.dispose();
  });

  it("preserves only validated missing-component failures across Runtime WS", async () => {
    const bus = createBus();
    const wire = createRuntimeWsWireHarness(bus, "session-1");
    const lifecycle = createClientOverlayLifecycle({
      bus,
      identity: {
        acquireProviderPorts: vi.fn(() => ({
          association: {
            resolveComponentFromElement: vi.fn(),
            withComponentDomRoots: vi.fn(),
          },
          release: vi.fn(),
        })),
      },
      document: { defaultView: null, elementFromPoint: () => null } as unknown as Document,
      overlayFactory: fakeOverlay,
    });
    lifecycle.activate();
    lifecycle.bindConnection(wire.connection);
    await wire.register();

    wire.receive({
      id: "missing",
      type: "request",
      method: "overlay.highlight_component",
      params: { componentId: "missing" },
      sessionId: "session-1",
    });
    wire.receive({
      id: "invalid",
      type: "request",
      method: "overlay.highlight_component",
      params: {},
      sessionId: "session-1",
    });
    await wire.waitForSent(3);

    expect(wire.read<RpcResponse>(1)).toEqual(
      rpcFailure("missing", "INTERNAL_ERROR", "Component not found: missing"),
    );
    expect(wire.read<RpcResponse>(2)).toEqual(
      rpcFailure("invalid", "INTERNAL_ERROR", "Runtime handler failed"),
    );

    lifecycle.dispose();
    wire.connection.dispose();
  });

  it("emits only ready component selections and resets old handlers on reconnect", async () => {
    const selections: Array<(selection: unknown) => void> = [];
    const first = fakeConnection("session-1");
    const second = fakeConnection("session-2");
    const overlays = [fakeOverlay(), fakeOverlay()];
    const lifecycle = createClientOverlayLifecycle({
      bus: createBus(),
      identity: {
        acquireProviderPorts: vi.fn(() => ({
          association: {
            resolveComponentFromElement: vi.fn(),
            withComponentDomRoots: vi.fn(),
          },
          release: vi.fn(),
        })),
      },
      document: { defaultView: null, elementFromPoint: () => null } as unknown as Document,
      overlayFactory(options) {
        selections.push(options.onSelection as (selection: unknown) => void);
        return overlays[selections.length - 1] ?? overlays[0];
      },
    });
    lifecycle.bindConnection(first);
    const enable = first.handlers.get("overlay.set_inspect_mode");
    await expect(enable?.({ enabled: true })).resolves.toEqual({ enabled: true });
    expect(selections).toHaveLength(1);
    selections[0]?.({ kind: "component", componentId: COMPONENT_ID });
    expect(first.sendEvent).toHaveBeenCalledTimes(1);
    first.sessionId = undefined;
    selections[0]?.({ kind: "component", componentId: COMPONENT_ID });
    selections[0]?.({ kind: "region", rect: {}, coordinateSpace: "viewport", mode: "review" });
    expect(first.sendEvent).toHaveBeenCalledTimes(1);

    lifecycle.unbindConnection();
    expect(first.handlers.size).toBe(0);
    lifecycle.bindConnection(second);
    expect(second.registerHandler).toHaveBeenCalledTimes(6);
    lifecycle.dispose();
    expect(overlays[0]?.dispose).toHaveBeenCalledTimes(1);
  });

  it("rejects an association wait that settles after connection replacement", async () => {
    let resolveIdentity: ((outcome: { status: "committed" }) => void) | undefined;
    const identityReady = new Promise<{ status: "committed" }>((resolve) => {
      resolveIdentity = resolve;
    });
    const first = fakeConnection("session-1");
    const second = fakeConnection("session-2");
    const overlay = fakeOverlay();
    const lifecycle = createClientOverlayLifecycle({
      bus: createBus(),
      identity: {
        identityReady,
        acquireProviderPorts: vi.fn(() => ({
          association: {
            resolveComponentFromElement: vi.fn(),
            withComponentDomRoots: vi.fn(),
          },
          release: vi.fn(),
        })),
      },
      document: { defaultView: null, elementFromPoint: () => null } as unknown as Document,
      overlayFactory: () => overlay,
    });
    lifecycle.bindConnection(first);
    const staleEnable = first.handlers.get("overlay.set_inspect_mode")?.({ enabled: true });

    lifecycle.unbindConnection();
    lifecycle.bindConnection(second);
    resolveIdentity?.({ status: "committed" });
    lifecycle.activate();

    await expect(staleEnable).rejects.toThrow("inactive connection");
    expect(overlay.enableInspectMode).not.toHaveBeenCalled();
    await expect(
      second.handlers.get("overlay.set_inspect_mode")?.({ enabled: true }),
    ).resolves.toEqual({ enabled: true });
    expect(overlay.enableInspectMode).toHaveBeenCalledTimes(1);

    lifecycle.dispose();
  });

  it("invalidates one connection epoch and clears inspect state on unexpected close", async () => {
    const selections: Array<(selection: unknown) => void> = [];
    const connection = fakeConnection("session-1");
    const overlay = fakeOverlay();
    const lifecycle = createClientOverlayLifecycle({
      bus: createBus(),
      identity: {
        acquireProviderPorts: vi.fn(() => ({
          association: {
            resolveComponentFromElement: vi.fn(),
            withComponentDomRoots: vi.fn(),
          },
          release: vi.fn(),
        })),
      },
      document: { defaultView: null, elementFromPoint: () => null } as unknown as Document,
      overlayFactory(options) {
        selections.push(options.onSelection as (selection: unknown) => void);
        return overlay;
      },
    });
    lifecycle.bindConnection(connection);
    const enable = connection.handlers.get("overlay.set_inspect_mode");
    await expect(enable?.({ enabled: true })).resolves.toEqual({ enabled: true });

    connection.emitLifecycle({ state: "closed" });

    expect(overlay.reset).toHaveBeenCalledTimes(1);
    expect(overlay.clear).toHaveBeenCalledTimes(0);
    await expect(enable?.({ enabled: false })).rejects.toThrow("inactive connection");
    selections[0]?.({ kind: "component", componentId: COMPONENT_ID });
    expect(connection.sendEvent).not.toHaveBeenCalled();

    lifecycle.unbindConnection();
    expect(overlay.reset).toHaveBeenCalledTimes(1);
    expect(overlay.clear).toHaveBeenCalledTimes(0);
    lifecycle.dispose();
  });

  it("scopes interaction leases to the session and preserves the terminal reset", async () => {
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const interactions = createClientInteractionControlLifecycle(sessions);
    const connection = fakeConnection("session-1");
    const overlay = fakeOverlay();
    const bus = createBus();
    const lifecycle = createClientOverlayLifecycle({
      bus,
      interactionControl: interactions,
      identity: {
        acquireProviderPorts: vi.fn(() => ({
          association: {
            resolveComponentFromElement: vi.fn(),
            withComponentDomRoots: vi.fn(),
          },
          release: vi.fn(),
        })),
      },
      document: { defaultView: null, elementFromPoint: () => null } as unknown as Document,
      overlayFactory: () => overlay,
    });
    lifecycle.activate();
    lifecycle.bindConnection(connection);
    expect(bus.getRuntimeInfo().capabilities).toEqual(
      expect.arrayContaining(["overlay-inspect", "interaction-control"]),
    );

    const acquired = connection.handlers.get("overlay.set_interaction_control")?.({
      action: "acquire",
      clientMutationId: "page-host-1",
    }) as { status: "acquired"; leaseId: string };
    expect(acquired.status).toBe("acquired");
    await expect(
      connection.handlers.get("overlay.set_inspect_mode")?.({
        enabled: true,
        interactionLeaseId: acquired.leaseId,
      }),
    ).resolves.toEqual({ enabled: true, interactionLeaseId: acquired.leaseId });
    expect(
      connection.handlers.get("overlay.set_interaction_control")?.({
        action: "release",
        leaseId: acquired.leaseId,
      }),
    ).toEqual({ status: "released", leaseId: acquired.leaseId });
    expect(overlay.reset).toHaveBeenCalledTimes(1);

    await expect(
      connection.handlers.get("overlay.set_inspect_mode")?.({ enabled: true }),
    ).resolves.toEqual({ enabled: true });
    lifecycle.unbindConnection();
    expect(overlay.reset).toHaveBeenCalledTimes(2);
    expect(interactions.isCurrentLease(acquired.leaseId)).toBe(false);

    lifecycle.dispose();
    interactions.dispose();
    sessions.dispose();
    expect(bus.getRuntimeInfo().capabilities).not.toContain("interaction-control");
  });
});

it("advertises the observation only with its provider and routes the independent method", async () => {
  for (const available of [false, true]) {
    const bus = createBus(),
      connection = fakeConnection("observation");
    const document = { defaultView: null } as Document;
    const association = {
      resolveComponentFromElement: vi.fn(),
      withComponentDomRoots: vi.fn(),
      ...(available
        ? {
            observeComponentDomCandidates(ids: readonly string[]) {
              const at = performance.now();
              return {
                capability: "component-association",
                status: "ok",
                value: {
                  association: { startedAt: at, endedAt: at },
                  geometry: { startedAt: at, endedAt: at },
                  rootGroups: 0,
                  outcomes: ids.map((componentId) => ({
                    componentId,
                    rootsTruncated: false,
                    association: {
                      capability: "component-association",
                      status: "unavailable",
                      reason: "dom-root-not-found",
                    },
                  })),
                },
              };
            },
          }
        : {}),
    };
    const lifecycle = createClientOverlayLifecycle({
      bus,
      document,
      identity: { acquireProviderPorts: () => ({ association, release: vi.fn() }) },
    });
    lifecycle.activate();
    lifecycle.bindConnection(connection);
    expect(bus.getRuntimeInfo().capabilities.includes("component-inventory-observation-v1")).toBe(
      available,
    );
    const read = connection.handlers.get("get_component_inventory_observation");
    if (!read) throw new Error("Missing observation method");
    if (available)
      await expect(read({ observationId: "original" })).resolves.toMatchObject({
        semantics: "association-before-geometry/v1",
        observationId: "original",
        geometry: { outcomes: [{ status: "unmeasurable", reason: "no-eligible-root" }] },
      });
    else await expect(read({ observationId: "original" })).rejects.toThrow("provider unavailable");
    expect(association.withComponentDomRoots).not.toHaveBeenCalled();
    lifecycle.dispose();
    expect(bus.getRuntimeInfo().capabilities).not.toContain("component-inventory-observation-v1");
  }
});

it("withdraws an observation waiting on capture when its original connection closes", async () => {
  const connection = fakeConnection("observation-wait");
  let finish: ((ready: boolean) => void) | undefined;
  const observeComponentDomCandidates = vi.fn();
  const lifecycle = createClientOverlayLifecycle({
    bus: createBus(),
    document: { defaultView: null } as Document,
    identity: {
      acquireProviderPorts: () => ({
        association: {
          resolveComponentFromElement: vi.fn(),
          withComponentDomRoots: vi.fn(),
          observeComponentDomCandidates,
        },
        release: vi.fn(),
      }),
      waitForCurrentCapture: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    },
  });
  lifecycle.bindConnection(connection);
  const read = connection.handlers.get("get_component_inventory_observation");
  if (!read) throw new Error("Missing observation method");
  const pending = read({ observationId: "original-wait" });
  connection.emitLifecycle({ state: "closed" });
  if (!finish) throw new Error("Expected capture readiness wait");
  finish(true);
  await expect(pending).rejects.toThrow("inactive connection");
  expect(observeComponentDomCandidates).not.toHaveBeenCalled();
  lifecycle.dispose();
});

function createBus(): ComponentDebugBus {
  const bus = new ComponentDebugBus({ appName: "checkout" });
  bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [RECORD] });
  return bus;
}

function fakeConnection(sessionId: string) {
  const handlers = new Map<string, (params: unknown) => unknown>();
  const lifecycleListeners = new Set<(observation: { state: string }) => void>();
  return {
    ready: Promise.resolve({ id: sessionId }),
    sessionId: sessionId as string | undefined,
    handlers,
    subscribeLifecycle: vi.fn((listener: (observation: { state: string }) => void) => {
      lifecycleListeners.add(listener);
      return vi.fn(() => lifecycleListeners.delete(listener));
    }),
    emitLifecycle(observation: { state: string }) {
      if (observation.state !== "ready") this.sessionId = undefined;
      for (const listener of [...lifecycleListeners]) listener(observation);
    },
    registerHandler: vi.fn((method: string, handler: (params: unknown) => unknown) => {
      handlers.set(method, handler);
      return vi.fn(() => {
        if (handlers.get(method) === handler) handlers.delete(method);
      });
    }),
    sendEvent: vi.fn(),
    dispose: vi.fn(),
  };
}

function fakeOverlay() {
  const state = {
    lifecycle: "active",
    mode: { kind: "idle", pointerPolicy: "pass-through" },
  };
  return {
    getState: vi.fn(() => state),
    subscribeState: vi.fn(() => () => {}),
    enableInspectMode: vi.fn(() => {
      state.mode = { kind: "inspect", pointerPolicy: "block" };
    }),
    disableInspectMode: vi.fn(() => {
      state.mode = { kind: "idle", pointerPolicy: "pass-through" };
    }),
    disableReviewMode: vi.fn(() => {
      state.mode = { kind: "idle", pointerPolicy: "pass-through" };
    }),
    enableReviewMode: vi.fn(() => {
      state.mode = { kind: "review", pointerPolicy: "block" };
    }),
    startRegionSelect: vi.fn(),
    reset: vi.fn(() => {
      state.mode = { kind: "idle", pointerPolicy: "pass-through" };
    }),
    highlightComponent: vi.fn(async () => undefined),
    clear: vi.fn(),
    dispose: vi.fn(),
  };
}

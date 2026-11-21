import {
  type JsonValue,
  RPC_ERROR_CODES,
  RPC_METHODS,
  type RpcRequest,
  rpcFailure,
  rpcSuccess,
} from "@dancingai/inspection-contracts/protocol";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import type { ComponentIndexRecord } from "@dancingai/inspection-contracts/values";
import { describe, expect, it, vi } from "vitest";
import { ComponentQueryAdapter } from "../../src/transport/request/component-query-adapter.js";
import { createRuntimeHandlers, dispatchRuntimeRequest } from "../../src/transport/request/runtime-handlers.js";

const SESSION_ID = "session_1";
const SITE_PAGE = "dus_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const SITE_ITEM = "dus_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const SITE_SIDEBAR = "dus_cccccccccccccccccccccccccccccccc";

function component(
  input: Partial<ComponentIndexRecord> &
    Pick<ComponentIndexRecord, "id" | "useSiteId" | "displayName">,
): ComponentIndexRecord {
  const { id, useSiteId, displayName, ...rest } = input;
  return {
    id,
    useSiteId,
    displayName,
    childrenIds: [],
    flags: {},
    lastSeenAt: 1,
    ...rest,
  };
}

function createBus(): ComponentDebugBus {
  const bus = new ComponentDebugBus({ appName: "test-app", route: "/test" });
  bus.replaceComponentIndex({
    generation: 1,
    capturedAt: 123,
    records: [
      component({
        id: "page",
        useSiteId: SITE_PAGE,
        displayName: "Page",
        childrenIds: ["item"],
        meta: { name: "checkout", tags: ["business"] },
        source: { file: "src/Page.tsx", line: 10, column: 2 },
        flags: { hasDebugMeta: true, hasState: true },
        lastSeenAt: 101,
      }),
      component({
        id: "item",
        useSiteId: SITE_ITEM,
        displayName: "Item",
        parentId: "page",
        flags: { hasOperations: true },
        lastSeenAt: 102,
      }),
      component({
        id: "sidebar",
        useSiteId: SITE_SIDEBAR,
        displayName: "Sidebar",
        source: { file: "src/Sidebar.tsx", line: 5 },
        flags: { hasVisualWarning: true },
        lastSeenAt: 103,
      }),
    ],
  });
  return bus;
}

function request(method: string, params?: JsonValue, id = method): RpcRequest {
  return {
    id,
    type: "request",
    method,
    sessionId: SESSION_ID,
    ...(params === undefined ? {} : { params }),
  };
}

function spyOnQueries(bus: ComponentDebugBus) {
  return [
    vi.spyOn(bus, "getPageSnapshot"),
    vi.spyOn(bus, "diveIntoComponent"),
    vi.spyOn(bus, "searchComponents"),
    vi.spyOn(bus, "getComponentSummary"),
    vi.spyOn(bus, "getComponentSource"),
  ] as const;
}

const VALID_QUERIES = [
  request(RPC_METHODS.getPageSnapshot, { limit: 1 }),
  request(RPC_METHODS.diveIntoComponent, { componentId: "page", limit: 1 }),
  request(RPC_METHODS.searchComponents, { text: "item", limit: 1 }),
  request(RPC_METHODS.getComponentSummary, { componentId: "page" }),
  request(RPC_METHODS.getComponentSource, { componentId: "page" }),
];

describe("component query adapter", () => {
  it("validates every reserved method before reading readiness or Core", () => {
    const bus = createBus();
    const querySpies = spyOnQueries(bus);
    const read = vi.fn(() => "starting" as const);
    const adapter = new ComponentQueryAdapter(bus, { read });
    const invalid = [
      request(RPC_METHODS.getPageSnapshot, { depth: 0 }),
      request(RPC_METHODS.diveIntoComponent, { componentId: "page", extra: true }),
      request(RPC_METHODS.searchComponents, { text: "   " }),
      request(RPC_METHODS.getComponentSummary, {}),
      request(RPC_METHODS.getComponentSource, { componentId: SITE_PAGE }),
    ];

    for (const item of invalid) {
      expect(adapter.dispatch(item)).toMatchObject({
        id: item.id,
        ok: false,
        error: { code: RPC_ERROR_CODES.invalidParams },
      });
    }
    expect(read).not.toHaveBeenCalled();
    for (const spy of querySpies) expect(spy).not.toHaveBeenCalled();
  });

  it.each(["starting", "unsupported", "failed"] as const)(
    "maps the %s state exactly and never calls Core",
    (state) => {
      const bus = createBus();
      const querySpies = spyOnQueries(bus);
      const read = vi.fn(() => state);
      const adapter = new ComponentQueryAdapter(bus, { read });

      for (const item of VALID_QUERIES) {
        const response = adapter.dispatch(item);
        expect(response).toEqual(
          state === "starting"
            ? rpcFailure(item.id, "COMPONENT_INDEX_NOT_READY", "Component index is starting", {
                capability: "component-index",
                status: "starting",
              })
            : rpcFailure(item.id, "COMPONENT_INDEX_UNAVAILABLE", "Component index is unavailable", {
                capability: "component-index",
                status: state,
              }),
        );
      }
      expect(read).toHaveBeenCalledTimes(VALID_QUERIES.length);
      for (const spy of querySpies) expect(spy).not.toHaveBeenCalled();
    },
  );

  it("projects ready Core outcomes into exact Protocol DTOs", () => {
    const bus = createBus();
    const querySpies = spyOnQueries(bus);
    const adapter = new ComponentQueryAdapter(bus, { read: () => "ready" });

    expect(adapter.dispatch(request(RPC_METHODS.getPageSnapshot, { limit: 1 }, "page"))).toEqual(
      rpcSuccess("page", {
        components: [
          {
            id: "page",
            useSiteId: SITE_PAGE,
            displayName: "Page",
            childCount: 1,
            meta: { name: "checkout", tags: ["business"] },
            source: { file: "src/Page.tsx", line: 10, column: 2 },
            flags: { hasDebugMeta: true, hasState: true },
            lastSeenAt: 101,
          },
        ],
        capturedAt: 123,
        truncated: true,
      }),
    );
    expect(
      adapter.dispatch(
        request(RPC_METHODS.diveIntoComponent, { componentId: " page ", limit: 1 }, "dive"),
      ),
    ).toEqual(
      rpcSuccess("dive", {
        componentId: "page",
        children: [
          {
            id: "item",
            useSiteId: SITE_ITEM,
            displayName: "Item",
            parentId: "page",
            childCount: 0,
            flags: { hasOperations: true },
            lastSeenAt: 102,
          },
        ],
        truncated: false,
      }),
    );
    expect(
      adapter.dispatch(
        request(RPC_METHODS.searchComponents, { text: " item ", limit: 1 }, "search"),
      ),
    ).toEqual(
      rpcSuccess("search", {
        components: [
          {
            id: "item",
            useSiteId: SITE_ITEM,
            displayName: "Item",
            parentId: "page",
            childCount: 0,
            flags: { hasOperations: true },
            lastSeenAt: 102,
          },
        ],
        truncated: false,
      }),
    );
    expect(
      adapter.dispatch(
        request(RPC_METHODS.getComponentSummary, { componentId: "sidebar" }, "summary"),
      ),
    ).toEqual(
      rpcSuccess("summary", {
        component: {
          id: "sidebar",
          useSiteId: SITE_SIDEBAR,
          displayName: "Sidebar",
          childCount: 0,
          source: { file: "src/Sidebar.tsx", line: 5 },
          flags: { hasVisualWarning: true },
          lastSeenAt: 103,
        },
      }),
    );
    expect(
      adapter.dispatch(request(RPC_METHODS.getComponentSource, { componentId: "page" }, "source")),
    ).toEqual(
      rpcSuccess("source", {
        componentId: "page",
        source: { file: "src/Page.tsx", line: 10, column: 2 },
      }),
    );
    expect(
      adapter.dispatch(
        request(RPC_METHODS.getComponentSource, { componentId: "item" }, "no_source"),
      ),
    ).toEqual(rpcSuccess("no_source", { componentId: "item", source: null }));
    expect(querySpies[0]).toHaveBeenCalledTimes(1);
    expect(querySpies[1]).toHaveBeenCalledTimes(1);
    expect(querySpies[2]).toHaveBeenCalledTimes(1);
    expect(querySpies[3]).toHaveBeenCalledTimes(1);
    expect(querySpies[4]).toHaveBeenCalledTimes(2);
  });

  it("distinguishes exact limits, empty results, and correlated not-found errors", () => {
    const adapter = new ComponentQueryAdapter(createBus());

    expect(
      adapter.dispatch(request(RPC_METHODS.searchComponents, { limit: 3 }, "exact")),
    ).toMatchObject({ ok: true, result: { components: { length: 3 }, truncated: false } });
    expect(
      adapter.dispatch(
        request(RPC_METHODS.searchComponents, { text: "missing", limit: 1 }, "empty"),
      ),
    ).toEqual(rpcSuccess("empty", { components: [], truncated: false }));

    for (const method of [
      RPC_METHODS.diveIntoComponent,
      RPC_METHODS.getComponentSummary,
      RPC_METHODS.getComponentSource,
    ] as const) {
      const id = `missing_${method}`;
      expect(adapter.dispatch(request(method, { componentId: "missing" }, id))).toEqual(
        rpcFailure(id, "COMPONENT_NOT_FOUND", "Component not found", {
          method,
          componentId: "missing",
        }),
      );
    }
  });

  it("returns a fixed internal error for broken readiness and malformed Core outcomes", () => {
    const bus = createBus();
    const page = vi.spyOn(bus, "getPageSnapshot");
    const throwing = new ComponentQueryAdapter(bus, {
      read() {
        throw new Error("private readiness detail");
      },
    });
    expect(throwing.dispatch(request(RPC_METHODS.getPageSnapshot, {}, "throwing_port"))).toEqual(
      rpcFailure("throwing_port", "INTERNAL_ERROR", "Runtime component query failed"),
    );
    expect(page).not.toHaveBeenCalled();

    const invalid = new ComponentQueryAdapter(bus, {
      read: () => "private-state" as never,
    });
    expect(invalid.dispatch(request(RPC_METHODS.getPageSnapshot, {}, "invalid_port"))).toEqual(
      rpcFailure("invalid_port", "INTERNAL_ERROR", "Runtime component query failed"),
    );
    expect(page).not.toHaveBeenCalled();

    for (const value of [undefined, null]) {
      const invalidPort = new ComponentQueryAdapter(bus, {
        read: () => value as never,
      });
      expect(
        invalidPort.dispatch(request(RPC_METHODS.getPageSnapshot, {}, `invalid_${String(value)}`)),
      ).toEqual(
        rpcFailure(`invalid_${String(value)}`, "INTERNAL_ERROR", "Runtime component query failed"),
      );
      expect(page).not.toHaveBeenCalled();
    }

    page.mockReturnValue({ components: [{ privateValue: "secret" }], capturedAt: 1 } as never);
    const malformed = new ComponentQueryAdapter(bus);
    expect(malformed.dispatch(request(RPC_METHODS.getPageSnapshot, {}, "malformed"))).toEqual(
      rpcFailure("malformed", "INTERNAL_ERROR", "Runtime component query failed"),
    );
    page.mockImplementation(() => {
      throw new Error("private Core detail");
    });
    expect(malformed.dispatch(request(RPC_METHODS.getPageSnapshot, {}, "core_throw"))).toEqual(
      rpcFailure("core_throw", "INTERNAL_ERROR", "Runtime component query failed"),
    );
  });

  it("reserves component routes, bypasses readiness elsewhere, and releases idempotently", async () => {
    const bus = createBus();
    const read = vi.fn(() => "starting" as const);
    const handlers = createRuntimeHandlers(bus, { read });
    const reserved = vi.fn(() => ({ privateValue: true }));
    handlers.custom.set(RPC_METHODS.getPageSnapshot, reserved);
    handlers.custom.set("custom.echo", (params) => params);
    const context = { signal: new AbortController().signal };

    await expect(
      dispatchRuntimeRequest(
        handlers,
        request(RPC_METHODS.getPageSnapshot, {}, "reserved"),
        context,
      ),
    ).resolves.toEqual(
      rpcFailure("reserved", "COMPONENT_INDEX_NOT_READY", "Component index is starting", {
        capability: "component-index",
        status: "starting",
      }),
    );
    await expect(
      dispatchRuntimeRequest(
        handlers,
        request(RPC_METHODS.getRuntimeInfo, undefined, "info"),
        context,
      ),
    ).resolves.toMatchObject({ ok: true, result: { appName: "test-app" } });
    await expect(
      dispatchRuntimeRequest(handlers, request("custom.echo", { value: 1 }, "custom"), context),
    ).resolves.toEqual(rpcSuccess("custom", { value: 1 }));
    expect(reserved).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(1);

    const page = vi.spyOn(bus, "getPageSnapshot");
    handlers.componentQueries.release();
    handlers.componentQueries.release();
    expect(
      handlers.componentQueries.dispatch(request(RPC_METHODS.getPageSnapshot, {}, "released")),
    ).toEqual(rpcFailure("released", "INTERNAL_ERROR", "Runtime component query failed"));
    expect(read).toHaveBeenCalledTimes(1);
    expect(page).not.toHaveBeenCalled();
  });
});

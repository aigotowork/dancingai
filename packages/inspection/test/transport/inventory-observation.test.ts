import {
  type InventoryGeometryObservationV1,
  RPC_METHODS,
  type RpcRequest,
} from "@dancingai/inspection-contracts/protocol";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import { describe, expect, it, vi } from "vitest";
import { RuntimeRpcHandlerFailure } from "../../src/transport/contracts.js";
import { createRuntimeHandlers, dispatchRuntimeRequest } from "../../src/transport/request/runtime-handlers.js";

const params = { observationId: "original-observation" };
const request: RpcRequest = {
  id: "original-request",
  type: "request",
  method: RPC_METHODS.getComponentInventoryObservation,
  sessionId: "session",
  params,
};
function emptyObservation(): InventoryGeometryObservationV1 {
  return {
    semantics: "association-before-geometry/v1",
    observationId: params.observationId,
    inventory: { kind: "inventory", components: [], boxes: [], truncated: false },
    observation: { startedAt: 1, durationMs: 0, groups: [] },
    geometry: { outcomes: [] },
    coverage: {
      initialComponentCount: 0,
      graphTruncated: false,
      targetLimitReached: false,
      unobservedComponents: 0,
      incompleteGroups: 0,
    },
  };
}

describe("optional inventory observation wire boundary", () => {
  it("does not install a producer or advertise a schema-only capability", async () => {
    const bus = new ComponentDebugBus({ appName: "test" }),
      handlers = createRuntimeHandlers(bus);
    try {
      const result = await dispatchRuntimeRequest(handlers, request, {
        signal: new AbortController().signal,
      });
      expect(result).toMatchObject({
        id: request.id,
        ok: false,
        error: { code: "METHOD_NOT_FOUND" },
      });
      expect(bus.getRuntimeInfo().capabilities).not.toContain("component-inventory-observation-v1");
    } finally {
      handlers.componentQueries.release();
      bus.dispose();
    }
  });

  it("rejects invalid/old params before calling the optional Client handler", async () => {
    const bus = new ComponentDebugBus({ appName: "test" }),
      handlers = createRuntimeHandlers(bus),
      producer = vi.fn(emptyObservation);
    handlers.custom.set(RPC_METHODS.getComponentInventoryObservation, producer);
    try {
      const response = await dispatchRuntimeRequest(
        handlers,
        { ...request, params: { kind: "inventory" } },
        { signal: new AbortController().signal },
      );
      expect(response).toMatchObject({
        id: request.id,
        ok: false,
        error: { code: "INVALID_PARAMS" },
      });
      expect(producer).not.toHaveBeenCalled();
    } finally {
      handlers.componentQueries.release();
      bus.dispose();
    }
  });

  it("preserves request/context and accepts only the correlated new envelope", async () => {
    const bus = new ComponentDebugBus({ appName: "test" }),
      handlers = createRuntimeHandlers(bus);
    const context = { signal: new AbortController().signal },
      observation = emptyObservation();
    const producer = vi.fn(() => observation);
    handlers.custom.set(RPC_METHODS.getComponentInventoryObservation, producer);
    try {
      expect(await dispatchRuntimeRequest(handlers, request, context)).toMatchObject({
        id: request.id,
        ok: true,
        result: observation,
      });
      expect(producer).toHaveBeenCalledWith(params, context);
      for (const invalid of [
        observation.inventory,
        { ...observation, observationId: "other" },
        undefined,
      ]) {
        handlers.custom.set(RPC_METHODS.getComponentInventoryObservation, () => invalid);
        expect(await dispatchRuntimeRequest(handlers, request, context)).toMatchObject({
          id: request.id,
          ok: false,
          error: { code: "INTERNAL_ERROR" },
        });
      }
      handlers.custom.set("custom.old", () => observation.inventory);
      expect(
        await dispatchRuntimeRequest(handlers, { ...request, method: "custom.old" }, context),
      ).toMatchObject({ ok: true, result: observation.inventory });
    } finally {
      handlers.componentQueries.release();
      bus.dispose();
    }
  });

  it("preserves explicit handler availability failure for executor serialization", async () => {
    const bus = new ComponentDebugBus({ appName: "test" }),
      handlers = createRuntimeHandlers(bus);
    const failure = new RuntimeRpcHandlerFailure({
      code: "SERVICE_UNAVAILABLE",
      message: "Inventory observation busy",
    });
    handlers.custom.set(RPC_METHODS.getComponentInventoryObservation, () => {
      throw failure;
    });
    try {
      await expect(
        dispatchRuntimeRequest(handlers, request, { signal: new AbortController().signal }),
      ).rejects.toBe(failure);
    } finally {
      handlers.componentQueries.release();
      bus.dispose();
    }
  });

  it("does not let a handler change the captured observation correlation", async () => {
    const bus = new ComponentDebugBus({ appName: "test" }),
      handlers = createRuntimeHandlers(bus);
    handlers.custom.set(RPC_METHODS.getComponentInventoryObservation, (input) => {
      (input as { observationId: string }).observationId = "replacement";
      return { ...emptyObservation(), observationId: "replacement" };
    });
    try {
      expect(
        await dispatchRuntimeRequest(
          handlers,
          { ...request, params: { ...params } },
          { signal: new AbortController().signal },
        ),
      ).toMatchObject({
        id: request.id,
        ok: false,
        error: { code: "INTERNAL_ERROR" },
      });
    } finally {
      handlers.componentQueries.release();
      bus.dispose();
    }
  });
});

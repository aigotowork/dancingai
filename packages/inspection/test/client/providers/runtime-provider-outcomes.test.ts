import {
  isInvokeComponentOperationResult,
  RPC_METHODS,
  type RpcResponse,
} from "@dancingai/inspection-contracts/protocol";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import { expect, it } from "vitest";
import { createClientRuntimeRpcLifecycle } from "../../../src/client/providers/runtime-rpc-lifecycle.js";
import { createRuntimeWsWireHarness } from "../connection/runtime-ws-wire-harness.js";

it("delivers successful execution with bounded settle failures through the existing wire guard", async () => {
  const componentId = "component_receipt";
  const bus = new ComponentDebugBus({
    appName: "receipts",
    operations: {
      settle: () => {
        throw new Error("settle failed");
      },
    },
  });
  bus.replaceComponentIndex({
    generation: 1,
    capturedAt: 1,
    records: [
      {
        id: componentId,
        useSiteId: `dus_${"a".repeat(32)}`,
        displayName: "Receipt",
        childrenIds: [],
        flags: {},
        lastSeenAt: 1,
      },
    ],
  });
  bus.registerOperationProvider({
    id: "provider",
    getOperations: () => [{ id: "read", componentId, name: "read", source: "ref", safety: "read" }],
    invoke: () => ({ status: "succeeded", value: 42 }),
  });
  for (let index = 0; index < 16; index += 1) {
    bus.registerOperationEvidenceProvider({
      id: index === 0 ? "runtime-core:settle" : `evidence:${index}`,
      collect: () => {
        throw new Error("evidence failed");
      },
    });
  }
  const discovery = await bus.getComponentOperations(componentId);
  if (discovery.status !== "found") throw new Error("Expected discovery");
  const params = {
    componentId,
    operationId: "read",
    discoveryRevision: discovery.revision,
    args: [],
    confirmed: false,
  };
  const wire = createRuntimeWsWireHarness(bus, "session-receipts");
  const rpc = createClientRuntimeRpcLifecycle(bus);
  rpc.activateOperations();
  rpc.bindConnection(wire.connection);
  try {
    await wire.register();
    wire.receive({
      id: "invoke",
      type: "request",
      method: RPC_METHODS.invokeComponentOperation,
      params,
      sessionId: "session-receipts",
    });
    await wire.waitForSent(2);
    const response = wire.read<RpcResponse>(1);
    if (!response.ok) throw new Error(response.error.message);
    expect(isInvokeComponentOperationResult(response.result, params)).toBe(true);
    expect(response.result).toMatchObject({
      status: "succeeded",
      trace: { terminal: { status: "succeeded", value: 42 } },
    });
  } finally {
    rpc.dispose();
    wire.connection.dispose();
    bus.dispose();
  }
});

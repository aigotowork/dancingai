import {
  type ComponentOperation,
  type InvokeComponentOperationParams,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import { expect, it } from "vitest";
import {createOperationWorkspace} from "../../../src/inspection-ui/workspace/operations/index.js";

const session = {
  id: "session_one",
  projectId: "project_one",
  appName: "Disposable",
  connectedAt: 1,
};
const operation: ComponentOperation = {
  id: "op:set",
  componentId: "root",
  name: "setValue",
  source: "ref",
  safety: "mutation",
  parameters: [{ name: "value", type: "number", required: true }],
};
const discovery = (op = operation) => ({
  status: "found",
  componentId: "root",
  revision: "opaque:1",
  operations: [op],
  cacheStatus: "miss",
  providerErrors: [],
  truncated: false,
});
function terminal(params: InvokeComponentOperationParams) {
  const policy = { outcome: "allowed", safety: "mutation", reason: "confirmed", confirmed: true };
  const trace = {
    traceId: "trace:1",
    componentId: params.componentId,
    operationId: params.operationId,
    operationName: "setValue",
    providerId: "fixture",
    discoveryRevision: params.discoveryRevision,
    initiator: "human",
    args: params.args,
    policy,
    terminal: { status: "succeeded", value: 3 },
    before: {
      state: { status: "captured" },
      visual: { status: "missing", references: [] },
      errors: [],
      capturedAt: 1,
    },
    after: {
      state: { status: "captured" },
      visual: { status: "missing", references: [] },
      errors: [],
      capturedAt: 2,
    },
    startedAt: 1,
    completedAt: 2,
    durationMs: 1,
  };
  return {
    status: "succeeded",
    invocationId: "trace:1",
    traceId: "trace:1",
    policy,
    value: 3,
    trace,
  };
}
function deferred() {
  let resolve!: (value: unknown) => void;
  return {
    promise: new Promise<unknown>((r) => {
      resolve = r;
    }),
    resolve: (v: unknown) => resolve(v),
  };
}
function setup() {
  const requests: Array<{ method: string; params?: unknown }> = [];
  let respond = async (request: { method: string; params?: unknown }): Promise<unknown> =>
    request.method === RPC_METHODS.getComponentOperations
      ? discovery()
      : request.method === RPC_METHODS.invokeComponentOperation
        ? terminal(request.params as InvokeComponentOperationParams)
        : { status: "empty", componentId: "root", limit: 20, traces: [], truncated: false };
  const feature = createOperationWorkspace({
    session,
    componentId: "root",
    capabilities: ["component-operations"],
    transport: {
      async request(request) {
        requests.push(request);
        return respond(request);
      },
    },
  });
  return {
    feature,
    requests,
    respond: (fn: typeof respond) => {
      respond = fn;
    },
    invocations: () => requests.filter((x) => x.method === RPC_METHODS.invokeComponentOperation),
  };
}
it("mount and reads never invoke; invalid drafts and cancelled confirmation send nothing; one confirmation gives correlated terminal", async () => {
  const t = setup(),
    c = t.feature.commands;
  expect(t.requests).toEqual([]);
  await c.refreshOperations();
  await c.refreshOperationTraces();
  c.updateOperationParameter(operation.id, "value", "no");
  await c.requestOperation(operation.id);
  expect(t.invocations()).toEqual([]);
  c.updateOperationParameter(operation.id, "value", "3");
  await c.requestOperation(operation.id);
  expect(t.feature.getState().operations.execution.status).toBe("confirming");
  c.cancelOperation();
  await c.confirmOperation();
  expect(t.invocations()).toEqual([]);
  await c.requestOperation(operation.id);
  await c.confirmOperation();
  await c.confirmOperation();
  expect(t.invocations()).toHaveLength(1);
  expect(t.feature.getState().operations.execution).toMatchObject({
    status: "succeeded",
    result: { invocationId: "trace:1", trace: { traceId: "trace:1", args: [3] } },
  });
  t.feature.dispose();
});
it("pending edits/selection/request cannot unlock overlap; cancel waiting is uncertain and late success cannot overwrite it", async () => {
  const t = setup(),
    c = t.feature.commands;
  await c.refreshOperations();
  c.updateOperationParameter(operation.id, "value", "3");
  await c.requestOperation(operation.id);
  const delayed = deferred();
  t.respond(() => delayed.promise);
  const pending = c.confirmOperation();
  c.updateOperationParameter(operation.id, "value", "4");
  c.selectOperation(operation.id);
  await c.requestOperation(operation.id);
  await c.confirmOperation();
  expect(t.invocations()).toHaveLength(1);
  expect(t.feature.getState().operations.forms[operation.id]?.fields[0]?.text).toBe("3");
  c.cancelOperation();
  expect(t.feature.getState().operations.execution).toMatchObject({
    status: "unknown",
    failure: { code: "WAIT_CANCELLED" },
  });
  delayed.resolve(terminal(t.invocations()[0]?.params as InvokeComponentOperationParams));
  await pending;
  expect(t.feature.getState().operations.execution.status).toBe("unknown");
  expect(t.invocations()).toHaveLength(1);
  t.feature.dispose();
});
it("lost or invalid receipts disclose unknown delivery and never replay or rediscover", async () => {
  for (const response of [
    () => Promise.reject(new Error("lost reply")),
    async () => ({
      ...terminal({
        componentId: "other",
        operationId: "wrong",
        discoveryRevision: "wrong",
        args: [4],
        confirmed: true,
        initiator: "human",
      }),
      traceId: "mismatch",
    }),
  ]) {
    const t = setup(),
      c = t.feature.commands;
    await c.refreshOperations();
    c.updateOperationParameter(operation.id, "value", "3");
    await c.requestOperation(operation.id);
    t.respond(response);
    await c.confirmOperation();
    expect(t.feature.getState().operations.execution.status).toBe("unknown");
    expect(t.invocations()).toHaveLength(1);
    expect(t.requests.filter((x) => x.method === RPC_METHODS.getComponentOperations)).toHaveLength(
      1,
    );
    t.feature.dispose();
  }
});
it("target, capability ABA, rediscovery and disposal revoke confirmation and late publication without closing borrowed transport", async () => {
  for (const replace of [
    (f: ReturnType<typeof createOperationWorkspace>) => f.setComponent("other"),
    (f: ReturnType<typeof createOperationWorkspace>) => {
      f.setCapabilities([]);
      f.setCapabilities(["component-operations"]);
    },
    (f: ReturnType<typeof createOperationWorkspace>) => f.dispose(),
  ]) {
    const t = setup(),
      c = t.feature.commands;
    await c.refreshOperations();
    c.updateOperationParameter(operation.id, "value", "3");
    await c.requestOperation(operation.id);
    const delayed = deferred();
    t.respond(() => delayed.promise);
    const pending = c.confirmOperation();
    replace(t.feature);
    delayed.resolve(terminal(t.invocations()[0]?.params as InvokeComponentOperationParams));
    await pending;
    expect(t.feature.getState().operations.execution.status).toBe("idle");
    expect(t.invocations()).toHaveLength(1);
    t.feature.dispose();
  }
  const t = setup(),
    c = t.feature.commands;
  await c.refreshOperations();
  c.updateOperationParameter(operation.id, "value", "3");
  await c.requestOperation(operation.id);
  await c.refreshOperations();
  await c.confirmOperation();
  expect(t.invocations()).toEqual([]);
  t.feature.dispose();
});
it("delayed discovery and trace reads cannot repopulate replaced target", async () => {
  for (const read of ["refreshOperations", "refreshOperationTraces"] as const) {
    const t = setup(),
      late = deferred();
    t.respond(() => late.promise);
    const pending = t.feature.commands[read]();
    t.feature.setComponent("other");
    late.resolve(
      read === "refreshOperations"
        ? discovery()
        : { status: "empty", componentId: "root", limit: 20, traces: [], truncated: false },
    );
    await pending;
    expect(t.feature.getState().operations.discovery.status).toBe("idle");
    expect(t.feature.getState().operations.traces.status).toBe("idle");
    t.feature.dispose();
  }
});
it("canonical serialization limits fail before invocation; dangerous descriptors are displayed but refused without transport invocation", async () => {
  const t = setup(),
    c = t.feature.commands;
  t.respond(async () =>
    discovery({ ...operation, parameters: [{ name: "value", type: "unknown", required: true }] }),
  );
  await c.refreshOperations();
  c.updateOperationParameter(operation.id, "value", "[".repeat(40) + "1" + "]".repeat(40));
  await c.requestOperation(operation.id);
  await c.confirmOperation();
  expect(t.invocations()).toEqual([]);
  expect(t.feature.getState().operations.execution).toMatchObject({
    status: "error",
    failure: { code: "INVALID_ARGUMENTS" },
  });
  t.respond(async () => discovery({ ...operation, safety: "dangerous" }));
  await c.refreshOperations();
  expect(t.feature.getState().operations.discovery.status).toBe("ready");
  c.updateOperationParameter(operation.id, "value", "3");
  await c.requestOperation(operation.id);
  expect(t.feature.getState().operations.execution).toMatchObject({
    status: "error",
    failure: { code: "DANGEROUS_DENIED" },
  });
  expect(t.invocations()).toEqual([]);
  t.feature.dispose();
});
it("changing a confirmation draft revokes its decision and requires another explicit request", async () => {
  const t = setup(),
    c = t.feature.commands;
  await c.refreshOperations();
  c.updateOperationParameter(operation.id, "value", "3");
  await c.requestOperation(operation.id);
  c.updateOperationParameter(operation.id, "value", "4");
  await c.confirmOperation();
  expect(t.invocations()).toEqual([]);
  expect(t.feature.getState().operations.execution.status).toBe("idle");
  t.feature.dispose();
});

it("publication-triggered disposal prevents the automatic trace read after a completed invocation", async () => {
  const t = setup(),
    c = t.feature.commands;
  await c.refreshOperations();
  c.updateOperationParameter(operation.id, "value", "3");
  await c.requestOperation(operation.id);
  t.feature.subscribe(() => {
    if (t.feature.getState().operations.execution.status === "succeeded") t.feature.dispose();
  });
  await c.confirmOperation();
  expect(t.invocations()).toHaveLength(1);
  expect(t.requests.filter((r) => r.method === RPC_METHODS.getRecentOperationTraces)).toHaveLength(
    0,
  );
  expect(t.feature.getState().operations.discovery.status).toBe("disconnected");
});

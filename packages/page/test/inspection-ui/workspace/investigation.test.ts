/** @aiPurpose Exercise composed selection/operation lifetime against controlled canonical responses. */
import { createHash } from "node:crypto";
import { PROTOCOL_VERSION, RPC_METHODS } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransportRequest } from "@dancingai/api/inspection/transport";
import { expect, it } from "vitest";
import { createInspectionInvestigation } from "../../../src/inspection-ui/workspace/investigation/index.js";

const component = (id: string) => ({
  id,
  useSiteId: `dus_${createHash("md5").update(id).digest("hex")}`,
  displayName: id,
  childCount: 0,
  flags: {},
  lastSeenAt: 1,
});
function setup() {
  let active = true;
  let deliver!: (value: unknown) => void;
  const pending = new Promise<unknown>((resolve) => {
    deliver = resolve;
  });
  const calls: DevtoolsTransportRequest[] = [];
  const feature = createInspectionInvestigation({
    session: { id: "session", projectId: "project", appName: "Disposable", connectedAt: 1 },
    runtimeInfo: {
      protocolVersion: PROTOCOL_VERSION,
      appName: "Disposable",
      componentCount: 2,
      capabilities: ["component-index", "component-operations", "hook-state"],
    },
    isCurrent: () => active,
    transport: {
      async request(request) {
        calls.push(request);
        const id = (request.params as { componentId?: string } | undefined)?.componentId ?? "one";
        switch (request.method) {
          case RPC_METHODS.getPageSnapshot:
            return {
              components: [component("one"), component("two")],
              capturedAt: 1,
              truncated: false,
            };
          case RPC_METHODS.getComponentSummary:
            return { component: component(id) };
          case RPC_METHODS.getComponentSource:
            return { componentId: id, source: null };
          case RPC_METHODS.getComponentState:
            return { componentId: id, status: "not-found" };
          case RPC_METHODS.getComponentOperations:
            return {
              status: "found",
              componentId: id,
              revision: "rev:1",
              operations: [
                {
                  id: "op:set",
                  componentId: id,
                  name: "setValue",
                  source: "ref",
                  safety: "local-state",
                  parameters: [],
                },
              ],
              cacheStatus: "miss",
              providerErrors: [],
              truncated: false,
            };
          case RPC_METHODS.invokeComponentOperation:
            return pending;
          default:
            throw new Error(`Unexpected ${request.method}`);
        }
      },
    },
  });
  return {
    feature,
    calls,
    deliver,
    revoke() {
      active = false;
    },
  };
}

it("is inert; pending target replacement retains original unknown and fences a late receipt", async () => {
  const { feature, calls, deliver } = setup();
  expect(calls).toHaveLength(0);
  await feature.components.refreshComponents();
  await feature.components.selectComponent("one");
  await feature.operations.refreshOperations();
  expect(calls.some((call) => call.method === RPC_METHODS.invokeComponentOperation)).toBe(false);
  const pending = feature.operations.requestOperation("op:set");
  expect(feature.getSnapshot().activity[0]).toMatchObject({
    componentId: "one",
    execution: { status: "pending" },
  });
  await feature.components.selectComponent("two");
  expect(feature.getSnapshot().activity[0]).toMatchObject({
    componentId: "one",
    execution: { status: "unknown" },
  });
  deliver({ status: "succeeded" });
  await pending;
  expect(feature.getSnapshot().activity[0]?.execution.status).toBe("unknown");
  expect(feature.getSnapshot().operationView.operations.discovery.status).toBe("idle");
  expect(calls.filter((call) => call.method === RPC_METHODS.invokeComponentOperation)).toHaveLength(
    1,
  );
  feature.dispose();
});

it("withdrawal gates commands and retains the original attempt after disposal", async () => {
  const { feature, calls, revoke, deliver } = setup();
  await feature.components.selectComponent("one");
  await feature.operations.refreshOperations();
  const pending = feature.operations.requestOperation("op:set");
  revoke();
  await expect(feature.operations.confirmOperation()).rejects.toThrow("withdrawn");
  expect(feature.getSnapshot().available).toBe(false);
  expect(feature.getSnapshot().activity[0]?.execution.status).toBe("unknown");
  deliver(null);
  await pending;
  const count = calls.length;
  await expect(feature.components.refreshComponents()).rejects.toThrow("withdrawn");
  expect(calls).toHaveLength(count);
  feature.dispose();
});

it("a missing mount revokes discovery and never substitutes another target", async () => {
  const { feature, calls } = setup();
  await feature.components.refreshComponents();
  await feature.components.selectComponent("one");
  await feature.operations.refreshOperations();
  await feature.components.refreshComponentState();
  expect(feature.getSnapshot().operationView.capabilities[0]?.status).toBe("unavailable");
  await expect(feature.operations.requestOperation("op:set")).rejects.toThrow("stale");
  expect(calls.some((call) => call.method === RPC_METHODS.invokeComponentOperation)).toBe(false);
  feature.dispose();
});

it("a reply after a stale admission self-revokes and cannot publish success", async () => {
  const { feature, revoke, deliver } = setup();
  await feature.components.selectComponent("one");
  await feature.operations.refreshOperations();
  const pending = feature.operations.requestOperation("op:set");
  revoke();
  deliver(null);
  await pending;
  expect(feature.getSnapshot().available).toBe(false);
  expect(feature.getSnapshot().activity[0]?.execution.status).toBe("unknown");
});

it("target transition publishes only coherent current operations and original activity", async () => {
  const { feature, deliver } = setup();
  await feature.components.refreshComponents();
  await feature.components.selectComponent("one");
  await feature.operations.refreshOperations();
  const pending = feature.operations.requestOperation("op:set");
  const snapshots: Array<{ selected: string | null; discovery: string }> = [];
  const stop = feature.subscribe(() =>
    snapshots.push({
      selected: feature.getSnapshot().components.selectedComponentId,
      discovery: feature.getSnapshot().operationView.operations.discovery.status,
    }),
  );
  await feature.components.selectComponent("two");
  expect(
    snapshots.filter((item) => item.selected === "two").every((item) => item.discovery === "idle"),
  ).toBe(true);
  stop();
  deliver(null);
  await pending;
  feature.dispose();
});

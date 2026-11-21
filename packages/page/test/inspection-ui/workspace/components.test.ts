/** @aiPurpose Exercise independent component reading admission, exact identity and stale resource publication. */
import { createHash } from "node:crypto";
import { PROTOCOL_VERSION, RPC_METHODS } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransportRequest } from "@dancingai/api/inspection/transport";
import { expect, it } from "vitest";
import { createComponentWorkspaceReader } from "../../../src/inspection-ui/workspace/components/index.js";

const session = {
  id: "one",
  projectId: "project-1",
  appName: "Observed",
  connectedAt: 1,
};
const component = (id: string, childCount = 0) => ({
  id,
  useSiteId: `dus_${createHash("md5").update(id).digest("hex")}`,
  displayName: id,
  childCount,
  flags: {},
  lastSeenAt: 1,
});
function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function setup(capabilities = ["component-index", "hook-state"], limit?: number) {
  let active = true;
  const calls: DevtoolsTransportRequest[] = [];
  const replies = new Map<string, unknown | (() => Promise<unknown>)>([
    [
      RPC_METHODS.getPageSnapshot,
      {
        components: [component("root", 1), component("other")],
        capturedAt: 1,
        truncated: false,
      },
    ],
    [RPC_METHODS.getComponentSource, { componentId: "root", source: null }],
    [RPC_METHODS.getComponentSummary, { component: component("unknown") }],
    [
      RPC_METHODS.getComponentState,
      {
        status: "unavailable",
        componentId: "root",
        reason: "collector-not-registered",
      },
    ],
  ]);
  const reader = createComponentWorkspaceReader({
    limit,
    session,
    runtimeInfo: {
      protocolVersion: PROTOCOL_VERSION,
      appName: "Observed",
      componentCount: 2,
      capabilities,
    },
    isCurrent: () => active,
    transport: {
      async request(request) {
        calls.push(request);
        const reply = replies.get(request.method);
        return typeof reply === "function" ? reply() : reply;
      },
    },
  });
  return {
    reader,
    calls,
    replies,
    revoke() {
      active = false;
      reader.dispose();
    },
  };
}
it("mount/overview collect no state; explicit unavailable and malformed identity remain truthful", async () => {
  const { reader, calls, replies } = setup();
  expect(calls).toEqual([]);
  await reader.commands.refreshComponents();
  expect(calls[0]?.params).toEqual({ depth: 1 });
  await reader.commands.selectComponent("root");
  expect(reader.getState().componentSource).toEqual({
    status: "ready",
    data: null,
  });
  expect(calls.some((call) => call.method === RPC_METHODS.getComponentState)).toBe(false);
  await reader.commands.refreshComponentState();
  expect(reader.getState().componentState).toMatchObject({
    status: "ready",
    data: { status: "unavailable" },
  });
  replies.set(RPC_METHODS.getComponentSummary, {
    component: component("wrong"),
  });
  const prior = calls.filter((call) => call.method === RPC_METHODS.getComponentSource).length;
  await reader.commands.selectComponent("unknown");
  expect(reader.getView().selectedComponent).toBe(null);
  expect(reader.getState().componentSummary).toMatchObject({
    status: "error",
    failure: { source: "validation" },
  });
  expect(calls.filter((call) => call.method === RPC_METHODS.getComponentSource)).toHaveLength(
    prior,
  );
  await expect(reader.commands.refreshComponentState()).rejects.toThrow("not verified");
  reader.dispose();
});
it("preserves host budgets, default child caching and explicit branch refresh", async () => {
  const { reader, calls, replies } = setup(undefined, 50);
  await reader.commands.refreshComponents();
  expect(calls[0]?.params).toEqual({ depth: 1, limit: 50 });
  replies.set(RPC_METHODS.diveIntoComponent, {
    componentId: "root",
    children: Array.from({ length: 50 }, (_, index) => component(`first-${index}`)),
    truncated: true,
  });
  await reader.commands.expandComponent("root");
  replies.set(RPC_METHODS.diveIntoComponent, {
    componentId: "root",
    children: [component("updated")],
    truncated: false,
  });
  await reader.commands.expandComponent("root");
  expect(calls.filter((call) => call.method === RPC_METHODS.diveIntoComponent)).toHaveLength(1);
  expect(reader.getState().componentChildrenTruncated?.root).toBe(true);
  await reader.commands.expandComponent("root", { refresh: true });
  const children = calls.filter((call) => call.method === RPC_METHODS.diveIntoComponent);
  expect(children).toHaveLength(2);
  expect(children[1]?.params).toEqual({ componentId: "root", limit: 50 });
  expect(reader.getState().componentChildren.root).toMatchObject({
    status: "ready",
    data: [{ id: "updated" }],
  });
  expect(reader.getState().componentChildrenTruncated?.root).toBe(false);
  reader.dispose();
  expect(() => setup(undefined, 0)).toThrow("Invalid component read limit");
});
it("same selection preserves pending state, changed selection and disposal revoke it", async () => {
  const { reader, replies, revoke } = setup();
  await reader.commands.refreshComponents();
  await reader.commands.selectComponent("root");
  const first = deferred();
  replies.set(RPC_METHODS.getComponentState, () => first.promise);
  const pending = reader.commands.refreshComponentState();
  const slot = reader.getState().componentState;
  await reader.commands.selectComponent("root");
  expect(reader.getState().componentState).toBe(slot);
  first.resolve({ status: "not-found", componentId: "root" });
  await pending;
  expect(reader.getState().componentState).toMatchObject({
    status: "ready",
    data: { status: "not-found" },
  });
  const next = deferred();
  replies.set(RPC_METHODS.getComponentState, () => next.promise);
  const old = reader.commands.refreshComponentState();
  await reader.commands.selectComponent("other");
  next.resolve({ status: "not-found", componentId: "root" });
  await old;
  expect(reader.getState().componentState.status).toBe("idle");
  const tree = deferred();
  replies.set(RPC_METHODS.getPageSnapshot, () => tree.promise);
  const refresh = reader.commands.refreshComponents();
  revoke();
  tree.resolve({
    components: [component("root")],
    capturedAt: 2,
    truncated: false,
  });
  await refresh;
  expect(reader.getState().componentTree.status).toBe("disconnected");
  expect(reader.getState().selectedSessionId).toBe(null);
  await expect(reader.commands.refreshComponents()).rejects.toThrow("disposed");
});
it("changed selection invalidates pending lazy children; bounded truncation survives the next explicit expansion", async () => {
  const { reader, replies } = setup();
  await reader.commands.refreshComponents();
  const children = deferred();
  replies.set(RPC_METHODS.diveIntoComponent, () => children.promise);
  const pending = reader.commands.expandComponent("root");
  await reader.commands.selectComponent("other");
  children.resolve({
    componentId: "root",
    children: [component("old")],
    truncated: false,
  });
  await pending;
  expect(reader.getState().componentChildren.root).toBeUndefined();
  replies.set(RPC_METHODS.diveIntoComponent, {
    componentId: "root",
    children: Array.from({ length: 50 }, (_, i) => component(`child-${i}`)),
    truncated: true,
  });
  await reader.commands.expandComponent("root");
  expect(reader.getState().componentChildrenTruncated?.root).toBe(true);
  await reader.commands.refreshComponents();
  replies.set(RPC_METHODS.diveIntoComponent, {
    componentId: "wrong",
    children: [],
    truncated: false,
  });
  await reader.commands.expandComponent("root");
  expect(reader.getState().componentChildren.root).toMatchObject({
    status: "error",
    failure: { source: "validation" },
  });
  reader.dispose();
});
it("source retry reacquires outside-tree identity and fences the earlier source result", async () => {
  const { reader, replies } = setup();
  const source = deferred();
  replies.set(RPC_METHODS.getComponentSource, () => source.promise);
  const first = reader.commands.selectComponent("unknown");
  await Promise.resolve();
  await Promise.resolve();
  const summary = deferred();
  replies.set(RPC_METHODS.getComponentSummary, () => summary.promise);
  const retry = reader.commands.selectComponent("unknown");
  source.resolve({
    componentId: "unknown",
    source: { file: "old.tsx", line: 1 },
  });
  await first;
  expect(reader.getState().componentSource.status).toBe("loading");
  replies.set(RPC_METHODS.getComponentSource, {
    componentId: "unknown",
    source: { file: "current.tsx", line: 2 },
  });
  summary.resolve({ component: component("unknown") });
  await retry;
  expect(reader.getView().componentSource.source?.file).toBe("current.tsx");
  reader.dispose();
});
it("capability and protocol admission deny unsupported requests without owning transport closure", async () => {
  const { reader, calls } = setup([]);
  await reader.commands.refreshComponents();
  expect(reader.getState().componentTree.status).toBe("error");
  expect(calls).toHaveLength(0);
  await expect(reader.commands.selectComponent("root")).rejects.toThrow("component-index");
  await expect(reader.commands.refreshComponentState()).rejects.toThrow("hook-state");
  reader.dispose();
  expect(() =>
    createComponentWorkspaceReader({
      session,
      runtimeInfo: {
        protocolVersion: "incompatible",
        appName: "bad",
        capabilities: [],
        componentCount: 0,
      } as never,
      transport: { request: async () => null },
      isCurrent: () => true,
    }),
  ).toThrow("runtime info");
});

it("continues roots and children without moving selection, and drops an older branch page after withdrawal", async () => {
  const { reader, replies, calls, revoke } = setup(["component-index", "component-exploration"], 2);
  replies.set(RPC_METHODS.getPageSnapshot, { components: [component("root", 3), component("other")], capturedAt: 1, truncated: true, nextCursor: "roots-page-2" });
  await reader.commands.refreshComponents();
  expect(calls.at(-1)?.params).toMatchObject({ cursor: null });
  replies.set(RPC_METHODS.getPageSnapshot, { components: [component("last")], capturedAt: 1, truncated: false, nextCursor: null });
  await reader.commands.refreshComponents({ more: true });
  expect(calls.at(-1)?.params).toMatchObject({ cursor: "roots-page-2" });
  expect(reader.getView().componentTree.roots.map(item => item.id)).toEqual(["root", "other", "last"]);
  await reader.commands.selectComponent("root");
  replies.set(RPC_METHODS.diveIntoComponent, { componentId: "root", children: [component("a"), component("b")], truncated: true, nextCursor: "children-page-2" });
  await reader.commands.expandComponent("root");
  replies.set(RPC_METHODS.diveIntoComponent, { componentId: "root", children: [component("c")], truncated: false, nextCursor: null });
  await reader.commands.expandComponent("root", { more: true });
  expect(calls.at(-1)?.params).toMatchObject({ cursor: "children-page-2" });
  expect(reader.getState().componentChildren.root).toMatchObject({ status: "ready", data: [component("a"), component("b"), component("c")] });
  expect(reader.getState().selectedComponentId).toBe("root");
  expect(reader.getState().componentChildrenCursor?.root).toBeNull();
  const delayed = deferred(); replies.set(RPC_METHODS.diveIntoComponent, () => delayed.promise);
  const pending = reader.commands.expandComponent("root", { refresh: true }); revoke(); delayed.resolve({ componentId: "root", children: [component("obsolete")], truncated: false, nextCursor: null }); await pending;
  expect(reader.getView().componentTree.roots).toEqual([]);
});

it("requires refreshing a failed branch before continuing instead of silently losing its first page", async () => {
  const { reader, replies, calls } = setup(["component-index", "component-exploration"], 2);
  replies.set(RPC_METHODS.getPageSnapshot, { components: [component("root", 3)], capturedAt: 1, truncated: false, nextCursor: null });
  await reader.commands.refreshComponents();
  replies.set(RPC_METHODS.diveIntoComponent, { componentId: "root", children: [component("a"), component("b")], truncated: true, nextCursor: "next" });
  await reader.commands.expandComponent("root");
  replies.set(RPC_METHODS.diveIntoComponent, () => { throw new Error("Component index changed"); });
  await reader.commands.expandComponent("root", { more: true });
  expect(reader.getState().componentChildren.root.status).toBe("error");
  const count = calls.length;
  await reader.commands.expandComponent("root", { more: true });
  expect(calls).toHaveLength(count);
  replies.set(RPC_METHODS.diveIntoComponent, { componentId: "root", children: [component("fresh")], truncated: false, nextCursor: null });
  await reader.commands.expandComponent("root", { refresh: true });
  expect(calls.at(-1)?.params).toMatchObject({ cursor: null });
  expect(reader.getState().componentChildren.root).toMatchObject({ status: "ready", data: [component("fresh")] });
  reader.dispose();
});

/** @aiPurpose Verify semantic ambiguity, generation fences and Core effect policy without a second producer. */
import { ComponentDebugBus } from "@dancingai/inspection/core";
import type { ComponentIndexRecord } from "@dancingai/inspection-contracts/values";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClientComponentAccess } from "../../../src/client/automation/component-access.js";
import { createComponentAutomationLease } from "../../../src/client/automation/component-automation.js";
import type { ComponentAutomationTarget } from "../../../src/client/automation/component-automation-contract.js";
import { createLocalComponentLeases } from "../../../src/client/identity/local-component-leases.js";

const parentSite = `dus_${"a".repeat(32)}`;
const childSite = `dus_${"b".repeat(32)}`;
const target: ComponentAutomationTarget = {
  name: "ProfileEditor",
  key: "A",
  scope: { name: "AccountScene" },
};
function records(): ComponentIndexRecord[] {
  return [
    {
      id: "cmp_scene",
      useSiteId: parentSite,
      displayName: "Scene",
      meta: { name: "AccountScene" },
      childrenIds: ["cmp_A", "cmp_B"],
      flags: {},
      lastSeenAt: 1,
    },
    ...["A", "B"].map((key) => ({
      id: `cmp_${key}`,
      useSiteId: childSite,
      displayName: "Editor",
      meta: { name: "ProfileEditor" },
      parentId: "cmp_scene",
      childrenIds: [],
      flags: {},
      lastSeenAt: 1,
      locator: {
        version: 1 as const,
        path: [`site:${parentSite}`, `key:${key}`, `site:${childSite}`],
      },
    })),
  ];
}
function fixture() {
  const document = { nodeType: 9, location: { href: "http://fixture/" } } as Document;
  let current = records(),
    revision = 1,
    ready = true;
  const bus = new ComponentDebugBus({ appName: "automation" });
  bus.replaceComponentIndex({ generation: revision, capturedAt: 1, records: current });
  const local = createLocalComponentLeases(
    document,
    () => ({
      status: ready ? "ready" : "pending",
      identityStatus: { status: "ready", definitionGeneration: 1, indexGeneration: revision },
      definitionGeneration: 1,
      indexGeneration: revision,
      records: ready ? current : [],
    }),
    () => undefined,
  );
  const disposed = vi.fn();
  const lease = createComponentAutomationLease(
    local.acquire(document)!,
    bus,
    { initiator: "human" },
    disposed,
  );
  const invoke = vi.fn(() => ({ status: "succeeded" as const, value: "saved" }));
  bus.registerOperationProvider({
    id: "test-public",
    getOperations: (context) => [
      {
        id: "save",
        componentId: context.component.id,
        name: "submit",
        source: "ref",
        safety: "mutation",
      },
    ],
    invoke,
  });
  const access = createClientComponentAccess({
    acquireLocalComponents: (requested) => local.acquire(requested),
    acquireComponentAutomation: (requested, authority) => {
      const borrowed = local.acquire(requested);
      return borrowed ? createComponentAutomationLease(borrowed, bus, authority, () => {}) : undefined;
    },
  });
  function update(next = current) {
    ready = false;
    local.invalidate();
    current = next;
    revision++;
    bus.replaceComponentIndex({ generation: revision, capturedAt: revision, records: current });
    ready = true;
    local.invalidate();
  }
  function resolve() {
    const value = lease.resolve(target);
    if (value.status !== "resolved") throw new Error(JSON.stringify(value));
    return value.handle;
  }
  async function operation() {
    const value = await lease.discover(resolve());
    if (value.status !== "discovered") throw new Error(JSON.stringify(value));
    return value.operations[0]!;
  }
  return { document, bus, local, lease, access, invoke, update, resolve, operation, disposed };
}

afterEach(() => vi.unstubAllGlobals());

describe("finite component automation", () => {
  it("reads listed IDs and invokes only unique current Core operations with confirmation", async () => {
    const f = fixture();
    vi.stubGlobal("document", f.document);
    const list = f.access.list();
    expect(list?.status).toBe("ready");
    const id = list?.records.find((record) => record.meta?.name === "ProfileEditor")?.id;
    expect(id).toBe("cmp_A");
    const byId = { componentId: id! };
    expect(f.access.read(byId)).toMatchObject({ status: "found", component: { id: "cmp_A" } });
    expect((await f.access.readState(byId)).status).toBe("observed");
    const discovered = await f.access.discoverOperations(byId);
    expect(discovered).toMatchObject({ status: "discovered", operations: [{ name: "submit" }] });
    expect(await f.access.invokeOperation(byId, "submit", { initiator: "human" })).toMatchObject({
      status: "completed", result: { status: "rejected", trace: { terminal: { code: "confirmation-required" } } },
    });
    expect(f.invoke).not.toHaveBeenCalled();
    expect(await f.access.invokeOperation(byId, "submit", { initiator: "human", confirmed: true })).toMatchObject({
      status: "completed", result: { status: "succeeded" },
    });
    expect(f.invoke).toHaveBeenCalledTimes(1);
    expect(f.access.read({ name: "ProfileEditor" }).status).toBe("ambiguous");
    expect(f.access.read({ componentId: "cmp_A", name: "ProfileEditor" } as never).status).toBe("unsupported");
    const next = records();
    next[1]!.id = "cmp_remounted";
    next[0]!.childrenIds = ["cmp_remounted", "cmp_B"];
    f.update(next);
    expect(f.access.read(byId)).toMatchObject({ status: "not-found", reason: "component-id-not-current" });
    expect(f.access.read({ componentId: "cmp_remounted" }).status).toBe("found");
    f.local.dispose();
    expect(f.access.list()).toBeUndefined();
    expect(f.access.read(byId).status).toBe("unsupported");
    f.lease.dispose();
  });

  it("keeps the borrowed lease alive until a pending invocation has a terminal result", async () => {
    const f = fixture();
    vi.stubGlobal("document", f.document);
    let entered!: () => void;
    let release!: () => void;
    const atAdmission = new Promise<void>((resolve) => { entered = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    f.bus.registerOperationEvidenceProvider({
      id: "pending-admission",
      collect: async () => { entered(); await gate; return []; },
    });
    const pending = f.access.invokeOperation({ componentId: "cmp_A" }, "submit", {
      initiator: "human", confirmed: true,
    });
    await atAdmission;
    expect(f.invoke).not.toHaveBeenCalled();
    release();
    expect(await pending).toMatchObject({ status: "completed", result: { status: "succeeded" } });
    expect(f.invoke).toHaveBeenCalledTimes(1);
    f.lease.dispose();
  });

  it("returns ambiguous operations and lost replies without effects or automatic replay", async () => {
    const f = fixture();
    vi.stubGlobal("document", f.document);
    const unregister = f.bus.registerOperationProvider({
      id: "second-submit",
      getOperations: (context) => [{
        id: "other-save", componentId: context.component.id, name: "validate", source: "ref", safety: "mutation",
      }],
      invoke: f.invoke,
    });
    expect(await f.access.invokeOperation(target, { source: "ref" }, { initiator: "human", confirmed: true })).toMatchObject({
      status: "operation-ambiguous",
    });
    expect(f.invoke).not.toHaveBeenCalled();
    unregister();
    const invoke = f.bus.invokeComponentOperation.bind(f.bus);
    vi.spyOn(f.bus, "invokeComponentOperation").mockImplementation(async (request) => {
      await invoke(request);
      throw new Error("reply lost");
    });
    expect(await f.access.invokeOperation(target, "submit", { initiator: "human", confirmed: true })).toMatchObject({
      status: "unknown",
    });
    expect(f.invoke).toHaveBeenCalledTimes(1);
    f.lease.dispose();
  });

  it("matches exact metadata/key within unique semantic scope and tolerates reordering, not ambiguity", () => {
    const f = fixture();
    const original = f.resolve();
    expect(original.component.id).toBe("cmp_A");
    expect(f.lease.resolve({ name: "ProfileEditor", scope: { name: "AccountScene" } }).status).toBe(
      "ambiguous",
    );
    f.update(records().reverse());
    expect(f.resolve().component.id).toBe("cmp_A");
    expect(f.lease.withDomRoots(original, () => {})).toMatchObject({ status: "stale" });
    expect(f.lease.resolve({ ...target, description: "changed language" }).status).toBe("resolved");
    const duplicate = records();
    duplicate.push({ ...duplicate[1]!, id: "cmp_duplicate" });
    duplicate[0]!.childrenIds.push("cmp_duplicate");
    f.update(duplicate);
    expect(f.lease.resolve(target).status).toBe("ambiguous");
    f.lease.dispose();
  });

  it("does not guess missing key evidence or inherit a business key across component boundaries", () => {
    const f = fixture(),
      next = records();
    delete next[1]!.locator;
    f.update(next);
    expect(f.lease.resolve(target)).toMatchObject({
      status: "unsupported",
      reason: "key-evidence-unavailable",
    });
    next[1]!.locator = { version: 1, path: ["key:A", `site:${parentSite}`, `site:${childSite}`] };
    f.update(next);
    expect(f.lease.resolve(target).status).toBe("not-found");
    expect(f.lease.resolve({ ...target, scope: { name: "Absent" } })).toMatchObject({
      status: "not-found",
      reason: "scope: no-semantic-match",
    });
    f.lease.dispose();
  });

  it("keeps confirmation, safety and terminal trace in Core; each grant is one attempt", async () => {
    const f = fixture();
    const denied = await f.lease.invoke(await f.operation());
    expect(denied).toMatchObject({
      status: "completed",
      result: { status: "rejected", trace: { terminal: { code: "confirmation-required" } } },
    });
    expect(f.invoke).not.toHaveBeenCalled();
    const operation = await f.operation();
    // Public result mutation cannot change the privately bound operation/instance.
    operation.descriptor.id = "forged";
    const result = await f.lease.invoke(operation, { confirmed: true });
    expect(result).toMatchObject({
      status: "completed",
      result: { status: "succeeded", trace: { operationId: "save", initiator: "human" } },
    });
    expect((await f.lease.invoke(operation, { confirmed: true })).status).toBe("used");
    expect(f.invoke).toHaveBeenCalledTimes(1);
    f.lease.dispose();
  });

  it("rejects stale, remounted, foreign and revoked handles before effects", async () => {
    const f = fixture(),
      g = fixture();
    expect((await f.lease.discover(g.resolve())).status).toBe("stale");
    const operation = await f.operation();
    f.update();
    expect((await f.lease.invoke(operation, { confirmed: true })).status).toBe("stale");
    const next = records();
    next[1]!.id = "cmp_remounted";
    next[0]!.childrenIds = ["cmp_remounted", "cmp_B"];
    f.update(next);
    expect(f.resolve().component.id).toBe("cmp_remounted");
    const handle = f.resolve();
    f.local.dispose();
    expect((await f.lease.discover(handle)).status).toBe("revoked");
    expect(f.disposed).toHaveBeenCalledTimes(1);
    expect(f.invoke).not.toHaveBeenCalled();
    g.lease.dispose();
  });

  it("waits for queries only and releases waiting readers on cancel/disposal", async () => {
    const f = fixture();
    const pending = f.lease.waitFor({ ...target, key: "C" }, { timeoutMs: 1000 });
    const next = records();
    next[1]!.locator!.path[1] = "key:C";
    f.update(next);
    expect((await pending).status).toBe("resolved");
    const controller = new AbortController();
    const cancelled = f.lease.waitFor(target, { timeoutMs: 1000, signal: controller.signal });
    controller.abort();
    expect((await cancelled).status).toBe("cancelled");
    const revoked = f.lease.waitFor(target, { timeoutMs: 1000 });
    f.lease.dispose();
    expect((await revoked).status).toBe("revoked");
    expect(f.invoke).not.toHaveBeenCalled();
  });

  it("revocation during Core admission prevents effects; lost replies never replay", async () => {
    const f = fixture();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    f.bus.registerOperationEvidenceProvider({
      id: "admission-gate",
      collect: async () => {
        await gate;
        return [];
      },
    });
    const operation = await f.operation();
    const pending = f.lease.invoke(operation, { confirmed: true });
    await Promise.resolve();
    f.lease.dispose();
    release();
    expect(await pending).toMatchObject({ status: "completed", result: { status: "rejected" } });
    expect(f.invoke).not.toHaveBeenCalled();
    const g = fixture(),
      another = await g.operation();
    const originalInvoke = g.bus.invokeComponentOperation.bind(g.bus);
    const lost = vi.spyOn(g.bus, "invokeComponentOperation").mockImplementation(async (request) => {
      await originalInvoke(request);
      throw new Error("reply lost");
    });
    expect((await g.lease.invoke(another, { confirmed: true })).status).toBe("unknown");
    expect((await g.lease.invoke(another, { confirmed: true })).status).toBe("used");
    expect(lost).toHaveBeenCalledTimes(1);
    expect(g.invoke).toHaveBeenCalledTimes(1);
    expect(g.bus.getRecentOperationTraces().traces[0]?.terminal.status).toBe("succeeded");
    g.lease.dispose();
  });

  it("navigation rejects old local authority and preserves known outcomes across invalidation", async () => {
    const f = fixture(),
      operation = await f.operation();
    f.document.location.href = "http://fixture/other";
    expect((await f.lease.invoke(operation, { confirmed: true })).status).toBe("revoked");
    expect(f.invoke).not.toHaveBeenCalled();
    const g = fixture(),
      next = await g.operation();
    g.invoke.mockImplementation(() => {
      g.update();
      return { status: "succeeded", value: "saved" };
    });
    expect(await g.lease.invoke(next, { confirmed: true })).toMatchObject({
      status: "completed",
      current: false,
      result: { status: "succeeded" },
    });
    expect(g.invoke).toHaveBeenCalledTimes(1);
    g.lease.dispose();
  });
});

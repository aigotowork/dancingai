/** @aiPurpose Verify scope withdrawal and reload preferences do not restore live authority. */
import { expect, it, vi } from "vitest";
import { PROTOCOL_VERSION } from "@dancingai/inspection-contracts/protocol";
import { JSDOM } from "jsdom";
import { createPageSession } from "../src/v2/session.js";
import { readDraft, saveDraft, readPreferences, savePreferences } from "../src/v2/preferences.js";
import type {
  PageInspectionHostBridge,
  PageInspectionTransport,
} from "@dancingai/inspection-page/inspection-ui/control";

it("fences session discovery and invalidates a borrowed scope immediately when the original bridge changes", async () => {
  let epoch = 1,
    sessionId = "original";
  const listeners = new Set<() => void>();
  const pending: Array<(value: unknown) => void> = [];
  const bridge = {
    getSnapshot: () => ({
      status: "ready" as const,
      sessionEpoch: epoch,
      sessionId,
    }),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } as PageInspectionHostBridge;
  const transport: PageInspectionTransport = {
    getConnectionSnapshot: () => ({ status: "connected", failure: null }),
    connect: vi.fn(async () => {}),
    disconnect: vi.fn(async () => {}),
    subscribeConnection: () => () => {},
    subscribeEvents: () => () => {},
    request: vi.fn(async (request) => {
      if (request.method === "server.list_sessions")
        return new Promise((resolve) => pending.push(resolve));
      return {
        protocolVersion: PROTOCOL_VERSION,
        appName: "Current",
        componentCount: 0,
        capabilities: [],
      };
    }),
  };
  const session = createPageSession(bridge, transport);
  epoch++;
  sessionId = "replacement";
  listeners.forEach((listener) => listener());
  pending[0]!({
    sessions: [{ id: "original", projectId: "test", appName: "Old", connectedAt: 1 }],
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(session.getSnapshot().scope).toBe(null);
  expect(session.getSnapshot().binding).toBe("checking");
  pending[1]!({
    sessions: [{ id: "replacement", projectId: "test", appName: "New", connectedAt: 2 }],
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  const originalScope = session.getSnapshot().scope;
  expect(originalScope?.session.id).toBe("replacement");
  expect(originalScope?.isCurrent()).toBe(true);
  expect(originalScope?.acquireComponentPresentation).toBeUndefined();
  epoch++;
  expect(originalScope?.isCurrent()).toBe(false);
  session.dispose();
  expect(transport.disconnect).not.toHaveBeenCalled();
});

/** The real session owns admission/revocation; only the public host resource and
 * the transport's original connection/session publications are controlled. */
async function nativeSession() {
  let epoch = 1;
  let connection: ReturnType<PageInspectionTransport["getConnectionSnapshot"]> & {
    authentication?: null;
  } = { status: "connected", failure: null };
  const hostListeners = new Set<() => void>(),
    connectionListeners = new Set<() => void>();
  const resources: Array<{
    highlightComponent: ReturnType<typeof vi.fn<(id: string) => Promise<void>>>;
    dispose: ReturnType<typeof vi.fn<() => void>>;
  }> = [];
  const acquire = vi.fn(() => {
    const resource = { highlightComponent: vi.fn(async (_id: string) => {}), dispose: vi.fn() };
    resources.push(resource);
    return resource;
  });
  const bridge = {
    getSnapshot: () => ({ status: "ready" as const, sessionEpoch: epoch, sessionId: "original" }),
    subscribe(listener: Parameters<PageInspectionHostBridge["subscribe"]>[0]) {
      const notify = () => listener(bridge.getSnapshot());
      hostListeners.add(notify);
      return () => hostListeners.delete(notify);
    },
    acquireInteractionControl: vi.fn(),
    releaseInteractionControl: vi.fn(),
    acquireComponentPresentation: acquire,
  };
  const transport: PageInspectionTransport = {
    getConnectionSnapshot: () => connection,
    connect: vi.fn(async () => {}),
    disconnect: vi.fn(async () => {}),
    subscribeConnection(listener) {
      const notify = () => listener(connection);
      connectionListeners.add(notify);
      return () => connectionListeners.delete(notify);
    },
    subscribeEvents: () => () => {},
    request: vi.fn(async (request) =>
      request.method === "server.list_sessions"
        ? { sessions: [{ id: "original", projectId: "test", appName: "Current", connectedAt: 1 }] }
        : {
            protocolVersion: PROTOCOL_VERSION,
            appName: "Current",
            componentCount: 0,
            capabilities: [],
          },
    ),
  };
  const session = createPageSession(bridge, transport);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const scope = session.getSnapshot().scope!;
  expect(scope?.isCurrent()).toBe(true);
  return {
    session,
    scope,
    transport,
    acquire,
    resources,
    advanceHost() {
      epoch++;
      hostListeners.forEach((notify) => notify());
    },
    withdrawConnection() {
      connection = { status: "connected", failure: null, authentication: null };
    },
    publishConnection() {
      connectionListeners.forEach((notify) => notify());
    },
  };
}

it("projects the real optional native port and synchronously releases scope resources before React can clean up", async () => {
  const f = await nativeSession();
  try {
    const owned = f.scope.acquireComponentPresentation!()!;
    await owned.highlightComponent("a");
    expect(f.resources[0]!.highlightComponent).toHaveBeenCalledWith("a");
    f.advanceHost();
    expect(f.resources[0]!.dispose).toHaveBeenCalledOnce();
    expect(f.scope.acquireComponentPresentation!()).toBeUndefined();
    await expect(owned.highlightComponent("a")).rejects.toThrow("范围已撤回");
    expect(f.resources[0]!.highlightComponent).toHaveBeenCalledOnce();
    owned.dispose();
    expect(f.resources[0]!.dispose).toHaveBeenCalledOnce();
    expect(f.transport.disconnect).not.toHaveBeenCalled();
  } finally {
    f.session.dispose();
  }
});

it("rejects native query completion and acquisition after same-status connection authority withdrawal", async () => {
  const f = await nativeSession();
  try {
    const owned = f.scope.acquireComponentPresentation!()!;
    let release!: () => void;
    f.resources[0]!.highlightComponent.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const outcome = owned.highlightComponent("a").then(
      () => "accepted",
      () => "withdrawn",
    );
    f.withdrawConnection();
    expect(f.scope.isCurrent()).toBe(false);
    expect(f.scope.acquireComponentPresentation!()).toBeUndefined();
    f.publishConnection();
    expect(f.resources[0]!.dispose).toHaveBeenCalledOnce();
    release();
    expect(await outcome).toBe("withdrawn");
    expect(f.acquire).toHaveBeenCalledOnce();
  } finally {
    f.session.dispose();
  }
});
it("retains scratch and unknown metadata but never stores image bytes or credentials", () => {
  const dom = new JSDOM("", { url: "https://example.test/orders" }),
    doc = dom.window.document;
  try {
    const draft = {
      annotation: "需要核对的反馈",
      severity: "bug" as const,
      includeScreenshot: true,
      savedAt: 1,
      targetLabel: "Old component",
      sessionId: "old",
      uncertain: true,
      referenceCount: 2,
    };
    expect(saveDraft(doc, draft)).toBe(true);
    expect(readDraft(doc)).toEqual(draft);
    savePreferences(doc, {
      side: "left",
      density: "detailed",
      shortcuts: false,
      selectionDestination: "details",
      x: 100,
      y: 20,
    });
    expect(readPreferences(doc)).toMatchObject({
      side: "left",
      density: "detailed",
      shortcuts: false,
    });
    doc.defaultView!.sessionStorage.setItem(
      "dancingai.page-tools.v2.draft:/orders",
      '{"annotation":42}',
    );
    expect(readDraft(doc)).toBe(null);
    doc.defaultView!.localStorage.setItem(
      "dancingai.page-tools.v2.preferences",
      '{"side":"unknown","x":-2,"y":"3"}',
    );
    expect(readPreferences(doc)).toMatchObject({ side: "right", x: 0 });
  } finally {
    dom.window.close();
  }
});

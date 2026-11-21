import {
  DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
  DOCUMENT_ASSOCIATION_MESSAGES,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import { describe, expect, it, vi } from "vitest";
import { createClientDocumentAssociationLifecycle } from "../../../src/client/connection/document-association-lifecycle.js";
import { createClientRuntimeReviewSessionLifecycle } from "../../../src/client/review/runtime-review-session-lifecycle.js";

const challenge = { challengeId: "0123456789abcdef0123456789abcdef", issuedAt: 1_000 };

describe("Client document association lifecycle", () => {
  it("records only an exact-origin challenge and consumes its proof atomically", () => {
    const browser = fakeBrowser();
    const now = vi.fn(() => 1_001);
    const capabilities = new Set<string>();
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const connection = fakeConnection("session-1");
    const lifecycle = createClientDocumentAssociationLifecycle({
      bus: capabilityBus(capabilities),
      projectId: "checkout",
      sessions,
      document: browser.document,
      window: browser.window,
      now,
    });
    lifecycle.activate();
    lifecycle.bindConnection(connection);

    browser.dispatch({
      source: browser.window,
      origin: "https://checkout.test",
      data: {
        type: DOCUMENT_ASSOCIATION_MESSAGES.challenge,
        version: DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
        ...challenge,
      },
    });
    expect(browser.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: DOCUMENT_ASSOCIATION_MESSAGES.observed,
        version: DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
        ...challenge,
        receipt: expect.objectContaining({
          version: 1,
          challengeId: challenge.challengeId,
          issuedAt: challenge.issuedAt,
          generation: 0,
          origin: "https://checkout.test",
        }),
      }),
      "https://checkout.test",
    );
    expect(capabilities).toEqual(new Set([RPC_METHODS.proveRuntimeDocument]));

    const handler = connection.handlers.get(RPC_METHODS.proveRuntimeDocument);
    expect(handler?.(challenge, { signal: new AbortController().signal })).toEqual({
      status: "matched",
      projectId: "checkout",
      sessionId: "session-1",
      ...challenge,
    });
    expect(handler?.(challenge, { signal: new AbortController().signal })).toEqual({
      status: "not-found",
      projectId: "checkout",
      sessionId: "session-1",
      ...challenge,
    });
    lifecycle.dispose();
    sessions.dispose();
  });

  it("issues a bounded page receipt and consumes it exactly once", () => {
    const browser = fakeBrowser();
    const receipts: unknown[] = [];
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const lifecycle = createClientDocumentAssociationLifecycle({
      bus: capabilityBus(new Set()),
      projectId: "checkout",
      sessions,
      document: browser.document,
      window: browser.window,
      now: () => 1_001,
      onObservedReceipt: (receipt) => receipts.push(receipt),
    });
    const connection = fakeConnection("session-1");
    lifecycle.activate();
    lifecycle.bindConnection(connection);
    browser.dispatch({
      source: browser.window,
      origin: "https://checkout.test",
      data: {
        type: DOCUMENT_ASSOCIATION_MESSAGES.challenge,
        version: DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
        ...challenge,
      },
    });
    expect(receipts).toHaveLength(1);
    expect(receipts[0]).toMatchObject({
      version: 1,
      challengeId: challenge.challengeId,
      issuedAt: challenge.issuedAt,
      generation: 0,
      origin: "https://checkout.test",
      expiresAt: 6_000,
    });
    expect(lifecycle.consumeObservedReceipt(challenge)).toEqual(receipts[0]);
    expect(lifecycle.consumeObservedReceipt(challenge)).toBeUndefined();
    lifecycle.dispose();
    sessions.dispose();
  });

  it("invalidates page receipts when the document epoch changes", () => {
    const browser = fakeBrowser();
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const lifecycle = createClientDocumentAssociationLifecycle({
      bus: capabilityBus(new Set()),
      projectId: "checkout",
      sessions,
      document: browser.document,
      window: browser.window,
      now: () => 1_001,
    });
    lifecycle.activate();
    lifecycle.bindConnection(fakeConnection("session-1"));
    browser.dispatch({
      source: browser.window,
      origin: "https://checkout.test",
      data: {
        type: DOCUMENT_ASSOCIATION_MESSAGES.challenge,
        version: DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
        ...challenge,
      },
    });
    browser.pagehide();
    expect(lifecycle.consumeObservedReceipt(challenge)).toBeUndefined();
    lifecycle.dispose();
    sessions.dispose();
  });

  it("rejects hostile sources, wrong origins, expired challenges and clock regression", () => {
    const browser = fakeBrowser();
    let timestamp = 1_000;
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const connection = fakeConnection("session-1");
    const lifecycle = createClientDocumentAssociationLifecycle({
      bus: capabilityBus(new Set()),
      projectId: "checkout",
      sessions,
      document: browser.document,
      window: browser.window,
      now: () => timestamp,
    });
    lifecycle.activate();
    lifecycle.bindConnection(connection);
    const message = {
      type: DOCUMENT_ASSOCIATION_MESSAGES.challenge,
      version: DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
      ...challenge,
    };
    browser.dispatch({ source: browser.window, origin: "https://checkout.test", data: message });
    expect(
      connection.handlers.get(RPC_METHODS.proveRuntimeDocument)?.(challenge, context()),
    ).toMatchObject({
      status: "matched",
    });
    timestamp = 900;
    browser.dispatch({ source: browser.window, origin: "https://checkout.test", data: message });
    timestamp = 1_001;
    browser.dispatch({ source: browser.window, origin: "https://checkout.test", data: message });
    expect(browser.postMessage).toHaveBeenCalledTimes(1);

    browser.postMessage.mockClear();
    browser.dispatch({ source: {}, origin: "https://checkout.test", data: message });
    browser.dispatch({ source: browser.window, origin: "https://other.test", data: message });
    expect(browser.postMessage).not.toHaveBeenCalled();

    timestamp = challenge.issuedAt + 5_000;
    browser.dispatch({ source: browser.window, origin: "https://checkout.test", data: message });
    expect(browser.postMessage).not.toHaveBeenCalled();

    timestamp = 1_800;
    browser.dispatch({
      source: browser.window,
      origin: "https://checkout.test",
      data: { ...message, challengeId: "fedcba9876543210fedcba9876543210", issuedAt: 1_900 },
    });
    expect(browser.postMessage).not.toHaveBeenCalled();
    lifecycle.dispose();
    sessions.dispose();
  });

  it("invalidates observations on session replacement, page lifecycle and reconnect", () => {
    const browser = fakeBrowser();
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const first = fakeConnection("session-1");
    const second = fakeConnection("session-2");
    const lifecycle = createClientDocumentAssociationLifecycle({
      bus: capabilityBus(new Set()),
      projectId: "checkout",
      sessions,
      document: browser.document,
      window: browser.window,
      now: () => 1_001,
    });
    lifecycle.activate();
    lifecycle.bindConnection(first);
    const message = {
      type: DOCUMENT_ASSOCIATION_MESSAGES.challenge,
      version: DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
      ...challenge,
    };
    browser.dispatch({ source: browser.window, origin: "https://checkout.test", data: message });
    sessions.replace("session-2");
    expect(
      first.handlers.get(RPC_METHODS.proveRuntimeDocument)?.(challenge, context()),
    ).toMatchObject({
      status: "not-found",
    });

    browser.dispatch({ source: browser.window, origin: "https://checkout.test", data: message });
    browser.pagehide();
    expect(
      first.handlers.get(RPC_METHODS.proveRuntimeDocument)?.(challenge, context()),
    ).toMatchObject({
      status: "not-found",
    });

    lifecycle.unbindConnection();
    lifecycle.bindConnection(second);
    browser.dispatch({ source: browser.window, origin: "https://checkout.test", data: message });
    lifecycle.dispose();
    expect(second.handlers.size).toBe(0);
    expect(second.handlers.get(RPC_METHODS.proveRuntimeDocument)).toBeUndefined();
    sessions.dispose();
  });

  it("pageshow clears stored proof and receipt while a fresh challenge matches", () => {
    const test = proofFixture();
    test.observe(challenge);
    test.browser.emit("pageshow");
    expect(test.lifecycle.consumeObservedReceipt(challenge)).toBeUndefined();
    expect(test.prove(challenge)).toMatchObject({ status: "not-found" });
    const fresh = { ...challenge, challengeId: "a".repeat(32) };
    test.observe(fresh);
    expect(test.prove(fresh)).toMatchObject({ status: "matched", sessionId: "session-1" });
    test.dispose();
  });

  it("terminal connection withdraws capability and retained handlers never revive", () => {
    const test = proofFixture();
    test.observe(challenge);
    const retained = test.connection.handlers.get(RPC_METHODS.proveRuntimeDocument);
    test.connection.emit({ state: "closed" });
    expect(test.connection.handlers.size).toBe(0);
    expect(test.capabilities.size).toBe(0);
    expect(test.lifecycle.consumeObservedReceipt(challenge)).toBeUndefined();
    expect(() => retained?.(challenge, context())).toThrow();
    test.connection.emit({ state: "ready", sessionId: "session-1" });
    expect(test.connection.handlers.size).toBe(0);
    expect(() => retained?.(challenge, context())).toThrow();
    test.dispose();
  });

  it("replacement session requires fresh observation with current trusted scope", () => {
    const test = proofFixture();
    test.observe(challenge);
    const oldReceipt = test.browser.postMessage.mock.calls[0]?.[0]?.receipt;
    const retained = test.connection.handlers.get(RPC_METHODS.proveRuntimeDocument);
    test.lifecycle.unbindConnection();
    test.sessions.replace("session-2");
    const replacement = fakeConnection("session-2");
    test.lifecycle.bindConnection(replacement);
    expect(test.lifecycle.consumeObservedReceipt(challenge)).toBeUndefined();
    expect(() => retained?.(challenge, context())).toThrow();
    const handler = replacement.handlers.get(RPC_METHODS.proveRuntimeDocument);
    expect(handler?.(challenge, context())).toMatchObject({ status: "not-found" });
    const fresh = { ...challenge, challengeId: "b".repeat(32) };
    test.observe(fresh);
    // Connection and session reset do not manufacture a shared document generation.
    const freshReceipt = test.lifecycle.consumeObservedReceipt(fresh);
    expect(freshReceipt?.generation).toBe(oldReceipt.generation);
    expect(handler?.(fresh, context())).toEqual({
      status: "matched",
      projectId: "checkout",
      sessionId: "session-2",
      ...fresh,
    });
    test.dispose();
  });

  it("focus and visibility changes alone preserve a current document observation", () => {
    const test = proofFixture();
    test.observe(challenge);
    test.browser.emit("blur");
    test.browser.emit("visibilitychange");
    test.browser.emit("focus");
    expect(test.lifecycle.consumeObservedReceipt(challenge)).toBeDefined();
    expect(test.prove(challenge)).toMatchObject({ status: "matched" });
    test.dispose();
  });

  it("keeps the handler truthful when the document bridge is unavailable", () => {
    const capabilities = new Set<string>();
    const sessions = createClientRuntimeReviewSessionLifecycle();
    sessions.replace("session-1");
    const connection = fakeConnection("session-1");
    const lifecycle = createClientDocumentAssociationLifecycle({
      bus: capabilityBus(capabilities),
      projectId: "checkout",
      sessions,
      now: () => 1_001,
    });
    lifecycle.activate();
    lifecycle.bindConnection(connection);
    expect(capabilities).toEqual(new Set([RPC_METHODS.proveRuntimeDocument]));
    expect(
      connection.handlers.get(RPC_METHODS.proveRuntimeDocument)?.(challenge, context()),
    ).toEqual({
      status: "unavailable",
      projectId: "checkout",
      sessionId: "session-1",
      ...challenge,
      reason: "provider-unavailable",
    });
    lifecycle.dispose();
    sessions.dispose();
  });
});

function context() {
  return { signal: new AbortController().signal };
}

function capabilityBus(capabilities: Set<string>) {
  return {
    registerRuntimeCapability(name: string) {
      capabilities.add(name);
      return () => capabilities.delete(name);
    },
  };
}

function fakeConnection(sessionId: string) {
  const handlers = new Map<string, (params: unknown, context: unknown) => unknown>();
  const listeners = new Set<(observation: { state: string }) => void>();
  return {
    sessionId,
    ready: Promise.resolve({ id: sessionId }),
    handlers,
    emit(observation: { state: string; sessionId?: string }) {
      for (const listener of [...listeners]) listener(observation);
    },
    registerHandler: vi.fn(
      (method: string, handler: (params: unknown, context: unknown) => unknown) => {
        handlers.set(method, handler);
        return () => handlers.delete(method);
      },
    ),
    subscribeLifecycle: vi.fn((listener: (observation: { state: string }) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
    sendEvent: vi.fn(),
    dispose: vi.fn(),
  } as never;
}

function fakeBrowser() {
  const listeners = new Map<string, Set<(event: MessageEvent) => void>>();
  const window = {
    location: { origin: "https://checkout.test" },
    addEventListener(type: string, listener: (event: MessageEvent) => void) {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type: string, listener: (event: MessageEvent) => void) {
      listeners.get(type)?.delete(listener);
    },
    postMessage: vi.fn(),
  } as unknown as Window;
  const document = {
    defaultView: window,
    location: { origin: "https://checkout.test" },
  } as Document;
  return {
    window,
    document,
    postMessage: window.postMessage as unknown as ReturnType<typeof vi.fn>,
    dispatch(event: { source: unknown; origin: string; data: unknown }) {
      for (const listener of listeners.get("message") ?? []) listener(event as MessageEvent);
    },
    emit(type: string) {
      for (const listener of listeners.get(type) ?? []) listener({} as MessageEvent);
    },
    pagehide() {
      for (const listener of listeners.get("pagehide") ?? []) listener({} as MessageEvent);
    },
  };
}

function proofFixture() {
  const browser = fakeBrowser();
  const sessions = createClientRuntimeReviewSessionLifecycle();
  sessions.replace("session-1");
  const connection = fakeConnection("session-1");
  const capabilities = new Set<string>();
  const lifecycle = createClientDocumentAssociationLifecycle({
    bus: capabilityBus(capabilities),
    projectId: "checkout",
    sessions,
    document: browser.document,
    window: browser.window,
    now: () => 1_001,
  });
  lifecycle.activate();
  lifecycle.bindConnection(connection);
  return {
    browser,
    sessions,
    connection,
    capabilities,
    lifecycle,
    observe(value: typeof challenge) {
      browser.dispatch({
        source: browser.window,
        origin: "https://checkout.test",
        data: {
          type: DOCUMENT_ASSOCIATION_MESSAGES.challenge,
          version: DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
          ...value,
        },
      });
    },
    prove(value: typeof challenge) {
      return connection.handlers.get(RPC_METHODS.proveRuntimeDocument)?.(value, context());
    },
    dispose() {
      lifecycle.dispose();
      sessions.dispose();
    },
  };
}

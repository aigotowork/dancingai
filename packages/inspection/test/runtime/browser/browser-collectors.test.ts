import type {
  ComponentIndexRecord,
  ErrorRecord,
  InteractionRecord,
  NetworkRecord,
  TimelineRecord,
} from "@dancingai/inspection-contracts/values";
import { describe, expect, it, vi } from "vitest";
import {
  type BrowserGlobal,
  type BrowserListener,
  createBrowserAuditAdapter,
  createBrowserCollectors,
  createErrorCollector,
  createInteractionRecorder,
  createNavigationCollector,
  createNetworkRecorder,
  type NavigationRecord,
  type XMLHttpRequestConstructor,
} from "../../../src/runtime/browser/index.js";

describe("Browser request audit adapter", () => {
  it("invokes only when explicitly requested and never retains the Document", () => {
    const runner = vi.fn((_document: Document, options: { maxFindings: number }) => ({
      status: "empty",
      findings: [],
      limitations: [],
      truncated: false,
      maxFindings: options.maxFindings,
    }));
    const adapter = createBrowserAuditAdapter(runner);
    const document = {} as Document;
    expect(runner).not.toHaveBeenCalled();
    expect(adapter.run({ document, maxFindings: 2 })).toMatchObject({
      status: "completed",
      value: { status: "empty", maxFindings: 2 },
    });
    expect(runner).toHaveBeenCalledTimes(1);
    adapter.dispose();
    expect(adapter.run({ document })).toEqual({
      status: "unavailable",
      reason: "audit-adapter-disposed",
    });
    expect(createBrowserAuditAdapter().run({ document })).toEqual({
      status: "unavailable",
      reason: "audit-runner-unavailable",
    });
  });
});

class FakeEventHost {
  readonly listeners = new Map<string, Set<BrowserListener>>();
  console: BrowserGlobal["console"];
  fetch: BrowserGlobal["fetch"];
  XMLHttpRequest: XMLHttpRequestConstructor | undefined;
  history: BrowserGlobal["history"];
  location = { href: "https://example.test/start" };
  throwOnAdd: string | undefined;

  constructor() {
    this.console = { error: vi.fn(() => "console-result") };
    this.fetch = undefined;
    this.XMLHttpRequest = FakeXhr as unknown as XMLHttpRequestConstructor;
    this.history = {
      pushState: (_state, _title, url) => {
        if (typeof url === "string") this.location.href = new URL(url, this.location.href).href;
        return "push-result";
      },
      replaceState: (_state, _title, url) => {
        if (typeof url === "string") this.location.href = new URL(url, this.location.href).href;
        return "replace-result";
      },
    };
  }

  addEventListener(type: string, listener: BrowserListener): void {
    if (this.throwOnAdd === type) throw new Error(`cannot add ${type}`);
    let listeners = this.listeners.get(type);
    if (listeners === undefined) {
      listeners = new Set();
      this.listeners.set(type, listeners);
    }
    listeners.add(listener);
  }

  removeEventListener(type: string, listener: BrowserListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatchEvent(event: Event): boolean {
    this.emit(event.type, event);
    return true;
  }

  emit(type: string, event: Event): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

class FakeXhr extends EventTarget {
  status = 0;
  statusText = "";
  responseURL = "";
  method = "";
  url = "";
  body: unknown;

  open(method: string, url: string): string {
    this.method = method;
    this.url = url;
    return "open-result";
  }

  send(body?: unknown): string {
    this.body = body;
    return "send-result";
  }

  abort(): string {
    this.dispatchEvent(new Event("abort"));
    this.dispatchEvent(new Event("loadend"));
    return "abort-result";
  }

  complete(status: number, statusText = "OK"): void {
    this.status = status;
    this.statusText = statusText;
    this.dispatchEvent(new Event("loadend"));
  }
}

function realm(host = new FakeEventHost()) {
  return { global: host as unknown as BrowserGlobal };
}

function sink<T>(records: T[]) {
  return { emit: (record: T) => records.push(record) };
}

describe("Browser error collection", () => {
  it("installs once, preserves console behavior, bounds/redacts snapshots, and restores owned hooks", () => {
    const host = new FakeEventHost();
    const originalConsoleError = host.console?.error;
    const errors: Readonly<ErrorRecord>[] = [];
    const timeline: Readonly<TimelineRecord>[] = [];
    let now = 10;
    const collector = createErrorCollector({
      realm: realm(host),
      errorSink: sink(errors),
      timelineSink: sink(timeline),
      now: () => now++,
      idFactory: (kind) => `${kind}-id`,
      limits: { message: 8, text: 8 },
    });

    collector.install();
    collector.install();
    expect(host.listeners.get("error")?.size).toBe(1);
    expect(host.console?.error({ message: "too long message", token: "hidden" })).toBe(
      "console-result",
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({
      id: "error-id",
      source: "console-error",
      message: "too lon…",
    });
    expect(errors[0]?.details).toEqual({ message: "too lon…", token: "[Redacted]" });
    expect(Object.isFrozen(errors[0])).toBe(true);
    expect(timeline[0]).toMatchObject({ id: "error-id", type: "error" });

    collector.dispose();
    collector.dispose();
    expect(host.console?.error).toBe(originalConsoleError);
    host.emit("error", Object.assign(new Event("error"), { message: "after" }));
    expect(errors).toHaveLength(1);
  });

  it("rolls back partial installation and does not overwrite a newer console patch", () => {
    const host = new FakeEventHost();
    host.throwOnAdd = "unhandledrejection";
    const collector = createErrorCollector({ realm: realm(host) });
    expect(() => collector.install()).toThrow("cannot add unhandledrejection");
    expect(host.listeners.get("error")?.size).toBe(0);

    host.throwOnAdd = undefined;
    collector.install();
    const newerPatch = vi.fn();
    if (host.console !== undefined) host.console.error = newerPatch;
    collector.dispose();
    expect(host.console?.error).toBe(newerPatch);
  });
});

describe("Browser network collection", () => {
  it("observes fetch metadata without changing Promise identity or leaking headers/body", async () => {
    const host = new FakeEventHost();
    const records: Readonly<NetworkRecord>[] = [];
    const response = Promise.resolve({ status: 204, statusText: "No Content" });
    host.fetch = vi.fn(() => response);
    const originalFetch = host.fetch;
    const recorder = createNetworkRecorder({
      realm: realm(host),
      networkSink: sink(records),
      now: vi.fn().mockReturnValueOnce(100).mockReturnValueOnce(125),
      idFactory: () => "network-id",
    });
    recorder.install();

    const result = host.fetch?.("/api?token=secret&safe=yes", {
      method: "post",
      headers: { authorization: "secret" },
      body: "private",
    });
    expect(result).toBe(response);
    await response;
    await Promise.resolve();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      id: "network-id",
      transport: "fetch",
      method: "POST",
      outcome: "succeeded",
      status: 204,
      durationMs: 25,
    });
    expect(records[0]?.url).toContain("token=%5BRedacted%5D");
    expect(records[0]).not.toHaveProperty("headers");
    expect(records[0]).not.toHaveProperty("body");

    recorder.dispose();
    expect(host.fetch).toBe(originalFetch);
  });

  it("passes through rejection and isolates sink failures", async () => {
    const host = new FakeEventHost();
    const failure = Object.assign(new Error("offline"), { name: "NetworkError" });
    const response = Promise.reject(failure);
    host.fetch = () => response;
    const recorder = createNetworkRecorder({
      realm: realm(host),
      networkSink: {
        emit: () => {
          throw new Error("sink failed");
        },
      },
    });
    recorder.install();
    const result = host.fetch?.("/failed");
    expect(result).toBe(response);
    await expect(result).rejects.toBe(failure);
  });

  it("captures XHR metadata, return values, and abort without retaining bodies", () => {
    const host = new FakeEventHost();
    const records: Readonly<NetworkRecord>[] = [];
    const originalOpen = FakeXhr.prototype.open;
    const originalSend = FakeXhr.prototype.send;
    const recorder = createNetworkRecorder({
      realm: realm(host),
      networkSink: sink(records),
      now: vi
        .fn()
        .mockReturnValueOnce(20)
        .mockReturnValueOnce(30)
        .mockReturnValueOnce(40)
        .mockReturnValueOnce(50),
      idFactory: () => `network-${records.length}`,
    });
    recorder.install();

    const xhr = new FakeXhr();
    expect(xhr.open("post", "/submit?password=secret")).toBe("open-result");
    expect(xhr.send("private body")).toBe("send-result");
    xhr.complete(500, "Failed");
    expect(records[0]).toMatchObject({
      transport: "xhr",
      method: "POST",
      outcome: "failed",
      status: 500,
    });
    expect(records[0]?.url).toContain("password=%5BRedacted%5D");
    expect(records[0]).not.toHaveProperty("body");

    const aborted = new FakeXhr();
    aborted.open("GET", "/slow");
    aborted.send();
    expect(aborted.abort()).toBe("abort-result");
    expect(records[1]).toMatchObject({ transport: "xhr", outcome: "aborted" });

    recorder.dispose();
    expect(FakeXhr.prototype.open).toBe(originalOpen);
    expect(FakeXhr.prototype.send).toBe(originalSend);
  });
});

describe("Interaction and navigation collection", () => {
  it("copies safe interaction summaries and only accepts current component attribution", () => {
    const host = new FakeEventHost();
    const records: Readonly<InteractionRecord>[] = [];
    const timeline: Readonly<TimelineRecord>[] = [];
    const element = fakeElement("BUTTON", { id: "submit", role: "button" });
    let attribution: "ok" | "stale" = "ok";
    const component = fakeComponent("component-1");
    const recorder = createInteractionRecorder({
      realm: realm(host),
      interactionSink: sink(records),
      timelineSink: sink(timeline),
      resolveComponent: () =>
        attribution === "ok"
          ? { status: "ok", component }
          : { status: "stale", reason: "invalidated" },
      idFactory: () => `interaction-${records.length}`,
      now: () => 123,
    });
    recorder.install();

    host.emit("click", fakeEvent("click", element, { button: 0 }));
    attribution = "stale";
    host.emit("keydown", fakeEvent("keydown", element, { key: "x" }));

    expect(records[0]).toEqual({
      id: "interaction-0",
      type: "click",
      timestamp: 123,
      componentId: "component-1",
      target: { tagName: "button", role: "button", elementId: "submit" },
      pointerButton: 0,
    });
    expect(records[1]).not.toHaveProperty("componentId");
    expect(records[1]).toMatchObject({ key: "[printable]" });
    expect(records[0]).not.toHaveProperty("event");
    expect(records[0]).not.toHaveProperty("element");
    expect(timeline[0]?.id).toBe(records[0]?.id);
    expect(timeline[0]?.componentId).toBe("component-1");

    recorder.dispose();
    host.emit("click", fakeEvent("click", element));
    expect(records).toHaveLength(2);
  });

  it("captures history and browser navigation while preserving history return values", () => {
    const host = new FakeEventHost();
    const records: Readonly<NavigationRecord>[] = [];
    const originalPush = host.history?.pushState;
    const collector = createNavigationCollector({
      realm: realm(host),
      navigationSink: sink(records),
      idFactory: () => `navigation-${records.length}`,
      now: () => 50,
    });
    collector.install();

    expect(host.history?.pushState({}, "", "/next?token=secret")).toBe("push-result");
    host.emit("popstate", new Event("popstate"));
    expect(records[0]).toMatchObject({ kind: "push-state", timestamp: 50 });
    expect(records[0]?.url).toContain("token=%5BRedacted%5D");
    expect(records[1]).toMatchObject({ kind: "pop-state" });

    collector.dispose();
    expect(host.history?.pushState).toBe(originalPush);
  });
});

describe("Combined lifecycle", () => {
  it("treats install after disposal as a no-op even when no browser realm exists", () => {
    const collector = createErrorCollector();
    collector.dispose();
    expect(() => collector.install()).not.toThrow();
    expect(collector.installed).toBe(false);
  });

  it("installs once, rolls back the whole realm on failure, and disposes repeatedly", () => {
    const host = new FakeEventHost();
    host.throwOnAdd = "change";
    const originalConsole = host.console?.error;
    const originalFetch = host.fetch;
    const collectors = createBrowserCollectors({ realm: realm(host) });
    expect(collectors).not.toHaveProperty("errors");
    expect(collectors).not.toHaveProperty("network");
    expect(collectors).not.toHaveProperty("interactions");
    expect(collectors).not.toHaveProperty("navigation");
    expect(() => collectors.install()).toThrow("cannot add change");
    expect(collectors.installed).toBe(false);
    expect(host.console?.error).toBe(originalConsole);
    expect(host.fetch).toBe(originalFetch);
    expect([...host.listeners.values()].every((listeners) => listeners.size === 0)).toBe(true);
    collectors.dispose();
    collectors.dispose();
  });
});

function fakeEvent(type: string, target: Element, fields: Record<string, unknown> = {}): Event {
  const event = Object.assign(new Event(type), fields);
  Object.defineProperty(event, "target", { configurable: true, value: target });
  return event;
}

function fakeElement(tagName: string, attributes: Record<string, string>): Element {
  return {
    nodeType: 1,
    tagName,
    getAttribute(name: string) {
      return attributes[name] ?? null;
    },
  } as unknown as Element;
}

function fakeComponent(id: string): ComponentIndexRecord {
  return {
    id,
    useSiteId: "use-site",
    displayName: "Button",
    childrenIds: [],
    flags: {},
    lastSeenAt: 1,
  };
}

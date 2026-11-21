import {describe, expect, it, vi} from "vitest";
import {createBrowserDevtoolsTransport} from "../../../src/inspection/transport/index.js";

const binding = {role: "client", profile: "durable-v1", projectId: "approved-project", origin: "https://app.example"} as const;

describe("authenticated native endpoint selection", () => {
  it("accepts a deep role endpoint before acquisition and snapshots independent scope", () => {
    const acquireTicket = vi.fn();
    const transport = createBrowserDevtoolsTransport({url: "wss://service.example/team/tools/inspect/client", authentication: {binding, acquireTicket}});
    expect(acquireTicket).not.toHaveBeenCalled();
    expect(transport.getConnectionSnapshot().authentication).toBeNull();
    transport.dispose();
  });

  it.each([
    "wss://service.example/team/tools/inspect/runtime",
    "wss://service.example/team/tools/inspect/client?token=x",
    "wss://service.example/team/../client",
    "wss://service.example/team/%2e%2e/client",
    "wss://service.example/team/./client",
    "wss://service.example/team/%2E./client",
    "wss://service.example/team/.%2e/client",
    "wss://service.example/team\\..\\client",
    "wss://service.example/team/\t/client",
    "wss://service.example/team//client",
    "ws://service.example/team/client",
  ])("refuses %s before ticket acquisition or socket creation", url => {
    const acquireTicket = vi.fn();
    const webSocketFactory = vi.fn();
    expect(() => createBrowserDevtoolsTransport({url, webSocketFactory, authentication: {binding, acquireTicket}})).toThrow();
    expect(acquireTicket).not.toHaveBeenCalled();
    expect(webSocketFactory).not.toHaveBeenCalled();
  });
});

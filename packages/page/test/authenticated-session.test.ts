/** @aiPurpose Verify authenticated Page discovery never falls back or publishes foreign/stale Runtime authority. */
import {expect, it, vi} from "vitest";
import {PROTOCOL_VERSION, RPC_METHODS} from "@dancingai/inspection-contracts/protocol";
import type {DevtoolsAuthenticatedAuthority} from "@dancingai/api/inspection/transport";
import type {PageInspectionHostBridge, PageInspectionTransport} from "@dancingai/inspection-page/inspection-ui/control";
import {readPageRuntimeSession} from "../src/session-discovery.js";
import {createPageSession} from "../src/v2/session.js";

const origin = "http://127.0.0.1:15298";
const runtime = {binding: {role: "runtime", profile: "durable-v1", projectId: "project", reviewSessionId: "review", origin}, session: {id: "original", projectId: "project", appName: "Page", connectedAt: 1}};
function fixture() {
  let authority: DevtoolsAuthenticatedAuthority | null = {generation: 1, binding: {role: "client", profile: "durable-v1", projectId: "project", origin}, authenticatedAt: Date.now(), expiresAt: Date.now() + 60_000, methods: [RPC_METHODS.listAuthenticatedSessions]};
  const listeners = new Set<() => void>();
  const request = vi.fn(async (request: {method: string}) => request.method === RPC_METHODS.listAuthenticatedSessions ? {sessions: [runtime]} : {protocolVersion: PROTOCOL_VERSION, appName: "Page", componentCount: 0, capabilities: []});
  const transport: PageInspectionTransport = {
    getConnectionSnapshot: () => ({status: "connected", failure: null, authentication: authority}),
    connect: async () => {}, disconnect: async () => {}, request,
    subscribeEvents: () => () => {},
    subscribeConnection: listener => {const notify = () => listener(transport.getConnectionSnapshot()); listeners.add(notify); return () => {listeners.delete(notify);};},
  };
  return {transport, request, authority: () => authority!, setAuthority(value: DevtoolsAuthenticatedAuthority | null) {authority = value; listeners.forEach(notify => notify());}};
}
it("admits the exact host Runtime through canonical authenticated discovery", async () => {
  const f = fixture();
  const bridge = {getSnapshot: () => ({status: "ready", sessionId: "original", sessionEpoch: 1}), subscribe: () => () => {}} as unknown as PageInspectionHostBridge;
  const page = createPageSession(bridge, f.transport);
  await new Promise(resolve => setTimeout(resolve, 0));
  const scope = page.getSnapshot().scope;
  expect(scope?.session).toEqual(runtime.session);
  expect(page.getSnapshot().binding).toBe("ready");
  expect(f.request).toHaveBeenCalledWith({method: RPC_METHODS.listAuthenticatedSessions, params: {}});
  expect(f.request.mock.calls.some(([request]) => request.method === RPC_METHODS.serverListSessions)).toBe(false);
  f.setAuthority(null);
  expect(scope?.isCurrent()).toBe(false);
  expect(page.getSnapshot().scope).toBeNull();
  page.dispose();
});
it.each(["project", "origin", "runtime"])("refuses foreign %s without anonymous fallback", async kind => {
  const f = fixture();
  const foreign = structuredClone(runtime);
  if (kind === "project") {foreign.binding.projectId = "other"; foreign.session.projectId = "other";}
  if (kind === "origin") foreign.binding.origin = "https://other.example";
  if (kind === "runtime") foreign.session.id = "other";
  f.request.mockResolvedValue({sessions: [foreign]});
  await expect(readPageRuntimeSession(f.transport, "original")).rejects.toThrow();
  expect(f.request).toHaveBeenCalledTimes(1);
  expect(f.request.mock.calls[0]?.[0].method).toBe(RPC_METHODS.listAuthenticatedSessions);
});
it("rejects a late response after same-status authority replacement", async () => {
  const f = fixture();
  let reply!: (value: {sessions: typeof runtime[]}) => void;
  f.request.mockImplementation(() => new Promise(resolve => {reply = resolve;}));
  const result = readPageRuntimeSession(f.transport, "original");
  f.setAuthority({...f.authority(), generation: 2});
  reply({sessions: [runtime]});
  await expect(result).rejects.toThrow();
});
it.each(["withdrawn", "expired"])("does not send discovery for %s authority", async kind => {
  const f = fixture();
  f.setAuthority(kind === "withdrawn" ? null : {...f.authority(), expiresAt: Date.now()});
  await expect(readPageRuntimeSession(f.transport, "original")).rejects.toThrow();
  expect(f.request).not.toHaveBeenCalled();
});

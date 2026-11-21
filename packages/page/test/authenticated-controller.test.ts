/** @aiPurpose Exercise Page controller/scope through the real authenticated transport and wire method guards. */
import {expect, it, vi} from "vitest";
import {PROTOCOL_VERSION, RPC_METHODS} from "@dancingai/inspection-contracts/protocol";
import {createBrowserDevtoolsTransport, type DevtoolsWebSocketLike, type DevtoolsWebSocketEventLike} from "@dancingai/api/inspection/transport";
import {createPageInspectionController, type PageInspectionHostBridge} from "@dancingai/inspection-page/inspection-ui/control";
import {createPageSession} from "../src/v2/session.js";

it("prepares Page controller and exact own scope through independent authenticated discovery", async () => {
  const origin = "http://127.0.0.1:15298";
  const binding = {role: "client", profile: "durable-v1", projectId: "project", origin} as const;
  const methods = [RPC_METHODS.listAuthenticatedSessions];
  const sent: string[] = [];
  const listeners = new Map<string, Set<(event: DevtoolsWebSocketEventLike) => void>>();
  const emit = (type: string, event: DevtoolsWebSocketEventLike = {}) => listeners.get(type)?.forEach(listener => listener(event));
  const socket: DevtoolsWebSocketLike = {
    readyState: 0,
    addEventListener(type, listener) {let group = listeners.get(type); if (!group) listeners.set(type, group = new Set()); group.add(listener);},
    removeEventListener(type, listener) {listeners.get(type)?.delete(listener);},
    close() {emit("close");},
    send(raw) {
      const request = JSON.parse(raw); sent.push(request.method);
      let result: unknown;
      if (request.method === RPC_METHODS.authenticate) result = {binding, authenticatedAt: Date.now(), expiresAt: Date.now() + 60_000, methods};
      else if (request.method === RPC_METHODS.listAuthenticatedSessions) result = {sessions: [{binding: {...binding, role: "runtime", reviewSessionId: "review"}, session: {id: "own-runtime", projectId: "project", appName: "Original", connectedAt: 1}}]};
      else if (request.method === RPC_METHODS.serverSetEventAssociation) result = {association: {status: "associated", sessionId: "own-runtime"}};
      else if (request.method === RPC_METHODS.getRuntimeInfo) result = {protocolVersion: PROTOCOL_VERSION, appName: "Original", componentCount: 0, capabilities: ["overlay-inspect", "interaction-control"]};
      else throw new Error("Unexpected or anonymous method: " + request.method);
      queueMicrotask(() => emit("message", {data: JSON.stringify({type: "response", id: request.id, ok: true, result})}));
    },
  };
  const transport = createBrowserDevtoolsTransport({url: "ws://127.0.0.1:5818/client", authentication: {binding, acquireTicket: async () => {const issuedAt = Date.now(); return {binding, ticket: "separate-client-ticket-0000000000000000000000", issuedAt, expiresAt: issuedAt + 30_000};}}, webSocketFactory: () => {queueMicrotask(() => {Object.defineProperty(socket, "readyState", {value: 1}); emit("open");}); return socket;}});
  const bridge: PageInspectionHostBridge = {getSnapshot: () => ({status: "ready", sessionEpoch: 1, sessionId: "own-runtime"}), subscribe: () => () => {}, acquireInteractionControl: vi.fn(), releaseInteractionControl: vi.fn()};
  const controller = createPageInspectionController(bridge, transport);
  const page = createPageSession(bridge, transport);
  try {
    await controller.ready;
    expect(transport.getConnectionSnapshot()).toMatchObject({status: "connected", failure: null});
    await vi.waitFor(() => expect(page.getSnapshot().binding).toBe("ready"));
    expect(controller.getSnapshot().phase).toBe("ready");
    expect(page.getSnapshot().scope?.session.id).toBe("own-runtime");
    expect(page.getSnapshot().scope?.session.projectId).toBe("project");
    expect(sent[0]).toBe(RPC_METHODS.authenticate);
    expect(sent).toContain(RPC_METHODS.listAuthenticatedSessions);
    expect(sent).not.toContain(RPC_METHODS.serverListSessions);
    await expect(transport.request({method: RPC_METHODS.serverListSessions})).rejects.toThrow();
  } finally {page.dispose(); controller.dispose(); transport.dispose();}
});

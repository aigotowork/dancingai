/** Authenticated relay/cancellation mapping; Runtime peers below deliberately do not execute handlers. */
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  isAuthenticatedRuntimeSession,
  parseRpcMessage,
  PROTOCOL_VERSION,
  RPC_EVENTS,
  RPC_METHODS,
  type RpcMessage,
  type RpcRequest,
  type RpcResponse,
} from "@dancingai/inspection-contracts/protocol";
import { describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { createAuthenticatedInspectionBinding, createLocalRepositories } from "../../../../src/inspection/server/index.js";
import { OPERATOR_SECRET, ORIGIN } from "../service-fixtures.js";

class Peer {
  readonly messages: RpcMessage[] = [];
  constructor(readonly socket: WebSocket) {
    socket.on("message", (data) => {
      const parsed = parseRpcMessage(String(data));
      if (!parsed.ok) throw new Error("Expected valid Server frame");
      this.messages.push(parsed.message);
    });
  }
  send(message: RpcMessage): void { this.socket.send(JSON.stringify(message)); }
  response(id: string, occurrence = 0): Promise<RpcResponse> {
    return vi.waitFor(() => {
      const message = this.messages.filter((item) => item.type === "response" && item.id === id)[occurrence];
      if (!message || message.type !== "response") throw new Error(`Waiting for response ${id}`);
      return message;
    });
  }
  request(index: number): Promise<RpcRequest> {
    return vi.waitFor(() => {
      const message = this.messages.filter((item) => item.type === "request")[index];
      if (!message || message.type !== "request") throw new Error("Waiting for forwarded request");
      return message;
    });
  }
  cancel(index: number) {
    return vi.waitFor(() => {
      const message = this.messages.filter((item) => item.type === "event" && item.event === RPC_EVENTS.runtimeCancelRequest)[index];
      if (!message || message.type !== "event") throw new Error("Waiting for Runtime cancellation");
      return message;
    });
  }
  async exchange(request: RpcRequest): Promise<RpcResponse> {
    this.send(request);
    return this.response(request.id);
  }
}
const inventory = { kind: "inventory", components: [], boxes: [], truncated: false };

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "inventory-cancellation-"));
  const binding = createAuthenticatedInspectionBinding({
    mode: "authenticated-local", profile: "durable-v1",
    foundation: { operatorSecret: OPERATOR_SECRET, repositories: createLocalRepositories({ directory }) },
  });
  const sockets: WebSocket[] = [];
  const http = createServer((request, response) => {
    if (!binding.handleRequest(request, response)) response.writeHead(404).end();
  });
  http.on("upgrade", (request, socket, head) => {
    if (!binding.handleUpgrade(request, socket, head)) socket.destroy();
  });
  async function cleanup() {
    for (const socket of sockets) socket.terminate();
    await binding.close();
    http.closeAllConnections();
    await new Promise<void>((resolve) => http.close(() => resolve()));
    await rm(directory, { recursive: true, force: true });
  }
  try {
    await binding.open();
    http.listen(0, "127.0.0.1");
    await once(http, "listening");
    const address = http.address();
    if (!address || typeof address === "string") throw new Error("Expected TCP listener");
    const endpoint = `ws://127.0.0.1:${address.port}`;
    const service = binding.service;
    const operator = service.authenticateOperator(OPERATOR_SECRET);
    const project = await service.projects.create(operator, {
      name: "Scoped cancellation", mutationId: "project", allowedOrigins: [ORIGIN],
    });
    const owner = await service.forProject(operator, project.id);
    const admin = await service.auth.createCredential(owner, {
      principalId: "admin", preset: "admin", issuanceId: "admin",
    });
    const viewer = await service.auth.createCredential(owner, {
      principalId: "viewer", preset: "viewer", issuanceId: "viewer",
    });
    if (admin.status !== "issued" || viewer.status !== "issued") throw new Error("Expected fresh credentials");
    const adminContext = await service.authenticate(admin.token);
    const viewerContext = await service.authenticate(viewer.token);
    const review = await service.reviews.create(adminContext, { label: "Cancellation fixture", mutationId: "review" });
    async function connect(role: "runtime" | "client", targetSessionId?: string) {
      const ticket = await service.auth.issueTicket(
        role === "runtime" ? adminContext : viewerContext,
        role === "runtime"
          ? { role, profile: "durable-v1", origin: ORIGIN, reviewSessionId: review.id }
          : { role, profile: "durable-v1", origin: ORIGIN, ...(targetSessionId === undefined ? {} : { targetSessionId }) },
      );
      const socket = new WebSocket(`${endpoint}/${role}`, { origin: ORIGIN });
      sockets.push(socket);
      const peer = new Peer(socket);
      await once(socket, "open");
      expect(await peer.exchange({
        id: "authenticate", type: "request", method: RPC_METHODS.authenticate,
        params: { protocolVersion: PROTOCOL_VERSION, profile: "durable-v1", role, ticket: ticket.ticket },
      })).toMatchObject({ ok: true });
      return peer;
    }
    async function runtime() {
      const peer = await connect("runtime");
      const registration = { protocolVersion: PROTOCOL_VERSION, role: "runtime" as const, appName: "Controlled cancellation peer" };
      const response = await peer.exchange({ id: "register", type: "request", method: RPC_METHODS.registerAuthenticatedRuntime, params: registration });
      if (!response.ok || !isAuthenticatedRuntimeSession(response.result, { projectId: project.id }, registration)) throw new Error("Expected registered Runtime");
      return { peer, sessionId: response.result.session.id };
    }
    return { connect, runtime, cleanup };
  } catch (error) { await cleanup(); throw error; }
}
function read(sessionId: string, id = "original", requestKey = "key-original"): RpcRequest {
  return { id, type: "request", method: RPC_METHODS.getCancellableComponentInventory, sessionId, params: { requestKey, technical: true } };
}
function cancel(sessionId: string, id: string, requestId = "original", requestKey = "key-original"): RpcRequest {
  return { id, type: "request", method: RPC_METHODS.cancelComponentInventory, sessionId, params: { requestId, requestKey } };
}

describe("authenticated caller-scoped inventory relay", () => {
  it("maps only the owning socket/session/id/key and fences late responses and reused ids", async () => {
    const f = await fixture();
    try {
      const a = await f.runtime();
      const b = await f.runtime();
      const caller = await f.connect("client");
      const other = await f.connect("client");
      caller.send(read(a.sessionId));
      const forwarded = await a.peer.request(0);
      expect(forwarded).toMatchObject({ method: RPC_METHODS.getComponentExploration, sessionId: a.sessionId, params: { kind: "inventory", technical: true }, budget: { timeoutMs: expect.any(Number) } });
      expect(forwarded.id).not.toBe("original");
      expect(forwarded.params).not.toHaveProperty("requestKey");
      for (const [peer, request] of [
        [other, cancel(a.sessionId, "foreign-socket")],
        [caller, cancel(b.sessionId, "foreign-session")],
        [caller, cancel(a.sessionId, "foreign-key", "original", "wrong-key")],
        [caller, cancel(a.sessionId, "foreign-id", "another")],
      ] as const) {
        expect(await peer.exchange(request)).toMatchObject({ ok: true, result: { status: "not-pending" } });
      }
      expect(await caller.exchange(cancel(a.sessionId, "cancel-own"))).toMatchObject({ ok: true, result: { requestId: "original", requestKey: "key-original", status: "requested" } });
      expect(await caller.response("original")).toMatchObject({ ok: false, error: { code: "REQUEST_TIMEOUT", data: { reason: "cancelled", execution: "unknown" } } });
      expect(await a.peer.cancel(0)).toEqual({ type: "event", event: RPC_EVENTS.runtimeCancelRequest, payload: { requestId: forwarded.id } });
      expect(await caller.exchange(cancel(a.sessionId, "cancel-again"))).toMatchObject({ result: { status: "not-pending" } });
      // Reusing an original caller id with a new key cannot be cancelled by a late old key.
      caller.send(read(a.sessionId, "original", "new-key"));
      const replacement = await a.peer.request(1);
      expect(replacement.id).not.toBe(forwarded.id);
      expect(await caller.exchange(cancel(a.sessionId, "late-key"))).toMatchObject({ result: { status: "not-pending" } });
      a.peer.send({ id: forwarded.id, type: "response", ok: true, result: inventory });
      a.peer.send({ id: replacement.id, type: "response", ok: true, result: inventory });
      expect(await caller.response("original", 1)).toMatchObject({ ok: true, result: inventory });
      expect(await caller.exchange(cancel(a.sessionId, "settled", "original", "new-key"))).toMatchObject({ result: { status: "not-pending" } });
      expect(a.peer.messages.filter((item) => item.type === "event" && item.event === RPC_EVENTS.runtimeCancelRequest)).toHaveLength(1);
      expect(b.peer.messages.filter((item) => item.type === "request")).toHaveLength(0);
    } finally { await f.cleanup(); }
  }, 20_000);

  it("rejects invalid opt-in inputs, duplicate live identity, effects and wrong targets", async () => {
    const f = await fixture();
    try {
      const { peer: runtime, sessionId } = await f.runtime();
      const caller = await f.connect("client", sessionId);
      expect(await caller.exchange({ ...read(sessionId), id: "invalid", params: { requestKey: "key", kind: "detail" } })).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
      expect(await caller.exchange({ id: "missing-session", type: "request", method: RPC_METHODS.getCancellableComponentInventory, params: { requestKey: "key" } })).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
      expect(await caller.exchange({ ...cancel(sessionId, "invalid-cancel"), params: { requestId: "original", requestKey: "key", forwardId: "forged" } })).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
      expect(await caller.exchange({ ...read(sessionId), id: "effect", method: "custom.effect" })).toMatchObject({ ok: false, error: { code: "AUTHORIZATION_DENIED" } });
      expect(await caller.exchange({ ...read("not-admitted"), id: "wrong-target" })).toMatchObject({ ok: false, error: { code: "SCOPED_RESOURCE_NOT_FOUND" } });
      caller.send(read(sessionId));
      const forwarded = await runtime.request(0);
      expect(await caller.exchange(read(sessionId, "duplicate-key"))).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
      caller.send(read(sessionId, "original", "different-key"));
      expect(await caller.response("original")).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
      // A summary-shaped success must never cross the new inventory-only wrapper.
      runtime.send({ id: forwarded.id, type: "response", ok: true, result: { kind: "summary", componentId: "c", state: [], events: [] } });
      expect(await caller.response("original", 1)).toMatchObject({ ok: false, error: { code: "INTERNAL_ERROR" } });
      // Legacy requests carry no opt-in key and are ineligible for this control.
      caller.send({ id: "legacy", type: "request", method: RPC_METHODS.getComponentExploration, sessionId, params: { kind: "inventory" } });
      const legacy = await runtime.request(1);
      expect(await caller.exchange(cancel(sessionId, "cannot-cancel-legacy", "legacy"))).toMatchObject({ result: { status: "not-pending" } });
      runtime.send({ id: legacy.id, type: "response", ok: true, result: inventory });
      expect(await caller.response("legacy")).toMatchObject({ ok: true, result: inventory });
      expect(runtime.messages.filter((item) => item.type === "request")).toHaveLength(2);
      expect(runtime.messages.filter((item) => item.type === "event" && item.event === RPC_EVENTS.runtimeCancelRequest)).toHaveLength(0);
    } finally { await f.cleanup(); }
  }, 20_000);

  it("cleans disconnected ownership without granting a replacement socket the old scope", async () => {
    const f = await fixture();
    try {
      const { peer: runtime, sessionId } = await f.runtime();
      const old = await f.connect("client", sessionId);
      old.send(read(sessionId));
      const forwarded = await runtime.request(0);
      old.socket.close();
      expect(await runtime.cancel(0)).toMatchObject({ payload: { requestId: forwarded.id } });
      const replacement = await f.connect("client", sessionId);
      expect(await replacement.exchange(cancel(sessionId, "old-scope"))).toMatchObject({ result: { status: "not-pending" } });
      replacement.send(read(sessionId, "original", "replacement-key"));
      const current = await runtime.request(1);
      runtime.send({ id: forwarded.id, type: "response", ok: true, result: inventory });
      runtime.send({ id: current.id, type: "response", ok: true, result: inventory });
      expect(await replacement.response("original")).toMatchObject({ ok: true, result: inventory });
    } finally { await f.cleanup(); }
  }, 20_000);
});

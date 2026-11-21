import { isCancellableComponentInventoryParams, parseRpcMessage, RPC_METHODS, type RpcRequest } from "@dancingai/inspection-contracts/protocol";
import { describe, expect, it } from "vitest";
import {
  createBrowserDevtoolsTransport,
  type DevtoolsWebSocketEventLike,
  type DevtoolsWebSocketLike,
} from "../../../src/inspection/transport/index.js";

type EventName = "open" | "message" | "close" | "error";
class Socket implements DevtoolsWebSocketLike {
  readyState = 1;
  readonly sent: RpcRequest[] = [];
  readonly listeners = new Map<EventName, Set<(event: DevtoolsWebSocketEventLike) => void>>();
  send(text: string): void {
    const parsed = parseRpcMessage(text);
    if (!parsed.ok || parsed.message.type !== "request") throw new Error("Expected request frame");
    this.sent.push(parsed.message);
  }
  close(): void { this.readyState = 3; this.emit("close", {}); }
  addEventListener(type: EventName, listener: (event: DevtoolsWebSocketEventLike) => void): void {
    const listeners = this.listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }
  removeEventListener(type: EventName, listener: (event: DevtoolsWebSocketEventLike) => void): void {
    this.listeners.get(type)?.delete(listener);
  }
  emit(type: EventName, event: DevtoolsWebSocketEventLike): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
  reply(id: string, result: unknown): void {
    this.emit("message", { data: JSON.stringify({ id, type: "response", ok: true, result }) });
  }
  frame(index: number): RpcRequest {
    const request = this.sent[index];
    if (!request) throw new Error("Expected sent request");
    return request;
  }
}
const inventory = { method: RPC_METHODS.getComponentExploration, sessionId: "session", params: { kind: "inventory" } } as const;
const result = { kind: "inventory", components: [], boxes: [], truncated: false };
function setup() {
  const sockets: Socket[] = [];
  const transport = createBrowserDevtoolsTransport({
    url: "ws://localhost/client",
    webSocketFactory: () => { const socket = new Socket(); sockets.push(socket); return socket; },
  });
  function socket(index = 0) {
    const value = sockets[index];
    if (!value) throw new Error("Expected connected socket");
    return value;
  }
  return { transport, socket };
}

describe("opt-in inventory cancellation port", () => {
  it("keeps unsignalled requests unchanged and rejects preabort or non-inventory without dispatch", async () => {
    const { transport, socket } = setup();
    try {
      await transport.connect();
      expect(transport.inventoryCancellation).toBe("scoped-v1");
      const abort = new AbortController();
      abort.abort();
      await expect(transport.request(inventory, { signal: abort.signal })).rejects.toMatchObject({ stage: "cancel" });
      const active = new AbortController();
      await expect(transport.request({ ...inventory, params: { kind: "summary", componentId: "c" } }, { signal: active.signal })).rejects.toMatchObject({ provenance: "request-validation" });
      await expect(transport.request({ method: RPC_METHODS.getComponentState, sessionId: "session", params: { componentId: "c" } }, { signal: active.signal })).rejects.toMatchObject({ provenance: "request-validation" });
      await expect(transport.request({ ...inventory, sessionId: " session" }, { signal: active.signal })).rejects.toMatchObject({ provenance: "request-validation" });
      expect(socket().sent).toHaveLength(0);
      const legacy = transport.request(inventory);
      expect(socket().frame(0)).toMatchObject(inventory);
      socket().reply(socket().frame(0).id, result);
      await expect(legacy).resolves.toEqual(result);
      for (const technical of [false, true]) {
        const index = socket().sent.length;
        const pending = transport.request(
          { ...inventory, params: { kind: "inventory", technical } },
          { signal: active.signal },
        );
        expect(socket().frame(index)).toMatchObject({
          method: RPC_METHODS.getCancellableComponentInventory,
          params: { requestKey: expect.any(String), technical },
        });
        socket().reply(socket().frame(index).id, result);
        await expect(pending).resolves.toEqual(result);
      }
    } finally { transport.dispose(); }
  });

  it("cancels only the captured tuple once, ignores late results, and keeps other work", async () => {
    const { transport, socket } = setup();
    try {
      await transport.connect();
      const abort = new AbortController();
      const mutableRequest = { ...inventory, sessionId: "session" };
      const stopped = transport.request(mutableRequest, { signal: abort.signal });
      // The host may reuse its input object; cancellation retains the original envelope scope.
      mutableRequest.sessionId = "another-session";
      const rejection = expect(stopped).rejects.toMatchObject({ code: "REQUEST_TIMEOUT", provenance: "transport", stage: "cancel" });
      const original = socket().frame(0);
      expect(original).toMatchObject({ method: RPC_METHODS.getCancellableComponentInventory, sessionId: "session", params: { requestKey: expect.any(String) } });
      expect(original.params).not.toHaveProperty("kind");
      if (!isCancellableComponentInventoryParams(original.params)) throw new Error("Expected scoped inventory params");
      const cancelParams = { requestId: original.id, requestKey: original.params.requestKey };
      const other = transport.request(inventory);
      abort.abort();
      await rejection;
      expect(socket().sent).toHaveLength(3);
      expect(socket().frame(2)).toMatchObject({
        method: RPC_METHODS.cancelComponentInventory, sessionId: "session",
        params: cancelParams,
      });
      expect(socket().frame(2).id).not.toBe(original.id);
      abort.abort();
      expect(socket().sent).toHaveLength(3);
      socket().reply(original.id, result);
      socket().reply(socket().frame(2).id, { ...cancelParams, status: "requested" });
      socket().reply(socket().frame(1).id, result);
      await expect(other).resolves.toEqual(result);
      expect(transport.getConnectionSnapshot().status).toBe("connected");
    } finally { transport.dispose(); }
  });

  it("removes settled and disconnected listeners across replacement sockets", async () => {
    const { transport, socket } = setup();
    try {
      await transport.connect();
      const settled = new AbortController();
      const first = transport.request(inventory, { signal: settled.signal });
      socket().reply(socket().frame(0).id, result);
      await first;
      settled.abort();
      expect(socket().sent).toHaveLength(1);
      const disconnected = new AbortController();
      const old = transport.request(inventory, { signal: disconnected.signal });
      const rejection = expect(old).rejects.toMatchObject({ code: "CONNECTION_CLOSED" });
      await transport.disconnect();
      await rejection;
      await transport.connect();
      disconnected.abort();
      expect(socket().sent).toHaveLength(2);
      expect(socket(1).sent).toHaveLength(0);
      const fresh = new AbortController();
      const current = transport.request({ ...inventory, sessionId: "new-session" }, { signal: fresh.signal });
      const cancelled = expect(current).rejects.toMatchObject({ stage: "cancel" });
      fresh.abort();
      await cancelled;
      expect(socket(1).frame(1)).toMatchObject({ sessionId: "new-session", params: { requestId: socket(1).frame(0).id } });
    } finally { transport.dispose(); }
  });

  it("exposes old Server refusal without fallback or closing the shared connection", async () => {
    const { transport, socket } = setup();
    try {
      await transport.connect();
      const abort = new AbortController();
      const pending = transport.request(inventory, { signal: abort.signal });
      const refusal = expect(pending).rejects.toMatchObject({ code: "METHOD_NOT_FOUND", provenance: "remote-protocol" });
      socket().emit("message", { data: JSON.stringify({ id: socket().frame(0).id, type: "response", ok: false, error: { code: "METHOD_NOT_FOUND", message: "Unsupported method" } }) });
      await refusal;
      abort.abort();
      expect(socket().sent).toHaveLength(1);
      expect(transport.getConnectionSnapshot().status).toBe("connected");
    } finally { transport.dispose(); }
  });
});

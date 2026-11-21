import { RPC_METHODS, type RpcRequest, rpcSuccess } from "@dancingai/inspection-contracts/protocol";
import { afterEach, expect, it, vi } from "vitest";
import { type DebugToolsInstance, installDebugTools } from "../../../src/client/index.js";
import { MemoryWebSocket } from "./runtime-ws-wire-harness.js";

let instance: DebugToolsInstance | undefined;
afterEach(() => {
  instance?.dispose();
  instance = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("uses the real transport auth handshake and current original scope through replacement", async () => {
  vi.useFakeTimers();
  const now = 1_000_000;
  vi.setSystemTime(now);
  const binding = {
    profile: "durable-v1",
    role: "runtime",
    projectId: "scope-project",
    reviewSessionId: "review-1",
    origin: "https://app.test",
  } as const;
  vi.stubGlobal("location", { origin: binding.origin });
  const sockets: MemoryWebSocket[] = [];
  vi.stubGlobal(
    "WebSocket",
    class extends MemoryWebSocket {
      constructor() {
        super();
        sockets.push(this);
      }
    },
  );
  const acquireTicket = vi.fn(async () => ({
    binding,
    ticket: `fresh-ticket-${sockets.length}-0123456789abcdef0123456789abcdef`,
    issuedAt: now,
    expiresAt: now + 30_000,
  }));
  instance = installDebugTools({
    appName: "different-app",
    serverUrl: "wss://server.test/runtime",
    authentication: { binding, acquireTicket },
  });
  await flush();
  const first = sockets[0];
  if (first === undefined) {
    await instance.ready;
    throw new Error("Missing first socket");
  }
  await handshake(first, "runtime-1");
  await instance.ready;
  first.receive({
    type: "request",
    id: "proof-1",
    method: RPC_METHODS.proveRuntimeDocument,
    params: { challengeId: "a".repeat(32), issuedAt: now },
  });
  await flush();
  expect(JSON.parse(first.sent.at(-1) ?? "null")).toMatchObject({
    type: "response",
    id: "proof-1",
    ok: true,
    result: { status: "unavailable", projectId: "scope-project", sessionId: "runtime-1" },
  });
  const replacement = instance.reconnect();
  expect(first.readyState).toBe(3);
  await flush();
  const second = sockets[1];
  if (second === undefined) throw new Error("Missing replacement socket");
  await handshake(second, "runtime-2");
  await replacement;
  expect(acquireTicket).toHaveBeenCalledTimes(2);
  expect(read(first, 0).params).not.toEqual(read(second, 0).params);
  second.receive({
    type: "request",
    id: "proof-2",
    method: RPC_METHODS.proveRuntimeDocument,
    params: { challengeId: "b".repeat(32), issuedAt: now },
  });
  await flush();
  expect(JSON.parse(second.sent.at(-1) ?? "null")).toMatchObject({
    id: "proof-2",
    ok: true,
    result: { projectId: "scope-project", sessionId: "runtime-2" },
  });

  async function handshake(socket: MemoryWebSocket, sessionId: string) {
    socket.open();
    const authentication = read(socket, 0);
    expect(authentication.method).toBe(RPC_METHODS.authenticate);
    socket.receive(
      rpcSuccess(authentication.id, {
        binding,
        authenticatedAt: now,
        expiresAt: now + 60_000,
        methods: [RPC_METHODS.registerAuthenticatedRuntime],
      }),
    );
    await flush();
    const registration = read(socket, 1);
    expect(registration.method).toBe(RPC_METHODS.registerAuthenticatedRuntime);
    expect(registration.params).toMatchObject({ appName: "different-app" });
    socket.receive(
      rpcSuccess(registration.id, {
        binding,
        session: {
          id: sessionId,
          projectId: "scope-project",
          appName: "different-app",
          connectedAt: now,
        },
      }),
    );
    await flush();
  }
});

function read(socket: MemoryWebSocket, index: number): RpcRequest {
  return JSON.parse(socket.sent[index] ?? "null") as RpcRequest;
}
async function flush() {
  for (let index = 0; index < 30; index += 1) await Promise.resolve();
}

import { type RpcRequest, rpcSuccess } from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus } from "@dancingai/inspection/core";
import {
  connectRuntimeToServer,
  type RuntimeWsConnection,
  type WebSocketEventLike,
  type WebSocketLike,
} from "@dancingai/inspection/transport";
import { expect, vi } from "vitest";

export interface RuntimeWsWireHarness {
  readonly connection: RuntimeWsConnection;
  register(): Promise<void>;
  receive(message: unknown): void;
  read<T>(index: number): T;
  waitForSent(count: number): Promise<void>;
}

export function createRuntimeWsWireHarness(
  bus: ComponentDebugBus,
  sessionId: string,
): RuntimeWsWireHarness {
  const socket = new MemoryWebSocket();
  const connection = connectRuntimeToServer({
    url: "ws://localhost:5188/runtime",
    bus,
    webSocketFactory: () => socket,
  });

  return {
    connection,
    async register(): Promise<void> {
      socket.open();
      const registration = read<RpcRequest>(0);
      socket.receive(
        rpcSuccess(registration.id, {
          id: sessionId,
          projectId: "checkout",
          appName: "checkout",
          connectedAt: 1,
        }),
      );
      await connection.ready;
    },
    receive(message): void {
      socket.receive(message);
    },
    read,
    async waitForSent(count): Promise<void> {
      await vi.waitFor(() => expect(socket.sent).toHaveLength(count));
    },
  };

  function read<T>(index: number): T {
    const message = socket.sent[index];
    if (message === undefined) throw new Error(`Missing wire message at index ${index}`);
    return JSON.parse(message) as T;
  }
}

export class MemoryWebSocket implements WebSocketLike {
  readyState = 0;
  readonly sent: string[] = [];
  readonly #listeners = new Map<string, Array<(event: WebSocketEventLike) => void>>();

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = 3;
    this.#emit("close", {});
  }

  addEventListener(
    type: "open" | "message" | "close" | "error",
    listener: (event: WebSocketEventLike) => void,
  ): void {
    const listeners = this.#listeners.get(type) ?? [];
    listeners.push(listener);
    this.#listeners.set(type, listeners);
  }

  open(): void {
    this.readyState = 1;
    this.#emit("open", {});
  }

  receive(message: unknown): void {
    // Incoming requests model a v5 Server, which always supplies a bounded budget.
    if (
      typeof message === "object" &&
      message !== null &&
      "type" in message &&
      message.type === "request"
    ) {
      message = { budget: { timeoutMs: 10_000, expiresAt: Date.now() + 10_000 }, ...message };
    }
    this.#emit("message", { data: JSON.stringify(message) });
  }

  #emit(type: string, event: WebSocketEventLike): void {
    for (const listener of this.#listeners.get(type) ?? []) listener(event);
  }
}

import type { WebSocketEventLike, WebSocketLike } from "../../../src/transport/index.js";

export class MemoryWebSocket implements WebSocketLike {
  readyState = 0;
  readonly sent: string[] = [];
  readonly closes: Array<{ code?: number; reason?: string }> = [];
  sendError: Error | undefined;
  readonly #listeners = new Map<string, Array<(event: WebSocketEventLike) => void>>();

  send(data: string): void {
    if (this.sendError) throw this.sendError;
    this.sent.push(data);
  }

  close(code?: number, reason?: string): void {
    this.closes.push({
      ...(code === undefined ? {} : { code }),
      ...(reason === undefined ? {} : { reason }),
    });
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
    // Model the v5 Server: raw/malformed and missing-budget tests use receiveData instead.
    if (
      typeof message === "object" &&
      message !== null &&
      "type" in message &&
      message.type === "request"
    ) {
      message = { budget: { timeoutMs: 10_000, expiresAt: Date.now() + 10_000 }, ...message };
    }
    this.#emit("message", {
      data: typeof message === "string" ? message : JSON.stringify(message),
    });
  }

  receiveData(data: unknown): void {
    this.#emit("message", { data });
  }

  serverClose(): void {
    this.readyState = 3;
    this.#emit("close", {});
  }

  #emit(type: string, event: WebSocketEventLike): void {
    for (const listener of this.#listeners.get(type) ?? []) listener(event);
  }
}

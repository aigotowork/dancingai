import {
  AUTHENTICATION_DEADLINE_MS,
  type ComponentExplorationParams,
  isJsonValue,
  isComponentExplorationParams,
  isSaasMethod,
  type JsonValue,
  parseRpcMessage,
  RPC_METHODS,
  type RpcContractMethod,
  type RpcRequest,
} from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsAuthenticationOptions } from "./authentication/contracts.js";
import {
  acquireFreshTicket,
  authenticationFailure,
  captureAuthentication,
  type PreparedTicket,
  readAuthenticationResponse,
} from "./authentication/validation.js";
import {
  type DevtoolsConnectionSnapshot,
  type DevtoolsTransport,
  DevtoolsTransportError,
  type DevtoolsTransportFailure,
  type DevtoolsTransportRequest,
  type DevtoolsRequestOptions,
} from "./contracts.js";
import { DevtoolsMessageReader } from "./message-reader.js";

const WEB_SOCKET_OPEN = 1;
const MAX_PENDING_REQUESTS = 128;
const MAX_TIMER_MS = 2_147_483_647;
type SocketEvent = "open" | "message" | "close" | "error";

export interface DevtoolsWebSocketEventLike {
  readonly data?: unknown;
}

export interface DevtoolsWebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: SocketEvent, listener: (event: DevtoolsWebSocketEventLike) => void): void;
  removeEventListener?(
    type: SocketEvent,
    listener: (event: DevtoolsWebSocketEventLike) => void,
  ): void;
}

export type DevtoolsWebSocketFactory = (url: string) => DevtoolsWebSocketLike;

export interface BrowserDevtoolsTransportOptions {
  readonly url: string;
  readonly webSocketFactory?: DevtoolsWebSocketFactory;
  readonly requestTimeoutMs?: number;
  /** Trusted in-memory supplier; omitted preserves legacy local transport. */
  readonly authentication?: DevtoolsAuthenticationOptions;
  /** Total acquisition/socket-open deadline; default 10 seconds, maximum 30 seconds. */
  readonly connectTimeoutMs?: number;
}

export interface BrowserDevtoolsTransport extends DevtoolsTransport {
  dispose(): void;
}

interface PendingRequest {
  readonly removeAbortListener?: () => void;
  readonly generation: number;
  readonly method: string;
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

interface ConnectAttempt {
  readonly generation: number;
  readonly promise: Promise<void>;
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
}

/**
 * @aiPurpose Create a development-only browser connection with envelope validation and unknown domain results.
 * @aiUsage Guard request results before use; authenticated readiness belongs to the current connection snapshot.
 */
export function createBrowserDevtoolsTransport(
  options: BrowserDevtoolsTransportOptions,
): BrowserDevtoolsTransport {
  return new DefaultBrowserDevtoolsTransport(options);
}

class DefaultBrowserDevtoolsTransport implements BrowserDevtoolsTransport {
  readonly inventoryCancellation = "scoped-v1" as const;
  readonly #url: string;
  readonly #createSocket: DevtoolsWebSocketFactory;
  readonly #requestTimeoutMs: number;
  readonly #connectTimeoutMs: number;
  readonly #authentication: DevtoolsAuthenticationOptions | undefined;
  readonly #connectionListeners = new Set<(snapshot: DevtoolsConnectionSnapshot) => void>();
  readonly #eventListeners = new Set<Parameters<DevtoolsTransport["subscribeEvents"]>[0]>();
  readonly #pending = new Map<string, PendingRequest>();
  #snapshot: DevtoolsConnectionSnapshot = { status: "disconnected", failure: null };
  #socket: DevtoolsWebSocketLike | null = null;
  #connectAttempt: ConnectAttempt | null = null;
  #generation = 0;
  #requestSequence = 0;
  #disposed = false;
  #abort: AbortController | null = null;
  #deadline: ReturnType<typeof setTimeout> | undefined;
  #expiry: ReturnType<typeof setTimeout> | undefined;
  #reader: DevtoolsMessageReader | null = null;
  #detach: (() => void) | null = null;
  #authenticationRequest: { id: string; ticket: PreparedTicket; sent: boolean } | null = null;

  constructor(options: BrowserDevtoolsTransportOptions) {
    const endpoint = options.url;
    // Canonical path validation needs the supplied spelling before URL removes dot segments.
    this.#authentication =
      options.authentication === undefined
        ? undefined
        : captureAuthentication(options.authentication, endpoint);
    this.#url = normalizeWebSocketUrl(endpoint);
    this.#requestTimeoutMs = readTimeout(
      options.requestTimeoutMs,
      "requestTimeoutMs",
      MAX_TIMER_MS,
    );
    this.#connectTimeoutMs = readTimeout(options.connectTimeoutMs, "connectTimeoutMs", 30_000);
    if (this.#authentication) this.#snapshot = { ...this.#snapshot, authentication: null };
    this.#createSocket = options.webSocketFactory ?? ((url) => new globalThis.WebSocket(url));
  }

  getConnectionSnapshot(): DevtoolsConnectionSnapshot {
    this.#expireIfNeeded();
    return cloneSnapshot(this.#snapshot);
  }

  connect(): Promise<void> {
    this.#assertActive();
    this.#expireIfNeeded();
    if (this.#snapshot.status === "connected") return Promise.resolve();
    if (this.#connectAttempt) return this.#connectAttempt.promise;
    const generation = ++this.#generation;
    let resolveAttempt!: () => void;
    let rejectAttempt!: (error: Error) => void;
    const promise = new Promise<void>((resolve, reject) => {
      resolveAttempt = resolve;
      rejectAttempt = reject;
    });
    this.#connectAttempt = { generation, promise, resolve: resolveAttempt, reject: rejectAttempt };
    const abort = new AbortController();
    this.#abort = abort;
    this.#setDeadline(generation, this.#connectTimeoutMs);
    this.#setConnection({ status: "connecting", failure: null });
    if (!this.#isGeneration(generation)) return promise;
    if (this.#authentication) void this.#acquireAndOpen(generation, abort.signal);
    else this.#openSocket(generation);
    return promise;
  }

  async #acquireAndOpen(generation: number, signal: AbortSignal): Promise<void> {
    const authentication = this.#authentication;
    if (!authentication) return;
    let ticket: PreparedTicket;
    try {
      ticket = await acquireFreshTicket(authentication, signal);
    } catch (error) {
      if (this.#isGeneration(generation))
        this.#endCurrentConnection(
          error instanceof DevtoolsTransportError
            ? error.failure
            : authenticationFailure("ticket-acquisition"),
          1011,
        );
      return;
    }
    if (!this.#isGeneration(generation)) return;
    this.#authenticationRequest = {
      id: `devtools_auth_${++this.#requestSequence}`,
      ticket,
      sent: false,
    };
    this.#openSocket(generation);
  }

  #openSocket(generation: number): void {
    let socket: DevtoolsWebSocketLike;
    try {
      socket = this.#createSocket(this.#url);
    } catch {
      if (this.#isGeneration(generation))
        this.#endCurrentConnection(
          transportFailure("DevTools WebSocket could not connect", "connect"),
        );
      return;
    }
    if (!this.#isGeneration(generation)) {
      safeClose(socket, 1000);
      return;
    }
    this.#socket = socket;
    const reader = new DevtoolsMessageReader(
      (text) => this.#handleMessage(socket, generation, text),
      () =>
        this.#failCurrent(
          socket,
          generation,
          protocolFailure("Invalid or unavailable DevTools message"),
        ),
    );
    this.#reader = reader;
    let opened = false;
    const open = (): void => {
      if (opened) return;
      opened = true;
      this.#handleOpen(socket, generation);
    };
    const handlers: Record<SocketEvent, (event: DevtoolsWebSocketEventLike) => void> = {
      open,
      message: (event) => {
        if (this.#isCurrent(socket, generation)) reader.enqueue(event.data);
      },
      close: () => this.#failCurrent(socket, generation, connectionClosedFailure()),
      error: () =>
        this.#failCurrent(
          socket,
          generation,
          transportFailure("DevTools WebSocket failed", "close"),
        ),
    };
    this.#detach = () => {
      for (const type of Object.keys(handlers) as SocketEvent[])
        socket.removeEventListener?.(type, handlers[type]);
    };
    try {
      for (const type of Object.keys(handlers) as SocketEvent[])
        socket.addEventListener(type, handlers[type]);
      if (socket.readyState === WEB_SOCKET_OPEN) open();
    } catch {
      this.#failCurrent(
        socket,
        generation,
        transportFailure("DevTools WebSocket could not connect", "connect"),
      );
    }
  }

  disconnect(): Promise<void> {
    if (!this.#disposed) this.#endCurrentConnection(null, 1000, "devtools disconnected");
    return Promise.resolve();
  }

  request<M extends RpcContractMethod>(
    request: DevtoolsTransportRequest<M>,
    options?: DevtoolsRequestOptions,
  ): Promise<unknown> {
    this.#assertActive();
    this.#expireIfNeeded();
    const socket = this.#socket;
    const generation = this.#generation;
    if (
      this.#snapshot.status !== "connected" ||
      socket === null ||
      socket.readyState !== WEB_SOCKET_OPEN
    ) {
      return Promise.reject(new DevtoolsTransportError(connectionClosedFailure()));
    }
    if (request.params !== undefined && !isJsonValue(request.params))
      return Promise.reject(new DevtoolsTransportError(requestValidationFailure()));
    const authority = this.#snapshot.authentication;
    if (
      authority &&
      (request.method === RPC_METHODS.serverListSessions ||
        (isSaasMethod(request.method) && !authority.methods.includes(request.method)) ||
        (request.sessionId !== undefined &&
          authority.binding.targetSessionId !== undefined &&
          request.sessionId !== authority.binding.targetSessionId) ||
        (request.method === RPC_METHODS.serverSetEventAssociation &&
          authority.binding.targetSessionId !== undefined &&
          typeof request.params === "object" &&
          request.params !== null &&
          "sessionId" in request.params &&
          request.params.sessionId !== authority.binding.targetSessionId))
    )
      return Promise.reject(new DevtoolsTransportError(requestValidationFailure()));
    if (this.#pending.size >= MAX_PENDING_REQUESTS)
      return Promise.reject(
        new DevtoolsTransportError(
          transportFailure("DevTools pending request limit reached", "send"),
        ),
      );
    const signal = options?.signal;
    const inventoryParams =
      signal && request.method === RPC_METHODS.getComponentExploration
        ? readInventoryParams(request.params)
        : undefined;
    if (
      signal &&
      (inventoryParams === undefined ||
        typeof request.sessionId !== "string" ||
        request.sessionId.trim() !== request.sessionId ||
        !request.sessionId ||
        request.sessionId.length > 256 ||
        request.sessionId.includes("\0"))
    )
      return Promise.reject(new DevtoolsTransportError(requestValidationFailure()));
    const cancelled = () => new DevtoolsTransportError({
      code: "REQUEST_TIMEOUT",
      message: "Inventory cancellation requested; remote work may still be completing",
      provenance: "transport",
      stage: "cancel",
    });
    if (signal?.aborted) return Promise.reject(cancelled());
    const params = request.params as JsonValue | undefined;
    let requestKey: string | undefined;
    if (signal) {
      try {
        const words = globalThis.crypto.getRandomValues(new Uint32Array(4));
        requestKey = `inventory_${Array.from(words, (word) => word.toString(16).padStart(8, "0")).join("")}`;
      } catch {
        return Promise.reject(new DevtoolsTransportError(
          transportFailure("Scoped inventory identity is unavailable", "send"),
        ));
      }
    }
    const technical = inventoryParams?.technical;
    const id = `devtools_${++this.#requestSequence}`;
    const envelope: RpcRequest = {
      id,
      type: "request",
      method: requestKey === undefined ? request.method : RPC_METHODS.getCancellableComponentInventory,
      ...(requestKey === undefined
        ? (params === undefined ? {} : { params })
        : { params: { requestKey, ...(technical === undefined ? {} : { technical }) } }),
      ...(request.sessionId === undefined ||
      request.method === RPC_METHODS.serverSetEventAssociation
        ? {}
        : { sessionId: request.sessionId }),
    };
    return new Promise<unknown>((resolve, reject) => {
      let sent = false;
      const abort = () => {
        if (!this.#pending.has(id) || !this.#isCurrent(socket, generation)) return;
        this.#rejectPending(id, cancelled());
        if (!sent || requestKey === undefined || socket.readyState !== WEB_SOCKET_OPEN) return;
        // This is a caller-owned Server command, never a forged Runtime control event.
        try {
          socket.send(JSON.stringify({
            id: `devtools_${++this.#requestSequence}`,
            type: "request",
            method: RPC_METHODS.cancelComponentInventory,
            sessionId: envelope.sessionId,
            params: { requestId: id, requestKey },
          }));
        } catch {
          // Local cancellation is not a delivery or remote-settlement guarantee.
        }
      };
      const timer = setTimeout(() => {
        this.#rejectPending(
          id,
          new DevtoolsTransportError({
            code: "REQUEST_TIMEOUT",
            message: "DevTools request timed out",
            provenance: "transport",
            stage: "timeout",
          }),
        );
      }, this.#requestTimeoutMs);
      this.#pending.set(id, {
        ...(signal ? { removeAbortListener: () => signal.removeEventListener("abort", abort) } : {}),
        generation,
        method: request.method,
        resolve,
        reject,
        timer,
      });
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) {
        abort();
        return;
      }
      try {
        sent = true;
        socket.send(JSON.stringify(envelope));
      } catch {
        this.#failCurrent(
          socket,
          generation,
          transportFailure("DevTools WebSocket send failed", "send"),
        );
      }
    });
  }

  subscribeConnection(listener: (snapshot: DevtoolsConnectionSnapshot) => void): () => void {
    this.#assertActive();
    this.#connectionListeners.add(listener);
    return () => this.#connectionListeners.delete(listener);
  }

  subscribeEvents(listener: Parameters<DevtoolsTransport["subscribeEvents"]>[0]): () => void {
    this.#assertActive();
    this.#eventListeners.add(listener);
    return () => this.#eventListeners.delete(listener);
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#endCurrentConnection(null, 1000, "devtools disposed");
    this.#connectionListeners.clear();
    this.#eventListeners.clear();
  }

  #handleOpen(socket: DevtoolsWebSocketLike, generation: number): void {
    if (!this.#isCurrent(socket, generation) || this.#snapshot.status !== "connecting") return;
    const auth = this.#authenticationRequest;
    if (this.#authentication) {
      if (!auth || Date.now() >= auth.ticket.expiresAt) {
        this.#failCurrent(socket, generation, authenticationFailure("invalid-ticket"));
        return;
      }
      this.#setDeadline(generation, AUTHENTICATION_DEADLINE_MS);
      auth.sent = true;
      try {
        socket.send(
          JSON.stringify({
            id: auth.id,
            type: "request",
            method: RPC_METHODS.authenticate,
            params: auth.ticket.params,
          }),
        );
      } catch {
        this.#failCurrent(
          socket,
          generation,
          transportFailure("DevTools authentication send failed", "send"),
        );
      }
      return;
    }
    this.#publishReady(generation, { status: "connected", failure: null });
  }

  #handleMessage(socket: DevtoolsWebSocketLike, generation: number, text: string): void {
    this.#expireIfNeeded();
    if (!this.#isCurrent(socket, generation)) return;
    const parsed = parseRpcMessage(text);
    if (!parsed.ok) {
      this.#failCurrent(socket, generation, protocolFailure("Invalid DevTools message"));
      return;
    }
    const message = parsed.message;
    if (this.#snapshot.status !== "connected") {
      const auth = this.#authenticationRequest;
      if (!this.#authentication || !auth?.sent) {
        this.#failCurrent(socket, generation, protocolFailure("Message before readiness"));
        return;
      }
      try {
        const authority = readAuthenticationResponse(
          message,
          auth.id,
          auth.ticket,
          this.#authentication,
          generation,
        );
        this.#authenticationRequest = null;
        this.#armExpiry(generation, authority.expiresAt);
        this.#publishReady(generation, {
          status: "connected",
          failure: null,
          authentication: authority,
        });
      } catch (error) {
        this.#failCurrent(
          socket,
          generation,
          error instanceof DevtoolsTransportError
            ? error.failure
            : authenticationFailure("invalid-response"),
        );
      }
      return;
    }
    if (message.type === "response") {
      const waiting = this.#pending.get(message.id);
      if (!waiting || waiting.generation !== generation) return;
      this.#pending.delete(message.id);
      clearTimeout(waiting.timer);
      waiting.removeAbortListener?.();
      if (message.ok) waiting.resolve(message.result);
      else
        waiting.reject(
          new DevtoolsTransportError({
            code: message.error.code,
            message: this.#authentication ? "DevTools request was rejected" : message.error.message,
            provenance: "remote-protocol",
            stage: "remote-rejection",
          }),
        );
      return;
    }
    if (message.type === "event") {
      const target = this.#snapshot.authentication?.binding.targetSessionId;
      if (target !== undefined && message.sessionId !== target) {
        this.#failCurrent(
          socket,
          generation,
          protocolFailure("Event outside authenticated target"),
        );
        return;
      }
      for (const listener of this.#eventListeners) {
        if (!this.#isCurrent(socket, generation)) break;
        try {
          listener(message);
        } catch {
          /* Isolate observers. */
        }
      }
      return;
    }
    this.#failCurrent(
      socket,
      generation,
      protocolFailure("Server-originated requests are not supported"),
    );
  }

  #publishReady(generation: number, snapshot: DevtoolsConnectionSnapshot): void {
    const attempt = this.#connectAttempt;
    this.#connectAttempt = null;
    clearTimeout(this.#deadline);
    this.#deadline = undefined;
    this.#setConnection(snapshot);
    if (attempt?.generation === generation) {
      if (this.#isGeneration(generation) && this.#snapshot.status === "connected")
        attempt.resolve();
      else attempt.reject(new DevtoolsTransportError(connectionClosedFailure()));
    }
  }

  #setDeadline(generation: number, delay: number): void {
    clearTimeout(this.#deadline);
    this.#deadline = setTimeout(() => {
      if (this.#isGeneration(generation))
        this.#endCurrentConnection(
          this.#authentication
            ? authenticationFailure("deadline")
            : {
                code: "REQUEST_TIMEOUT",
                message: "DevTools connection timed out",
                provenance: "transport",
                stage: "connect",
              },
          1011,
        );
    }, delay);
  }

  #armExpiry(generation: number, expiresAt: number): void {
    clearTimeout(this.#expiry);
    this.#expiry = setTimeout(
      () => {
        if (!this.#isGeneration(generation)) return;
        if (!this.#expireIfNeeded()) this.#armExpiry(generation, expiresAt);
      },
      Math.min(MAX_TIMER_MS, Math.max(1, expiresAt - Date.now())),
    );
  }

  #expireIfNeeded(): boolean {
    const authority = this.#snapshot.authentication;
    if (authority && Date.now() >= authority.expiresAt) {
      this.#endCurrentConnection(authenticationFailure("expired"), 1000);
      return true;
    }
    return false;
  }

  #failCurrent(
    socket: DevtoolsWebSocketLike,
    generation: number,
    failure: DevtoolsTransportFailure,
  ): void {
    if (this.#isCurrent(socket, generation)) this.#endCurrentConnection(failure, 1011);
  }

  /** Clear all owned state before calling host-controlled abort, close or notification callbacks. */
  #endCurrentConnection(
    failure: DevtoolsTransportFailure | null,
    closeCode?: number,
    closeReason = "devtools connection closed",
  ): void {
    const socket = this.#socket;
    const abort = this.#abort;
    const detach = this.#detach;
    const reader = this.#reader;
    const attempt = this.#connectAttempt;
    this.#generation += 1;
    this.#socket = null;
    this.#abort = null;
    this.#detach = null;
    this.#reader = null;
    this.#connectAttempt = null;
    this.#authenticationRequest = null;
    clearTimeout(this.#deadline);
    clearTimeout(this.#expiry);
    this.#deadline = undefined;
    this.#expiry = undefined;
    const error = new DevtoolsTransportError(failure ?? connectionClosedFailure());
    attempt?.reject(error);
    for (const id of [...this.#pending.keys()]) this.#rejectPending(id, error);
    this.#setConnection({ status: "disconnected", failure });
    reader?.dispose();
    try {
      detach?.();
    } catch {
      /* Optional host cleanup is best effort. */
    }
    abort?.abort();
    if (socket && closeCode !== undefined) safeClose(socket, closeCode, closeReason);
    // Reentrant observers may already have started a replacement; never mutate it here.
  }

  #rejectPending(id: string, error: Error): void {
    const waiting = this.#pending.get(id);
    if (!waiting) return;
    this.#pending.delete(id);
    clearTimeout(waiting.timer);
    waiting.removeAbortListener?.();
    waiting.reject(error);
  }

  #setConnection(value: DevtoolsConnectionSnapshot): void {
    const snapshot =
      this.#authentication && value.authentication === undefined
        ? { ...value, authentication: null }
        : value;
    this.#snapshot = cloneSnapshot(snapshot);
    const published = this.#snapshot;
    for (const listener of this.#connectionListeners) {
      if (this.#snapshot !== published) break;
      try {
        listener(cloneSnapshot(published));
      } catch {
        /* Isolate observers. */
      }
    }
  }

  #isGeneration(generation: number): boolean {
    return !this.#disposed && this.#generation === generation;
  }
  #isCurrent(socket: DevtoolsWebSocketLike, generation: number): boolean {
    return this.#isGeneration(generation) && this.#socket === socket;
  }
  #assertActive(): void {
    if (this.#disposed) throw new Error("DevTools WebSocket transport has been disposed");
  }
}

/** Validate untrusted inventory independently of the caller's generic method subset. */
function readInventoryParams(
  value: unknown,
): Extract<ComponentExplorationParams, { kind: "inventory" }> | undefined {
  if (!isComponentExplorationParams(value) || value.kind !== "inventory") return undefined;
  return value;
}

function normalizeWebSocketUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new TypeError("DevTools WebSocket URL must be absolute");
  }
  if (url.protocol !== "ws:" && url.protocol !== "wss:")
    throw new TypeError("DevTools WebSocket URL must use ws: or wss:");
  return url.toString();
}

function readTimeout(value: number | undefined, name: string, maximum: number): number {
  const timeout = value ?? 10_000;
  if (!Number.isFinite(timeout) || timeout <= 0 || timeout > maximum)
    throw new RangeError(`${name} must be positive and at most ${maximum} milliseconds`);
  return timeout;
}

function cloneSnapshot(snapshot: DevtoolsConnectionSnapshot): DevtoolsConnectionSnapshot {
  return { ...snapshot, failure: snapshot.failure === null ? null : { ...snapshot.failure } };
}
function protocolFailure(message: string): DevtoolsTransportFailure {
  return { code: "INVALID_MESSAGE", message, provenance: "remote-protocol", stage: "decode" };
}
function transportFailure(
  message: string,
  stage: "connect" | "send" | "close",
): DevtoolsTransportFailure {
  return { code: "TRANSPORT_ERROR", message, provenance: "transport", stage };
}
function connectionClosedFailure(): DevtoolsTransportFailure {
  return {
    code: "CONNECTION_CLOSED",
    message: "DevTools WebSocket is not connected",
    provenance: "transport",
    stage: "close",
  };
}
function requestValidationFailure(): DevtoolsTransportFailure {
  return {
    code: "INVALID_PARAMS",
    message: "DevTools request is invalid for the current connection",
    provenance: "request-validation",
    stage: "request",
  };
}
function safeClose(
  socket: DevtoolsWebSocketLike,
  code: number,
  reason = "devtools connection closed",
): void {
  try {
    socket.close(code, reason);
  } catch {
    /* Best effort. */
  }
}

import { inspectionWebSocketBasePath } from "@dancingai/inspection-contracts/protocol";
/** @aiPurpose Own one registration epoch, bounded wire requests and terminal cleanup. */
import {
  isRuntimePresence,
  AUTHENTICATION_DEADLINE_MS,
  type AuthenticateParams,
  CONNECTION_ROLES,
  isConnectionTicketCurrent,
  isJsonValue,
  isRpcEvent,
  isRuntimeCancelRequestEvent,
  isRuntimeRegistration,
  isRuntimeSession,
  isSaasResponse,
  PROTOCOL_VERSION,
  parseRpcMessage,
  RPC_EVENTS,
  RPC_METHODS,
  type RpcEvent,
  type RpcRequest,
  type RpcResponse,
  type RuntimeRegistration,
  type RuntimeSession,
  rpcFailure,
} from "@dancingai/inspection-contracts/protocol";
import { createId } from "@dancingai/inspection-contracts/values";
import {
  RpcRemoteError,
  type RuntimeWsAuthenticatedState,
  type RuntimeWsClientOptions,
  type RuntimeWsConnection,
  type WebSocketLike,
} from "../contracts.js";
import { createInboundRequestExecutor } from "../request/inbound-request-executor.js";
import { createRuntimeHandlers, dispatchRuntimeRequest } from "../request/runtime-handlers.js";
import { ConnectionLifecycleObservers } from "./lifecycle-observers.js";
import {
  acceptAuthenticatedRegistration,
  acceptRuntimeAuthentication,
  prepareRuntimeWsAuthentication,
} from "./runtime-authentication.js";

const WEB_SOCKET_OPEN = 1;
const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;
const DEFAULT_INBOUND_REQUEST_TIMEOUT_MS = 10_000;

type ConnectionState =
  | "connecting"
  | "authenticating"
  | "registering"
  | "ready"
  | "closed"
  | "disposed";

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  deadline: number;
  validate?: (response: RpcResponse) => boolean;
}

/**
 * @aiPurpose Connect one Runtime epoch and own its transport request lifetimes.
 * @aiUsage Dispose on epoch replacement; inbound v5 requests require Server-issued budgets.
 */
export function connectRuntimeToServer(options: RuntimeWsClientOptions): RuntimeWsConnection {
  const expectedProjectId = options.expectedProjectId;
  if (
    expectedProjectId !== undefined &&
    (typeof expectedProjectId !== "string" ||
      expectedProjectId.length === 0 ||
      expectedProjectId.length > 256 ||
      expectedProjectId.includes("\0") ||
      expectedProjectId.trim() !== expectedProjectId)
  )
    throw new TypeError(
      "expectedProjectId must be a canonical non-empty string of at most 256 characters",
    );
  const timeoutMs = readRequestTimeout(options.requestTimeoutMs);
  const inboundRequestTimeoutMs = readInboundRequestTimeout(options.inboundRequestTimeoutMs);
  const maxInboundQueuedRequests = options.maxInboundQueuedRequests ?? 64;
  if (!Number.isSafeInteger(maxInboundQueuedRequests) || maxInboundQueuedRequests < 1) {
    throw new RangeError("maxInboundQueuedRequests must be a positive safe integer");
  }
  let bootstrap =
    options.authentication === undefined
      ? undefined
      : prepareRuntimeWsAuthentication(
          options.authentication.ticket,
          options.authentication.binding,
        );
  const authenticatedMode = bootstrap !== undefined;
  if (authenticatedMode) inspectionWebSocketBasePath(options.url, "runtime");
  if (authenticatedMode && options.presence) throw new TypeError("presence is local-only");
  const registration = createRegistration(options);
  if (authenticatedMode && !isRuntimeRegistration(registration)) {
    throw new TypeError("Invalid authenticated runtime registration metadata");
  }
  const createSocket =
    options.webSocketFactory ??
    ((url: string) => new globalThis.WebSocket(url) as unknown as WebSocketLike);
  const socket = createSocket(options.url);
  const handlers = createRuntimeHandlers(options.bus, options.componentQueryReadiness);
  const inboundExecutor = createInboundRequestExecutor({
    timeoutMs: inboundRequestTimeoutMs,
    maxQueuedRequests: maxInboundQueuedRequests,
    dispatch: (request, context) => {
      if (!isCurrent() || (authenticatedMode && state !== "ready")) {
        throw new Error("Runtime connection is not ready");
      }
      return dispatchRuntimeRequest(handlers, request, context);
    },
  });
  const pending = new Map<string, PendingRequest>();
  const lifecycle = new ConnectionLifecycleObservers();
  let state: ConnectionState = "connecting";
  let currentSessionId: string | undefined;
  let authentication: RuntimeWsAuthenticatedState | undefined;
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  let presenceTimer: ReturnType<typeof setInterval> | undefined;
  let lastPresence: string | undefined;
  const openDeadline = bootstrap
    ? Math.min(bootstrap.ticket.expiresAt, Date.now() + AUTHENTICATION_DEADLINE_MS)
    : undefined;
  let openTimer =
    openDeadline === undefined
      ? undefined
      : setTimeout(
          () => failConnection(new Error("Runtime authentication open deadline expired"), true),
          Math.max(0, openDeadline - Date.now()),
        );
  let readySettled = false;
  let resolveReady: (session: RuntimeSession) => void = () => undefined;
  let rejectReady: (error: Error) => void = () => undefined;
  const messageQueue: { data: unknown; receivedAt: number; receivedWallTime: number }[] = [];
  let parsingMessages = false;

  const ready = new Promise<RuntimeSession>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });

  socket.addEventListener("open", () => {
    if (state !== "connecting") return;
    void registerRuntime().catch((error: unknown) => failConnection(asError(error), true));
  });

  socket.addEventListener("message", (event) => {
    if (!isCurrent()) return;
    if (authenticatedMode && state === "connecting") {
      failConnection(new Error("Unexpected message before runtime authentication"), true);
      return;
    }
    if (messageQueue.length >= maxInboundQueuedRequests + 1) {
      failConnection(new Error("Runtime message queue is full"), true);
      return;
    }
    messageQueue.push({
      data: event.data,
      receivedAt: performance.now(),
      receivedWallTime: Date.now(),
    });
    void drainMessages();
  });

  async function drainMessages(): Promise<void> {
    if (parsingMessages) return;
    parsingMessages = true;
    try {
      while (messageQueue.length > 0 && isCurrent()) {
        const next = messageQueue.shift();
        if (next) await handleMessage(next.data, next.receivedAt, next.receivedWallTime);
      }
    } catch (error) {
      failConnection(asError(error), true);
    } finally {
      parsingMessages = false;
    }
  }

  socket.addEventListener("close", () => {
    failConnection(new Error("Runtime connection closed"), false);
  });

  socket.addEventListener("error", () => {
    failConnection(new Error("Runtime connection failed"), true);
  });

  async function authenticateRuntime(): Promise<void> {
    const input = bootstrap;
    bootstrap = undefined;
    clearTimeout(openTimer);
    openTimer = undefined;
    if (
      !input ||
      (openDeadline !== undefined && Date.now() >= openDeadline) ||
      !isConnectionTicketCurrent(input.ticket, Date.now())
    ) {
      throw new Error("Runtime authentication bootstrap expired before opening");
    }
    state = "authenticating";
    const params: AuthenticateParams = {
      protocolVersion: PROTOCOL_VERSION,
      role: CONNECTION_ROLES.runtime,
      profile: input.binding.profile,
      ticket: input.ticket.ticket,
    };
    const result = await sendRequest(
      RPC_METHODS.authenticate,
      params,
      Math.min(timeoutMs, AUTHENTICATION_DEADLINE_MS),
      (response, id) =>
        isSaasResponse(
          response,
          { id, type: "request", method: RPC_METHODS.authenticate, params },
          { projectId: input.binding.projectId, binding: input.binding },
        ),
    );
    if (isTerminal(state)) return;
    authentication = acceptRuntimeAuthentication(result, params, input.ticket);
    scheduleExpiry();
  }

  async function registerRuntime(): Promise<void> {
    if (authenticatedMode) await authenticateRuntime();
    if (!isCurrent()) return;
    state = "registering";
    const authority = authentication;
    const result = authority
      ? await sendRequest(
          RPC_METHODS.registerAuthenticatedRuntime,
          registration,
          timeoutMs,
          (response, id) =>
            isSaasResponse(
              response,
              {
                id,
                type: "request",
                method: RPC_METHODS.registerAuthenticatedRuntime,
                params: registration,
              },
              { projectId: authority.binding.projectId, binding: authority.binding },
            ),
        )
      : await sendRequest(RPC_METHODS.runtimeRegister, registration);
    if (!isCurrent() || state !== "registering") return;
    const session = authority
      ? acceptAuthenticatedRegistration(result, authority, registration)
      : result;
    if (!isRuntimeSession(session)) throw new Error("Server returned an invalid runtime session");
    if (expectedProjectId !== undefined && session.projectId !== expectedProjectId)
      throw new Error("Server-assigned Runtime project does not match expectedProjectId");
    currentSessionId = session.id;
    state = "ready";
    settleReady(session);
    lifecycle.publish(
      Object.freeze({
        state: "ready",
        sessionId: session.id,
        ...(authority ? { authenticated: authority } : {}),
      }),
    );
    if (options.presence && isCurrent()) {
      publishPresence();
      if (isCurrent() && state === "ready") presenceTimer = setInterval(publishPresence, 1_000);
    }
  }

  function publishPresence(): void {
    if (state !== "ready" || !options.presence) return;
    try {
      // JSON projection removes omitted optional browser fields before strict wire validation.
      const value: unknown = JSON.parse(JSON.stringify(options.presence()));
      if (!isRuntimePresence(value) || !isJsonValue(value) || currentSessionId === undefined) return;
      const encoded = JSON.stringify(value);
      if (encoded === lastPresence) return;
      if (sendEnvelope({ type: "event", event: RPC_EVENTS.runtimePresence, sessionId: currentSessionId, payload: value })) lastPresence = encoded;
    } catch { /* Metadata observation never breaks the inspected website. */ }
  }

  function scheduleExpiry(): void {
    if (!authentication) return;
    const remaining = authentication.expiresAt - Date.now();
    if (remaining <= 0) {
      failConnection(new Error("Runtime authentication expired"), true);
      return;
    }
    // Browsers clamp larger delays to a signed 32-bit timer; re-arm long connection leases.
    expiryTimer = setTimeout(scheduleExpiry, Math.min(remaining, 2_147_483_647));
  }

  function isCurrent(): boolean {
    if (isTerminal(state)) return false;
    if (authentication && authentication.expiresAt <= Date.now()) {
      failConnection(new Error("Runtime authentication expired"), true);
      return false;
    }
    return true;
  }

  function sendRequest<TParams>(
    method: string,
    params: TParams,
    requestTimeout = timeoutMs,
    validate?: (response: RpcResponse, id: string) => boolean,
  ): Promise<unknown> {
    if (!isCurrent() || socket.readyState !== WEB_SOCKET_OPEN) {
      return Promise.reject(new Error("Runtime connection is not open"));
    }

    const id = createId("req");
    const request: RpcRequest<TParams> = {
      id,
      type: "request",
      method,
      params,
    };

    return new Promise((resolve, reject) => {
      const deadline = Date.now() + requestTimeout;
      const timer = setTimeout(() => {
        const waiting = pending.get(id);
        if (!waiting) return;
        pending.delete(id);
        waiting.reject(new Error(`RPC request timed out: ${method}`));
      }, requestTimeout);
      pending.set(id, {
        resolve,
        reject,
        timer,
        deadline,
        ...(validate ? { validate: (response: RpcResponse) => validate(response, id) } : {}),
      });

      try {
        socket.send(JSON.stringify(request));
      } catch (error) {
        rejectPending(id, asError(error));
      }
    });
  }

  async function handleMessage(
    data: unknown,
    receivedAt: number,
    receivedWallTime: number,
  ): Promise<void> {
    if (!isCurrent()) return;

    let text: string;
    try {
      text = await messageToString(data);
    } catch (error) {
      if (authenticatedMode && state !== "ready") {
        failConnection(new Error("Invalid runtime authentication message"), true);
        return;
      }
      sendEnvelope(rpcFailure("invalid", "INVALID_MESSAGE", asError(error).message));
      return;
    }

    if (!isCurrent()) return;

    const parsed = parseRpcMessage(text);
    if (!parsed.ok) {
      if (authenticatedMode && state !== "ready") {
        failConnection(new Error("Invalid runtime authentication message"), true);
        return;
      }
      sendEnvelope(rpcFailure("invalid", parsed.error.code, parsed.error.message));
      return;
    }

    if (parsed.message.type === "response") {
      const waiting = pending.get(parsed.message.id);
      if (!waiting) {
        if (authenticatedMode)
          failConnection(new Error("Uncorrelated runtime authentication response"), true);
        return;
      }
      if (
        authenticatedMode &&
        (Date.now() >= waiting.deadline || (waiting.validate && !waiting.validate(parsed.message)))
      ) {
        failConnection(new Error("Invalid or late runtime authentication response"), true);
        return;
      }
      pending.delete(parsed.message.id);
      clearTimeout(waiting.timer);
      if (parsed.message.ok) waiting.resolve(parsed.message.result);
      else waiting.reject(new RpcRemoteError(parsed.message.error));
      return;
    }

    if (authenticatedMode && state !== "ready") {
      failConnection(new Error("Unexpected runtime traffic before authenticated readiness"), true);
      return;
    }

    if (
      parsed.message.type === "event" &&
      parsed.message.event === RPC_EVENTS.runtimeCancelRequest
    ) {
      if (!isRuntimeCancelRequestEvent(parsed.message)) {
        sendEnvelope(rpcFailure("invalid", "INVALID_MESSAGE", "Invalid runtime cancellation"));
        return;
      }
      inboundExecutor.cancel(parsed.message.payload.requestId);
      return;
    }

    if (parsed.message.type === "request") {
      if (!parsed.message.budget) {
        sendEnvelope(
          rpcFailure(parsed.message.id, "INVALID_MESSAGE", "Runtime request requires a budget", {
            execution: "not-started",
          }),
        );
        return;
      }
      void inboundExecutor
        .enqueue(parsed.message, receivedAt, receivedWallTime)
        .then((response) => {
          if (response) sendEnvelope(response);
        })
        .catch((error: unknown) => failConnection(asError(error), true));
    }
  }

  function sendEnvelope(message: RpcResponse | RpcEvent): boolean {
    if (
      !isCurrent() ||
      (authenticatedMode && state !== "ready") ||
      socket.readyState !== WEB_SOCKET_OPEN
    )
      return false;
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch (error) {
      failConnection(asError(error), true);
      return false;
    }
  }

  function rejectPending(id: string, error: Error): void {
    const waiting = pending.get(id);
    if (!waiting) return;
    pending.delete(id);
    clearTimeout(waiting.timer);
    waiting.reject(error);
  }

  function rejectAllPending(error: Error): void {
    for (const id of pending.keys()) rejectPending(id, error);
  }

  function settleReady(session: RuntimeSession): void {
    if (readySettled) return;
    readySettled = true;
    resolveReady(session);
  }

  function rejectReadyOnce(error: Error): void {
    if (readySettled) return;
    readySettled = true;
    rejectReady(error);
  }

  function failConnection(error: Error, closeSocket: boolean): void {
    if (isTerminal(state)) return;
    state = "closed";
    currentSessionId = undefined;
    releaseAuthentication();
    inboundExecutor.dispose();
    handlers.componentQueries.release();
    handlers.custom.clear();
    rejectAllPending(error);
    rejectReadyOnce(error);
    if (closeSocket) safeClose(socket, 1011, "runtime connection failed");
    lifecycle.publish(Object.freeze({ state: "closed" }));
  }

  function releaseAuthentication(): void {
    messageQueue.length = 0;
    bootstrap = undefined;
    authentication = undefined;
    clearTimeout(openTimer);
    clearTimeout(expiryTimer);
    clearInterval(presenceTimer);
    presenceTimer = undefined;
    openTimer = undefined;
    expiryTimer = undefined;
  }

  return {
    ready,
    get sessionId() {
      isCurrent();
      return currentSessionId;
    },
    get authenticated() {
      return isCurrent() && state === "ready" ? authentication : undefined;
    },
    subscribeLifecycle(listener) {
      isCurrent();
      return lifecycle.subscribe(listener);
    },
    registerHandler(method, handler) {
      if (!isCurrent()) return () => undefined;
      handlers.custom.set(method, handler);
      return () => {
        if (handlers.custom.get(method) === handler) handlers.custom.delete(method);
      };
    },
    sendEvent(event, payload) {
      if (!isCurrent() || state !== "ready") return;
      if (payload !== undefined && !isJsonValue(payload)) {
        throw new TypeError("Runtime event payload must be JSON-safe");
      }
      const message: RpcEvent = {
        type: "event",
        event,
        ...(payload === undefined ? {} : { payload }),
        ...(currentSessionId === undefined ? {} : { sessionId: currentSessionId }),
      };
      if (!isRpcEvent(message)) throw new TypeError("Runtime event is not valid");
      sendEnvelope(message);
    },
    dispose() {
      if (state === "disposed") return;
      const shouldClose = state !== "closed";
      state = "disposed";
      currentSessionId = undefined;
      releaseAuthentication();
      inboundExecutor.dispose();
      handlers.componentQueries.release();
      handlers.custom.clear();
      const error = new Error("Runtime connection disposed");
      rejectAllPending(error);
      rejectReadyOnce(error);
      if (shouldClose) safeClose(socket, 1000, "runtime disposed");
      lifecycle.publish(Object.freeze({ state: "disposed" }));
    },
  };
}

function createRegistration(options: RuntimeWsClientOptions): RuntimeRegistration {
  const descriptor = options.bus.getRuntimeInfo();
  const route = options.registration?.route ?? descriptor.route;
  const url = options.registration?.url ?? descriptor.url;
  return {
    role: CONNECTION_ROLES.runtime,
    protocolVersion: PROTOCOL_VERSION,
    appName: options.registration?.appName ?? descriptor.appName,
    ...(route === undefined ? {} : { route }),
    ...(url === undefined ? {} : { url }),
    ...(options.registration?.userAgent === undefined
      ? {}
      : { userAgent: options.registration.userAgent }),
  };
}

function readRequestTimeout(value: number | undefined): number {
  const timeout = value ?? DEFAULT_REQUEST_TIMEOUT_MS;
  if (!Number.isFinite(timeout) || timeout <= 0) {
    throw new RangeError("requestTimeoutMs must be a positive finite number");
  }
  return timeout;
}

function readInboundRequestTimeout(value: number | undefined): number {
  const timeout = value ?? DEFAULT_INBOUND_REQUEST_TIMEOUT_MS;
  if (!Number.isFinite(timeout) || timeout <= 0) {
    throw new RangeError("inboundRequestTimeoutMs must be a positive finite number");
  }
  return timeout;
}

function isTerminal(state: ConnectionState): boolean {
  return state === "closed" || state === "disposed";
}

function safeClose(socket: WebSocketLike, code: number, reason: string): void {
  try {
    socket.close(code, reason);
  } catch {
    // Connection state and pending work are already settled before closing the socket.
  }
}

async function messageToString(data: unknown): Promise<string> {
  if (typeof data === "string") return data;
  if (data instanceof ArrayBuffer) return new TextDecoder().decode(data);
  if (ArrayBuffer.isView(data)) return new TextDecoder().decode(data);
  if (typeof Blob !== "undefined" && data instanceof Blob) return data.text();
  return String(data);
}

function asError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}

import { createInspectionPaths } from "@dancingai/inspection-contracts/protocol";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
/** @aiPurpose Route bounded inspection traffic with socket-owned session authority. */
import {
  isRuntimePresence,
  isComponentSelectedEvent,
  isJsonValue,
  isCancellableComponentInventoryParams,
  isCancellableComponentInventoryResult,
  isCancelComponentInventoryParams,
  isRuntimeRegistration,
  isSetEventAssociationResult,
  MAX_RPC_REQUEST_TIMEOUT_MS,
  parseRpcMessage,
  RPC_EVENTS,
  RPC_METHODS,
  type RpcError,
  type RpcErrorCode,
  type RpcEvent,
  type RpcRequest,
  type RpcRequestBudget,
  type RpcResponse,
  type RuntimeSession,
  rpcFailure,
  rpcSuccess,
  validateOverlayCommandRequest,
  validateSaasRequest,
  validateSetEventAssociationRequest,
} from "@dancingai/inspection-contracts/protocol";
import { createId } from "@dancingai/inspection-contracts/values";
import { WebSocket, WebSocketServer } from "ws";
import { ServerServiceError } from "../domain/service-failure.js";
import type { IssueRpcApplication, RuntimeCallPort } from "../issues/application.js";
import type { RelayAuthorization } from "../transport/contracts.js";
import { failure, serviceError } from "../transport/service-rpc.js";
import { prepareRuntimeReviewRequest, validateRuntimeReviewResult } from "./review-boundary.js";
import type { RuntimeSessionManager } from "./sessions.js";

export interface SessionScopeLifecyclePort {
  registerSession(sessionId: string, projectId: string): void;
  unregisterSession(sessionId: string): void;
  clearSessions(): void;
}

export interface RuntimeRelayOptions {
  readonly basePath?: string;
  readonly authorization?: RelayAuthorization;
  readonly maxPendingRequests?: number;
  readonly sessions: RuntimeSessionManager;
  readonly storageSessions: SessionScopeLifecyclePort;
  readonly issues: IssueRpcApplication;
  readonly defaultProjectId?: string;
  readonly requestTimeoutMs: number;
  readonly maxPayloadBytes: number;
  /** The DebugServer composition root remains the sole start/stop lifecycle authority. */
  readonly isStarted: () => boolean;
}

export interface RuntimeRelay extends RuntimeCallPort {
  handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void;
  stop(): Promise<void>;
}

export class DebugServerRpcError extends Error {
  readonly code: RpcErrorCode;
  readonly data?: unknown;

  constructor(error: RpcError) {
    super(error.message);
    this.name = "DebugServerRpcError";
    this.code = error.code;
    if (error.data !== undefined) this.data = error.data;
  }
}

interface PendingForward {
  readonly inventoryRequestKey?: string;
  readonly client?: WebSocket;
  readonly owner?: WebSocket;
  readonly request: RpcRequest;
  readonly runtimeSocket: WebSocket;
  readonly sessionId: string;
  readonly timer: ReturnType<typeof setTimeout>;
  readonly deadline: number;
  readonly resolve?: (value: unknown) => void;
  readonly reject?: (error: Error) => void;
}

/** Owns the client event-delivery lifecycle, not the Protocol/DevTools transition policy. */
class ClientEventAssociationRegistry {
  readonly #byClient = new Map<WebSocket, string>();

  associate(client: WebSocket, sessionId: string): void {
    this.#byClient.set(client, sessionId);
  }

  isAssociated(client: WebSocket, sessionId: string): boolean {
    return this.#byClient.get(client) === sessionId;
  }

  removeClient(client: WebSocket): void {
    this.#byClient.delete(client);
  }

  removeSession(sessionId: string): void {
    for (const [client, associatedSessionId] of this.#byClient) {
      if (associatedSessionId === sessionId) this.#byClient.delete(client);
    }
  }

  clear(): void {
    this.#byClient.clear();
  }
}

/**
 * Owns WebSocket upgrade dispatch, caller/forward correlation, event delivery and all
 * transport terminal cleanup. It contains no Issue/recovery or HTTP asset policy.
 */
export function createRuntimeRelay(options: RuntimeRelayOptions): RuntimeRelay {
  const paths = createInspectionPaths(options.basePath);
  const runtimeServer = new WebSocketServer({
    noServer: true,
    maxPayload: options.maxPayloadBytes,
  });
  const clientServer = new WebSocketServer({ noServer: true, maxPayload: options.maxPayloadBytes });
  const pending = new Map<string, PendingForward>();
  const associations = new ClientEventAssociationRegistry();

  function connect(socket: WebSocket, role: "runtime" | "client", request: IncomingMessage): void {
    socket.on("close", () => (role === "runtime" ? removeRuntime(socket) : removeClient(socket)));
    socket.on("error", () => (role === "runtime" ? removeRuntime(socket) : removeClient(socket)));
    if (options.authorization && !options.authorization.connected(socket, role, request)) return;
    socket.on("message", (data, binary) => {
      const receivedAt = performance.now();
      const receivedWallTime = Date.now();
      const work = async () => {
        if (options.authorization && binary) {
          socket.terminate();
          return;
        }
        if (role === "runtime") await handleRuntimeMessage(socket, data.toString());
        else await handleClientMessage(socket, data.toString(), receivedAt, receivedWallTime);
      };
      if (options.authorization) options.authorization.receive(socket, work);
      else void work();
    });
  }
  runtimeServer.on("connection", (socket, request) => connect(socket, "runtime", request));
  clientServer.on("connection", (socket, request) => connect(socket, "client", request));

  function send(
    socket: WebSocket,
    message: unknown,
    sessionId?: string,
    fresh?: () => boolean,
  ): boolean {
    return options.authorization
      ? options.authorization.publish(socket, message, sessionId, fresh)
      : sendRaw(socket, message);
  }

  return { handleUpgrade, callRuntime, stop };

  function handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    const pathname = request.url;
    if (
      options.authorization &&
      (request.headers.authorization !== undefined ||
        request.headers["sec-websocket-protocol"] !== undefined)
    ) {
      socket.destroy();
      return;
    }
    const target =
      pathname === paths.runtime ? runtimeServer : pathname === paths.client ? clientServer : undefined;
    if (!target) {
      socket.destroy();
      return;
    }
    try {
      target.handleUpgrade(request, socket, head, (webSocket) => {
        target.emit("connection", webSocket, request);
      });
    } catch {
      socket.destroy();
    }
  }

  async function handleRuntimeMessage(socket: WebSocket, raw: string): Promise<void> {
    const parsed = parseRpcMessage(raw);
    if (!parsed.ok) {
      if (options.authorization) {
        socket.terminate();
        return;
      }
      send(socket, rpcFailure("invalid", parsed.error.code, parsed.error.message));
      return;
    }

    const message = parsed.message;
    if (options.authorization && !(await options.authorization.incoming(socket, message))) return;
    const sessionId = options.sessions.getSessionId(socket);
    if (!sessionId) {
      if (options.authorization) {
        const checked = validateSaasRequest(message, "runtime");
        if (!checked.ok || checked.request.method !== RPC_METHODS.registerAuthenticatedRuntime) {
          send(
            socket,
            failure(message.type === "request" ? message.id : "invalid", serviceError(undefined)),
          );
          return;
        }
        try {
          const result = await options.authorization.register(socket, checked.request.params);
          send(socket, rpcSuccess(checked.request.id, result));
        } catch (error) {
          send(socket, failure(checked.request.id, serviceError(error)));
        }
        return;
      }
      if (message.type !== "request" || message.method !== RPC_METHODS.runtimeRegister) {
        send(
          socket,
          rpcFailure(
            message.type === "request" ? message.id : "unregistered",
            "RUNTIME_NOT_REGISTERED",
            "Runtime must register first",
          ),
        );
        return;
      }
      if (!isRuntimeRegistration(message.params)) {
        send(socket, rpcFailure(message.id, "INVALID_PARAMS", "Invalid runtime registration"));
        return;
      }
      let session: RuntimeSession | undefined;
      try {
        session = options.sessions.addSession(socket, message.params, options.defaultProjectId);
        options.storageSessions.registerSession(session.id, session.projectId);
      } catch (error) {
        if (session) options.sessions.removeSession(session.id);
        const messageText = error instanceof Error ? error.message : "Invalid project scope";
        send(socket, rpcFailure(message.id, "INVALID_PARAMS", messageText));
        return;
      }
      send(socket, rpcSuccess(message.id, session));
      return;
    }

    if (message.type === "response") {
      resolveForward(socket, message);
      return;
    }
    if (message.type === "event") {
      if (message.event === RPC_EVENTS.runtimePresence) {
        // This additive local report never changes authenticated session contracts.
        if (!options.authorization && isRuntimePresence(message.payload) &&
            message.sessionId === sessionId) options.sessions.updatePresence(socket, message.payload);
        return;
      }
      // Cancellation is Server-origin control, never a runtime publication or subscription event.
      if (message.event === RPC_EVENTS.runtimeCancelRequest) return;
      const event: RpcEvent = { ...message, sessionId };
      if (event.event === RPC_EVENTS.componentSelected && !isComponentSelectedEvent(event)) {
        send(socket, rpcFailure("invalid", "INVALID_PARAMS", "Invalid component_selected event"));
        return;
      }
      for (const client of clientServer.clients) {
        if (associations.isAssociated(client, sessionId))
          send(client, event, sessionId, () => associations.isAssociated(client, sessionId));
      }
      return;
    }
    send(
      socket,
      rpcFailure(message.id, "METHOD_NOT_FOUND", "Runtime-originated requests are not supported"),
    );
  }

  async function handleClientMessage(
    socket: WebSocket,
    raw: string,
    receivedAt: number,
    receivedWallTime: number,
  ): Promise<void> {
    const parsed = parseRpcMessage(raw);
    if (!parsed.ok) {
      if (options.authorization) {
        socket.terminate();
        return;
      }
      send(socket, rpcFailure("invalid", parsed.error.code, parsed.error.message));
      return;
    }
    const budget =
      parsed.message.type === "request"
        ? serverBudget(parsed.message.budget, receivedAt, receivedWallTime)
        : undefined;
    if (options.authorization && !(await options.authorization.incoming(socket, parsed.message)))
      return;
    if (parsed.message.type !== "request") return;
    const request = { ...parsed.message, ...(budget ? { budget } : {}) };

    try {
      if (
        request.budget &&
        (request.budget.timeoutMs <= 0 || request.budget.expiresAt <= Date.now())
      ) {
        send(
          socket,
          rpcFailure(request.id, "REQUEST_TIMEOUT", "Request expired before forwarding", {
            execution: "not-started",
          }),
        );
        return;
      }
      if (request.method === RPC_METHODS.serverSetEventAssociation) {
        await handleSetEventAssociation(socket, request);
        return;
      }
      if (request.method === RPC_METHODS.serverPing) {
        send(socket, rpcSuccess(request.id, { pong: true, timestamp: Date.now() }));
        return;
      }
      if (request.method === RPC_METHODS.serverListSessions) {
        send(socket, rpcSuccess(request.id, { sessions: options.sessions.listSessions() }));
        return;
      }
      if (options.authorization && request.sessionId)
        await options.authorization.target(socket, request.sessionId, request.method);
      if (request.method === RPC_METHODS.getCancellableComponentInventory) {
        if (!isInventorySession(request.sessionId) || !isCancellableComponentInventoryParams(request.params)) {
          send(socket, rpcFailure(request.id, "INVALID_PARAMS", "Invalid cancellable inventory"));
          return;
        }
        const { requestKey, technical } = request.params;
        forwardClientRequest(socket, {
          ...request,
          method: RPC_METHODS.getComponentExploration,
          params: { kind: "inventory", ...(technical === undefined ? {} : { technical }) },
        }, requestKey);
        return;
      }
      if (request.method === RPC_METHODS.cancelComponentInventory) {
        if (!isInventorySession(request.sessionId) || !isCancelComponentInventoryParams(request.params)) {
          send(socket, rpcFailure(request.id, "INVALID_PARAMS", "Invalid inventory cancellation"));
          return;
        }
        const params = request.params;
        const match = [...pending].find(([, item]) =>
          item.client === socket && item.sessionId === request.sessionId &&
          item.request.id === params.requestId && item.inventoryRequestKey === params.requestKey,
        );
        if (match) {
          completePendingWithError(match[0], {
            code: "REQUEST_TIMEOUT",
            message: "Inventory cancellation requested",
            data: { reason: "cancelled", execution: "unknown" },
          });
        }
        send(socket, rpcSuccess(request.id, {
          ...params, status: match ? "requested" : "not-pending",
        }), request.sessionId);
        return;
      }
      if (options.issues.handles(request.method)) {
        const runtime: RuntimeCallPort = {
          async callRuntime<T>(sessionId: string, method: string, params?: unknown): Promise<T> {
            if (options.authorization)
              await options.authorization.target(socket, sessionId, request.method);
            return callRuntime<T>(sessionId, method, params, socket, request.budget);
          },
        };
        send(
          socket,
          await options.issues.handle(
            request,
            runtime,
            options.authorization?.storage(socket, request),
          ),
          request.sessionId,
        );
        return;
      }
      forwardClientRequest(socket, request);
    } catch (error) {
      send(socket, failure(request.id, serviceError(error)));
    }
  }

  async function handleSetEventAssociation(client: WebSocket, request: RpcRequest): Promise<void> {
    const validated = validateSetEventAssociationRequest(request);
    if (!validated.ok) {
      send(
        client,
        rpcFailure(request.id, validated.error.code, validated.error.message, validated.error.data),
      );
      return;
    }

    if (validated.params.action === "clear") {
      associations.removeClient(client);
      const result = { association: { status: "cleared" as const } };
      if (!isSetEventAssociationResult(result, validated.params)) {
        send(client, rpcFailure(request.id, "INTERNAL_ERROR", "Invalid event association result"));
        return;
      }
      send(client, rpcSuccess(request.id, result));
      return;
    }

    if (options.authorization)
      await options.authorization.target(client, validated.params.sessionId, request.method);
    const connection = options.sessions.getConnection(validated.params.sessionId);
    if (!connection) {
      send(
        client,
        rpcFailure(
          request.id,
          "SESSION_NOT_FOUND",
          `Session not found: ${validated.params.sessionId}`,
        ),
      );
      return;
    }
    associations.associate(client, connection.session.id);
    const result = {
      association: { status: "associated" as const, sessionId: connection.session.id },
    };
    if (!isSetEventAssociationResult(result, validated.params)) {
      send(client, rpcFailure(request.id, "INTERNAL_ERROR", "Invalid event association result"));
      return;
    }
    send(client, rpcSuccess(request.id, result), connection.session.id);
  }

  function forwardClientRequest(
    client: WebSocket,
    request: RpcRequest,
    inventoryRequestKey?: string,
  ): void {
    if (!request.sessionId) {
      send(client, rpcFailure(request.id, "INVALID_PARAMS", "sessionId is required"));
      return;
    }
    const sessionId = request.sessionId;
    let forwardedRequest = request;
    if (!request.method.trim()) {
      send(client, rpcFailure(request.id, "INVALID_PARAMS", "method is required"));
      return;
    }
    if (
      request.method === RPC_METHODS.overlaySetInspectMode ||
      request.method === RPC_METHODS.overlayHighlightComponent
    ) {
      const validated = validateOverlayCommandRequest(request);
      if (!validated.ok) {
        send(
          client,
          rpcFailure(
            request.id,
            validated.error.code,
            validated.error.message,
            validated.error.data,
          ),
        );
        return;
      }
      const params = { ...validated.params };
      // Native optional fields may include undefined; forwarding still requires bounded wire JSON.
      if (!isJsonValue(params)) {
        send(client, rpcFailure(request.id, "INVALID_PARAMS", "Overlay params must be JSON-safe"));
        return;
      }
      forwardedRequest = { ...request, params };
    }
    const reviewValidation = prepareRuntimeReviewRequest(forwardedRequest);
    if (!reviewValidation.ok) {
      send(
        client,
        rpcFailure(
          request.id,
          reviewValidation.error.code,
          reviewValidation.error.message,
          reviewValidation.error.data,
        ),
      );
      return;
    }
    const connection = options.sessions.getConnection(sessionId);
    if (!connection) {
      send(client, rpcFailure(request.id, "SESSION_NOT_FOUND", `Session not found: ${sessionId}`));
      return;
    }
    createForward(
      client, reviewValidation.request, connection.socket, sessionId,
      undefined, undefined, client, inventoryRequestKey,
    );
  }

  function createForward(
    client: WebSocket | undefined,
    request: RpcRequest,
    runtimeSocket: WebSocket,
    sessionId: string,
    resolve?: (value: unknown) => void,
    reject?: (error: Error) => void,
    owner = client,
    inventoryRequestKey?: string,
  ): void {
    const failAdmission = (error: RpcError) => {
      reject?.(new DebugServerRpcError(error));
      if (client) send(client, rpcFailure(request.id, error.code, error.message, error.data));
    };
    if (owner && owner.readyState !== WebSocket.OPEN) {
      failAdmission({
        code: "CONNECTION_CLOSED",
        message: "Caller disconnected",
        data: { execution: "not-started" },
      });
      return;
    }
    if (
      inventoryRequestKey !== undefined && [...pending.values()].some((item) =>
        item.client === client && (item.request.id === request.id || item.inventoryRequestKey === inventoryRequestKey),
      )
    ) {
      failAdmission({ code: "INVALID_PARAMS", message: "Inventory request is already pending" });
      return;
    }
    const budget = serverBudget(request.budget);
    if (budget.timeoutMs <= 0 || budget.expiresAt <= Date.now()) {
      failAdmission({
        code: "REQUEST_TIMEOUT",
        message: "Runtime request expired before forwarding",
        data: { execution: "not-started" },
      });
      return;
    }
    if (pending.size >= (options.maxPendingRequests ?? 1024)) {
      const error = serviceError(new ServerServiceError("limit-exceeded"));
      failAdmission({ ...error, data: { execution: "not-started" } });
      return;
    }
    const forwardId = createId("forward");
    const deadline = performance.now() + budget.timeoutMs;
    const timer = setTimeout(() => {
      completePendingWithError(forwardId, {
        code: "REQUEST_TIMEOUT",
        message: `Runtime request timed out: ${request.method}`,
        data: { execution: "unknown" },
      });
    }, budget.timeoutMs);
    pending.set(forwardId, {
      ...(inventoryRequestKey === undefined ? {} : { inventoryRequestKey }),
      ...(client === undefined ? {} : { client }),
      ...(owner === undefined ? {} : { owner }),
      request,
      runtimeSocket,
      sessionId,
      timer,
      deadline,
      ...(resolve === undefined ? {} : { resolve }),
      ...(reject === undefined ? {} : { reject }),
    });

    const forwardedRequest: RpcRequest = { ...request, id: forwardId, sessionId, budget };
    if (
      !send(
        runtimeSocket,
        forwardedRequest,
        undefined,
        () => pending.has(forwardId) && performance.now() < deadline,
      )
    ) {
      completePendingWithError(forwardId, {
        code: "CONNECTION_CLOSED",
        message: "Runtime connection is not open",
      });
    }
  }

  function resolveForward(socket: WebSocket, response: RpcResponse): void {
    const item = pending.get(response.id);
    if (!item || item.runtimeSocket !== socket) return;
    if (performance.now() >= item.deadline) {
      completePendingWithError(response.id, {
        code: "REQUEST_TIMEOUT",
        message: "Runtime response arrived after its deadline",
        data: { execution: "unknown" },
      });
      return;
    }
    pending.delete(response.id);
    clearTimeout(item.timer);

    if (response.ok) {
      if (item.inventoryRequestKey !== undefined && !isCancellableComponentInventoryResult(response.result)) {
        if (item.client) send(item.client, rpcFailure(item.request.id, "INTERNAL_ERROR", "Invalid inventory result"), item.sessionId);
        return;
      }
      const projectId = options.sessions.getProjectId(item.sessionId);
      const reviewError =
        projectId === undefined
          ? { code: "SESSION_NOT_FOUND" as const, message: "Runtime session is no longer live" }
          : validateRuntimeReviewResult(item.request, response.result, {
              projectId,
              sessionId: item.sessionId,
            });
      if (reviewError !== undefined) {
        const normalized = new DebugServerRpcError(reviewError);
        item.reject?.(normalized);
        if (item.client) {
          send(
            item.client,
            rpcFailure(item.request.id, reviewError.code, reviewError.message, reviewError.data),
          );
        }
        return;
      }
      item.resolve?.(response.result);
      if (item.client) send(item.client, { ...response, id: item.request.id }, item.sessionId);
      return;
    }
    const error = new DebugServerRpcError(response.error);
    item.reject?.(error);
    if (item.client) send(item.client, { ...response, id: item.request.id }, item.sessionId);
  }

  function completePendingWithError(forwardId: string, error: RpcError): void {
    const item = pending.get(forwardId);
    if (!item) return;
    pending.delete(forwardId);
    clearTimeout(item.timer);
    send(item.runtimeSocket, {
      type: "event",
      event: RPC_EVENTS.runtimeCancelRequest,
      payload: { requestId: forwardId },
    });
    const normalized = new DebugServerRpcError(error);
    item.reject?.(normalized);
    if (item.client) {
      send(item.client, rpcFailure(item.request.id, error.code, error.message, error.data));
    }
  }

  function removeRuntime(socket: WebSocket): void {
    options.authorization?.closed(socket);
    const connection = options.sessions.removeSocket(socket);
    if (!connection) return;
    const sessionId = connection.session.id;
    options.issues.onSessionClosed(sessionId);
    options.storageSessions.unregisterSession(sessionId);
    associations.removeSession(sessionId);
    for (const [forwardId, item] of pending) {
      if (item.runtimeSocket !== socket && item.sessionId !== sessionId) continue;
      completePendingWithError(forwardId, {
        code: "CONNECTION_CLOSED",
        message: "Runtime disconnected",
      });
    }
  }

  function removeClient(socket: WebSocket): void {
    options.authorization?.closed(socket);
    associations.removeClient(socket);
    for (const [forwardId, item] of pending) {
      if (item.owner !== socket) continue;
      completePendingWithError(forwardId, {
        code: "CONNECTION_CLOSED",
        message: "Caller disconnected",
        data: { execution: "unknown" },
      });
    }
  }

  function callRuntime<T>(
    sessionId: string,
    method: string,
    params?: unknown,
    owner?: WebSocket,
    budget?: RpcRequestBudget,
  ): Promise<T> {
    if (!options.isStarted()) {
      return Promise.reject(
        new DebugServerRpcError({
          code: "CONNECTION_CLOSED",
          message: "Debug server is not started",
        }),
      );
    }
    if (!sessionId) {
      return Promise.reject(
        new DebugServerRpcError({ code: "INVALID_PARAMS", message: "sessionId is required" }),
      );
    }
    if (!method.trim()) {
      return Promise.reject(
        new DebugServerRpcError({ code: "INVALID_PARAMS", message: "method is required" }),
      );
    }
    if (params !== undefined && !isJsonValue(params)) {
      return Promise.reject(
        new DebugServerRpcError({
          code: "INVALID_PARAMS",
          message: "params must be bounded JSON-safe data",
        }),
      );
    }
    const request: RpcRequest = {
      id: createId("call"),
      type: "request",
      method,
      ...(params === undefined ? {} : { params }),
      sessionId,
      ...(budget ? { budget } : {}),
    };
    const reviewValidation = prepareRuntimeReviewRequest(request);
    if (!reviewValidation.ok) {
      return Promise.reject(new DebugServerRpcError(reviewValidation.error));
    }
    const connection = options.sessions.getConnection(sessionId);
    if (!connection) {
      return Promise.reject(
        new DebugServerRpcError({
          code: "SESSION_NOT_FOUND",
          message: `Session not found: ${sessionId}`,
        }),
      );
    }
    return new Promise<T>((resolve, reject) => {
      createForward(
        undefined,
        reviewValidation.request,
        connection.socket,
        sessionId,
        resolve as (value: unknown) => void,
        reject,
        owner,
      );
    });
  }

  function serverBudget(
    caller?: RpcRequestBudget,
    receivedAt = performance.now(),
    receivedWallTime = Date.now(),
  ): RpcRequestBudget {
    const allowance = Math.min(
      options.requestTimeoutMs,
      MAX_RPC_REQUEST_TIMEOUT_MS,
      caller?.timeoutMs ?? Infinity,
      caller ? Math.max(0, caller.expiresAt - receivedWallTime) : Infinity,
    );
    return {
      timeoutMs: Math.max(0, allowance - (performance.now() - receivedAt)),
      expiresAt: Math.min(Math.ceil(receivedWallTime + allowance), caller?.expiresAt ?? Infinity),
    };
  }

  async function stop(): Promise<void> {
    options.authorization?.stop();
    for (const forwardId of [...pending.keys()]) {
      completePendingWithError(forwardId, {
        code: "CONNECTION_CLOSED",
        message: "Debug server stopped",
      });
    }
    for (const client of clientServer.clients) {
      removeClient(client);
      client.terminate();
    }
    for (const runtime of runtimeServer.clients) {
      removeRuntime(runtime);
      runtime.terminate();
    }
    associations.clear();
    options.sessions.clear();
    options.storageSessions.clearSessions();
    options.issues.clear();
  }
}

/** Match the native required-session input contract before any new inventory forwarding. */
function isInventorySession(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 256 &&
    value.trim() === value && !value.includes("\0");
}

function sendRaw(socket: WebSocket, message: unknown): boolean {
  if (socket.readyState !== WebSocket.OPEN) return false;
  try {
    socket.send(JSON.stringify(message));
    return true;
  } catch {
    return false;
  }
}


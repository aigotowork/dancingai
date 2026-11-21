import type { IncomingMessage } from "node:http";
import {
  AUTHENTICATION_DEADLINE_MS,
  type AuthenticatedRuntimeSession,
  createInspectionPaths,
  createSaasError,
  isAuthenticatedRuntimeSession,
  isAuthenticatedSessionList,
  isSaasMethod,
  MAX_AUTHENTICATED_SESSIONS,
  RPC_METHODS,
  type RpcMessage,
  type RuntimeRegistration,
  rpcSuccess,
  SAAS_CLIENT_METHODS,
  type SaasProfile,
  validateSaasRequest,
} from "@dancingai/inspection-contracts/protocol";
import { WebSocket } from "ws";
import type { RedeemedTicket, ServerServiceFoundation } from "../application/contracts.js";
import { ServerServiceError } from "../domain/service-failure.js";
import type { ProjectPermission } from "../domain/service-model.js";
import type { RuntimeSessionManager } from "../runtime/sessions.js";
import type { AssetCapture } from "./asset-rpc.js";
import type { AuthenticatedTransportLimits, RelayAuthorization } from "./contracts.js";
import { createLiveStorage } from "./live-storage.js";
import { dispatchServiceRpc, failure, serviceError } from "./service-rpc.js";

export interface ConnectionAuthorityOptions {
  basePath?: string;
  projectId?: string;
  capture?: AssetCapture;
  service: ServerServiceFoundation;
  profile: SaasProfile;
  sessions: RuntimeSessionManager;
  limits: AuthenticatedTransportLimits;
}
interface Connection {
  role: "runtime" | "client";
  origin: string | null;
  abort: AbortController;
  timer: ReturnType<typeof setTimeout>;
  queue: Promise<void>;
  queued: number;
  outgoing: number;
  grant?: RedeemedTicket;
}

/** One bounded authority per socket, backed exclusively by service ticket redemption. */
export function createConnectionAuthority(options: ConnectionAuthorityOptions): RelayAuthorization {
  const { service, limits, sessions } = options;
  const paths = createInspectionPaths(options.basePath);
  const connections = new Map<WebSocket, Connection>();
  let stopped = false;
  let sweeping = false;
  const unsubscribe = service.subscribeInvalidation((change) => {
    for (const [socket, state] of connections)
      if (state.grant && service.auth.matches(state.grant.context, change)) close(socket);
  });
  const sweep = setInterval(() => {
    if (sweeping) return;
    sweeping = true;
    void Promise.all(
      [...connections].map(async ([socket, state]) => {
        if (!state.grant) return;
        try {
          await service.auth.check(state.grant.context);
          current(socket);
        } catch {
          close(socket);
        }
      }),
    ).finally(() => {
      sweeping = false;
    });
  }, limits.recheckIntervalMs);
  sweep.unref();

  function close(socket: WebSocket): void {
    const state = connections.get(socket);
    if (!state) return;
    connections.delete(socket);
    state.abort.abort();
    clearTimeout(state.timer);
    socket.terminate();
  }
  function current(socket: WebSocket): RedeemedTicket {
    const state = connections.get(socket);
    if (
      !state?.grant ||
      state.abort.signal.aborted ||
      state.grant.expiresAt <= Date.now() ||
      socket.readyState !== WebSocket.OPEN
    )
      throw new ServerServiceError("unauthenticated");
    const binding = state.grant.binding;
    if (binding.role === "client" && binding.targetSessionId !== undefined) {
      const runtime = sessions.getConnection(binding.targetSessionId);
      if (!runtime || !connections.has(runtime.socket)) throw new ServerServiceError("not-found");
    }
    return state.grant;
  }
  function raw(socket: WebSocket, value: unknown): boolean {
    const payload = JSON.stringify(value);
    if (
      socket.readyState !== WebSocket.OPEN ||
      Buffer.byteLength(payload) > limits.maxPayloadBytes ||
      socket.bufferedAmount + Buffer.byteLength(payload) >
        limits.maxPayloadBytes * limits.maxQueuedFrames
    ) {
      close(socket);
      return false;
    }
    socket.send(payload, (error) => {
      if (error) close(socket);
    });
    return true;
  }
  async function target(socket: WebSocket, sessionId: string, method: string): Promise<void> {
    const grant = current(socket);
    const runtime = sessions.getConnection(sessionId);
    if (!runtime) throw new ServerServiceError("not-found");
    const owner = current(runtime.socket);
    await service.auth.check(owner.context, "runtime:attach", sessionId);
    await service.auth.check(grant.context, livePermission(method), sessionId);
    current(socket);
    current(runtime.socket);
    if (sessions.getConnection(sessionId)?.socket !== runtime.socket)
      throw new ServerServiceError("not-found");
  }
  function publish(
    socket: WebSocket,
    value: unknown,
    sessionId?: string,
    fresh: () => boolean = () => true,
  ): boolean {
    const state = connections.get(socket);
    if (!state?.grant || ++state.outgoing > limits.maxQueuedFrames) {
      close(socket);
      return false;
    }
    void (async () => {
      try {
        const grant = current(socket);
        if (sessionId !== undefined && grant.role === "client")
          await target(socket, sessionId, "event");
        else await service.auth.check(grant.context);
        current(socket);
        if (fresh()) raw(socket, value);
      } catch {
        close(socket);
      } finally {
        state.outgoing--;
      }
    })();
    return true;
  }
  async function incoming(socket: WebSocket, message: RpcMessage): Promise<boolean> {
    const state = connections.get(socket);
    if (!state) return false;
    if (!state.grant) {
      const checked = validateSaasRequest(
        message,
        state.role === "runtime" ? "runtime-auth" : "client-auth",
      );
      if (!checked.ok || checked.request.method !== RPC_METHODS.authenticate) {
        close(socket);
        return false;
      }
      const request = checked.request;
      try {
        if (request.params.profile !== options.profile)
          throw new ServerServiceError("unauthenticated");
        const grant = await service.auth.redeemTicket(
          request.params.ticket,
          state.role,
          state.origin,
          {
            profile: options.profile,
            connectionLifetimeMs: limits.connectionLifetimeMs,
            signal: state.abort.signal,
            ...(options.projectId ? {projectId: options.projectId} : {}),
          },
        );
        if (options.projectId !== undefined && grant.binding.projectId !== options.projectId) throw new ServerServiceError("forbidden");
        if (!connections.has(socket) || state.abort.signal.aborted) return false;
        state.grant = grant;
        const methods: string[] = [];
        if (state.role === "runtime") methods.push(RPC_METHODS.registerAuthenticatedRuntime);
        else
          for (const method of SAAS_CLIENT_METHODS) {
            if (method === RPC_METHODS.createProject || method === RPC_METHODS.setProjectStatus)
              continue;
            try {
              await service.auth.check(grant.context, servicePermission(method));
              methods.push(method);
            } catch (error) {
              if (!(error instanceof ServerServiceError) || error.code !== "forbidden") throw error;
            }
          }
        await service.auth.check(grant.context);
        current(socket);
        clearTimeout(state.timer);
        state.timer = setTimeout(() => close(socket), Math.max(1, grant.expiresAt - Date.now()));
        raw(
          socket,
          rpcSuccess(request.id, {
            binding: grant.binding,
            authenticatedAt: grant.authenticatedAt,
            expiresAt: grant.expiresAt,
            methods,
          }),
        );
      } catch (error) {
        if (connections.has(socket)) {
          raw(socket, failure(request.id, serviceError(error)));
          // Flush the safe correlated auth failure, while invalidating all work immediately.
          connections.delete(socket);
          state.abort.abort();
          clearTimeout(state.timer);
          socket.close(1008, "Authentication failed");
          const timer = setTimeout(() => socket.terminate(), 100);
          timer.unref();
        }
      }
      return false;
    }
    try {
      const grant = current(socket);
      await service.auth.check(grant.context);
      current(socket);
      if (message.type === "request" && message.method === RPC_METHODS.authenticate) {
        close(socket);
        return false;
      }
      if (state.role === "runtime") return true;
      if (grant.binding.role !== "client") throw new ServerServiceError("forbidden");
      if (message.type !== "request") {
        close(socket);
        return false;
      }
      if (isSaasMethod(message.method)) {
        const checked = validateSaasRequest(message, "client");
        if (!checked.ok) {
          publish(socket, failure(message.id, createSaasError("invalid")));
          return false;
        }
        if (checked.request.method === RPC_METHODS.listAuthenticatedSessions) {
          await service.auth.check(grant.context, "runtime:inspect");
          const revision = sessions.revision;
          const entries: AuthenticatedRuntimeSession[] = [];
          for (const session of sessions.listSessions()) {
            const runtime = sessions.getConnection(session.id);
            const runtimeGrant = runtime && connections.get(runtime.socket)?.grant;
            if (
              !runtimeGrant ||
              runtimeGrant.binding.role !== "runtime" ||
              session.projectId !== grant.binding.projectId ||
              (grant.binding.targetSessionId !== undefined &&
                grant.binding.targetSessionId !== session.id)
            )
              continue;
            try {
              await target(socket, session.id, "event");
            } catch (error) {
              if (
                error instanceof ServerServiceError &&
                ["not-found", "review-terminal", "expired", "unauthenticated"].includes(error.code)
              )
                continue;
              throw error;
            }
            entries.push({ binding: runtimeGrant.binding, session });
          }
          if (entries.length > MAX_AUTHENTICATED_SESSIONS)
            throw new ServerServiceError("limit-exceeded");
          const result = { sessions: entries };
          if (
            !isAuthenticatedSessionList(result, {
              projectId: grant.binding.projectId,
              binding: grant.binding,
            })
          )
            throw new ServerServiceError("unavailable");
          // Re-evaluate the complete candidate set after asynchronous checks before publication.
          await service.auth.check(grant.context, "runtime:inspect");
          current(socket);
          const liveEntries = entries.filter((entry) => {
            const runtime = sessions.getConnection(entry.session.id);
            return runtime && connections.has(runtime.socket);
          });
          if (liveEntries.length !== entries.length || revision !== sessions.revision)
            throw new ServerServiceError("unavailable");
          raw(socket, rpcSuccess(message.id, result));
        } else
          publish(
            socket,
            await dispatchServiceRpc(service, grant.context, checked.request, options.capture),
          );
        return false;
      }
      if (
        message.method === RPC_METHODS.serverListSessions ||
        message.method === RPC_METHODS.runtimeRegister ||
        message.method.startsWith("get_persistent_")
      )
        throw new ServerServiceError("forbidden");
      return true;
    } catch (error) {
      if (message.type === "request") publish(socket, failure(message.id, serviceError(error)));
      else close(socket);
      return false;
    }
  }
  return {
    async checkRuntime(sessionId, projectId) {
      const runtime = sessions.getConnection(sessionId);
      if (!runtime || runtime.session.projectId !== projectId)
        throw new ServerServiceError("not-found");
      const owner = current(runtime.socket);
      await service.auth.check(owner.context, "runtime:attach", sessionId);
      current(runtime.socket);
      if (sessions.getConnection(sessionId)?.socket !== runtime.socket)
        throw new ServerServiceError("not-found");
    },
    connected(socket: WebSocket, role: "runtime" | "client", request: IncomingMessage) {
      if (
        stopped ||
        connections.size >= limits.maxConnections ||
        request.url !== paths[role] ||
        request.headers.authorization !== undefined ||
        request.headers["sec-websocket-protocol"] !== undefined ||
        (role === "runtime" && !request.headers.origin)
      ) {
        socket.terminate();
        return false;
      }
      const origin = request.headers.origin ?? null;
      const state: Connection = {
        role,
        origin,
        abort: new AbortController(),
        timer: setTimeout(() => close(socket), AUTHENTICATION_DEADLINE_MS),
        queue: Promise.resolve(),
        queued: 0,
        outgoing: 0,
      };
      connections.set(socket, state);
      return true;
    },
    receive(socket, work) {
      const state = connections.get(socket);
      if (!state || ++state.queued > limits.maxQueuedFrames) {
        close(socket);
        return;
      }
      state.queue = state.queue
        .then(async () => {
          if (connections.has(socket)) await work();
        })
        .catch(() => close(socket))
        .finally(() => {
          state.queued--;
        });
    },
    incoming,
    async register(socket, registration: RuntimeRegistration) {
      const grant = current(socket);
      if (grant.binding.role !== "runtime" || sessions.getSessionId(socket))
        throw new ServerServiceError("forbidden");
      const binding = await service.reviews.bindRuntime(grant.context, {
        ...(grant.binding.reviewSessionId
          ? { reviewSessionId: grant.binding.reviewSessionId }
          : {}),
      });
      await service.auth.check(grant.context, "runtime:attach", binding.id);
      current(socket);
      const session = sessions.addSession(
        socket,
        registration,
        grant.binding.projectId,
        binding.id,
      );
      const result = { binding: grant.binding, session };
      if (
        !isAuthenticatedRuntimeSession(
          result,
          { projectId: grant.binding.projectId, binding: grant.binding },
          registration,
        )
      ) {
        sessions.removeSession(session.id);
        throw new ServerServiceError("unavailable");
      }
      return result;
    },
    target,
    publish,
    storage: (socket) => createLiveStorage(service, current(socket).context),
    closed(socket) {
      const session = sessions.getSessionId(socket);
      close(socket);
      if (session)
        for (const [client, state] of connections)
          if (
            state.grant?.binding.role === "client" &&
            state.grant.binding.targetSessionId === session
          )
            close(client);
    },
    stop() {
      stopped = true;
      clearInterval(sweep);
      unsubscribe();
      for (const socket of connections.keys()) close(socket);
    },
  };
}

function servicePermission(method: string): ProjectPermission {
  if (method === "server.persist_issue_screenshot" || method === "server.remove_issue_asset")
    return "issue:write";
  if (method.includes("credential") || method === RPC_METHODS.setProjectStatus)
    return "project:admin";
  if (method === RPC_METHODS.createReviewSession || method === RPC_METHODS.completeReviewSession)
    return "review:write";
  if (method === RPC_METHODS.listAuthenticatedSessions) return "runtime:inspect";
  return "history:read";
}
const INSPECTION_METHODS = new Set<string>([
  "event",
  RPC_METHODS.serverSetEventAssociation,
  RPC_METHODS.getRuntimeInfo,
  RPC_METHODS.proveRuntimeDocument,
  RPC_METHODS.getPageSnapshot,
  RPC_METHODS.diveIntoComponent,
  RPC_METHODS.searchComponents,
  RPC_METHODS.getComponentAtPoint,
  RPC_METHODS.getComponentExploration,
  RPC_METHODS.getCancellableComponentInventory,
  RPC_METHODS.cancelComponentInventory,
  RPC_METHODS.getComponentInventoryObservation,
  RPC_METHODS.getComponentSummary,
  RPC_METHODS.getComponentSource,
  RPC_METHODS.getComponentState,
  RPC_METHODS.getGlobalState,
  RPC_METHODS.getComponentOperations,
  RPC_METHODS.getRecentOperationTraces,
  RPC_METHODS.getComponentBox,
  RPC_METHODS.captureVisualContext,
  RPC_METHODS.getComputedStyle,
  RPC_METHODS.getStyleSources,
  RPC_METHODS.getStyleAttribution,
  RPC_METHODS.getLayoutRelations,
  RPC_METHODS.detectVisualAnomalies,
  RPC_METHODS.createVisualSnapshot,
  RPC_METHODS.compareVisualSnapshot,
  RPC_METHODS.captureReviewPreview,
  RPC_METHODS.readNetworkEvidence,
  RPC_METHODS.getReviewIssueCapturePlan,
  RPC_METHODS.getIssueScreenshot,
  RPC_METHODS.getIssueReferenceImage,
  RPC_METHODS.getReviewContext,
  RPC_METHODS.runComponentAudit,
  RPC_METHODS.runPageAudit,
  RPC_METHODS.getAuditRun,
  RPC_METHODS.detectReviewAnomalies,
  RPC_METHODS.getAdapterHealth,
  RPC_METHODS.overlaySetInspectMode,
  RPC_METHODS.overlaySetInteractionControl,
  RPC_METHODS.overlaySetReviewMode,
  RPC_METHODS.overlayHighlightComponent,
]);
function livePermission(method: string): ProjectPermission {
  if (
    method === RPC_METHODS.getIssues ||
    method === RPC_METHODS.getIssueTrace ||
    method === RPC_METHODS.getInspectionAnnotation ||
    method === RPC_METHODS.getRecentTimeline
  )
    return "history:read";
  if (
    method === RPC_METHODS.createReviewIssue ||
    method === RPC_METHODS.promoteIssue ||
    method === RPC_METHODS.resolveIssue ||
    method === RPC_METHODS.handleInspectionAnnotation ||
    method === RPC_METHODS.replyInspectionAnnotation
  )
    return "issue:write";
  return INSPECTION_METHODS.has(method) ? "runtime:inspect" : "runtime:operate";
}

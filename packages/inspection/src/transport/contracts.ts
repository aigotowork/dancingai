/** @aiPurpose Declare one Runtime transport epoch and its bounded optional local presence. */
import {
  type RuntimePresence,
  type ConnectionTicketResult,
  isRpcError,
  type RpcError,
  type RuntimeRegistration,
  type RuntimeSession,
  type SaasBinding,
} from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus } from "../runtime/core/index.js";

const runtimeRpcHandlerFailures = new WeakMap<RuntimeRpcHandlerFailure, RpcError>();

export interface WebSocketEventLike {
  readonly data?: unknown;
}

export interface WebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(
    type: "open" | "message" | "close" | "error",
    listener: (event: WebSocketEventLike) => void,
  ): void;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

export type ComponentQueryReadiness = "starting" | "ready" | "unsupported" | "failed";

export interface ComponentQueryReadinessPort {
  read(): ComponentQueryReadiness;
}

/**
 * @aiPurpose Configure a single bounded Runtime connection.
 * @aiUsage Set inboundRequestTimeoutMs for total receipt-to-result time and maxInboundQueuedRequests for waiting capacity.
 */
export interface RuntimeWsClientOptions {
  /** Local-only lightweight metadata source, observed once per second after registration. */
  presence?: () => RuntimePresence;
  url: string;
  /** Require the Server-assigned project before publishing readiness; never supplies authorization. */
  expectedProjectId?: string;
  bus: ComponentDebugBus;
  componentQueryReadiness?: ComponentQueryReadinessPort;
  registration?: Partial<Omit<RuntimeRegistration, "role" | "protocolVersion">>;
  webSocketFactory?: WebSocketFactory;
  requestTimeoutMs?: number;
  inboundRequestTimeoutMs?: number;
  /** Maximum waiting handlers per connection, excluding one occupied execution slot; defaults to 64. */
  maxInboundQueuedRequests?: number;
  /** Omit only for legacy local registration; authenticated failure never falls back. */
  authentication?: RuntimeWsAuthentication;
}

export type RuntimeWsAuthenticatedBinding = Readonly<Extract<SaasBinding, { role: "runtime" }>>;

/** Trusted broker input, validated against an independently selected expected binding. */
export interface RuntimeWsAuthentication {
  readonly binding: RuntimeWsAuthenticatedBinding;
  readonly ticket: Readonly<ConnectionTicketResult>;
}

/** Ready-only immutable authority for this socket epoch; contains no redemption secret. */
export interface RuntimeWsAuthenticatedState {
  readonly binding: RuntimeWsAuthenticatedBinding;
  readonly authenticatedAt: number;
  readonly expiresAt: number;
}

export interface RuntimeRpcHandlerContext {
  readonly signal: AbortSignal;
}

export type RuntimeRpcHandler = (
  params: unknown,
  context: RuntimeRpcHandlerContext,
) => unknown | Promise<unknown>;

/** Marks one intentional, Protocol-valid failure for executor serialization. */
export class RuntimeRpcHandlerFailure extends Error {
  constructor(error: RpcError) {
    if (!isRpcError(error)) {
      throw new TypeError("Runtime RPC handler failure must be a valid RPC error");
    }
    super(error.message);
    this.name = "RuntimeRpcHandlerFailure";
    runtimeRpcHandlerFailures.set(
      this,
      Object.freeze({
        code: error.code,
        message: error.message,
        ...(error.data === undefined ? {} : { data: structuredClone(error.data) }),
      }),
    );
  }
}

export function readRuntimeRpcHandlerFailure(value: unknown): RpcError | undefined {
  if (!(value instanceof RuntimeRpcHandlerFailure)) return undefined;
  const error = runtimeRpcHandlerFailures.get(value);
  return isRpcError(error) ? error : undefined;
}

export type RuntimeWsLifecycleObservation =
  | {
      readonly state: "ready";
      readonly sessionId: string;
      readonly authenticated?: RuntimeWsAuthenticatedState;
    }
  | { readonly state: "closed" }
  | { readonly state: "disposed" };

export type RuntimeWsLifecycleListener = (observation: RuntimeWsLifecycleObservation) => void;

export interface RuntimeWsConnection {
  readonly ready: Promise<RuntimeSession>;
  readonly sessionId: string | undefined;
  readonly authenticated: RuntimeWsAuthenticatedState | undefined;
  subscribeLifecycle(listener: RuntimeWsLifecycleListener): () => void;
  registerHandler(method: string, handler: RuntimeRpcHandler): () => void;
  sendEvent(event: string, payload?: unknown): void;
  dispose(): void;
}

export class RpcRemoteError extends Error {
  readonly code: RpcError["code"];
  readonly data?: unknown;

  constructor(error: RpcError) {
    super(error.message);
    this.name = "RpcRemoteError";
    this.code = error.code;
    if (error.data !== undefined) this.data = error.data;
  }
}

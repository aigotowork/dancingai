import type { IncomingMessage } from "node:http";
import type {
  AuthenticatedRuntimeSession,
  RpcMessage,
  RpcRequest,
  RuntimeRegistration,
  SaasBinding,
  SaasProfile,
} from "@dancingai/inspection-contracts/protocol";
import type { WebSocket } from "ws";
import type { ServerServiceFoundation, ServiceContext } from "../application/contracts.js";
import type { IssueStoragePort } from "../issues/application.js";

/** Socket authority is private to the gateway; persistent ticket authority belongs to services. */
export interface RelayAuthorization {
  checkRuntime(sessionId: string, projectId: string): Promise<void>;
  connected(socket: WebSocket, role: "runtime" | "client", request: IncomingMessage): boolean;
  incoming(socket: WebSocket, message: RpcMessage): Promise<boolean>;
  register(
    socket: WebSocket,
    registration: RuntimeRegistration,
  ): Promise<AuthenticatedRuntimeSession>;
  receive(socket: WebSocket, work: () => Promise<void>): void;
  target(socket: WebSocket, sessionId: string, method: string): Promise<void>;
  publish(socket: WebSocket, value: unknown, sessionId?: string, fresh?: () => boolean): boolean;
  storage(socket: WebSocket, request: RpcRequest): IssueStoragePort;
  closed(socket: WebSocket): void;
  stop(): void;
}
export interface AuthenticatedTransportLimits {
  maxConnections: number;
  maxQueuedFrames: number;
  maxPendingRequests: number;
  maxPayloadBytes: number;
  requestTimeoutMs: number;
  connectionLifetimeMs: number;
  recheckIntervalMs: number;
}
export interface CapturedConnection {
  readonly service: ServerServiceFoundation;
  readonly context: ServiceContext;
  readonly binding: SaasBinding;
  readonly expiresAt: number;
  readonly profile: SaasProfile;
}

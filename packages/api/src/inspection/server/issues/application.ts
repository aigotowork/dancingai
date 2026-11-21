import {
  isIssueMethod,
  isInspectionAnnotationMethod,
  isPersistentIssueMethod,
  RPC_METHODS,
  type RpcErrorCode,
  type RpcRequest,
  type RpcResponse,
} from "@dancingai/inspection-contracts/protocol";
import type { RuntimeSessionManager } from "../runtime/sessions.js";
import type { StorageCoordinator } from "../storage/coordinator.js";
import type { StorageMode } from "../storage/types.js";
import { IssueCreationState } from "./creation-state.js";
import type { IssueCreateDiagnosticSink } from "./diagnostics.js";
import { createIssueRequestHandler } from "./request.js";

/**
 * @aiPurpose Provides bounded runtime calls without giving the Issue application socket ownership.
 * @aiUsage Supply the relay or its caller-bound port for each request.
 */
export interface RuntimeCallPort {
  callRuntime<T>(sessionId: string, method: string, params?: unknown): Promise<T>;
}

interface RuntimeCallFailure extends Error {
  readonly code: RpcErrorCode;
  readonly data?: unknown;
}

/** Preserve relay error identity through the socket-independent Issue application. */
export function isRuntimeCallFailure(error: unknown): error is RuntimeCallFailure {
  return (
    error instanceof Error &&
    error.name === "DebugServerRpcError" &&
    "code" in error &&
    typeof error.code === "string"
  );
}

/**
 * @aiPurpose Defines the storage capabilities required by Issue and recovery requests.
 * @aiUsage Bind the local coordinator or the current authenticated context's live adapter.
 */
export type IssueStoragePort = Pick<
  StorageCoordinator,
  | "createIssue"
  | "listIssues"
  | "getIssueTrace"
  | "resolveIssue"
  | "recentTimeline"
  | "listRecoveryScopes"
  | "listRecoveredIssues"
  | "getRecoveredIssueTrace"
> & Partial<Pick<StorageCoordinator, "readAnnotation" | "handleAnnotation" | "replyAnnotation">>;
/**
 * @aiPurpose Shares Issue dispatch and session cleanup across Node and socket consumers.
 * @aiUsage Pass per-request runtime and optional storage authority; share the application lifecycle.
 */
export interface IssueRpcApplication {
  handles(method: string): boolean;
  handle(
    request: RpcRequest,
    runtime: RuntimeCallPort,
    storage?: IssueStoragePort,
  ): Promise<RpcResponse<unknown>>;
  onSessionClosed(sessionId: string): void;
  clear(): void;
}

/**
 * @aiPurpose Supplies stable session lookup, default storage and diagnostic policy for one application.
 * @aiUsage Authenticated callers override storage per handle call without replacing application state.
 */
export interface IssueRpcApplicationOptions {
  readonly sessions: Pick<RuntimeSessionManager, "getProjectId">;
  readonly storage: IssueStoragePort;
  readonly storageMode: StorageMode;
  readonly issueDiagnosticSink?: IssueCreateDiagnosticSink;
}

/**
 * @aiPurpose Composes the socket-independent Issue application and its shared creation lifecycle.
 * @aiUsage Share one instance across Node and socket callers; close sessions or clear it with the relay.
 */
export function createIssueRpcApplication(
  options: IssueRpcApplicationOptions,
): IssueRpcApplication {
  const creations = new IssueCreationState();
  return {
    handles(method) {
      return (
        isInspectionAnnotationMethod(method) ||
        isIssueMethod(method) ||
        isPersistentIssueMethod(method) ||
        method === RPC_METHODS.promoteIssue
      );
    },
    handle: createIssueRequestHandler(options, creations),
    onSessionClosed(sessionId) {
      creations.closeSession(sessionId);
    },
    clear() {
      creations.clear();
    },
  };
}

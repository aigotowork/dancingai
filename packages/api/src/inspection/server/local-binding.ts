import { createInspectionPaths } from "@dancingai/inspection-contracts/protocol";
/** @aiPurpose Compose local inspection routing and retention without owning an HTTP listener. */
import type {RetainedInspectionCatalog} from "./retained-catalog.js";
import type {
  CreateReviewIssueParams,
  CreateReviewIssueResult,
  GetIssuesParams,
  GetIssuesResult,
  GetIssueTraceParams,
  GetIssueTraceResult,
  GetRecentTimelineParams,
  GetRecentTimelineResult,
  IssueRecord,
  PromoteIssueParams,
  PromoteIssueResult,
  ResolveIssueParams,
  ResolveIssueResult,
  RpcMethodContractMap,
  RuntimeSession,
  RuntimePage,
  TimelineEvent,
} from "@dancingai/inspection-contracts/protocol";
import { isJsonValue, RPC_METHODS } from "@dancingai/inspection-contracts/protocol";
import { createId } from "@dancingai/inspection-contracts/values";
import {WebSocket} from 'ws';
import {
  createBindingLifecycle,
  createTransportBinding,
  type InspectionTransportBinding,
} from "./binding.js";
import {
  createRetainedInspectionExports,
  type RetainedInspectionReader,
  type RetainedInspectionReaderOptions,
} from "./retained-export.js";
import { createIssueRpcApplication } from "./issues/application.js";
import type { IssueCreateDiagnosticSink } from "./issues/diagnostics.js";
import { createRuntimeRelay, DebugServerRpcError } from "./runtime/relay.js";
import { RuntimeSessionManager } from "./runtime/sessions.js";
import {
  createServerStorage,
  type ServerStorage,
  type ServerStorageOptions,
  StorageCoordinator,
  type StorageScope,
  type StoredTimelineRecord,
} from "./storage/index.js";
import { createHttpRequestHandler } from "./transport/http-gateway.js";

export interface LocalInspectionOptions {
  /** Neutral native transport mount; defaults to the legacy root layout. */
  basePath?: string;
  requestTimeoutMs?: number;
  maxPayloadBytes?: number;
  /** Optional directory containing the built DevTools `index.html` and assets. */
  devtoolsAssetsDir?: string;
  /** Server-owned project scope; defaults to the registered appName when omitted. */
  projectId?: string;
  /** Inject a storage implementation for tests or host applications. */
  storage?: ServerStorage;
  /** Convenience options for the built-in volatile/file storage backends. */
  storageMode?: ServerStorageOptions["mode"];
  storageDir?: string;
  storageMaxIssues?: number;
  storageMaxTimelineRecords?: number;
  storageMaxRecordBytes?: number;
  /** Optional development-only sink for collapsed Issue-create failures. */
  issueDiagnosticSink?: IssueCreateDiagnosticSink;
}

/**
 * @aiPurpose Exposes local gateway hosting, typed retained Issue commands and advanced relay/storage access.
 * @aiUsage Call createReviewIssue or promoteIssue for retained results; callRuntime only forwards.
 */
export interface LocalInspectionService {
  /** Trusted host creates a project-bound offline reader; local binding owns its lifetime. */
  createRetainedReader(options: RetainedInspectionReaderOptions): RetainedInspectionReader;
  /** Trusted offline catalogue; summaries never prove a current Document or archived professional payload. */
  createRetainedCatalog(options: RetainedInspectionReaderOptions): RetainedInspectionCatalog;
  listSessions(): RuntimeSession[];
  /** Capture one actual socket generation; a false witness is terminal and never reacquires a connection. */
  captureRuntimeConnection(sessionId: string): {current(): boolean} | undefined;
  /** Current local metadata; does not prove Chrome Document identity or historical evidence. */
  listRuntimePages(): RuntimePage[];
  callRuntime<T>(sessionId: string, method: string, params?: unknown): Promise<T>;
  /** Captures and atomically retains an Issue through the same application as /client. */
  createReviewIssue(
    sessionId: string,
    params: CreateReviewIssueParams,
  ): Promise<CreateReviewIssueResult>;
  /** Promotes retained Runtime evidence and atomically retains the resulting Issue. */
  promoteIssue(sessionId: string, params: PromoteIssueParams): Promise<PromoteIssueResult>;
  readonly storage: ServerStorage;
  createIssue(
    scope: StorageScope,
    issue: IssueRecord,
    events?: TimelineEvent[],
  ): Promise<CreateReviewIssueResult>;
  listIssues(scope: StorageScope, params: GetIssuesParams): Promise<GetIssuesResult>;
  getIssueTrace(scope: StorageScope, params: GetIssueTraceParams): Promise<GetIssueTraceResult>;
  resolveIssue(scope: StorageScope, params: ResolveIssueParams): Promise<ResolveIssueResult>;
  appendTimeline(scope: StorageScope, record: TimelineEvent): Promise<StoredTimelineRecord>;
  recentTimeline(
    scope: StorageScope,
    params: GetRecentTimelineParams,
  ): Promise<GetRecentTimelineResult>;
}

export { DebugServerRpcError };

export interface LocalInspectionBinding extends InspectionTransportBinding {
  readonly inspection: LocalInspectionService;
}

const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_PAYLOAD_BYTES = 16 * 1024 * 1024;

/** @aiPurpose Create the legacy-local inspection authority.
 * @aiUsage Open before mounting; the host must enforce loopback/Origin policy. This mode has no authenticated tenant boundary. */
export function createLocalInspectionBinding(
  options: LocalInspectionOptions = {},
): LocalInspectionBinding {
  if (["mode", "profile", "foundation", "authentication"].some((key) => key in options))
    throw new Error("Use createAuthenticatedDebugServer for explicit authentication");
  const paths = createInspectionPaths(options.basePath);
  const requestTimeoutMs = readPositiveInteger(
    options.requestTimeoutMs,
    DEFAULT_REQUEST_TIMEOUT_MS,
    "requestTimeoutMs",
  );
  const maxPayloadBytes = readPositiveInteger(
    options.maxPayloadBytes,
    DEFAULT_MAX_PAYLOAD_BYTES,
    "maxPayloadBytes",
  );
  if (options.storage && (options.storageMode !== undefined || options.storageDir !== undefined)) {
    throw new Error("Provide either storage or built-in storage options, not both");
  }

  const sessions = new RuntimeSessionManager();
  const httpHandler = createHttpRequestHandler({
      basePath: paths.basePath,
    ...(options.devtoolsAssetsDir === undefined
      ? {}
      : { devtoolsAssetsDir: options.devtoolsAssetsDir }),
    sessionCount: () => sessions.listSessions().length,
  });
  const storage =
    options.storage ??
    createServerStorage({
      ...(options.storageMode === undefined ? {} : { mode: options.storageMode }),
      ...(options.storageDir === undefined ? {} : { directory: options.storageDir }),
      ...(options.storageMaxIssues === undefined ? {} : { maxIssues: options.storageMaxIssues }),
      ...(options.storageMaxTimelineRecords === undefined
        ? {}
        : { maxTimelineRecords: options.storageMaxTimelineRecords }),
      ...(options.storageMaxRecordBytes === undefined
        ? {}
        : { maxRecordBytes: options.storageMaxRecordBytes }),
    });
  const storageCoordinator = new StorageCoordinator(storage);
  const issues = createIssueRpcApplication({
    sessions,
    storage: storageCoordinator,
    storageMode: storage.mode,
    ...(options.issueDiagnosticSink === undefined
      ? {}
      : { issueDiagnosticSink: options.issueDiagnosticSink }),
  });
  const relay = createRuntimeRelay({
    basePath: paths.basePath,
    sessions,
    storageSessions: storageCoordinator,
    issues,
    ...(options.projectId === undefined ? {} : { defaultProjectId: options.projectId }),
    requestTimeoutMs,
    maxPayloadBytes,
    isStarted: () => lifecycle.isOpen(),
  });
  const lifecycle = createBindingLifecycle({
    open: () => storage.open(),
    close: async () => {
      await relay.stop();
      await retainedExports.drain();
      await storage.dispose();
    },
    restartable: true,
  });
  const retainedExports = createRetainedInspectionExports({
    storage,
    projectId: options.projectId,
    isOpen: lifecycle.isOpen,
  });
  const transport = createTransportBinding(lifecycle, httpHandler, relay.handleUpgrade, [], paths.basePath);

  async function issueCommand<Method extends "create_review_issue" | "promote_issue">(
    sessionId: string,
    method: Method,
    params: RpcMethodContractMap[Method]["params"],
  ): Promise<RpcMethodContractMap[Method]["result"]> {
    if (!isJsonValue(params))
      throw new DebugServerRpcError({
        code: "INVALID_PARAMS",
        message: "Issue params must be bounded JSON",
      });
    const response = await issues.handle(
      {
        id: createId("issue-command"),
        type: "request",
        sessionId,
        method,
        params: structuredClone(params),
      },
      relay,
    );
    if (!response.ok) throw new DebugServerRpcError(response.error);
    return response.result as RpcMethodContractMap[Method]["result"];
  }

  const inspection: LocalInspectionService = {
    createRetainedReader: retainedExports.createReader,
    createRetainedCatalog: retainedExports.createCatalog,
    listSessions() {
      return sessions.listSessions();
    },
    captureRuntimeConnection(sessionId) {
      const original = sessions.getConnection(sessionId);
      if (!lifecycle.isOpen() || !original || original.socket.readyState !== WebSocket.OPEN) return undefined;
      let ended = false;
      return Object.freeze({current() {
        if (!lifecycle.isOpen() || sessions.getConnection(sessionId) !== original || original.socket.readyState !== WebSocket.OPEN) ended = true;
        return !ended;
      }});
    },
    listRuntimePages() {
      return sessions.listRuntimePages();
    },
    callRuntime: relay.callRuntime,
    createReviewIssue: (sessionId, params) =>
      issueCommand(sessionId, RPC_METHODS.createReviewIssue, params),
    promoteIssue: (sessionId, params) => issueCommand(sessionId, RPC_METHODS.promoteIssue, params),
    storage,
    createIssue(scope, issue, events) {
      return storageCoordinator.createIssue(scope, issue, events);
    },
    listIssues(scope, params) {
      return storageCoordinator.listIssues(scope, params);
    },
    getIssueTrace(scope, params) {
      return storageCoordinator.getIssueTrace(scope, params);
    },
    resolveIssue(scope, params) {
      return storageCoordinator.resolveIssue(scope, params);
    },
    appendTimeline(scope, record) {
      return storageCoordinator.appendTimeline(scope, record);
    },
    recentTimeline(scope, params) {
      return storageCoordinator.recentTimeline(scope, params);
    },
  };
  return { ...transport, inspection };
}

function readPositiveInteger(value: number | undefined, fallback: number, label: string): number {
  const result = value ?? fallback;
  if (!Number.isInteger(result) || result <= 0) {
    throw new Error(`${label} must be a positive integer`);
  }
  return result;
}

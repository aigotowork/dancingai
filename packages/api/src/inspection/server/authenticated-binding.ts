import { createInspectionPaths } from "@dancingai/inspection-contracts/protocol";
/** @aiPurpose Compose authenticated inspection services and transports without a listener. */
import {
  type GetIssueScreenshotResult,
  isGetIssueScreenshotResult,
  type SaasProfile,
} from "@dancingai/inspection-contracts/protocol";
import type { FoundationOptions, ServerServiceFoundation } from "./application/contracts.js";
import { createServerServiceFoundation } from "./application/service-foundation.js";
import {
  createBindingLifecycle,
  createTransportBinding,
  type InspectionTransportBinding,
} from "./binding.js";
import { ServerServiceError } from "./domain/service-failure.js";
import { createIssueRpcApplication, type IssueStoragePort } from "./issues/application.js";
import type { IssueCreateDiagnosticSink } from "./issues/diagnostics.js";
import { createRuntimeRelay } from "./runtime/relay.js";
import { RuntimeSessionManager } from "./runtime/sessions.js";
import type { AssetCapture } from "./transport/asset-rpc.js";
import { createConnectionAuthority } from "./transport/connection-authority.js";
import type { AuthenticatedTransportLimits } from "./transport/contracts.js";
import { createHttpControl } from "./transport/http-control.js";
import { createHttpRequestHandler } from "./transport/http-gateway.js";

export interface AuthenticatedInspectionOptions {
  /** Neutral native transport mount; defaults to the legacy root layout. */
  basePath?: string;
  mode: "authenticated-local" | "hosted";
  profile: SaasProfile;
  foundation: FoundationOptions;
  devtoolsAssetsDir?: string;
  limits?: Partial<AuthenticatedTransportLimits>;
  /** Optional safe Issue-application diagnostics; does not change wire errors or retain history. */
  issueDiagnosticSink?: IssueCreateDiagnosticSink;
}
export interface AuthenticatedInspectionBinding extends InspectionTransportBinding {
  readonly service: ServerServiceFoundation;
  readonly limits: Readonly<AuthenticatedTransportLimits>;
}

/** @aiPurpose Create one authenticated inspection authority and listener-free transport.
 * @aiUsage Open before mounting, apply the exposed HTTP limits, and close before releasing the host listener. */
export function createAuthenticatedInspectionBinding(
  options: AuthenticatedInspectionOptions,
  borrowed?: {service: ServerServiceFoundation; projectId: string},
): AuthenticatedInspectionBinding {
  if (
    !options ||
    !["authenticated-local", "hosted"].includes(options.mode) ||
    !["authenticated-v1", "durable-v1"].includes(options.profile) ||
    !options.foundation ||
    (options.mode === "hosted" &&
      (options.profile !== "durable-v1" || options.foundation.repositories.kind !== "sqlite")) ||
    ["storage", "storageMode", "storageDir", "projectId", "authentication"].some(
      (key) => key in options,
    )
  )
    throw new ServerServiceError(
      "invalid-input",
      "Explicit authenticated mode, profile and one repository authority are required",
    );
  const paths = createInspectionPaths(options.basePath);
  const limits: AuthenticatedTransportLimits = {
    maxConnections: 100,
    maxQueuedFrames: 16,
    maxPendingRequests: 100,
    maxPayloadBytes: 1024 * 1024,
    requestTimeoutMs: 10000,
    connectionLifetimeMs: 3600000,
    recheckIntervalMs: 1000,
    ...options.limits,
  };
  for (const [key, value] of Object.entries(limits)) {
    const upper =
      key === "maxPayloadBytes"
        ? 16 * 1024 * 1024
        : key === "connectionLifetimeMs"
          ? 86400000
          : key === "requestTimeoutMs"
            ? 60000
            : key === "recheckIntervalMs"
              ? 5000
              : 10000;
    if (!Number.isSafeInteger(value) || value < 1 || value > upper)
      throw new ServerServiceError("invalid-input", "Transport limits must be finite and bounded");
  }
  const service = borrowed?.service ?? createServerServiceFoundation(options.foundation);
  const sessions = new RuntimeSessionManager();
  const denied = async (): Promise<never> => {
    throw new ServerServiceError("unauthenticated");
  };
  const storage: IssueStoragePort = {
    createIssue: denied,
    listIssues: denied,
    getIssueTrace: denied,
    resolveIssue: denied,
    recentTimeline: denied,
    listRecoveryScopes: denied,
    listRecoveredIssues: denied,
    getRecoveredIssueTrace: denied,
  };
  const issues = createIssueRpcApplication({
    sessions,
    storage,
    storageMode: options.foundation.repositories.kind === "volatile" ? "volatile" : "persistent",
    ...(options.issueDiagnosticSink === undefined
      ? {}
      : { issueDiagnosticSink: options.issueDiagnosticSink }),
  });
  const capture: AssetCapture = async (context, locator) => {
    await service.auth.check(context, "issue:write", locator.runtimeSessionId);
    const missing: GetIssueScreenshotResult = {
      status: "unavailable",
      reason: "session-unavailable",
      projectId: locator.projectId,
      sessionId: locator.runtimeSessionId,
      issueId: locator.issueId,
      referenceId: locator.referenceId,
    };
    let value: unknown;
    try {
      await authority.checkRuntime(locator.runtimeSessionId, locator.projectId);
      value = await relay.callRuntime(locator.runtimeSessionId, "get_issue_screenshot", {
        issueId: locator.issueId,
        referenceId: locator.referenceId,
      });
      await authority.checkRuntime(locator.runtimeSessionId, locator.projectId);
    } catch {
      await service.auth.check(context, "issue:write");
      return missing;
    }
    if (
      !isGetIssueScreenshotResult(
        value,
        { issueId: locator.issueId, referenceId: locator.referenceId },
        locator.runtimeSessionId,
      ) ||
      value.projectId !== locator.projectId
    )
      throw new ServerServiceError("unavailable");
    return value;
  };
  const authority = createConnectionAuthority({
    ...(borrowed ? {projectId: borrowed.projectId} : {}),
    basePath: paths.basePath,
    capture,
    service,
    sessions,
    profile: options.profile,
    limits,
  });
  const relay = createRuntimeRelay({
    basePath: paths.basePath,
    sessions,
    issues,
    authorization: authority,
    storageSessions: { registerSession() {}, unregisterSession() {}, clearSessions() {} },
    requestTimeoutMs: limits.requestTimeoutMs,
    maxPayloadBytes: limits.maxPayloadBytes,
    maxPendingRequests: limits.maxPendingRequests,
    isStarted: () => lifecycle.isOpen(),
  });
  const httpHandler = createHttpControl({
    ...(borrowed ? {projectId: borrowed.projectId} : {}),
    basePath: paths.basePath,
    capture,
    service,
    profile: options.profile,
    limits,
    fallback: createHttpRequestHandler({
      basePath: paths.basePath,
      sessionCount: () => 0,
      ...(options.devtoolsAssetsDir === undefined
        ? {}
        : { devtoolsAssetsDir: options.devtoolsAssetsDir }),
    }),
  });
  const lifecycle = createBindingLifecycle({
    open: async () => {if (!borrowed) await service.open();},
    close: async () => {
      await relay.stop();
      await httpHandler.close();
      if (!borrowed) await service.dispose();
    },
    restartable: false,
  });
  const transport = createTransportBinding(
    lifecycle,
    httpHandler,
    relay.handleUpgrade,
    Object.keys(paths.httpRoutes),
    paths.basePath,
  );
  return { ...transport, service, limits: Object.freeze(limits) };
}

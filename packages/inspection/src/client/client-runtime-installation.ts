/** @aiPurpose Compose installation-scoped providers and replaceable connection-scoped sessions. */
import { ComponentDebugBus } from "../runtime/core/index.js";
import { createComponentAutomationLease } from "./automation/component-automation.js";
import type { ClientComponentAutomationLease } from "./automation/component-automation-contract.js";
import { createClientPageAuditLifecycle } from "./review/page-audit-lifecycle.js";
import {
  type ComponentQueryReadinessPort,
  connectRuntimeToServer,
  type RuntimeWsAuthentication,
  type RuntimeWsConnection,
} from "../transport/index.js";
import type { DebugToolsInstance, ResolvedInstallOptions } from "./client-install-options.js";
import { assertClientAuthenticatedReadiness } from "./connection/client-authenticated-readiness.js";
import { createClientDocumentAssociationLifecycle } from "./connection/document-association-lifecycle.js";
import { createClientBrowserEvidenceLifecycle } from "./evidence/browser-evidence-lifecycle.js";
import { createClientConsoleErrorReader } from "./evidence/console-error-reader.js";
import { createClientEvidenceRpcLifecycle } from "./evidence/evidence-rpc-lifecycle.js";
import { createClientRuntimeEvidenceLifecycle } from "./evidence/runtime-evidence-lifecycle.js";
import { createClientStyleHintLifecycle } from "./evidence/style-hint-lifecycle.js";
import { createIdentityLifecycle } from "./identity/identity-lifecycle.js";
import { createClientIssueScopeSource } from "./issues/issue-scope-source.js";
import { createClientIssueRpcLifecycle } from "./issues/issue-rpc-lifecycle.js";
import { createClientInteractionControlLifecycle } from "./page/interaction-control-lifecycle.js";
import { createClientOverlayLifecycle } from "./page/overlay-lifecycle.js";
import { createClientPageHostLifecycle } from "./page/page-host-lifecycle.js";
import { createClientAdapterContextLifecycle } from "./providers/adapter-context-lifecycle.js";
import { createClientRuntimeProviderLifecycle } from "./providers/runtime-provider-lifecycle.js";
import { createClientRuntimeRpcLifecycle } from "./providers/runtime-rpc-lifecycle.js";
import { createClientRetainedSourceLifecycle } from "./review/retained-source-lifecycle.js";
import { createClientReviewCapturePlanner } from "./review/review-capture-planner.js";
import { createClientCanonicalReviewRpcLifecycle } from "./review/review-rpc-lifecycle.js";
import { createClientRuntimeReviewRpcLifecycle } from "./review/runtime-review-rpc-lifecycle.js";
import { createClientRuntimeReviewSessionLifecycle } from "./review/runtime-review-session-lifecycle.js";
import { createClientStyleAttributionLifecycle } from "./review/style-attribution-lifecycle.js";
import { createClientScreenshotProviderLifecycle } from "./screenshot/screenshot-provider-lifecycle.js";

export interface ClientRuntimeInstallation extends DebugToolsInstance {
  reconnect(serverUrl?: string): RuntimeWsConnection["ready"];
  suspendConnection(): void;
  replaceConnection(authentication: RuntimeWsAuthentication): RuntimeWsConnection["ready"];
}

/** Composes one immutable project scope; the public facade owns singleton and ticket acquisition. */
export function createClientRuntimeInstallation(
  resolvedOptions: ResolvedInstallOptions,
  initialAuthentication?: RuntimeWsAuthentication,
  observeConnection?: (connection: RuntimeWsConnection) => void,
  deferLocalConnection = false,
): ClientRuntimeInstallation {
  const automationLeases = new Set<ClientComponentAutomationLease>();
  const revokeAutomation = () => {
    for (const lease of [...automationLeases]) lease.dispose();
  };
  const authenticated = initialAuthentication !== undefined;
  const projectId =
    initialAuthentication?.binding.projectId ??
    resolvedOptions.projectId ??
    resolvedOptions.appName;
  const bus = new ComponentDebugBus({
    appName: resolvedOptions.appName,
    ...(resolvedOptions.route === undefined ? {} : { route: resolvedOptions.route }),
    ...(resolvedOptions.url === undefined ? {} : { url: resolvedOptions.url }),
    issues: { projectId },
  });
  const adapterContext = createClientAdapterContextLifecycle({
    ...(resolvedOptions.adapterContext === undefined
      ? {}
      : { initial: resolvedOptions.adapterContext }),
    ...(resolvedOptions.adapterContextSource === undefined
      ? {}
      : { source: resolvedOptions.adapterContextSource }),
  });
  let styleHints: ReturnType<typeof createClientStyleHintLifecycle>;
  try {
    styleHints = createClientStyleHintLifecycle(resolvedOptions.styleHintSource);
  } catch (error) {
    adapterContext.dispose();
    throw error;
  }
  let identity: ReturnType<typeof createIdentityLifecycle> | undefined;
  let runtimeEvidence: ReturnType<typeof createClientRuntimeEvidenceLifecycle> | undefined;
  let retainedSources: ReturnType<typeof createClientRetainedSourceLifecycle> | undefined;
  try {
    identity = resolvedOptions.definitionSource
      ? createIdentityLifecycle({
          source: resolvedOptions.definitionSource,
          bus,
          ...(resolvedOptions.applicationReady === undefined
            ? {}
            : { applicationReady: resolvedOptions.applicationReady }),
          ...(resolvedOptions.hookSourceMapLookup === undefined
            ? {}
            : { hookSourceMapLookup: resolvedOptions.hookSourceMapLookup }),
        })
      : undefined;
    runtimeEvidence =
      identity === undefined
        ? undefined
        : createClientRuntimeEvidenceLifecycle({
            bus,
            identity,
            projectId,
            styleHints,
            adapterContext,
            ...(globalThis.document === undefined ? {} : { document: globalThis.document }),
          });
  } catch (error) {
    identity?.beginDispose();
    identity?.finishDispose();
    adapterContext.dispose();
    styleHints.dispose();
    throw error;
  }
  const sessions = createClientRuntimeReviewSessionLifecycle();
  if (identity !== undefined) {
    retainedSources = createClientRetainedSourceLifecycle({
      bus,
      identity,
      sessions,
      projectId,
      ...(globalThis.document === undefined ? {} : { document: globalThis.document }),
    });
  }
  const interactions = createClientInteractionControlLifecycle(sessions, () =>
    overlay.resetInteractionSurface(),
  );
  const pageAudit =
    identity === undefined
      ? undefined
      : createClientPageAuditLifecycle({
          bus,
          identity,
          sessions,
          ...(globalThis.document === undefined ? {} : { document: globalThis.document }),
        });
  const overlay = createClientOverlayLifecycle({
    bus,
    ...(globalThis.document === undefined ? {} : { document: globalThis.document }),
    interactionControl: interactions,
    isToolUiTarget: (target) => pageHost.ownsEventTarget(target),
    ...(identity === undefined ? {} : { identity }),
  });
  const pageHost = createClientPageHostLifecycle(sessions, interactions, {
    onInteractionReleased: overlay.resetInteractionSurface,
    acquireComponentPresentation: overlay.acquireComponentPresentation,
    ...(globalThis.document === undefined ? {} : { document: globalThis.document }),
  });
  const browserEvidence = createClientBrowserEvidenceLifecycle({
    onNavigation: revokeAutomation,
    bus,
    ...(resolvedOptions.networkCapture === undefined
      ? {}
      : { networkCapture: resolvedOptions.networkCapture }),
    ...(identity === undefined ? {} : { identity }),
  });
  let screenshots: ReturnType<typeof createClientScreenshotProviderLifecycle> | undefined;
  try {
    screenshots =
      identity === undefined
        ? undefined
        : createClientScreenshotProviderLifecycle({
            bus,
            identity,
            sessions,
            visualFreshness: browserEvidence,
            ...(resolvedOptions.screenshotProviderSource === undefined
              ? {}
              : { source: resolvedOptions.screenshotProviderSource }),
            ...(globalThis.document === undefined ? {} : { document: globalThis.document }),
          });
  } catch (error) {
    pageHost.dispose();
    interactions.dispose();
    sessions.dispose();
    browserEvidence.dispose();
    identity?.beginDispose();
    identity?.finishDispose();
    runtimeEvidence?.dispose();
    adapterContext.dispose();
    styleHints.dispose();
    throw error;
  }
  const planner = createClientReviewCapturePlanner({
    bus,
    isScreenshotReady: () => screenshots?.isReady() === true,
    isBrowserReady: browserEvidence.isReady,
  });
  const styleAttribution =
    identity === undefined || runtimeEvidence === undefined
      ? undefined
      : createClientStyleAttributionLifecycle({
          bus,
          identity,
          registry: runtimeEvidence.adapterRegistry,
          styleHints,
          adapterContext,
          sessions,
          visualFreshness: browserEvidence,
        });
  const runtimeRpc = createClientRuntimeRpcLifecycle(
    bus,
    browserEvidence,
    identity?.identityReady,
    identity,
  );
  const evidenceRpc =
    runtimeEvidence === undefined
      ? undefined
      : createClientEvidenceRpcLifecycle(bus, runtimeEvidence, projectId);
  const captureIssueScope = createClientIssueScopeSource(
    resolvedOptions,
    browserEvidence.getNavigationRevision,
  );
  const issueRpc = createClientIssueRpcLifecycle({
    bus,
    projectId,
    planner,
    sessions,
    ...(captureIssueScope === undefined ? {} : { captureScope: captureIssueScope }),
  });
  const runtimeReviewRpc = createClientRuntimeReviewRpcLifecycle({
    bus,
    projectId,
    planner,
    sessions,
    ...(styleAttribution === undefined ? {} : { styleAttribution }),
  });
  const canonicalReviewRpc = createClientCanonicalReviewRpcLifecycle({
    ...(pageAudit === undefined ? {} : { pageAuditTrigger: pageAudit }),
    bus,
    projectId,
    sessions,
    ...(retainedSources !== undefined
      ? { runtimeEvidence: { detectVisualAnomalies: retainedSources.detectVisualAnomalies } }
      : runtimeEvidence === undefined
        ? {}
        : { runtimeEvidence }),
    ...(resolvedOptions.auditRunProvider !== undefined
      ? { auditProvider: resolvedOptions.auditRunProvider }
      : retainedSources === undefined
        ? {}
        : { auditProvider: retainedSources.auditProvider }),
    ...(retainedSources === undefined ? {} : { auditTrigger: retainedSources }),
    ...(resolvedOptions.issuePromotionProvider !== undefined
      ? { promotionProvider: resolvedOptions.issuePromotionProvider }
      : retainedSources === undefined
        ? {}
        : { promotionProvider: retainedSources.promotionProvider }),
    anomalyReady: false,
    auditEnabled: resolvedOptions.auditEnabled,
  });
  const documentAssociation = createClientDocumentAssociationLifecycle({
    bus,
    projectId,
    sessions,
    ...(globalThis.document === undefined ? {} : { document: globalThis.document }),
    ...(globalThis.window === undefined ? {} : { window: globalThis.window }),
  });
  const runtimeProviders =
    identity === undefined
      ? undefined
      : createClientRuntimeProviderLifecycle({
          bus,
          identity,
          runtimeRpc,
          visualFreshness: browserEvidence,
          ...(runtimeEvidence === undefined
            ? {}
            : { adapterRegistry: runtimeEvidence.adapterRegistry }),
          adapterContext,
          ...(globalThis.document === undefined ? {} : { document: globalThis.document }),
        });
  let connection: RuntimeWsConnection | undefined;
  let connectionReady: RuntimeWsConnection["ready"] = Promise.reject(
    new Error("Runtime connection has not started"),
  );
  void connectionReady.catch(() => undefined);
  let constructedConnection: RuntimeWsConnection | undefined;
  let disposed = false;
  let connectionEpoch = 0;
  let unsubscribeConnection = () => {};
  try {
    if (!authenticated) {
      activateSessionFacilities();
      const error = browserEvidence.activate();
      if (error !== undefined) throw error;
    }
    if (!deferLocalConnection || authenticated) {
      constructedConnection = createConnection(
        bus,
        resolvedOptions,
        identity?.readiness,
        initialAuthentication,
      );
      connection = constructedConnection;
      connectionReady = attachConnection(connection, initialAuthentication);
    }
  } catch (error) {
    // Composition construction is synchronous; rollback all acquired ownership before
    // rethrowing so a failed install cannot orphan handlers, overlays, or React observers.
    let rollbackError = pageHost.dispose();
    try {
      const overlayError = overlay.dispose();
      rollbackError ??= overlayError;
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      const evidenceRpcError = evidenceRpc?.dispose();
      rollbackError ??= evidenceRpcError;
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      const runtimeReviewError = runtimeReviewRpc.dispose();
      rollbackError ??= runtimeReviewError;
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      const canonicalReviewError = canonicalReviewRpc.dispose();
      rollbackError ??= canonicalReviewError;
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      const documentAssociationError = documentAssociation.dispose();
      rollbackError ??= documentAssociationError;
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      const screenshotError = screenshots?.dispose();
      rollbackError ??= screenshotError;
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      styleAttribution?.dispose();
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      const issueRpcError = issueRpc.dispose();
      rollbackError ??= issueRpcError;
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      const runtimeRpcError = runtimeRpc.dispose();
      rollbackError ??= runtimeRpcError;
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      const runtimeEvidenceError = runtimeEvidence?.dispose();
      rollbackError ??= runtimeEvidenceError;
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      retainedSources?.dispose();
      pageAudit?.dispose();
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      const adapterContextError = adapterContext.dispose();
      rollbackError ??= adapterContextError;
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      const styleHintError = styleHints.dispose();
      rollbackError ??= styleHintError;
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      identity?.beginDispose();
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      constructedConnection?.dispose();
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      const identityError = identity?.finishDispose();
      rollbackError ??= identityError;
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    try {
      const browserError = browserEvidence.dispose();
      rollbackError ??= browserError;
    } catch (cleanupError) {
      rollbackError ??= cleanupError;
    }
    interactions.dispose();
    sessions.dispose();
    void rollbackError;
    throw error;
  }
  if (identity !== undefined) {
    void identity.identityReady.then((outcome) => {
      if (disposed || outcome.status !== "committed") return;
      try {
        const runtimeEvidenceError = runtimeEvidence?.activate();
        if (runtimeEvidenceError === undefined) evidenceRpc?.activate();
        canonicalReviewRpc.setProviderReadiness({
          anomaly: runtimeEvidenceError === undefined,
          audit: runtimeEvidenceError === undefined,
          promotion: runtimeEvidenceError === undefined,
        });
        const providerError = runtimeProviders?.activate();
        const screenshotError = screenshots?.activate();
        if (runtimeEvidenceError === undefined && providerError === undefined) {
          runtimeReviewRpc.activateStyleAttribution();
        }
        overlay.activate();
        void screenshotError;
      } catch {
        // Association activation is capability evidence; failure stays fail-closed.
      }
    });
  }

  const unsubscribeAutomationSession = sessions.subscribe(revokeAutomation);
  const originalConsoleDocument = globalThis.document;
  const instance: ClientRuntimeInstallation = {
    get ready() {
      return connectionReady;
    },
    identityReady: identity?.identityReady ?? Promise.resolve({ status: "disabled" }),
    get identityStatus() {
      return identity?.identityStatus ?? { status: "disabled" };
    },
    acquireLocalComponents(document) {
      return disposed ? undefined : identity?.acquireLocalComponents(document);
    },
    readConsoleErrors(document, limit) {
      const session = sessions.getSnapshot();
      return createClientConsoleErrorReader({
        bus,
        ...(originalConsoleDocument === undefined ? {} : { document: originalConsoleDocument }),
        ...(captureIssueScope === undefined ? {} : { captureScope: captureIssueScope }),
        getStartedAt: browserEvidence.getStartedAt,
        isCurrent: () =>
          !disposed &&
          !session.disposed &&
          session.sessionId !== undefined &&
          sessions.getSnapshot().epoch === session.epoch &&
          browserEvidence.isReady(),
      })(document, limit);
    },
    acquireComponentAutomation(document, authority) {
      if (
        disposed ||
        document !== globalThis.document ||
        !authority ||
        !["human", "ai", "replay"].includes(authority.initiator)
      )
        return undefined;
      const local = identity?.acquireLocalComponents(document);
      if (!local) return undefined;
      const scope = captureIssueScope?.();
      const lease = createComponentAutomationLease(
        local,
        bus,
        authority,
        () => automationLeases.delete(lease),
        () => globalThis.document === document && (scope?.isCurrent() ?? true),
      );
      automationLeases.add(lease);
      return lease;
    },
    openReviewPageHost(options) {
      if (disposed) throw new Error("Cannot open a page host from disposed debug tools");
      return pageHost.openReviewHost(options);
    },
    setAuditEnabled(enabled) {
      if (disposed) throw new Error("Cannot change audit providers on disposed debug tools");
      canonicalReviewRpc.setAuditEnabled(enabled);
    },
    suspendConnection,
    replaceConnection(authentication) {
      if (disposed) throw new Error("Cannot reconnect disposed debug tools");
      if (!authenticated || authentication.binding.projectId !== projectId) {
        throw new Error("Client project changes require a new installation");
      }
      suspendConnection();
      connection = createConnection(bus, resolvedOptions, identity?.readiness, authentication);
      connectionReady = attachConnection(connection, authentication);
      return connectionReady;
    },
    reconnect(serverUrl) {
      if (disposed) throw new Error("Cannot reconnect disposed debug tools");
      if (authenticated) throw new Error("Authenticated reconnect requires a fresh ticket");
      suspendConnection();
      if (serverUrl !== undefined) resolvedOptions.serverUrl = serverUrl;
      connection = createConnection(bus, resolvedOptions, identity?.readiness);
      connectionReady = attachConnection(connection);
      return connectionReady;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribeAutomationSession();
      revokeAutomation();
      identity?.revokeLocalComponents();
      let cleanupError: unknown;
      const cleanup = (action: () => unknown): void => {
        try {
          const result = action();
          cleanupError ??= result;
        } catch (error) {
          cleanupError ??= error;
        }
      };
      cleanup(() => {
        unsubscribeConnection();
      });
      cleanup(() => pageHost.dispose());
      cleanup(() => runtimeReviewRpc.dispose());
      cleanup(() => canonicalReviewRpc.dispose());
      cleanup(() => documentAssociation.dispose());
      cleanup(() => evidenceRpc?.dispose());
      cleanup(() => issueRpc.dispose());
      cleanup(() => runtimeRpc.dispose());
      cleanup(() => screenshots?.dispose());
      cleanup(() => styleAttribution?.dispose());
      cleanup(() => runtimeProviders?.dispose());
      cleanup(() => runtimeEvidence?.dispose());
      cleanup(() => retainedSources?.dispose());
      cleanup(() => pageAudit?.dispose());
      cleanup(() => adapterContext.dispose());
      cleanup(() => styleHints.dispose());
      cleanup(() => overlay.dispose());
      cleanup(() => interactions.dispose());
      cleanup(() => sessions.dispose());
      cleanup(() => identity?.beginDispose());
      cleanup(() => browserEvidence.dispose());
      try {
        connection?.dispose();
      } catch (error) {
        cleanupError ??= error;
      } finally {
        try {
          const identityError = identity?.finishDispose();
          cleanupError ??= identityError;
        } catch (error) {
          cleanupError ??= error;
        }
      }
      if (cleanupError !== undefined) throw cleanupError;
    },
  };

  function activateSessionFacilities(): void {
    for (const action of [
      issueRpc.activate,
      runtimeReviewRpc.activate,
      canonicalReviewRpc.activate,
      documentAssociation.activate,
    ]) {
      const error = action();
      if (error !== undefined) throw error;
    }
  }

  function bindConnection(current: RuntimeWsConnection): void {
    // Original evidence scope exists before collectors or document observations can run.
    issueRpc.bindConnection(current);
    runtimeRpc.bindConnection(current);
    evidenceRpc?.bindConnection(current);
    runtimeReviewRpc.bindConnection(current);
    canonicalReviewRpc.bindConnection(current);
    documentAssociation.bindConnection(current);
    overlay.bindConnection(current);
    const error = browserEvidence.activate();
    if (error !== undefined) throw error;
  }

  function attachConnection(
    current: RuntimeWsConnection,
    authentication?: RuntimeWsAuthentication,
  ): RuntimeWsConnection["ready"] {
    const epoch = ++connectionEpoch;
    if (authentication === undefined) {
      bindConnection(current);
      observeConnection?.(current);
      return current.ready;
    }
    const binding = authentication.binding;
    let terminal = false;
    const unsubscribe = current.subscribeLifecycle((observation) => {
      if (observation.state === "ready" || disposed || epoch !== connectionEpoch) return;
      terminal = true;
      try {
        suspendConnection();
      } catch {
        /* Terminal cleanup continues across owner failures. */
      }
    });
    unsubscribeConnection = unsubscribe;
    if (terminal) unsubscribe();
    const ready = current.ready
      .then((session) => {
        if (disposed || terminal || epoch !== connectionEpoch)
          throw new Error("Client connection was replaced");
        assertClientAuthenticatedReadiness(current, session, binding);
        activateSessionFacilities();
        bindConnection(current);
        return session;
      })
      .catch((error: unknown) => {
        if (epoch === connectionEpoch) {
          try {
            suspendConnection();
          } catch {
            /* Preserve the bounded startup failure. */
          }
        }
        throw error;
      });
    void ready.catch(() => undefined);
    return ready;
  }

  function suspendConnection(): void {
    connectionEpoch += 1;
    revokeAutomation();
    let firstError: unknown;
    const cleanup = (action: () => unknown): void => {
      try {
        const result = action();
        firstError ??= result;
      } catch (error) {
        firstError ??= error;
      }
    };
    cleanup(() => {
      unsubscribeConnection();
    });
    unsubscribeConnection = () => {};
    cleanup(() => documentAssociation.unbindConnection());
    cleanup(() => canonicalReviewRpc.unbindConnection());
    cleanup(() => runtimeReviewRpc.unbindConnection());
    cleanup(() => evidenceRpc?.unbindConnection());
    cleanup(() => runtimeRpc.unbindConnection());
    cleanup(() => overlay.unbindConnection());
    cleanup(() => issueRpc.unbindConnection());
    cleanup(() => {
      sessions.replace(undefined);
    });
    if (authenticated) cleanup(() => browserEvidence.suspend());
    cleanup(() => connection?.dispose());
    if (firstError !== undefined) throw firstError;
  }

  return instance;
}

function createConnection(
  bus: ComponentDebugBus,
  options: ResolvedInstallOptions,
  readiness?: ComponentQueryReadinessPort,
  authentication?: RuntimeWsAuthentication,
): RuntimeWsConnection {
  const connection = connectRuntimeToServer({
    url: options.serverUrl,
    bus,
    ...(options.reportPresence
      ? {
          presence: () => ({
            route: globalThis.location?.pathname ?? options.route,
            url: globalThis.location?.href ?? options.url,
            title: globalThis.document?.title,
            capabilities: bus.getRuntimeInfo().capabilities,
            componentReadiness: readiness?.read() ?? "unsupported",
          }),
        }
      : {}),
    ...(options.projectId === undefined ? {} : { expectedProjectId: options.projectId }),
    ...(authentication === undefined ? {} : { authentication }),
    ...(readiness === undefined ? {} : { componentQueryReadiness: readiness }),
    registration: {
      ...(options.userAgent === undefined ? {} : { userAgent: options.userAgent }),
      ...(options.reportPresence && globalThis.location
        ? {
            route: globalThis.location.pathname,
            url: globalThis.location.href,
          }
        : {}),
    },
  });

  // The generated Vite entry need not consume readiness just to avoid an
  // unhandled rejection when the optional local server is unavailable.
  void connection.ready.catch(() => undefined);
  return connection;
}

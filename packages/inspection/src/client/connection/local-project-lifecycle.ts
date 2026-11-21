/** @aiPurpose Own optional local-project registration retry and replacement Runtime connections. */
import type { RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { RuntimeWsConnection } from "../../transport/index.js";
import type { ResolvedInstallOptions } from "../client-install-options.js";
import {
  type ClientRuntimeInstallation,
  createClientRuntimeInstallation,
} from "../client-runtime-installation.js";
import type { ComponentIdentityInitialOutcome } from "../identity/identity-lifecycle.js";
import type { ClientConnectionOwner } from "./document-connection-lifecycle.js";
import {
  type LocalProjectConnection,
  LocalProjectConnectionError,
  type LocalProjectConnectionOptions,
  type LocalProjectDiagnostic,
  type LocalProjectFailureCode,
  type LocalProjectStatus,
  localProjectDiagnostic,
  validateLocalProjectConnection,
} from "./local-project-contract.js";

/** @aiPurpose Retry discovery and fresh sessions without replaying any business operation.
 * @aiUsage The installation owns this lifecycle; suspension cancels retries and dispose releases every timer. */
export function createLocalProjectLifecycle(
  options: ResolvedInstallOptions,
  project: LocalProjectConnectionOptions,
): ClientConnectionOwner {
  if (typeof project?.connect !== "function")
    throw new TypeError("localProject.connect must be a function");
  for (const value of [project.projectId, project.appName]) {
    if (
      typeof value !== "string" ||
      !value ||
      value.length > 256 ||
      value.trim() !== value ||
      value.includes("\0")
    )
      throw new TypeError("localProject requires stable projectId and appName from Node metadata");
  }
  let runtime: ClientRuntimeInstallation | undefined;
  let selected: LocalProjectConnection | undefined;
  let session: RuntimeSession | undefined;
  let attempt: AbortController | undefined;
  let unsubscribe = () => {};
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let statusTimer: ReturnType<typeof setInterval> | undefined;
  let retryDelay = 500;
  let suspended = false;
  let disposed = false;
  let lastStatus = "";
  let diagnostic: LocalProjectDiagnostic | undefined;
  let settleIdentity!: (value: ComponentIdentityInitialOutcome) => void;
  const identityReady = new Promise<ComponentIdentityInitialOutcome>((resolve) => {
    settleIdentity = resolve;
  });
  // Install the React observer before the business renderer evaluates, even while Server is absent.
  runtime = createClientRuntimeInstallation(
    {
      ...options,
      projectId: project.projectId,
      appName: project.appName,
      reportPresence: true,
    },
    undefined,
    observe,
    true,
  );
  void runtime.identityReady.then((value) => {
    if (!disposed) {
      settleIdentity(value);
      publishConnected();
    }
  });
  let ready = replace();

  const owner: ClientConnectionOwner = {
    get ready() {
      return ready;
    },
    identityReady,
    get identityStatus() {
      return (
        runtime?.identityStatus ??
        (disposed ? { status: "disposed" } : { status: "starting", definitionGeneration: 0 })
      );
    },
    acquireLocalComponents(document) {
      return disposed ? undefined : runtime?.acquireLocalComponents(document);
    },
    readConsoleErrors(document, limit) {
      return !disposed && !suspended && runtime ? runtime.readConsoleErrors(document, limit) : {status: 'unavailable', reason: 'Runtime connection is unavailable'};
    },
    acquireComponentAutomation(document, authority) {
      return disposed ? undefined : runtime?.acquireComponentAutomation(document, authority);
    },
    reconnect() {
      if (disposed) throw new Error("Cannot reconnect disposed debug tools");
      suspended = false;
      ready = replace();
      return ready;
    },
    suspendConnection() {
      suspended = true;
      cancel();
      runtime?.suspendConnection();
      publish({ state: "offline", message: "Page suspended" });
    },
    openReviewPageHost(request) {
      return runtime?.openReviewPageHost(request);
    },
    setAuditEnabled(enabled) {
      options.auditEnabled = enabled;
      runtime?.setAuditEnabled(enabled);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancel();
      settleIdentity({
        status: "failed",
        diagnostic: { stage: "scheduling", code: "disposed" },
      });
      try {
        runtime?.dispose();
      } finally {
        publish({ state: "disposed" });
      }
    },
  };
  return owner;

  function publish(status: LocalProjectStatus): void {
    const key = JSON.stringify(status);
    if (lastStatus === key) return;
    lastStatus = key;
    try {
      project.onStatus?.(status);
    } catch {
      /* Optional presentation never owns connection lifetime. */
    }
  }
  function publishConnected(): void {
    if (!disposed && !suspended && session && selected && runtime)
      publish({
        state: "connected",
        project: selected,
        session: { ...session },
        components: runtime.identityStatus,
      });
  }
  function cancel(): void {
    attempt?.abort();
    attempt = undefined;
    clearTimeout(retryTimer);
    clearInterval(statusTimer);
    retryTimer = undefined;
    statusTimer = undefined;
    unsubscribe();
    unsubscribe = () => {};
    session = undefined;
  }
  function retry(): void {
    if (disposed || suspended || retryTimer !== undefined) return;
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      ready = replace();
    }, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 5_000);
  }
  function observe(connection: RuntimeWsConnection): void {
    unsubscribe();
    unsubscribe = connection.subscribeLifecycle((state) => {
      if (state.state !== "closed" || disposed || suspended) return;
      session = undefined;
      clearInterval(statusTimer);
      statusTimer = undefined;
      diagnostic = localProjectDiagnostic(undefined, "connection-failed");
      publish({ state: "offline", message: diagnostic.message, diagnostic });
      retry();
    });
  }
  function replace(): Promise<RuntimeSession> {
    cancel();
    const current = new AbortController();
    attempt = current;
    publish({
      state: "connecting",
      ...(diagnostic ? { message: diagnostic.message, diagnostic } : {}),
    });
    const pending = run(current);
    void pending.catch(() => undefined);
    return pending;
  }
  async function run(current: AbortController): Promise<RuntimeSession> {
    // Let the public singleton be installed before invoking a host callback.
    await Promise.resolve();
    const deadline = setTimeout(() => current.abort(), 10_000);
    let fallback: LocalProjectFailureCode = "unavailable";
    try {
      const value = await abortable(
        Promise.resolve().then(() => {
          assertCurrent(current);
          return project.connect(current.signal);
        }),
        current.signal,
      );
      fallback = "invalid-response";
      const connection = validateLocalProjectConnection(value);
      assertCurrent(current);
      if (project.projectId !== connection.projectId)
        throw new LocalProjectConnectionError("identity-changed");
      selected = connection;
      if (!runtime) throw new Error("Local Runtime is disposed");
      fallback = "connection-failed";
      const connectionReady = runtime.reconnect(connection.runtimeUrl);
      const accepted = await abortable(connectionReady, current.signal);
      assertCurrent(current);
      session = accepted;
      retryDelay = 500;
      diagnostic = undefined;
      publishConnected();
      assertCurrent(current);
      statusTimer = setInterval(publishConnected, 1_000);
      return accepted;
    } catch (error) {
      if (attempt === current && !disposed && !suspended) {
        unsubscribe();
        unsubscribe = () => {};
        try {
          runtime?.suspendConnection();
        } catch {
          /* Original cleanup attempted all owned resources. */
        }
        diagnostic = localProjectDiagnostic(error, current.signal.aborted ? "timeout" : fallback);
        publish({
          state: "offline",
          message: diagnostic.message,
          diagnostic,
        });
        retry();
      }
      throw error;
    } finally {
      clearTimeout(deadline);
    }
  }
  function assertCurrent(current: AbortController): void {
    if (disposed || suspended || attempt !== current || current.signal.aborted)
      throw new Error("Local project connection cancelled");
  }
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new Error("Local project connection cancelled or timed out"));
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    void promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

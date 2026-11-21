import {
  prepareRuntimeWsAuthentication,
  type RuntimeWsConnection,
} from "../../transport/index.js";
import type {
  ClientRuntimeAuthenticationOptions,
  ResolvedInstallOptions,
} from "../client-install-options.js";
import {
  type ClientRuntimeInstallation,
  createClientRuntimeInstallation,
} from "../client-runtime-installation.js";
import type {
  ComponentIdentityInitialOutcome,
  ComponentIdentityStatus,
} from "../identity/identity-lifecycle.js";
import { copyClientRuntimeBinding } from "./client-authenticated-readiness.js";
import type { ClientConnectionOwner } from "./document-connection-lifecycle.js";

/** Owns asynchronous trusted bootstrap and explicit fresh-ticket replacement; never owns wire behavior. */
export function createAuthenticatedClientLifecycle(
  options: ResolvedInstallOptions,
  authentication: ClientRuntimeAuthenticationOptions,
): ClientConnectionOwner {
  if (
    authentication === null ||
    typeof authentication !== "object" ||
    typeof authentication.acquireTicket !== "function"
  ) {
    throw new TypeError("Invalid Client runtime authentication options");
  }
  const binding = copyClientRuntimeBinding(authentication.binding);
  const acquireTicket = authentication.acquireTicket.bind(authentication);
  let runtime: ClientRuntimeInstallation | undefined;
  let attempt: AbortController | undefined;
  let disposed = false;
  let failure: ComponentIdentityStatus | undefined;
  let settleIdentity!: (outcome: ComponentIdentityInitialOutcome) => void;
  const identityReady = new Promise<ComponentIdentityInitialOutcome>((resolve) => {
    settleIdentity = resolve;
  });
  let ready = replace();

  return {
    get ready() {
      return ready;
    },
    identityReady,
    get identityStatus(): ComponentIdentityStatus {
      if (disposed) return { status: "disposed" };
      return (
        runtime?.identityStatus ??
        failure ??
        (options.definitionSource === undefined
          ? { status: "disabled" }
          : { status: "starting", definitionGeneration: 0 })
      );
    },
    acquireLocalComponents(document) {
      return disposed ? undefined : runtime?.acquireLocalComponents(document);
    },
    readConsoleErrors(document, limit) {
      return !disposed && runtime ? runtime.readConsoleErrors(document, limit) : {status: 'unavailable', reason: 'Runtime bootstrap is unavailable'};
    },
    acquireComponentAutomation(document, authority) {
      return disposed ? undefined : runtime?.acquireComponentAutomation(document, authority);
    },
    reconnect() {
      if (disposed) throw new Error("Cannot reconnect disposed debug tools");
      ready = replace();
      return ready;
    },
    suspendConnection() {
      if (disposed) return;
      const current = attempt;
      attempt = undefined;
      current?.abort();
      runtime?.suspendConnection();
    },
    openReviewPageHost(request) {
      if (disposed) throw new Error("Cannot open a page host from disposed debug tools");
      if (runtime === undefined) throw new Error("Client runtime bootstrap is pending");
      return runtime.openReviewPageHost(request);
    },
    setAuditEnabled(enabled) {
      if (disposed) throw new Error("Cannot change audit providers on disposed debug tools");
      options.auditEnabled = enabled;
      runtime?.setAuditEnabled(enabled);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      attempt?.abort();
      attempt = undefined;
      settleIdentity({ status: "failed", diagnostic: { stage: "scheduling", code: "disposed" } });
      const current = runtime;
      runtime = undefined;
      current?.dispose();
    },
  };

  function replace(): RuntimeWsConnection["ready"] {
    attempt?.abort();
    const current = new AbortController();
    attempt = current;
    failure = undefined;
    let suspensionError: unknown;
    try {
      runtime?.suspendConnection();
    } catch (error) {
      suspensionError = error;
    }
    const result = run(current, suspensionError);
    // Generated development entries need not catch merely to suppress unhandled rejections.
    void result.catch(() => undefined);
    return result;
  }

  async function run(
    current: AbortController,
    suspensionError: unknown,
  ): RuntimeWsConnection["ready"] {
    try {
      // The singleton is claimed before entering application-supplied ticket code.
      await Promise.resolve();
      assertCurrent(current);
      if (suspensionError !== undefined) throw new Error("Client connection cleanup failed");
      copyClientRuntimeBinding(binding);
      const ticket = await abortable(
        Promise.resolve()
          .then(() => {
            assertCurrent(current);
            return acquireTicket({ binding, signal: current.signal });
          })
          .catch(() => {
            throw new Error("Client runtime ticket acquisition failed");
          }),
        current.signal,
      );
      assertCurrent(current);
      copyClientRuntimeBinding(binding);
      const prepared = prepareRuntimeWsAuthentication(ticket, binding);
      let connectionReady: RuntimeWsConnection["ready"];
      if (runtime === undefined) {
        runtime = createClientRuntimeInstallation(options, prepared);
        // A reentrant source callback may have cancelled this construction.
        if (disposed || attempt !== current || current.signal.aborted) {
          const obsolete = runtime;
          runtime = undefined;
          obsolete.dispose();
          throw cancelled();
        }
        const created = runtime;
        void created.identityReady.then((outcome) => {
          if (!disposed && runtime === created) settleIdentity(outcome);
        });
        connectionReady = created.ready;
      } else {
        connectionReady = runtime.replaceConnection(prepared);
      }
      const session = await abortable(connectionReady, current.signal);
      assertCurrent(current);
      return session;
    } catch (error) {
      if (attempt === current && !disposed) {
        const obsolete = runtime;
        runtime = undefined;
        try {
          obsolete?.dispose();
        } catch {
          /* Preserve the bootstrap failure after full cleanup. */
        }
        failure = {
          status: "failed",
          diagnostic: { stage: "scheduling", code: "authentication-failed" },
        };
        settleIdentity(failure);
      }
      throw error;
    }
  }

  function assertCurrent(current: AbortController): void {
    if (disposed || attempt !== current || current.signal.aborted) throw cancelled();
  }
}

function cancelled(): Error {
  return new Error("Client runtime connection attempt was cancelled");
}

/** Reject promptly when a trusted supplier ignores AbortSignal; late results are discarded. */
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(cancelled());
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
    void promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

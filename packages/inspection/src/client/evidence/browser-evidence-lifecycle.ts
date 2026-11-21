import {
  type BrowserCollectors,
  type BrowserCollectorsOptions,
  type BrowserRealm,
  type ComponentAttribution,
  createBrowserCollectors,
  createBrowserRealm,
} from "../../runtime/browser/index.js";
import type { ComponentDebugBus } from "../../runtime/core/index.js";
import {CLIENT_CONSOLE_ERROR_OWNER_EVENT} from './console-error-reader.js';
import type { ReactProviderPortLease } from "../../runtime/react/index.js";
import {
  type ClientVisualFreshnessLifecycleOptions,
  createClientVisualFreshnessLifecycle,
} from "./visual-freshness-lifecycle.js";

export interface BrowserEvidenceIdentityPort {
  acquireProviderPorts(): ReactProviderPortLease | undefined;
}

export interface ClientBrowserEvidenceLifecycleOptions {
  readonly bus: ComponentDebugBus;
  readonly networkCapture?: BrowserCollectorsOptions["networkCapture"];
  readonly identity?: BrowserEvidenceIdentityPort;
  /** Notify the installation's explicit local borrowers after original navigation observation. */
  readonly onNavigation?: () => void;
  readonly realm?: BrowserRealm;
  readonly document?: Document;
  readonly window?: Window;
  readonly now?: () => number;
  readonly collectorsFactory?: (options: BrowserCollectorsOptions) => BrowserCollectors;
  readonly visualFreshnessFactory?: typeof createClientVisualFreshnessLifecycle;
  readonly visualFreshnessOptions?: Pick<
    ClientVisualFreshnessLifecycleOptions,
    "mutationObserverFactory" | "resizeObserverFactory"
  >;
}

export interface ClientBrowserEvidenceLifecycle {
  activate(): unknown;
  isReady(): boolean;
  ensureFresh(): void;
  getVisualRevision(): number;
  getNavigationRevision(): number;
  getStartedAt(): number | undefined;
  suspend(): unknown;
  dispose(): unknown;
}

/**
 * @aiPurpose Own installation-scoped browser hooks, readiness and their Core timeline sink.
 * @aiUsage Activate once per active installation and read readiness without collecting evidence.
 */
export function createClientBrowserEvidenceLifecycle(
  options: ClientBrowserEvidenceLifecycleOptions,
): ClientBrowserEvidenceLifecycle {
  const collectorsFactory = options.collectorsFactory ?? createBrowserCollectors;
  const visualFreshness = (options.visualFreshnessFactory ?? createClientVisualFreshnessLifecycle)({
    bus: options.bus,
    ...(options.document === undefined ? {} : { document: options.document }),
    ...(options.window === undefined ? {} : { window: options.window }),
    ...options.visualFreshnessOptions,
  });
  let collectors: BrowserCollectors | undefined;
  let activated = false;
  let disposed = false;
  let collectionEpoch = 0;
  let navigationRevision = 0;
  let startedAt: number | undefined;

  return {
    activate,
    isReady: () => !disposed && activated && collectors?.installed === true,
    suspend,
    ensureFresh: () => visualFreshness.ensureFresh(),
    getVisualRevision: () => visualFreshness.getVisualRevision(),
    getNavigationRevision: () => navigationRevision,
    getStartedAt: () => startedAt,
    dispose,
  };

  function activate(): unknown {
    if (disposed) throw new Error("Cannot activate disposed browser evidence");
    if (activated) return undefined;
    activated = true;
    const epoch = ++collectionEpoch;

    const freshnessError = visualFreshness.activate();
    if (freshnessError !== undefined) return freshnessError;

    const realm = options.realm ?? defaultRealm();
    // A manual import in a non-browser environment remains transport-safe. The
    // injected factory/realm path is used by browser tests and explicit hosts.
    if (realm === undefined && options.collectorsFactory === undefined) return undefined;

    const timelineSink = {
      emit: (record: Parameters<ComponentDebugBus["appendTimelineRecord"]>[0]): void => {
        if (!disposed && activated && epoch === collectionEpoch)
          options.bus.appendTimelineRecord(record);
      },
    };
    const collectorOptions: BrowserCollectorsOptions = {
      ...(realm === undefined ? {} : { realm }),
      ...(options.now === undefined ? {} : { now: options.now }),
      timelineSink,
      ...(options.networkCapture === undefined ? {} : { networkCapture: options.networkCapture }),
      navigationSink: {
        emit: () => {
          if (!disposed && activated && epoch === collectionEpoch) {
            navigationRevision += 1;
            options.onNavigation?.();
          }
        },
      },
      ...(options.identity === undefined ? {} : { resolveComponent: resolveAttribution }),
    };
    try {
      // Notify explicitly activated ordinary-page borrowers before acquiring Runtime hooks.
      const window = options.window ?? globalThis.document?.defaultView;
      try {
        const EventConstructor = (window as (Window & {Event: typeof Event}) | undefined | null)?.Event;
        if (window && EventConstructor) window.dispatchEvent(new EventConstructor(CLIENT_CONSOLE_ERROR_OWNER_EVENT));
      } catch { /* A borrower notification never blocks the business Runtime. */ }
      collectors = collectorsFactory(collectorOptions);
      collectors.install();
      startedAt = (options.now ?? Date.now)();
      return undefined;
    } catch (error) {
      try {
        collectors?.dispose();
      } catch {
        // Preserve the installation failure; disposal is best effort here.
      }
      collectors = undefined;
      const freshnessError = visualFreshness.dispose();
      return freshnessError ?? error;
    }
  }

  function suspend(): unknown {
    collectionEpoch += 1;
    activated = false;
    startedAt = undefined;
    const active = collectors;
    collectors = undefined;
    try {
      active?.dispose();
    } catch (error) {
      return error;
    }
    return undefined;
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    const collectorError = suspend();
    const freshnessError = visualFreshness.dispose();
    return collectorError ?? freshnessError;
  }

  function resolveAttribution(element: Element): ComponentAttribution {
    let lease: ReactProviderPortLease | undefined;
    try {
      lease = options.identity?.acquireProviderPorts();
      if (lease === undefined) return { status: "unavailable" };
      const result = lease.association.resolveComponentFromElement(element);
      if (result.status === "ok") return { status: "ok", component: result.value };
      if (result.status === "stale") return { status: "stale", reason: result.reason };
      if (result.status === "not-found") return { status: "not-found", reason: result.reason };
      if (result.status === "error") return { status: "error", reason: result.reason };
      return { status: "unavailable", reason: result.reason };
    } catch (error) {
      return {
        status: "error",
        reason: error instanceof Error ? error.message : "resolver-failed",
      };
    }
  }
}

function defaultRealm(): BrowserRealm | undefined {
  const candidate = (globalThis as { window?: unknown }).window;
  if (candidate === undefined) return undefined;
  return createBrowserRealm(candidate as never);
}

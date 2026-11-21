import type { ComponentDebugBus, ComponentIndexSnapshotInput } from "../../runtime/core/index.js";
import {
  type HookSourceMapLookup,
  installReact19ComponentIdentity,
  type React19ComponentIndexDriverOptions,
  type React19ComponentIndexSnapshot,
  type ReactIdentityProducer,
  type ReactInspectionResult,
  type ReactProviderPortLease,
} from "../../runtime/react/index.js";
import type { ComponentQueryReadinessPort } from "../../transport/index.js";
import type { DebugDefinitionSnapshot } from "@dancingai/inspection-contracts/values";
import type { ClientLocalComponentsLease } from "./local-component-contract.js";
import { createLocalComponentLeases } from "./local-component-leases.js";
import {
  type NormalizedDefinitionSnapshot,
  normalizeDefinitionSnapshot,
  toReactDefinitionSnapshot,
} from "./identity-definition-snapshot.js";

const INITIAL_READINESS_TIMEOUT_MS = 10_000;

export interface DebugDefinitionSource {
  getSnapshot(): DebugDefinitionSnapshot;
  subscribe(listener: (snapshot: DebugDefinitionSnapshot) => void): () => void;
}

export type ComponentIdentityDiagnostic = {
  stage: "definitions" | "runtime-react" | "runtime-core" | "scheduling";
  code: string;
  detail?: string;
};

export type ComponentIdentityInitialOutcome =
  | { status: "disabled" }
  | {
      status: "committed";
      definitionGeneration: number;
      indexGeneration: number;
      componentCount: number;
      capturedAt: number;
    }
  | { status: "unsupported"; diagnostic: ComponentIdentityDiagnostic }
  | { status: "failed"; diagnostic: ComponentIdentityDiagnostic };

export type ComponentIdentityStatus =
  | { status: "disabled" }
  | { status: "starting"; definitionGeneration: number }
  | {
      status: "ready";
      definitionGeneration: number;
      indexGeneration: number;
      lastRefreshDiagnostic?: ComponentIdentityDiagnostic;
    }
  | { status: "unsupported"; diagnostic: ComponentIdentityDiagnostic }
  | { status: "failed"; diagnostic: ComponentIdentityDiagnostic }
  | { status: "disposed" };

export interface IdentityLifecycleOptions {
  readonly source: DebugDefinitionSource;
  readonly applicationReady?: PromiseLike<void>;
  readonly bus: ComponentDebugBus;
  readonly scope?: Document | ShadowRoot;
  readonly now?: () => number;
  readonly hookSourceMapLookup?: HookSourceMapLookup;
  readonly producerFactory?: (options: React19ComponentIndexDriverOptions) => ReactIdentityProducer;
}

export interface IdentityLifecycle {
  readonly identityReady: Promise<ComponentIdentityInitialOutcome>;
  readonly identityStatus: ComponentIdentityStatus;
  readonly readiness: ComponentQueryReadinessPort;
  acquireLocalComponents(document: Document): ClientLocalComponentsLease | undefined;
  revokeLocalComponents(): void;
  isProviderContextCurrent(registryGeneration?: number): boolean;
  /** Wait only for an already scheduled capture; never starts collection or revives an epoch. */
  waitForCurrentCapture(signal?: AbortSignal): Promise<boolean>;
  acquireProviderPorts(): ReactProviderPortLease | undefined;
  releaseProviderPorts(): unknown;
  beginDispose(): void;
  finishDispose(): unknown;
}

interface ActiveRefresh {
  readonly epoch: number;
  readonly indexGeneration: number;
  readonly definitionGeneration: number;
}

/** Owns the definition, React capture, Core commit, publication fence, and terminal cleanup lifecycle. */
export function createIdentityLifecycle(options: IdentityLifecycleOptions): IdentityLifecycle {
  const now = options.now ?? (() => Date.now());
  const producerFactory = options.producerFactory ?? installReact19ComponentIdentity;
  const scope = options.scope ?? globalThis.document;
  let disposed = false;
  let epoch = 1;
  let activeSnapshot: NormalizedDefinitionSnapshot | undefined;
  let producer: ReactIdentityProducer | undefined;
  let providerLease: ReactProviderPortLease | undefined;
  let sourceUnsubscribe: (() => void) | undefined;
  let invalidationUnsubscribe: (() => void) | undefined;
  let domReadyCleanup: (() => void) | undefined;
  let scheduledFrame: number | ReturnType<typeof setTimeout> | undefined;
  let initialTimeout: ReturnType<typeof setTimeout> | undefined;
  let refreshActive: ActiveRefresh | undefined;
  let dirtyFollowUp = false;
  let refreshReasons = new Set<string>();
  let nextIndexGeneration = 0;
  let initialSettled = false;
  let applicationStarted = options.applicationReady === undefined;
  let domReady = false;
  let providerContextGeneration: number | undefined;
  let resolveInitial: (outcome: ComponentIdentityInitialOutcome) => void = () => undefined;
  let currentStatus: ComponentIdentityStatus = {
    status: "starting",
    definitionGeneration: 0,
  };
  let firstCleanupError: unknown;
  let finalized = false;
  const captureWaiters = new Set<() => void>();
  let localSnapshot: React19ComponentIndexSnapshot | undefined;
  const localComponents = createLocalComponentLeases(
    scope?.nodeType === 9 ? scope as Document : undefined,
    () => {
      const ready = currentStatus.status === "ready" && providerContextGeneration !== undefined &&
        localSnapshot?.generation === providerContextGeneration && scheduledFrame === undefined &&
        refreshActive === undefined && !dirtyFollowUp;
      return {
        status: disposed ? "revoked" : ready ? "ready" :
          currentStatus.status === "starting" || currentStatus.status === "ready" ? "pending" : "unavailable",
        identityStatus: currentStatus,
        ...(ready && localSnapshot ? {
          definitionGeneration: localSnapshot.definitionGeneration,
          indexGeneration: localSnapshot.generation,
          capturedAt: localSnapshot.capturedAt,
          records: localSnapshot.records,
        } : { records: [] }),
      };
    },
    () => acquireProviderPorts()?.association,
  );

  const identityReady = new Promise<ComponentIdentityInitialOutcome>((resolve) => {
    resolveInitial = resolve;
  });

  const readiness: ComponentQueryReadinessPort = {
    read() {
      switch (currentStatus.status) {
        case "starting":
          return "starting";
        case "ready":
          return "ready";
        case "unsupported":
          return "unsupported";
        case "failed":
        case "disposed":
          return "failed";
        case "disabled":
          return "ready";
      }
    },
  };

  initialize();

  return {
    identityReady,
    get identityStatus() {
      return currentStatus;
    },
    readiness,
    acquireLocalComponents: localComponents.acquire,
    revokeLocalComponents: localComponents.dispose,
    waitForCurrentCapture,
    isProviderContextCurrent(registryGeneration?: number) {
      return (
        !disposed &&
        providerContextGeneration !== undefined &&
        (registryGeneration === undefined || providerContextGeneration === registryGeneration)
      );
    },
    acquireProviderPorts,
    releaseProviderPorts,
    beginDispose,
    finishDispose,
  };

  function acquireProviderPorts(): ReactProviderPortLease | undefined {
    if (disposed || producer === undefined) return undefined;
    providerLease ??= producer.acquireProviderPorts();
    return providerLease;
  }

  function initialize(): void {
    if (!isObject(options.source)) {
      failInitial(diagnostic("definitions", "source-invalid"));
      return;
    }
    let subscribe: DebugDefinitionSource["subscribe"];
    let getSnapshot: DebugDefinitionSource["getSnapshot"];
    try {
      subscribe = options.source.subscribe;
      getSnapshot = options.source.getSnapshot;
    } catch {
      failInitial(diagnostic("definitions", "source-invalid"));
      return;
    }
    if (typeof subscribe !== "function" || typeof getSnapshot !== "function") {
      failInitial(diagnostic("definitions", "source-invalid"));
      return;
    }

    try {
      sourceUnsubscribe = subscribe.call(options.source, (snapshot) => {
        acceptSnapshot(snapshot, "update");
      });
      if (typeof sourceUnsubscribe !== "function") {
        throw new TypeError("definition source subscribe must return a function");
      }
    } catch (error) {
      sourceUnsubscribe = undefined;
      failInitial(diagnostic("definitions", "subscribe-failed", errorMessage(error)));
      return;
    }

    let initial: unknown;
    try {
      initial = getSnapshot.call(options.source);
    } catch (error) {
      failInitial(diagnostic("definitions", "snapshot-read-failed", errorMessage(error)));
      return;
    }
    acceptSnapshot(initial, "initial");
    if (currentStatus.status === "failed" || activeSnapshot === undefined) return;

    try {
      if (scope === undefined) throw new Error("document-unavailable");
      producer = producerFactory({
        definitions: toReactDefinitionSnapshot(activeSnapshot),
        scope,
        now,
        ...(options.hookSourceMapLookup === undefined
          ? {}
          : { hookSourceMapLookup: options.hookSourceMapLookup }),
      });
      invalidationUnsubscribe = producer.subscribeInvalidation((reason) => {
        scheduleRefresh(reason);
      });
      if (typeof invalidationUnsubscribe !== "function") {
        throw new TypeError("runtime-react invalidation subscription must return a function");
      }
    } catch (error) {
      failInitial(diagnostic("runtime-react", "install-failed", errorMessage(error)));
      return;
    }

    if (options.applicationReady !== undefined) {
      void Promise.resolve(options.applicationReady).then(
        () => {
          if (disposed || initialSettled) return;
          applicationStarted = true;
          if (domReady) scheduleInitialRefresh("initial");
        },
        () => {
          if (!disposed && !initialSettled) {
            failInitial(diagnostic("scheduling", "application-startup-failed"));
          }
        },
      );
    }
    attachDomFallback();
  }

  function acceptSnapshot(value: unknown, origin: "initial" | "update"): void {
    if (disposed || currentStatus.status === "failed" || currentStatus.status === "unsupported") {
      return;
    }
    let candidate: NormalizedDefinitionSnapshot;
    try {
      candidate = normalizeDefinitionSnapshot(value);
    } catch (error) {
      recordDefinitionFailure(
        diagnostic("definitions", "snapshot-invalid", errorMessage(error)),
        origin === "initial",
      );
      return;
    }
    const previous = activeSnapshot;
    if (previous !== undefined) {
      if (candidate.generation < previous.generation) {
        if (origin === "initial") return;
        recordDefinitionFailure(diagnostic("definitions", "generation-regressed"), false);
        return;
      }
      if (candidate.generation === previous.generation) {
        if (candidate.fingerprint !== previous.fingerprint) {
          recordDefinitionFailure(
            diagnostic("definitions", "generation-conflict"),
            origin === "initial",
          );
        }
        return;
      }
    }

    activeSnapshot = candidate;
    if (currentStatus.status === "starting") {
      currentStatus = {
        status: "starting",
        definitionGeneration: candidate.generation,
      };
    }
    if (producer !== undefined) {
      fenceProviderContext();
      try {
        producer.replaceDefinitions(toReactDefinitionSnapshot(candidate));
      } catch (error) {
        recordDefinitionFailure(
          diagnostic("runtime-react", "replace-definitions-failed", errorMessage(error)),
          false,
        );
        return;
      }
      scheduleRefresh("hmr");
    }
  }

  function attachDomFallback(): void {
    if (disposed || producer === undefined) return;
    const documentLike = scope && isDocument(scope) ? scope : undefined;
    if (documentLike !== undefined && documentLike.readyState === "loading") {
      const listener = () => {
        domReadyCleanup = undefined;
        domReady = true;
        scheduleInitialRefresh("dom");
      };
      documentLike.addEventListener("DOMContentLoaded", listener, {
        once: true,
      });
      domReadyCleanup = () => documentLike.removeEventListener("DOMContentLoaded", listener);
    } else {
      domReady = true;
      scheduleInitialRefresh("initial");
    }
  }

  function scheduleInitialRefresh(reason: string): void {
    scheduleRefresh(reason);
    if (disposed || initialSettled || initialTimeout !== undefined || !applicationStarted) return;
    initialTimeout = setTimeout(() => {
      initialTimeout = undefined;
      if (disposed || initialSettled) return;
      failInitial(diagnostic("scheduling", "initial-timeout"));
    }, INITIAL_READINESS_TIMEOUT_MS);
  }

  function scheduleRefresh(reason: string): void {
    if (
      disposed ||
      producer === undefined ||
      currentStatus.status === "unsupported" ||
      currentStatus.status === "failed"
    ) {
      return;
    }
    if (initialSettled) fenceProviderContext();
    refreshReasons.add(reason);
    if (refreshActive !== undefined) {
      dirtyFollowUp = true;
      return;
    }
    if (scheduledFrame !== undefined) return;
    scheduledFrame = scheduleFrame(() => {
      scheduledFrame = undefined;
      runRefresh();
    });
  }

  function runRefresh(): void {
    if (
      disposed ||
      producer === undefined ||
      activeSnapshot === undefined ||
      currentStatus.status === "failed" ||
      currentStatus.status === "unsupported"
    ) {
      return;
    }
    if (refreshActive !== undefined) {
      dirtyFollowUp = true;
      return;
    }
    const snapshot = activeSnapshot;
    const indexGeneration = allocateGeneration();
    if (indexGeneration === undefined) {
      recordRefreshFailure(diagnostic("scheduling", "index-generation-exhausted"));
      return;
    }
    const active: ActiveRefresh = {
      epoch,
      indexGeneration,
      definitionGeneration: snapshot.generation,
    };
    refreshActive = active;
    const reason = reasonFromReasons();
    refreshReasons = new Set();
    let result:
      | ReactInspectionResult<React19ComponentIndexSnapshot>
      | Promise<ReactInspectionResult<React19ComponentIndexSnapshot>>;
    try {
      result = producer.refresh({
        generation: indexGeneration,
        definitionGeneration: snapshot.generation,
        reason,
      });
    } catch (error) {
      finishRefresh(active, diagnostic("runtime-react", "refresh-threw", errorMessage(error)));
      return;
    }
    if (isPromiseLike<ReactInspectionResult<React19ComponentIndexSnapshot>>(result)) {
      void result.then(
        (value) => finishRefresh(active, value),
        (error: unknown) =>
          finishRefresh(
            active,
            diagnostic("runtime-react", "refresh-rejected", errorMessage(error)),
          ),
      );
    } else {
      finishRefresh(active, result);
    }
  }

  function finishRefresh(
    active: ActiveRefresh,
    result: ReactInspectionResult<React19ComponentIndexSnapshot> | ComponentIdentityDiagnostic,
  ): void {
    try {
      applyRefresh(active, result);
    } finally {
      for (const check of [...captureWaiters]) check();
    }
  }

  function waitForCurrentCapture(signal?: AbortSignal): Promise<boolean> {
    const originalEpoch = epoch;
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (ready: boolean) => {
        clearTimeout(timer);
        captureWaiters.delete(check);
        signal?.removeEventListener("abort", aborted);
        resolve(ready);
      };
      const aborted = () => finish(false);
      const check = () => {
        if (disposed || epoch !== originalEpoch || signal?.aborted) return finish(false);
        if (scheduledFrame !== undefined || refreshActive !== undefined || dirtyFollowUp) return;
        finish(providerContextGeneration !== undefined);
      };
      captureWaiters.add(check);
      signal?.addEventListener("abort", aborted, { once: true });
      timer = setTimeout(aborted, INITIAL_READINESS_TIMEOUT_MS);
      check();
    });
  }

  function applyRefresh(
    active: ActiveRefresh,
    result: ReactInspectionResult<React19ComponentIndexSnapshot> | ComponentIdentityDiagnostic,
  ): void {
    if (refreshActive === active) refreshActive = undefined;
    if (disposed || active.epoch !== epoch) return;
    if (currentStatus.status === "unsupported" || currentStatus.status === "failed") return;
    if (isDiagnostic(result)) {
      recordRefreshFailure(result);
      scheduleFollowUpIfDirty();
      return;
    }
    if (result.status === "unavailable") {
      scheduleFollowUpIfDirty();
      return;
    }
    if (result.status === "unsupported") {
      const failure = diagnostic("runtime-react", result.reason, result.detail);
      if (!initialSettled) failInitial(failure, "unsupported");
      else recordRefreshFailure(failure);
      scheduleFollowUpIfDirty();
      return;
    }
    if (result.status === "error") {
      const failure = diagnostic("runtime-react", result.reason, result.detail);
      if (!initialSettled) failInitial(failure);
      else recordRefreshFailure(failure);
      scheduleFollowUpIfDirty();
      return;
    }
    const snapshot = result.value;
    if (
      snapshot.generation !== active.indexGeneration ||
      snapshot.definitionGeneration !== active.definitionGeneration ||
      !Array.isArray(snapshot.records) ||
      !isNonNegativeSafeInteger(snapshot.capturedAt)
    ) {
      const failure = diagnostic("runtime-react", "incomplete-snapshot");
      if (!initialSettled) failInitial(failure);
      else recordRefreshFailure(failure);
      scheduleFollowUpIfDirty();
      return;
    }
    if (activeSnapshot?.generation !== active.definitionGeneration) {
      dirtyFollowUp = true;
      scheduleFollowUpIfDirty();
      return;
    }
    try {
      const replacement = options.bus.replaceComponentIndex(
        snapshot as ComponentIndexSnapshotInput,
      );
      if (replacement.status === "committed" || replacement.status === "stale") {
        clearInitialTimeout();
        const committedIndexGeneration =
          replacement.status === "committed"
            ? replacement.generation
            : replacement.currentGeneration;
        const componentCount =
          replacement.status === "committed"
            ? replacement.componentCount
            : options.bus.getComponentIndexStatus().componentCount;
        const capturedAt =
          replacement.status === "committed"
            ? snapshot.capturedAt
            : options.bus.getPageSnapshot({ limit: 1 }).capturedAt;
        if (!initialSettled) {
          settleInitial({
            status: "committed",
            definitionGeneration: active.definitionGeneration,
            indexGeneration: committedIndexGeneration,
            componentCount,
            capturedAt,
          });
        }
        currentStatus = {
          status: "ready",
          definitionGeneration: active.definitionGeneration,
          indexGeneration: committedIndexGeneration,
        };
        providerContextGeneration =
          replacement.status === "committed" ? replacement.generation : undefined;
        localSnapshot = replacement.status === "committed" ? structuredClone(snapshot) : undefined;
        localComponents.invalidate();
      }
    } catch (error) {
      const failure = diagnostic("runtime-core", "replace-failed", errorMessage(error));
      if (!initialSettled) failInitial(failure);
      else recordRefreshFailure(failure);
    }
    scheduleFollowUpIfDirty();
  }

  function scheduleFollowUpIfDirty(): void {
    if (!dirtyFollowUp) return;
    dirtyFollowUp = false;
    scheduleRefresh("follow-up");
  }

  function fenceProviderContext(): void {
    localSnapshot = undefined;
    localComponents.invalidate();
    if (providerContextGeneration === undefined) return;
    providerContextGeneration = undefined;
    try {
      options.bus.invalidateAllComponentOperations();
    } catch (error) {
      recordRefreshFailure(
        diagnostic("runtime-core", "operation-invalidation-failed", errorMessage(error)),
      );
    }
  }

  function reasonFromReasons(): "initial" | "commit" | "definitions" | "hmr" | "manual" {
    if (refreshReasons.has("hmr")) return "hmr";
    if (refreshReasons.has("definitions")) return "definitions";
    if (refreshReasons.has("commit")) return "commit";
    if (refreshReasons.has("dom") || refreshReasons.has("initial")) return "initial";
    return "manual";
  }

  function recordDefinitionFailure(failure: ComponentIdentityDiagnostic, initial: boolean): void {
    if (initial && !initialSettled) {
      failInitial(failure);
      return;
    }
    recordRefreshFailure(failure);
  }

  function recordRefreshFailure(failure: ComponentIdentityDiagnostic): void {
    if (!initialSettled) {
      failInitial(failure);
      return;
    }
    if (currentStatus.status === "ready") {
      currentStatus = { ...currentStatus, lastRefreshDiagnostic: failure };
      localComponents.invalidate();
    }
  }

  function failInitial(
    failure: ComponentIdentityDiagnostic,
    status: "failed" | "unsupported" = "failed",
  ): void {
    if (initialSettled) return;
    clearInitialTimeout();
    currentStatus = { status, diagnostic: failure };
    settleInitial({ status, diagnostic: failure });
    stopTerminalWork();
  }

  function settleInitial(outcome: ComponentIdentityInitialOutcome): void {
    if (initialSettled) return;
    initialSettled = true;
    resolveInitial(outcome);
  }

  function beginDispose(): void {
    if (disposed) return;
    disposed = true;
    providerContextGeneration = undefined;
    epoch += 1;
    currentStatus = { status: "disposed" };
    localSnapshot = undefined;
    localComponents.dispose();
    for (const check of [...captureWaiters]) check();
    if (!initialSettled) {
      settleInitial({
        status: "failed",
        diagnostic: diagnostic("scheduling", "disposed"),
      });
    }
    const providerError = releaseProviderPorts();
    firstCleanupError ??= providerError;
    stopScheduledIdentityWork();
  }

  function releaseProviderPorts(): unknown {
    const activeLease = providerLease;
    providerLease = undefined;
    if (activeLease === undefined) return undefined;
    try {
      activeLease.release();
      return undefined;
    } catch (error) {
      return error;
    }
  }

  function stopTerminalWork(): void {
    if (disposed) return;
    epoch += 1;
    providerContextGeneration = undefined;
    localSnapshot = undefined;
    localComponents.dispose();
    stopScheduledIdentityWork();
    const providerError = releaseProviderPorts();
    firstCleanupError ??= providerError;
    try {
      producer?.dispose();
    } catch (error) {
      firstCleanupError ??= error;
    }
    producer = undefined;
  }

  function stopScheduledIdentityWork(): void {
    try {
      sourceUnsubscribe?.();
    } catch (error) {
      firstCleanupError ??= error;
    }
    sourceUnsubscribe = undefined;
    try {
      invalidationUnsubscribe?.();
    } catch (error) {
      firstCleanupError ??= error;
    }
    invalidationUnsubscribe = undefined;
    try {
      domReadyCleanup?.();
    } catch (error) {
      firstCleanupError ??= error;
    }
    domReadyCleanup = undefined;
    if (scheduledFrame !== undefined) {
      try {
        cancelFrame(scheduledFrame);
      } catch (error) {
        firstCleanupError ??= error;
      }
      scheduledFrame = undefined;
    }
    clearInitialTimeout();
    refreshReasons.clear();
    dirtyFollowUp = false;
    refreshActive = undefined;
  }

  function finishDispose(): unknown {
    if (!disposed) beginDispose();
    if (finalized) return firstCleanupError;
    finalized = true;
    try {
      producer?.dispose();
    } catch (error) {
      firstCleanupError ??= error;
    }
    producer = undefined;
    providerLease = undefined;
    const generation = allocateGeneration();
    if (generation !== undefined) {
      try {
        options.bus.replaceComponentIndex({
          generation,
          capturedAt: boundedNow(now),
          records: [],
        });
      } catch (error) {
        firstCleanupError ??= error;
      }
    }
    activeSnapshot = undefined;
    refreshActive = undefined;
    return firstCleanupError;
  }

  function allocateGeneration(): number | undefined {
    if (nextIndexGeneration >= Number.MAX_SAFE_INTEGER) return undefined;
    nextIndexGeneration += 1;
    return nextIndexGeneration;
  }

  function clearInitialTimeout(): void {
    if (initialTimeout === undefined) return;
    clearTimeout(initialTimeout);
    initialTimeout = undefined;
  }
}

function diagnostic(
  stage: ComponentIdentityDiagnostic["stage"],
  code: string,
  detail?: string,
): ComponentIdentityDiagnostic {
  return detail === undefined ? { stage, code } : { stage, code, detail };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function boundedNow(now: () => number): number {
  try {
    const value = now();
    return isNonNegativeSafeInteger(value) ? value : Date.now();
  } catch {
    return Date.now();
  }
}

function scheduleFrame(callback: () => void): number | ReturnType<typeof setTimeout> {
  const request = globalThis.requestAnimationFrame;
  return typeof request === "function" ? request(callback) : setTimeout(callback, 0);
}

function cancelFrame(handle: number | ReturnType<typeof setTimeout>): void {
  const cancel = globalThis.cancelAnimationFrame;
  if (typeof cancel === "function" && typeof handle === "number") cancel(handle);
  else clearTimeout(handle);
}

function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return isObject(value) && typeof value.then === "function";
}

function isDiagnostic(value: unknown): value is ComponentIdentityDiagnostic {
  return (
    isObject(value) &&
    typeof value.stage === "string" &&
    typeof value.code === "string" &&
    (value.detail === undefined || typeof value.detail === "string")
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function isDocument(value: Document | ShadowRoot): value is Document {
  return typeof Document !== "undefined" && value instanceof Document;
}

/** @aiPurpose Bind screenshot capture to the original provider, session, index and visual lifetime. */
import type {
  ComponentDebugBus,
  IssueScreenshotCaptureOutcome,
  IssueScreenshotCaptureRequest,
} from "../../runtime/core/index.js";
import type { ReactProviderPortLease } from "../../runtime/react/index.js";
import {
  captureScreenshot,
  createVisualContextCollector,
  type ScreenshotAnchorFreshnessCheck,
  type ScreenshotCaptureAnchor,
  type ScreenshotCaptureCorrelationV1,
  type ScreenshotCaptureOutcome,
  type ScreenshotProvider,
  type ScreenshotProviderOutcome,
  type VisualContextCollector,
  type ScreenshotCaptureRequest as VisualScreenshotCaptureRequest,
} from "../../runtime/visual/index.js";
import type { ClientRuntimeReviewSessionLifecycle } from "../review/runtime-review-session-lifecycle.js";
import {
  createScreenshotCaptureCorrelation,
  type ReadyClientScreenshotHostSnapshot,
  sameScreenshotCaptureCorrelation,
  screenshotCorrelationKey,
} from "./screenshot-capture-correlation.js";
import { mapScreenshotOutcome } from "./screenshot-capture-projection.js";
import {
  type ClientScreenshotHostAuthoritySnapshotV1,
  type ClientScreenshotHostRegistration,
  getClientScreenshotHostUnavailableReason,
  isClientScreenshotHostReady,
  normalizeClientScreenshotHostSnapshot,
  type ScreenshotHostBindingV1,
  type ScreenshotHostUnavailableReason,
  sameClientScreenshotHostRegistration,
  sameClientScreenshotHostSnapshot,
} from "./screenshot-host-contract.js";
import {
  assertClientScreenshotProviderSource,
  type ClientScreenshotProviderSnapshot,
  type ClientScreenshotProviderSource,
  emptyClientScreenshotProviderSnapshot,
  normalizeClientScreenshotProviderSnapshot,
} from "./screenshot-provider-authority.js";

export type ClientScreenshotProviderReadinessStatus =
  | "absent"
  | "bootstrapping"
  | "ready"
  | "replacing"
  | "unavailable"
  | "disposed";

export type ClientScreenshotProviderReadinessSnapshot =
  | {
      readonly status: Exclude<ClientScreenshotProviderReadinessStatus, "ready" | "unavailable">;
      readonly providerGeneration: number;
      readonly sessionEpoch: number;
      readonly hostGeneration?: number;
    }
  | {
      readonly status: "unavailable";
      readonly reason: ScreenshotHostUnavailableReason;
      readonly providerGeneration: number;
      readonly sessionEpoch: number;
      readonly hostGeneration?: number;
    }
  | {
      readonly status: "ready";
      readonly mode: "legacy";
      readonly providerGeneration: number;
      readonly sessionEpoch: number;
    }
  | {
      readonly status: "ready";
      readonly mode: "host-authoritative";
      readonly providerGeneration: number;
      readonly sessionEpoch: number;
      readonly hostGeneration: number;
      readonly manifestId: string;
      readonly binding: ScreenshotHostBindingV1;
    };

export interface ScreenshotProviderIdentityPort {
  acquireProviderPorts(): ReactProviderPortLease | undefined;
}

export interface ClientScreenshotFreshnessPort {
  ensureFresh(): void;
  getVisualRevision(): number;
}

export interface ClientScreenshotProviderLifecycleOptions {
  readonly bus: Pick<
    ComponentDebugBus,
    "registerIssueScreenshotCapturePort" | "registerRuntimeCapability"
  >;
  readonly identity: ScreenshotProviderIdentityPort;
  readonly sessions: ClientRuntimeReviewSessionLifecycle;
  readonly source?: ClientScreenshotProviderSource;
  readonly visualFreshness: ClientScreenshotFreshnessPort;
  readonly document?: Document;
  readonly now?: () => number;
  readonly collectorFactory?: (
    lease: ReactProviderPortLease,
    screenshotProvider: ScreenshotProvider,
  ) => Pick<VisualContextCollector, "captureComponent" | "captureRegion">;
}

export interface ClientScreenshotProviderLifecycle {
  activate(): unknown;
  getReadinessSnapshot(): ClientScreenshotProviderReadinessSnapshot;
  isReady(): boolean;
  dispose(): unknown;
}

interface HostDispatchContext {
  readonly provider: ScreenshotProvider;
  readonly controller: AbortController;
  readonly lifecycleEpoch: number;
  readonly providerSnapshot: ClientScreenshotProviderSnapshot;
  readonly hostSnapshot: ReadyClientScreenshotHostSnapshot;
  readonly sessionEpoch: number;
  readonly visualRevision: number;
  readonly coreRequest: IssueScreenshotCaptureRequest;
  readonly correlation: ScreenshotCaptureCorrelationV1;
}

/** Adapts one generation-bound host provider to Visual validation and Core artifacts. */
export function createClientScreenshotProviderLifecycle(
  options: ClientScreenshotProviderLifecycleOptions,
): ClientScreenshotProviderLifecycle {
  const now = options.now ?? Date.now;
  let snapshot = emptyClientScreenshotProviderSnapshot();
  let unsubscribe: (() => void) | undefined;
  let unsubscribeHost: (() => void) | undefined;
  let releasePort: (() => void) | undefined;
  let releaseCapability: (() => void) | undefined;
  let collector: Pick<VisualContextCollector, "captureComponent" | "captureRegion"> | undefined;
  let hostSnapshot: ClientScreenshotHostAuthoritySnapshotV1 | undefined;
  let activated = false;
  let disposed = false;
  let replacing = false;
  let hostHandshakeFailed = false;
  let registrationFailed = false;
  let epoch = 0;
  let hasSourceSnapshot = false;
  let hasHostSnapshot = false;
  const pending = new Set<AbortController>();
  const hostDispatchContexts = new Map<string, Set<HostDispatchContext>>();
  const hostProviderDispatcher: ScreenshotProvider = dispatchHostProvider;

  initializeSource();
  const unsubscribeSession = options.sessions.subscribe(() => {
    epoch = nextGeneration(epoch);
    abortPending();
    if (snapshot.host !== undefined) {
      withdrawRegistration();
      reconcileAfterTransition();
    }
  });
  return { activate, getReadinessSnapshot, isReady, dispose };

  function initializeSource(): void {
    const source = options.source;
    if (source === undefined) return;
    assertClientScreenshotProviderSource(source);
    try {
      unsubscribe = source.subscribe((value) => acceptProviderSnapshot(value, false));
      if (typeof unsubscribe !== "function") {
        unsubscribe = undefined;
        throw new TypeError("Screenshot provider source subscribe must return a function");
      }
      acceptProviderSnapshot(source.getSnapshot(), true);
    } catch (error) {
      try {
        unsubscribe?.();
      } catch {
        // Preserve the source handshake failure.
      }
      unsubscribe = undefined;
      try {
        detachHost();
      } catch {
        // Preserve the provider source handshake failure.
      }
      throw error;
    }
  }

  function acceptProviderSnapshot(value: ClientScreenshotProviderSnapshot, initial: boolean): void {
    let normalized: ClientScreenshotProviderSnapshot;
    try {
      normalized = normalizeClientScreenshotProviderSnapshot(value);
    } catch (error) {
      if (initial) throw error;
      return;
    }
    if (!hasSourceSnapshot) {
      hasSourceSnapshot = true;
      snapshot = normalized;
      epoch = nextGeneration(epoch);
      abortPending();
      attachHost(normalized.host, initial);
      reconcileAfterTransition();
      return;
    }
    if (normalized.generation < snapshot.generation) return;
    if (
      normalized.generation === snapshot.generation &&
      (normalized.provider !== snapshot.provider ||
        !sameClientScreenshotHostRegistration(normalized.host, snapshot.host))
    ) {
      if (initial) throw new TypeError("Conflicting Screenshot provider generation");
      return;
    }
    if (normalized.generation === snapshot.generation) return;
    replacing = snapshot.host !== undefined || normalized.host !== undefined;
    snapshot = normalized;
    epoch = nextGeneration(epoch);
    abortPending();
    if (replacing || normalized.provider === undefined) withdrawRegistration();
    try {
      detachHost();
    } catch {
      // Source replacement remains fail-closed even if old host cleanup reports an error.
    }
    attachHost(normalized.host, initial);
    replacing = false;
    reconcileAfterTransition();
  }

  function attachHost(
    registration: ClientScreenshotHostRegistration | undefined,
    initial: boolean,
  ): void {
    if (registration === undefined) return;
    const source = registration.authority;
    hostHandshakeFailed = false;
    try {
      unsubscribeHost = source.subscribe((value) => acceptHostSnapshot(value, false));
      if (typeof unsubscribeHost !== "function") {
        unsubscribeHost = undefined;
        throw new TypeError("Screenshot host source subscribe must return a function");
      }
      acceptHostSnapshot(source.getSnapshot(), true);
    } catch (error) {
      try {
        unsubscribeHost?.();
      } catch {
        // Preserve the host source handshake failure.
      }
      unsubscribeHost = undefined;
      hostSnapshot = undefined;
      hasHostSnapshot = false;
      hostHandshakeFailed = true;
      if (initial) throw error;
    }
  }

  function acceptHostSnapshot(
    value: ClientScreenshotHostAuthoritySnapshotV1,
    initial: boolean,
  ): void {
    let normalized: ClientScreenshotHostAuthoritySnapshotV1;
    try {
      normalized = normalizeClientScreenshotHostSnapshot(value);
    } catch (error) {
      if (initial) throw error;
      return;
    }
    if (hasHostSnapshot && hostSnapshot !== undefined) {
      if (normalized.generation < hostSnapshot.generation) return;
      if (
        normalized.generation === hostSnapshot.generation &&
        !sameClientScreenshotHostSnapshot(normalized, hostSnapshot)
      ) {
        if (initial) throw new TypeError("Conflicting Screenshot host generation");
        return;
      }
      if (normalized.generation === hostSnapshot.generation) return;
    }
    hasHostSnapshot = true;
    hostSnapshot = normalized;
    hostHandshakeFailed = false;
    epoch = nextGeneration(epoch);
    abortPending();
    withdrawRegistration();
    reconcileAfterTransition();
  }

  function detachHost(): void {
    try {
      unsubscribeHost?.();
    } finally {
      unsubscribeHost = undefined;
      hostSnapshot = undefined;
      hasHostSnapshot = false;
      hostHandshakeFailed = false;
    }
  }

  function activate(): unknown {
    if (disposed) throw new Error("Cannot activate disposed Screenshot provider lifecycle");
    if (activated) return undefined;
    activated = true;
    try {
      const lease = options.identity.acquireProviderPorts();
      if (lease === undefined) throw new Error("Screenshot component association is unavailable");
      collector =
        options.collectorFactory?.(lease, hostProviderDispatcher) ??
        createVisualContextCollector({
          rootBorrower: lease.association,
          ...(options.document === undefined ? {} : { document: options.document }),
          now,
          screenshotProvider: hostProviderDispatcher,
        });
      reconcileRegistration();
      return undefined;
    } catch (error) {
      activated = false;
      collector = undefined;
      return error;
    }
  }

  function reconcileRegistration(): void {
    if (!isCompositeEligible()) {
      const releaseError = withdrawRegistration();
      if (releaseError !== undefined) throw releaseError;
      return;
    }
    if (releasePort !== undefined) return;
    let nextReleasePort: (() => void) | undefined;
    let nextReleaseCapability: (() => void) | undefined;
    try {
      nextReleasePort = options.bus.registerIssueScreenshotCapturePort({ capture: captureForCore });
      nextReleaseCapability = options.bus.registerRuntimeCapability("issue-screenshot");
      releasePort = nextReleasePort;
      releaseCapability = nextReleaseCapability;
      registrationFailed = false;
    } catch (error) {
      nextReleaseCapability?.();
      nextReleasePort?.();
      throw error;
    }
  }

  function reconcileAfterTransition(): void {
    if (!activated || disposed) return;
    try {
      reconcileRegistration();
    } catch {
      registrationFailed = true;
      withdrawRegistration();
    }
  }

  function withdrawRegistration(): unknown {
    let firstError: unknown;
    try {
      releaseCapability?.();
    } catch (error) {
      firstError ??= error;
    }
    try {
      releasePort?.();
    } catch (error) {
      firstError ??= error;
    }
    releaseCapability = undefined;
    releasePort = undefined;
    return firstError;
  }

  function isCompositeEligible(): boolean {
    if (disposed || !activated || snapshot.provider === undefined || collector === undefined) {
      return false;
    }
    if (snapshot.host === undefined) return true;
    const session = options.sessions.getSnapshot();
    return (
      session.sessionId !== undefined &&
      !session.disposed &&
      hostSnapshot !== undefined &&
      isClientScreenshotHostReady(snapshot.host, hostSnapshot)
    );
  }

  function getReadinessSnapshot(): ClientScreenshotProviderReadinessSnapshot {
    const session = options.sessions.getSnapshot();
    const base = {
      providerGeneration: snapshot.generation,
      sessionEpoch: session.epoch,
      ...(hostSnapshot === undefined ? {} : { hostGeneration: hostSnapshot.generation }),
    };
    if (disposed) return Object.freeze({ status: "disposed", ...base });
    if (replacing) return Object.freeze({ status: "replacing", ...base });
    if (snapshot.provider === undefined) return Object.freeze({ status: "absent", ...base });
    if (snapshot.host === undefined) {
      return releasePort === undefined
        ? Object.freeze({ status: "bootstrapping", ...base })
        : Object.freeze({
            status: "ready",
            mode: "legacy",
            providerGeneration: snapshot.generation,
            sessionEpoch: session.epoch,
          });
    }
    if (hostHandshakeFailed) {
      return Object.freeze({ status: "unavailable", reason: "host-not-bound", ...base });
    }
    if (registrationFailed) {
      return Object.freeze({ status: "unavailable", reason: "host-not-bound", ...base });
    }
    const unavailableReason = getClientScreenshotHostUnavailableReason(snapshot.host, hostSnapshot);
    if (unavailableReason !== undefined) {
      return Object.freeze({ status: "unavailable", reason: unavailableReason, ...base });
    }
    if (
      session.sessionId === undefined ||
      hostSnapshot === undefined ||
      hostSnapshot.status !== "ready"
    ) {
      return Object.freeze({ status: "bootstrapping", ...base });
    }
    if (releasePort === undefined) return Object.freeze({ status: "bootstrapping", ...base });
    return Object.freeze({
      status: "ready",
      mode: "host-authoritative",
      providerGeneration: snapshot.generation,
      sessionEpoch: session.epoch,
      hostGeneration: hostSnapshot.generation,
      manifestId: hostSnapshot.manifestId,
      binding: hostSnapshot.binding,
    });
  }

  function isReady(): boolean {
    return getReadinessSnapshot().status === "ready";
  }

  async function captureForCore(
    request: IssueScreenshotCaptureRequest,
  ): Promise<IssueScreenshotCaptureOutcome> {
    const providerSnapshot = snapshot;
    const provider = providerSnapshot.provider;
    const sampledHost = hostSnapshot;
    const activeCollector = collector;
    const session = options.sessions.getSnapshot();
    const hostRegistration = providerSnapshot.host;
    const readyHost =
      hostRegistration !== undefined &&
      sampledHost !== undefined &&
      isClientScreenshotHostReady(hostRegistration, sampledHost)
        ? sampledHost
        : undefined;
    if (
      disposed ||
      !activated ||
      provider === undefined ||
      activeCollector === undefined ||
      session.sessionId === undefined ||
      request.sessionId !== session.sessionId ||
      (hostRegistration !== undefined && readyHost === undefined)
    ) {
      return { status: "unavailable", code: "provider-not-registered" };
    }
    options.visualFreshness.ensureFresh();
    const visualRevision = options.visualFreshness.getVisualRevision();
    const lifecycleEpoch = epoch;
    const controller = new AbortController();
    const abort = () => controller.abort();
    request.signal.addEventListener("abort", abort, { once: true });
    if (request.signal.aborted) controller.abort();
    pending.add(controller);
    try {
      if (hostRegistration !== undefined && readyHost !== undefined) {
        const correlation = createScreenshotCaptureCorrelation(
          providerSnapshot,
          readyHost,
          session.sessionId,
          session.epoch,
          visualRevision,
        );
        const dispatchContext: HostDispatchContext = {
          provider,
          controller,
          lifecycleEpoch,
          providerSnapshot,
          hostSnapshot: readyHost,
          sessionEpoch: session.epoch,
          visualRevision,
          coreRequest: request,
          correlation,
        };
        addHostDispatchContext(dispatchContext);
        try {
          const outcome = await captureHostAuthoritativeScreenshot(
            activeCollector,
            request,
            correlation,
            options.document,
            visualRevision,
            Math.max(0, request.deadlineAt - boundedNow(now)),
            controller.signal,
            (anchor) =>
              isCurrent(
                lifecycleEpoch,
                providerSnapshot,
                readyHost,
                session.epoch,
                visualRevision,
                request,
                anchor,
                correlation,
              ),
          );
          if (outcome === undefined) {
            return { status: "unavailable", code: "target-unavailable" };
          }
          if (
            !isCurrent(
              lifecycleEpoch,
              providerSnapshot,
              readyHost,
              session.epoch,
              visualRevision,
              request,
              outcome.status === "captured" ? outcome.anchor : undefined,
              correlation,
            )
          ) {
            return { status: "unavailable", code: "stale-capture" };
          }
          return mapScreenshotOutcome(outcome);
        } finally {
          removeHostDispatchContext(dispatchContext);
        }
      }

      const anchor = await captureAnchor(
        activeCollector,
        request,
        options.document,
        visualRevision,
        controller.signal,
      );
      if (anchor === undefined) return { status: "unavailable", code: "target-unavailable" };
      if (
        !isCurrent(
          lifecycleEpoch,
          providerSnapshot,
          sampledHost,
          session.epoch,
          visualRevision,
          request,
        ) ||
        (sampledHost?.status === "ready" && !anchorMatchesHost(anchor, sampledHost.binding))
      ) {
        return { status: "unavailable", code: "stale-capture" };
      }
      const outcome = await captureScreenshot(anchor, provider, {
        signal: controller.signal,
        deadlineMs: Math.max(0, request.deadlineAt - boundedNow(now)),
        now,
        isCurrent: (currentAnchor) =>
          isCurrent(
            lifecycleEpoch,
            providerSnapshot,
            sampledHost,
            session.epoch,
            visualRevision,
            request,
            currentAnchor,
          ),
      });
      return mapScreenshotOutcome(outcome);
    } catch {
      return controller.signal.aborted
        ? { status: "unavailable", code: "stale-capture" }
        : { status: "unavailable", code: "target-unavailable" };
    } finally {
      pending.delete(controller);
      request.signal.removeEventListener("abort", abort);
    }
  }

  function isCurrent(
    lifecycleEpoch: number,
    providerSnapshot: ClientScreenshotProviderSnapshot,
    sampledHost: ClientScreenshotHostAuthoritySnapshotV1 | undefined,
    sessionEpoch: number,
    visualRevision: number,
    request: IssueScreenshotCaptureRequest,
    anchor?: ScreenshotCaptureAnchor,
    correlation?: ScreenshotCaptureCorrelationV1,
  ): boolean {
    const currentSession = options.sessions.getSnapshot();
    return (
      !disposed &&
      activated &&
      lifecycleEpoch === epoch &&
      providerSnapshot.generation === snapshot.generation &&
      providerSnapshot.provider === snapshot.provider &&
      (providerSnapshot.host === undefined ||
        (snapshot.host !== undefined &&
          sameClientScreenshotHostRegistration(providerSnapshot.host, snapshot.host) &&
          sampledHost?.status === "ready" &&
          hostSnapshot?.status === "ready" &&
          sampledHost.generation === hostSnapshot.generation &&
          sameClientScreenshotHostSnapshot(sampledHost, hostSnapshot) &&
          isClientScreenshotHostReady(snapshot.host, hostSnapshot))) &&
      currentSession.epoch === sessionEpoch &&
      currentSession.sessionId === request.sessionId &&
      !request.signal.aborted &&
      options.visualFreshness.getVisualRevision() === visualRevision &&
      (anchor === undefined ||
        (correlation === undefined
          ? anchor.correlation === undefined
          : sameScreenshotCaptureCorrelation(anchor.correlation, correlation)))
    );
  }

  async function dispatchHostProvider(
    request: VisualScreenshotCaptureRequest,
  ): Promise<ScreenshotProviderOutcome> {
    const correlation = request.anchor.correlation;
    if (correlation === undefined) {
      return { status: "unavailable", code: "capture-unsupported" };
    }
    const contexts = hostDispatchContexts.get(screenshotCorrelationKey(correlation));
    const context = contexts?.values().next().value as HostDispatchContext | undefined;
    if (
      context === undefined ||
      !sameScreenshotCaptureCorrelation(correlation, context.correlation) ||
      !isCurrent(
        context.lifecycleEpoch,
        context.providerSnapshot,
        context.hostSnapshot,
        context.sessionEpoch,
        context.visualRevision,
        context.coreRequest,
        request.anchor,
        context.correlation,
      )
    ) {
      for (const pendingContext of contexts ?? []) pendingContext.controller.abort();
      return { status: "unavailable", code: "capture-unsupported" };
    }
    return context.provider(request);
  }

  function addHostDispatchContext(context: HostDispatchContext): void {
    const key = screenshotCorrelationKey(context.correlation);
    const contexts = hostDispatchContexts.get(key) ?? new Set<HostDispatchContext>();
    contexts.add(context);
    hostDispatchContexts.set(key, contexts);
  }

  function removeHostDispatchContext(context: HostDispatchContext): void {
    const key = screenshotCorrelationKey(context.correlation);
    const contexts = hostDispatchContexts.get(key);
    contexts?.delete(context);
    if (contexts?.size === 0) hostDispatchContexts.delete(key);
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    epoch = nextGeneration(epoch);
    abortPending();
    let firstError = withdrawRegistration();
    try {
      unsubscribe?.();
    } catch (error) {
      firstError ??= error;
    }
    try {
      detachHost();
    } catch (error) {
      firstError ??= error;
    }
    try {
      unsubscribeSession();
    } catch (error) {
      firstError ??= error;
    }
    unsubscribe = undefined;
    collector = undefined;
    snapshot = emptyClientScreenshotProviderSnapshot();
    return firstError;
  }

  function abortPending(): void {
    for (const controller of pending) controller.abort();
    pending.clear();
  }
}

async function captureHostAuthoritativeScreenshot(
  collector: Pick<VisualContextCollector, "captureComponent" | "captureRegion">,
  request: IssueScreenshotCaptureRequest,
  correlation: ScreenshotCaptureCorrelationV1,
  document: Document | undefined,
  visualRevision: number,
  deadlineMs: number,
  signal: AbortSignal,
  isCurrent: ScreenshotAnchorFreshnessCheck,
): Promise<ScreenshotCaptureOutcome | undefined> {
  const target = resolveScreenshotTarget(request, document);
  if (target === undefined) return undefined;
  const captureOptions = {
    signal,
    componentScope: "rendered-descendants",
    includeChildren: false,
    includeDom: false,
    includeScreenshot: true,
    screenshotCapture: {
      visualRevision,
      correlation,
      deadlineMs,
      isCurrent,
    },
  } as const;
  const context =
    target.type === "component"
      ? await collector.captureComponent(target.componentId, captureOptions)
      : await collector.captureRegion(target.rect, captureOptions);
  return context.screenshotOutcome;
}

async function captureAnchor(
  collector: Pick<VisualContextCollector, "captureComponent" | "captureRegion">,
  request: IssueScreenshotCaptureRequest,
  document: Document | undefined,
  visualRevision: number,
  signal: AbortSignal,
): Promise<ScreenshotCaptureAnchor | undefined> {
  const target = resolveScreenshotTarget(request, document);
  if (target === undefined) return undefined;
  const context =
    target.type === "component"
      ? await collector.captureComponent(target.componentId, {
          signal,
          componentScope: "rendered-descendants",
          includeChildren: false,
          includeDom: false,
        })
      : await collector.captureRegion(target.rect, { signal });
  const rect = target.type === "component" ? context.componentBox : target.rect;
  if (rect === undefined) return undefined;
  return {
    target,
    viewport: { ...context.viewport },
    rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    visualRevision,
    capturedAt: context.capturedAt,
    ...(context.screenshotScope === undefined ? {} : { scope: context.screenshotScope }),
  };
}

function resolveScreenshotTarget(request: IssueScreenshotCaptureRequest, document?: Document) {
  if (request.target?.type === "page") {
    const view = document?.defaultView;
    if (!view || view.innerWidth <= 0 || view.innerHeight <= 0) return undefined;
    return {type: "region" as const, rect: {x: 0, y: 0, width: view.innerWidth, height: view.innerHeight}};
  }
  return (
    request.target ??
    (request.componentId === undefined
      ? undefined
      : ({ type: "component", componentId: request.componentId } as const))
  );
}

function anchorMatchesHost(
  anchor: ScreenshotCaptureAnchor,
  binding: ScreenshotHostBindingV1,
): boolean {
  return (
    anchor.viewport.width === binding.viewport.width &&
    anchor.viewport.height === binding.viewport.height &&
    anchor.viewport.deviceScaleFactor === binding.viewport.deviceScaleFactor
  );
}

function nextGeneration(value: number): number {
  return value >= Number.MAX_SAFE_INTEGER ? 1 : value + 1;
}

function boundedNow(now: () => number): number {
  const value = now();
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(Math.floor(value), Number.MAX_SAFE_INTEGER);
}

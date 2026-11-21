import type {
  IssueScreenshotCapturePort,
  IssueScreenshotCaptureRequest,
} from "@dancingai/inspection/core";
import {
  type CaptureVisualContextOptions,
  captureScreenshot,
  type ScreenshotCaptureAnchor,
  type ScreenshotProvider,
  type ScreenshotTargetScopeV1,
} from "@dancingai/inspection/visual";
import { describe, expect, it, vi } from "vitest";
import { createClientRuntimeReviewSessionLifecycle } from "../../../src/client/review/runtime-review-session-lifecycle.js";
import type {
  ClientScreenshotHostAuthoritySnapshotV1,
  ClientScreenshotHostRegistration,
  ClientScreenshotHostSupportManifestV1,
} from "../../../src/client/screenshot/screenshot-host-contract.js";
import {
  type ClientScreenshotProviderSnapshot,
  createClientScreenshotProviderAuthority,
} from "../../../src/client/screenshot/screenshot-provider-authority.js";
import { createClientScreenshotProviderLifecycle } from "../../../src/client/screenshot/screenshot-provider-lifecycle.js";

const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

describe("Client Screenshot provider lifecycle", () => {
  it("captures a real page target as the current viewport without a component identity", async () => {
    const provider = capturedProvider();
    const harness = createHarness(mutableSource({generation: 0, provider}), {document: {defaultView: {innerWidth: 800, innerHeight: 600}} as Document});
    harness.sessions.replace("session-1"); harness.lifecycle.activate();
    const request = coreRequest("session-1");
    const {componentId: _component, ...base} = request;
    expect(await harness.capture({...base, target: {type: "page"}})).toMatchObject({status: "captured"});
    expect(provider.mock.calls[0]?.[0].anchor.target).toEqual({type: "region", rect: {x: 0, y: 0, width: 800, height: 600}});
    harness.lifecycle.dispose(); harness.sessions.dispose();
  });

  it("publishes monotonic authority updates and prunes one active registration", () => {
    const authority = createClientScreenshotProviderAuthority();
    const listener = vi.fn();
    authority.subscribe(listener);
    const first = capturedProvider();
    const second = capturedProvider();

    expect(authority.getSnapshot()).toEqual({ generation: 0 });
    const registration = authority.register(first);
    expect(authority.getSnapshot()).toEqual({ generation: 1, provider: first });
    expect(() => authority.register(second)).toThrow("already active");

    registration.update(second);
    expect(authority.getSnapshot()).toEqual({ generation: 2, provider: second });
    registration.dispose();
    expect(authority.getSnapshot()).toEqual({ generation: 3 });
    expect(listener).toHaveBeenCalledTimes(3);

    authority.dispose();
    expect(() => registration.update(first)).toThrow("disposed");
  });

  it("accepts an initial generation-zero provider and maps a validated capture", async () => {
    const provider = capturedProvider();
    const source = mutableSource({ generation: 0, provider });
    const harness = createHarness(source);
    harness.sessions.replace("session-1");

    expect(harness.lifecycle.activate()).toBeUndefined();
    expect(harness.lifecycle.isReady()).toBe(true);
    expect(harness.lifecycle.getReadinessSnapshot()).toMatchObject({
      status: "ready",
      mode: "legacy",
    });
    expect(harness.capabilities).toEqual(["issue-screenshot"]);
    const result = await harness.capture(coreRequest("session-1"));

    expect(result).toEqual({
      status: "captured",
      artifact: {
        mimeType: "image/png", width: 1, height: 1, base64: PNG_1X1,
        sampling: {
          kind: "component-viewport-intersection",
          componentRect: { x: 10, y: 20, width: 100, height: 40 },
          rect: { x: 10, y: 20, width: 100, height: 40 },
          viewport: { width: 800, height: 600, deviceScaleFactor: 2 },
        },
      },
    });
    expect(provider).toHaveBeenCalledWith(
      expect.objectContaining({
        anchor: expect.objectContaining({
          target: { type: "component", componentId: "component_checkout" },
          visualRevision: 7,
        }),
        signal: expect.any(AbortSignal),
      }),
    );
    expect(provider.mock.calls[0]?.[0].anchor).not.toHaveProperty("scope");
    expect(provider.mock.calls[0]?.[0].anchor).not.toHaveProperty("correlation");

    expect(harness.lifecycle.dispose()).toBeUndefined();
    expect(harness.releaseCapability).toHaveBeenCalledTimes(1);
    expect(harness.releasePort).toHaveBeenCalledTimes(1);
    expect(source.unsubscribe).toHaveBeenCalledTimes(1);
    harness.sessions.dispose();
  });

  it("atomically pairs a provider with an optional copied host registration", () => {
    const authority = createClientScreenshotProviderAuthority();
    const provider = capturedProvider();
    const host = hostRegistration(mutableHostSource({ generation: 0, status: "bootstrapping" }));
    const registration = authority.register(provider, host);

    const snapshot = authority.getSnapshot();
    expect(snapshot).toMatchObject({ generation: 1, provider, host });
    expect(snapshot.host).not.toBe(host);
    expect(Object.isFrozen(snapshot.host?.manifest.support.images)).toBe(true);
    expect(() =>
      registration.update(provider, {
        ...host,
        manifest: { ...host.manifest, schemaVersion: 2 } as never,
      }),
    ).toThrow("manifest version");
    expect(() =>
      registration.update(provider, {
        ...host,
        manifest: { ...host.manifest, manifestId: "https://host.invalid/manifest" },
      }),
    ).toThrow("outside bounds");
    expect(authority.getSnapshot()).toEqual(snapshot);

    registration.update(provider);
    expect(authority.getSnapshot()).toEqual({ generation: 2, provider });
    registration.dispose();
    authority.dispose();
  });

  it("advertises host-authoritative Screenshot only for a ready host and current session", () => {
    const hostSource = mutableHostSource({ generation: 0, status: "bootstrapping" });
    const source = mutableSource({
      generation: 0,
      provider: capturedProvider(),
      host: hostRegistration(hostSource),
    });
    const harness = createHarness(source);

    expect(harness.lifecycle.activate()).toBeUndefined();
    expect(harness.lifecycle.getReadinessSnapshot().status).toBe("bootstrapping");
    expect(harness.activeCapabilities).toEqual([]);

    hostSource.emit(readyHostSnapshot(1));
    expect(harness.lifecycle.getReadinessSnapshot().status).toBe("bootstrapping");
    expect(harness.activeCapabilities).toEqual([]);

    harness.sessions.replace("session-1");
    expect(harness.lifecycle.getReadinessSnapshot()).toMatchObject({
      status: "ready",
      mode: "host-authoritative",
      providerGeneration: 0,
      hostGeneration: 1,
      manifestId: "manifest-1",
      binding: { documentId: "document-1", viewportEpoch: 1 },
    });
    expect(harness.activeCapabilities).toEqual(["issue-screenshot"]);

    hostSource.emit({
      generation: 2,
      status: "unavailable",
      reason: "navigation-pending",
    });
    expect(harness.lifecycle.getReadinessSnapshot().status).toBe("unavailable");
    expect(harness.activeCapabilities).toEqual([]);
    expect(harness.releaseCapability).toHaveBeenCalledTimes(1);
    expect(harness.releasePort).toHaveBeenCalledTimes(1);

    hostSource.emit(readyHostSnapshot(3, { documentId: "document-2", viewportEpoch: 2 }));
    expect(harness.lifecycle.isReady()).toBe(true);
    expect(harness.activeCapabilities).toEqual(["issue-screenshot"]);

    harness.sessions.replace(undefined);
    expect(harness.lifecycle.getReadinessSnapshot().status).toBe("bootstrapping");
    expect(harness.activeCapabilities).toEqual([]);
    harness.lifecycle.dispose();
    harness.sessions.dispose();
  });

  it("aborts and fences late host-authoritative bytes on binding and provider transitions", async () => {
    const pending = deferred<Awaited<ReturnType<ScreenshotProvider>>>();
    const provider = vi.fn(() => pending.promise);
    const hostSource = mutableHostSource(readyHostSnapshot(0));
    const source = mutableSource({
      generation: 0,
      provider,
      host: hostRegistration(hostSource),
    });
    const harness = createHarness(source);
    harness.sessions.replace("session-1");
    harness.lifecycle.activate();

    const capture = harness.capture(coreRequest("session-1"));
    await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(1));
    const providerRequest = provider.mock.calls[0]?.[0];
    const signal = providerRequest?.signal;
    expect(providerRequest?.anchor.scope).toEqual({ kind: "single-render-root" });
    expect(providerRequest?.anchor.correlation).toEqual({
      schemaVersion: 1,
      manifestId: "manifest-1",
      providerGeneration: 0,
      hostGeneration: 0,
      sessionId: "session-1",
      sessionEpoch: 1,
      browserInstanceId: "browser-1",
      browserProduct: "Chromium",
      browserVersion: "140.0.0",
      pageId: "page-1",
      tabId: "tab-1",
      documentId: "document-1",
      viewportEpoch: 1,
      viewport: {
        width: 800,
        height: 600,
        deviceScaleFactor: 2,
        pageX: 0,
        pageY: 0,
        zoom: 1,
      },
      visualRevision: 7,
    });
    expect(Object.isFrozen(providerRequest?.anchor)).toBe(true);
    expect(Object.isFrozen(providerRequest?.anchor.correlation)).toBe(true);
    expect(Object.isFrozen(providerRequest?.anchor.correlation?.viewport)).toBe(true);
    hostSource.emit({
      generation: 1,
      status: "unavailable",
      reason: "viewport-unstable",
    });
    await expect(capture).resolves.toEqual({ status: "unavailable", code: "stale-capture" });
    expect(signal?.aborted).toBe(true);

    pending.resolve({
      status: "captured",
      artifact: { mimeType: "image/png", width: 1, height: 1, base64: PNG_1X1 },
    });
    source.emit({ generation: 1, provider: capturedProvider() });
    expect(harness.lifecycle.getReadinessSnapshot()).toMatchObject({
      status: "ready",
      mode: "legacy",
    });
    expect(hostSource.unsubscribe).toHaveBeenCalledTimes(1);
    harness.lifecycle.dispose();
    harness.sessions.dispose();
  });

  it("rejects a correlation viewport mismatch before provider invocation", async () => {
    const provider = capturedProvider();
    const hostSource = mutableHostSource(
      readyHostSnapshot(0, { viewport: { width: 801, pageX: 5, zoom: 1.25 } }),
    );
    const source = mutableSource({
      generation: 0,
      provider,
      host: hostRegistration(hostSource),
    });
    const harness = createHarness(source);
    harness.sessions.replace("session-1");
    harness.lifecycle.activate();

    await expect(harness.capture(coreRequest("session-1"))).resolves.toMatchObject({
      status: "error",
      code: "correlation-mismatch",
    });
    expect(provider).not.toHaveBeenCalled();

    harness.lifecycle.dispose();
    harness.sessions.dispose();
  });

  it("passes an exact explicit-region scope through the host-authoritative provider", async () => {
    const provider = capturedProvider();
    const hostSource = mutableHostSource(readyHostSnapshot(0));
    const source = mutableSource({
      generation: 0,
      provider,
      host: hostRegistration(hostSource),
    });
    const harness = createHarness(source);
    harness.sessions.replace("session-1");
    harness.lifecycle.activate();

    await expect(harness.capture(regionCoreRequest("session-1"))).resolves.toMatchObject({
      status: "captured",
    });
    expect(provider.mock.calls[0]?.[0].anchor).toMatchObject({
      target: { type: "region", rect: { x: 30, y: 40, width: 120, height: 80 } },
      rect: { x: 30, y: 40, width: 120, height: 80 },
      scope: { kind: "explicit-region" },
      correlation: { sessionId: "session-1", hostGeneration: 0, visualRevision: 7 },
    });

    harness.lifecycle.dispose();
    harness.sessions.dispose();
  });

  it("fails closed when mandatory host support remains unknown", () => {
    const hostSource = mutableHostSource(readyHostSnapshot(0));
    const baseHost = hostRegistration(hostSource);
    const host: ClientScreenshotHostRegistration = {
      ...baseHost,
      manifest: {
        ...baseHost.manifest,
        support: {
          ...baseHost.manifest.support,
          images: { ...baseHost.manifest.support.images, corsDenied: "unknown" },
        },
      },
    };
    const source = mutableSource({ generation: 0, provider: capturedProvider(), host });
    const harness = createHarness(source);
    harness.sessions.replace("session-1");

    harness.lifecycle.activate();
    expect(harness.lifecycle.getReadinessSnapshot().status).toBe("unavailable");
    expect(harness.activeCapabilities).toEqual([]);
    harness.lifecycle.dispose();
    harness.sessions.dispose();
  });

  it("aborts stale provider and session work, then removes capability on prune", async () => {
    const firstPending = deferred<Awaited<ReturnType<ScreenshotProvider>>>();
    const first = vi.fn(() => firstPending.promise);
    const secondPending = deferred<Awaited<ReturnType<ScreenshotProvider>>>();
    const second = vi.fn(() => secondPending.promise);
    const source = mutableSource({ generation: 0, provider: first });
    const harness = createHarness(source);
    harness.sessions.replace("session-1");
    harness.lifecycle.activate();

    const staleProviderCapture = harness.capture(coreRequest("session-1"));
    await vi.waitFor(() => expect(first).toHaveBeenCalledTimes(1));
    const firstSignal = first.mock.calls[0]?.[0].signal;
    source.emit({ generation: 1, provider: second });
    await expect(staleProviderCapture).resolves.toEqual({
      status: "unavailable",
      code: "stale-capture",
    });
    expect(firstSignal?.aborted).toBe(true);

    const staleSessionCapture = harness.capture(coreRequest("session-1"));
    await vi.waitFor(() => expect(second).toHaveBeenCalledTimes(1));
    const secondSignal = second.mock.calls[0]?.[0].signal;
    harness.sessions.replace(undefined);
    await expect(staleSessionCapture).resolves.toEqual({
      status: "unavailable",
      code: "stale-capture",
    });
    expect(secondSignal?.aborted).toBe(true);

    source.emit({ generation: 2 });
    expect(harness.lifecycle.isReady()).toBe(false);
    expect(harness.releaseCapability).toHaveBeenCalledTimes(1);
    expect(harness.releasePort).toHaveBeenCalledTimes(1);
    firstPending.resolve({ status: "unavailable", code: "capture-unsupported" });
    secondPending.resolve({ status: "unavailable", code: "capture-unsupported" });
    harness.lifecycle.dispose();
    harness.sessions.dispose();
  });

  it("preserves the last copied host fact after regressing, conflicting, or malformed updates", () => {
    const hostSource = mutableHostSource(readyHostSnapshot(3));
    const source = mutableSource({
      generation: 0,
      provider: capturedProvider(),
      host: hostRegistration(hostSource),
    });
    const harness = createHarness(source);
    harness.sessions.replace("session-1");
    harness.lifecycle.activate();

    hostSource.emit(readyHostSnapshot(2, { documentId: "regressed" }));
    hostSource.emit(readyHostSnapshot(3, { documentId: "conflicting" }));
    hostSource.emit({ ...readyHostSnapshot(4), url: "https://forbidden.invalid" } as never);
    expect(harness.lifecycle.getReadinessSnapshot()).toMatchObject({
      status: "ready",
      mode: "host-authoritative",
      hostGeneration: 3,
      binding: { documentId: "document-1" },
    });
    expect(harness.releaseCapability).not.toHaveBeenCalled();

    harness.lifecycle.dispose();
    harness.sessions.dispose();
  });

  it("rolls back a partially registered Core port when capability activation fails", () => {
    const source = mutableSource({ generation: 0, provider: capturedProvider() });
    const harness = createHarness(source, { failCapability: true });
    harness.sessions.replace("session-1");

    expect(harness.lifecycle.activate()).toBeInstanceOf(Error);
    expect(harness.lifecycle.isReady()).toBe(false);
    expect(harness.releasePort).toHaveBeenCalledTimes(1);
    expect(harness.capabilities).toEqual([]);

    harness.lifecycle.dispose();
    harness.sessions.dispose();
  });

  it("contains a deferred host capability activation failure", () => {
    const hostSource = mutableHostSource({ generation: 0, status: "bootstrapping" });
    const source = mutableSource({
      generation: 0,
      provider: capturedProvider(),
      host: hostRegistration(hostSource),
    });
    const harness = createHarness(source, { failCapability: true });

    expect(harness.lifecycle.activate()).toBeUndefined();
    harness.sessions.replace("session-1");
    expect(() => hostSource.emit(readyHostSnapshot(1))).not.toThrow();
    expect(harness.lifecycle.getReadinessSnapshot()).toMatchObject({
      status: "unavailable",
      reason: "host-not-bound",
    });
    expect(harness.releasePort).toHaveBeenCalledTimes(1);
    expect(harness.activeCapabilities).toEqual([]);

    harness.lifecycle.dispose();
    harness.sessions.dispose();
  });
});

function createHarness(
  source: ReturnType<typeof mutableSource>,
  options: { failCapability?: boolean; document?: Document } = {},
) {
  let port: IssueScreenshotCapturePort | undefined;
  const releasePort = vi.fn();
  const activeCapabilities = new Set<string>();
  const releaseCapability = vi.fn(() => activeCapabilities.delete("issue-screenshot"));
  const capabilities: string[] = [];
  const sessions = createClientRuntimeReviewSessionLifecycle();
  const lifecycle = createClientScreenshotProviderLifecycle({
    ...(options.document === undefined ? {} : {document: options.document}),
    bus: {
      registerIssueScreenshotCapturePort(value) {
        port = value;
        return () => {
          port = undefined;
          releasePort();
        };
      },
      registerRuntimeCapability(capability) {
        if (options.failCapability) throw new Error("capability failed");
        capabilities.push(capability);
        activeCapabilities.add(capability);
        return releaseCapability;
      },
    },
    identity: {
      acquireProviderPorts: () => ({ association: {} }) as never,
    },
    sessions,
    source,
    visualFreshness: {
      ensureFresh: vi.fn(),
      getVisualRevision: () => 7,
    },
    now: () => 1_000,
    collectorFactory: (_lease, screenshotProvider) => ({
      captureComponent: vi.fn(
        async (componentId: string, captureOptions: CaptureVisualContextOptions = {}) => {
          const target = { type: "component", componentId } as const;
          return withFakeScreenshot(
            {
              target,
              viewport: { width: 800, height: 600, deviceScaleFactor: 2 },
              componentBox: { x: 10, y: 20, width: 100, height: 40 },
              capturedAt: 1_001,
              truncated: false,
            },
            target,
            { kind: "single-render-root" },
            captureOptions,
            screenshotProvider,
          ) as never;
        },
      ),
      captureRegion: vi.fn(
        async (
          rect: ScreenshotCaptureAnchor["rect"],
          captureOptions: CaptureVisualContextOptions = {},
        ) => {
          const target = { type: "region", rect } as const;
          return withFakeScreenshot(
            {
              target,
              viewport: { width: 800, height: 600, deviceScaleFactor: 2 },
              capturedAt: 1_001,
              truncated: false,
            },
            target,
            { kind: "explicit-region" },
            captureOptions,
            screenshotProvider,
          ) as never;
        },
      ),
    }),
  });
  return {
    lifecycle,
    sessions,
    capabilities,
    get activeCapabilities() {
      return [...activeCapabilities];
    },
    releasePort,
    releaseCapability,
    capture(request: IssueScreenshotCaptureRequest) {
      if (port === undefined) throw new Error("Screenshot port is unavailable");
      return port.capture(request);
    },
  };
}

async function withFakeScreenshot<
  Context extends {
    readonly viewport: ScreenshotCaptureAnchor["viewport"];
    readonly componentBox?: ScreenshotCaptureAnchor["rect"];
    readonly capturedAt: number;
  },
>(
  context: Context,
  target: ScreenshotCaptureAnchor["target"],
  scope: ScreenshotTargetScopeV1,
  options: CaptureVisualContextOptions,
  provider: ScreenshotProvider,
) {
  if (options.includeScreenshot !== true) return context;
  const rect = target.type === "region" ? target.rect : context.componentBox;
  if (rect === undefined) return context;
  const correlation = options.screenshotCapture?.correlation;
  const anchor: ScreenshotCaptureAnchor = {
    target,
    viewport: context.viewport,
    rect,
    visualRevision: options.screenshotCapture?.visualRevision ?? 0,
    capturedAt: context.capturedAt,
    ...(correlation === undefined ? {} : { scope, correlation }),
  };
  const screenshotOutcome = await captureScreenshot(anchor, provider, {
    ...(options.signal === undefined ? {} : { signal: options.signal }),
    ...(options.screenshotCapture?.deadlineMs === undefined
      ? {}
      : { deadlineMs: options.screenshotCapture.deadlineMs }),
    ...(options.screenshotCapture?.isCurrent === undefined
      ? {}
      : { isCurrent: options.screenshotCapture.isCurrent }),
    now: () => 1_000,
  });
  return { ...context, screenshotOutcome };
}

function hostRegistration(
  authority: ReturnType<typeof mutableHostSource>,
): ClientScreenshotHostRegistration {
  return {
    manifest: completeManifest(),
    authority,
  };
}

function completeManifest(): ClientScreenshotHostSupportManifestV1 {
  return {
    schemaVersion: 1,
    manifestId: "manifest-1",
    provider: { id: "provider-1", version: "1.0.0" },
    hostKind: "cdp",
    browser: { product: "Chromium", version: "140.0.0" },
    targetSemantics: "single-rect-visible-region",
    requiredPermissions: ["Page.captureScreenshot"],
    support: {
      targets: { multiRoot: "fail-closed", portal: "fail-closed" },
      images: {
        corsEnabled: "supported",
        corsDenied: "fail-closed",
        data: "supported",
        blob: "supported",
        background: "supported",
      },
      fonts: { loaded: "supported", failedOrCrossOrigin: "fail-closed" },
      canvas: { clean: "supported", tainted: "fail-closed" },
      video: {
        ordinary: "supported",
        crossOrigin: "fail-closed",
        protected: "fail-closed",
      },
      policy: { strictCsp: "supported", permissionsPolicy: "fail-closed" },
      interruptionAndReplacement: "supported",
    },
    correlationVersion: 1,
  };
}

function readyHostSnapshot(
  generation: number,
  overrides: {
    documentId?: string;
    viewportEpoch?: number;
    viewport?: Partial<
      Extract<ClientScreenshotHostAuthoritySnapshotV1, { status: "ready" }>["binding"]["viewport"]
    >;
  } = {},
): Extract<ClientScreenshotHostAuthoritySnapshotV1, { status: "ready" }> {
  return {
    generation,
    status: "ready",
    manifestId: "manifest-1",
    binding: {
      browserInstanceId: "browser-1",
      browserProduct: "Chromium",
      browserVersion: "140.0.0",
      pageId: "page-1",
      tabId: "tab-1",
      documentId: overrides.documentId ?? "document-1",
      viewportEpoch: overrides.viewportEpoch ?? 1,
      viewport: {
        width: 800,
        height: 600,
        deviceScaleFactor: 2,
        pageX: 0,
        pageY: 0,
        zoom: 1,
        ...overrides.viewport,
      },
    },
  };
}

function mutableHostSource(initial: ClientScreenshotHostAuthoritySnapshotV1) {
  let snapshot = initial;
  const listeners = new Set<(value: ClientScreenshotHostAuthoritySnapshotV1) => void>();
  const unsubscribe = vi.fn();
  return {
    unsubscribe,
    getSnapshot: vi.fn(() => snapshot),
    subscribe: vi.fn((listener: (value: ClientScreenshotHostAuthoritySnapshotV1) => void) => {
      listeners.add(listener);
      return vi.fn(() => {
        listeners.delete(listener);
        unsubscribe();
      });
    }),
    emit(value: ClientScreenshotHostAuthoritySnapshotV1) {
      snapshot = value;
      for (const listener of [...listeners]) listener(value);
    },
  };
}

function coreRequest(sessionId: string): IssueScreenshotCaptureRequest {
  return {
    projectId: "checkout",
    sessionId,
    componentId: "component_checkout",
    target: { type: "component", componentId: "component_checkout" },
    captureStartedAt: 1_000,
    deadlineAt: 6_000,
    signal: new AbortController().signal,
  };
}

function regionCoreRequest(sessionId: string): IssueScreenshotCaptureRequest {
  return {
    projectId: "checkout",
    sessionId,
    target: { type: "region", rect: { x: 30, y: 40, width: 120, height: 80 } },
    captureStartedAt: 1_000,
    deadlineAt: 6_000,
    signal: new AbortController().signal,
  };
}

function capturedProvider(): ReturnType<typeof vi.fn<ScreenshotProvider>> {
  return vi.fn(async () => ({
    status: "captured" as const,
    artifact: { mimeType: "image/png" as const, width: 1, height: 1, base64: PNG_1X1 },
  }));
}

function mutableSource(initial: ClientScreenshotProviderSnapshot) {
  let snapshot = initial;
  const listeners = new Set<(value: ClientScreenshotProviderSnapshot) => void>();
  const unsubscribe = vi.fn();
  return {
    unsubscribe,
    getSnapshot: vi.fn(() => snapshot),
    subscribe: vi.fn((listener: (value: ClientScreenshotProviderSnapshot) => void) => {
      listeners.add(listener);
      return vi.fn(() => {
        listeners.delete(listener);
        unsubscribe();
      });
    }),
    emit(value: ClientScreenshotProviderSnapshot) {
      snapshot = value;
      for (const listener of [...listeners]) listener(value);
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

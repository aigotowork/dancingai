/** @aiPurpose Check the public Client Review declarations from a consumer. */
import {
  type ClientPageHostBridge,
  type ClientScreenshotHostAuthoritySnapshotV1,
  type ClientScreenshotHostRegistration,
  type ClientScreenshotHostSupportManifestV1,
  type ClientScreenshotProvider,
  type ClientScreenshotProviderReadinessSnapshot,
  type ClientScreenshotProviderSource,
  createClientScreenshotProviderAuthority,
  type DebugToolsInstance,
  type InstallDebugToolsOptions,
  isClientReviewPageHostActivation,
  type OpenClientReviewPageHostOptions,
  type ScreenshotCaptureCorrelationV1,
  type ScreenshotHostViewportV1,
  type ScreenshotTargetScopeV1,
} from "@dancingai/inspection/client";

const provider = (async (request) => {
  const correlation: ScreenshotCaptureCorrelationV1 | undefined = request.anchor.correlation;
  const viewport: ScreenshotHostViewportV1 | undefined = correlation?.viewport;
  const scope: ScreenshotTargetScopeV1 | undefined = request.anchor.scope;
  void viewport;
  void scope;
  return {
    status: "unavailable" as const,
    code: "capture-unsupported" as const,
  };
}) satisfies ClientScreenshotProvider;

declare const host: ClientScreenshotHostRegistration;
declare const manifest: ClientScreenshotHostSupportManifestV1;
declare const hostSnapshot: ClientScreenshotHostAuthoritySnapshotV1;
declare const readiness: ClientScreenshotProviderReadinessSnapshot;
const authority = createClientScreenshotProviderAuthority();
const registration = authority.register(provider, host);
const source: ClientScreenshotProviderSource = authority;
const installOptions: InstallDebugToolsOptions = {
  definitionSource: {
    subscribe: () => () => undefined,
    getSnapshot: () => ({ generation: 0, definitions: [] }),
  },
  screenshotProviderSource: source,
};
const mountOptions: OpenClientReviewPageHostOptions = {
  search: "?dancingai=true",
  mount(bridge: ClientPageHostBridge) {
    const snapshot = bridge.getSnapshot();
    const unsubscribe = bridge.subscribe(() => undefined);
    const acquired = bridge.acquireInteractionControl("consumer-probe");
    if (acquired.status === "acquired") bridge.releaseInteractionControl(acquired.leaseId);
    unsubscribe();
    void snapshot;
    return undefined;
  },
};

declare const instance: DebugToolsInstance;
const hostLease = instance.openReviewPageHost(mountOptions);
const persistedReviewPageHostActivation: boolean =
  isClientReviewPageHostActivation("?dancingai=true");
const browserActivation: boolean = isClientReviewPageHostActivation();
const noPersistenceActivation: boolean = isClientReviewPageHostActivation("?dancingai=false", null);
const suppliedStorageActivation: boolean = isClientReviewPageHostActivation("", {
  getItem: () => "true",
  setItem() {},
});
registration.update(provider, host);
registration.dispose();
authority.dispose();

export {
  browserActivation,
  noPersistenceActivation,
  suppliedStorageActivation,
  persistedReviewPageHostActivation,
  hostLease,
  hostSnapshot,
  installOptions,
  manifest,
  readiness,
};

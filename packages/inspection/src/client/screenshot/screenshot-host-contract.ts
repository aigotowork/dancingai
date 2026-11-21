import { SCREENSHOT_LIMITS, type ScreenshotHostViewportV1 } from "../../runtime/visual/index.js";

export type ScreenshotSupportDisposition = "supported" | "fail-closed" | "unknown";

export type ScreenshotHostUnavailableReason =
  | "host-not-bound"
  | "permission-denied"
  | "browser-unsupported"
  | "support-incomplete"
  | "page-inactive"
  | "navigation-pending"
  | "viewport-unstable"
  | "host-disconnected"
  | "disposed";

export interface ClientScreenshotHostSupportManifestV1 {
  readonly schemaVersion: 1;
  readonly manifestId: string;
  readonly provider: { readonly id: string; readonly version: string };
  readonly hostKind: "cdp";
  readonly browser: { readonly product: string; readonly version: string };
  readonly targetSemantics: "single-rect-visible-region";
  readonly requiredPermissions: readonly string[];
  readonly support: {
    readonly targets: {
      readonly multiRoot: ScreenshotSupportDisposition;
      readonly portal: ScreenshotSupportDisposition;
    };
    readonly images: {
      readonly corsEnabled: ScreenshotSupportDisposition;
      readonly corsDenied: ScreenshotSupportDisposition;
      readonly data: ScreenshotSupportDisposition;
      readonly blob: ScreenshotSupportDisposition;
      readonly background: ScreenshotSupportDisposition;
    };
    readonly fonts: {
      readonly loaded: ScreenshotSupportDisposition;
      readonly failedOrCrossOrigin: ScreenshotSupportDisposition;
    };
    readonly canvas: {
      readonly clean: ScreenshotSupportDisposition;
      readonly tainted: ScreenshotSupportDisposition;
    };
    readonly video: {
      readonly ordinary: ScreenshotSupportDisposition;
      readonly crossOrigin: ScreenshotSupportDisposition;
      readonly protected: ScreenshotSupportDisposition;
    };
    readonly policy: {
      readonly strictCsp: ScreenshotSupportDisposition;
      readonly permissionsPolicy: ScreenshotSupportDisposition;
    };
    readonly interruptionAndReplacement: ScreenshotSupportDisposition;
  };
  readonly correlationVersion: 1;
}

export interface ScreenshotHostBindingV1 {
  readonly browserInstanceId: string;
  readonly browserProduct: string;
  readonly browserVersion: string;
  readonly pageId: string;
  readonly tabId: string;
  readonly documentId: string;
  readonly viewportEpoch: number;
  readonly viewport: ScreenshotHostViewportV1;
}

export interface ClientScreenshotHostAuthoritySource {
  getSnapshot(): ClientScreenshotHostAuthoritySnapshotV1;
  subscribe(listener: (snapshot: ClientScreenshotHostAuthoritySnapshotV1) => void): () => void;
}

export type ClientScreenshotHostAuthoritySnapshotV1 =
  | { readonly generation: number; readonly status: "bootstrapping" }
  | {
      readonly generation: number;
      readonly status: "unavailable";
      readonly reason: ScreenshotHostUnavailableReason;
    }
  | { readonly generation: number; readonly status: "disposed" }
  | {
      readonly generation: number;
      readonly status: "ready";
      readonly manifestId: string;
      readonly binding: ScreenshotHostBindingV1;
    };

export interface ClientScreenshotHostRegistration {
  readonly manifest: ClientScreenshotHostSupportManifestV1;
  readonly authority: ClientScreenshotHostAuthoritySource;
}

const MAX_TOKEN_LENGTH = SCREENSHOT_LIMITS.maxCorrelationTokenLength;
const MAX_PERMISSION_COUNT = 64;
const MAX_PERMISSION_LENGTH = 128;

export function normalizeClientScreenshotHostRegistration(
  value: ClientScreenshotHostRegistration,
): ClientScreenshotHostRegistration {
  assertRecord(value, "Screenshot host registration");
  assertExactKeys(value, ["manifest", "authority"], "Screenshot host registration");
  const authority = value.authority;
  assertRecord(authority, "Screenshot host authority");
  if (typeof authority.getSnapshot !== "function" || typeof authority.subscribe !== "function") {
    throw new TypeError("Invalid Screenshot host authority");
  }
  return Object.freeze({
    manifest: normalizeManifest(value.manifest),
    authority,
  });
}

export function normalizeClientScreenshotHostSnapshot(
  value: ClientScreenshotHostAuthoritySnapshotV1,
): ClientScreenshotHostAuthoritySnapshotV1 {
  assertRecord(value, "Screenshot host snapshot");
  const generation = nonNegativeSafeInteger(value.generation, "Screenshot host generation");
  switch (value.status) {
    case "bootstrapping":
    case "disposed":
      assertExactKeys(value, ["generation", "status"], "Screenshot host snapshot");
      return Object.freeze({ generation, status: value.status });
    case "unavailable":
      assertExactKeys(value, ["generation", "status", "reason"], "Screenshot host snapshot");
      if (!isUnavailableReason(value.reason)) {
        throw new TypeError("Invalid Screenshot host unavailable reason");
      }
      return Object.freeze({ generation, status: "unavailable", reason: value.reason });
    case "ready":
      assertExactKeys(
        value,
        ["generation", "status", "manifestId", "binding"],
        "Screenshot host snapshot",
      );
      return Object.freeze({
        generation,
        status: "ready",
        manifestId: boundedToken(value.manifestId, "Screenshot host manifest ID"),
        binding: normalizeBinding(value.binding),
      });
    default:
      throw new TypeError("Invalid Screenshot host status");
  }
}

export function isClientScreenshotHostReady(
  registration: ClientScreenshotHostRegistration,
  snapshot: ClientScreenshotHostAuthoritySnapshotV1,
): snapshot is Extract<ClientScreenshotHostAuthoritySnapshotV1, { status: "ready" }> {
  return (
    snapshot.status === "ready" &&
    snapshot.manifestId === registration.manifest.manifestId &&
    snapshot.binding.browserProduct === registration.manifest.browser.product &&
    snapshot.binding.browserVersion === registration.manifest.browser.version &&
    manifestHasNoUnknownSupport(registration.manifest)
  );
}

export function getClientScreenshotHostUnavailableReason(
  registration: ClientScreenshotHostRegistration,
  snapshot: ClientScreenshotHostAuthoritySnapshotV1 | undefined,
): ScreenshotHostUnavailableReason | undefined {
  if (snapshot === undefined) return "host-not-bound";
  if (snapshot.status === "unavailable") return snapshot.reason;
  if (snapshot.status === "disposed") return "disposed";
  if (snapshot.status !== "ready") return undefined;
  if (snapshot.manifestId !== registration.manifest.manifestId) return "host-not-bound";
  if (
    snapshot.binding.browserProduct !== registration.manifest.browser.product ||
    snapshot.binding.browserVersion !== registration.manifest.browser.version
  ) {
    return "browser-unsupported";
  }
  return manifestHasNoUnknownSupport(registration.manifest) ? undefined : "support-incomplete";
}

export function sameClientScreenshotHostRegistration(
  left: ClientScreenshotHostRegistration | undefined,
  right: ClientScreenshotHostRegistration | undefined,
): boolean {
  if (left === right) return true;
  if (left === undefined || right === undefined || left.authority !== right.authority) return false;
  return JSON.stringify(left.manifest) === JSON.stringify(right.manifest);
}

export function sameClientScreenshotHostSnapshot(
  left: ClientScreenshotHostAuthoritySnapshotV1,
  right: ClientScreenshotHostAuthoritySnapshotV1,
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function normalizeManifest(value: unknown): ClientScreenshotHostSupportManifestV1 {
  assertRecord(value, "Screenshot host manifest");
  assertExactKeys(
    value,
    [
      "schemaVersion",
      "manifestId",
      "provider",
      "hostKind",
      "browser",
      "targetSemantics",
      "requiredPermissions",
      "support",
      "correlationVersion",
    ],
    "Screenshot host manifest",
  );
  if (value.schemaVersion !== 1 || value.correlationVersion !== 1) {
    throw new TypeError("Unsupported Screenshot host manifest version");
  }
  if (value.hostKind !== "cdp" || value.targetSemantics !== "single-rect-visible-region") {
    throw new TypeError("Invalid Screenshot host manifest semantics");
  }
  assertRecord(value.provider, "Screenshot host provider manifest");
  assertExactKeys(value.provider, ["id", "version"], "Screenshot host provider manifest");
  assertRecord(value.browser, "Screenshot host browser manifest");
  assertExactKeys(value.browser, ["product", "version"], "Screenshot host browser manifest");
  if (
    !Array.isArray(value.requiredPermissions) ||
    value.requiredPermissions.length > MAX_PERMISSION_COUNT
  ) {
    throw new TypeError("Invalid Screenshot host required permissions");
  }
  const requiredPermissions = Object.freeze(
    value.requiredPermissions.map((permission) =>
      boundedToken(permission, "Screenshot host permission", MAX_PERMISSION_LENGTH),
    ),
  );
  return Object.freeze({
    schemaVersion: 1,
    manifestId: boundedToken(value.manifestId, "Screenshot host manifest ID"),
    provider: Object.freeze({
      id: boundedToken(value.provider.id, "Screenshot host provider ID"),
      version: boundedToken(value.provider.version, "Screenshot host provider version"),
    }),
    hostKind: "cdp",
    browser: Object.freeze({
      product: boundedToken(value.browser.product, "Screenshot host browser product"),
      version: boundedToken(value.browser.version, "Screenshot host browser version"),
    }),
    targetSemantics: "single-rect-visible-region",
    requiredPermissions,
    support: normalizeSupport(value.support),
    correlationVersion: 1,
  });
}

function normalizeSupport(value: unknown): ClientScreenshotHostSupportManifestV1["support"] {
  assertRecord(value, "Screenshot host support manifest");
  assertExactKeys(
    value,
    ["targets", "images", "fonts", "canvas", "video", "policy", "interruptionAndReplacement"],
    "Screenshot host support manifest",
  );
  return Object.freeze({
    targets: dispositions(value.targets, ["multiRoot", "portal"], "target"),
    images: dispositions(
      value.images,
      ["corsEnabled", "corsDenied", "data", "blob", "background"],
      "image",
    ),
    fonts: dispositions(value.fonts, ["loaded", "failedOrCrossOrigin"], "font"),
    canvas: dispositions(value.canvas, ["clean", "tainted"], "canvas"),
    video: dispositions(value.video, ["ordinary", "crossOrigin", "protected"], "video"),
    policy: dispositions(value.policy, ["strictCsp", "permissionsPolicy"], "policy"),
    interruptionAndReplacement: disposition(
      value.interruptionAndReplacement,
      "interruption and replacement",
    ),
  });
}

function dispositions<const Keys extends readonly string[]>(
  value: unknown,
  keys: Keys,
  label: string,
): Readonly<Record<Keys[number], ScreenshotSupportDisposition>> {
  assertRecord(value, `Screenshot host ${label} support`);
  assertExactKeys(value, keys, `Screenshot host ${label} support`);
  return Object.freeze(
    Object.fromEntries(
      keys.map((key) => [key, disposition(value[key], `${label} ${key}`)]),
    ) as Record<Keys[number], ScreenshotSupportDisposition>,
  );
}

function normalizeBinding(value: unknown): ScreenshotHostBindingV1 {
  assertRecord(value, "Screenshot host binding");
  assertExactKeys(
    value,
    [
      "browserInstanceId",
      "browserProduct",
      "browserVersion",
      "pageId",
      "tabId",
      "documentId",
      "viewportEpoch",
      "viewport",
    ],
    "Screenshot host binding",
  );
  assertRecord(value.viewport, "Screenshot host viewport");
  assertExactKeys(
    value.viewport,
    ["width", "height", "deviceScaleFactor", "pageX", "pageY", "zoom"],
    "Screenshot host viewport",
  );
  return Object.freeze({
    browserInstanceId: boundedToken(value.browserInstanceId, "Screenshot browser instance ID"),
    browserProduct: boundedToken(value.browserProduct, "Screenshot browser product"),
    browserVersion: boundedToken(value.browserVersion, "Screenshot browser version"),
    pageId: boundedToken(value.pageId, "Screenshot page ID"),
    tabId: boundedToken(value.tabId, "Screenshot tab ID"),
    documentId: boundedToken(value.documentId, "Screenshot document ID"),
    viewportEpoch: nonNegativeSafeInteger(value.viewportEpoch, "Screenshot viewport epoch"),
    viewport: Object.freeze({
      width: positiveFinite(value.viewport.width, "Screenshot viewport width"),
      height: positiveFinite(value.viewport.height, "Screenshot viewport height"),
      deviceScaleFactor: positiveFinite(
        value.viewport.deviceScaleFactor,
        "Screenshot viewport device scale factor",
      ),
      pageX: finite(value.viewport.pageX, "Screenshot viewport page X"),
      pageY: finite(value.viewport.pageY, "Screenshot viewport page Y"),
      zoom: positiveFinite(value.viewport.zoom, "Screenshot viewport zoom"),
    }),
  });
}

function manifestHasNoUnknownSupport(manifest: ClientScreenshotHostSupportManifestV1): boolean {
  const support = manifest.support;
  return [
    ...Object.values(support.targets),
    ...Object.values(support.images),
    ...Object.values(support.fonts),
    ...Object.values(support.canvas),
    ...Object.values(support.video),
    ...Object.values(support.policy),
    support.interruptionAndReplacement,
  ].every((value) => value !== "unknown");
}

function disposition(value: unknown, label: string): ScreenshotSupportDisposition {
  if (value !== "supported" && value !== "fail-closed" && value !== "unknown") {
    throw new TypeError(`Invalid Screenshot host ${label} support`);
  }
  return value;
}

function isUnavailableReason(value: unknown): value is ScreenshotHostUnavailableReason {
  return (
    value === "host-not-bound" ||
    value === "permission-denied" ||
    value === "browser-unsupported" ||
    value === "support-incomplete" ||
    value === "page-inactive" ||
    value === "navigation-pending" ||
    value === "viewport-unstable" ||
    value === "host-disconnected" ||
    value === "disposed"
  );
}

function boundedToken(value: unknown, label: string, maxLength = MAX_TOKEN_LENGTH): string {
  if (typeof value !== "string") throw new TypeError(`${label} must be a string`);
  if (
    value.length === 0 ||
    value.length > maxLength ||
    value.trim() !== value ||
    containsControlCharacter(value) ||
    /(?:[a-z][a-z0-9+.-]*:\/\/|data:|file:|wss?:)/i.test(value)
  ) {
    throw new TypeError(`${label} is outside bounds`);
  }
  return value;
}

function containsControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

function nonNegativeSafeInteger(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new TypeError(`${label} must be a non-negative safe integer`);
  }
  return value as number;
}

function positiveFinite(value: unknown, label: string): number {
  const normalized = finite(value, label);
  if (normalized <= 0) throw new TypeError(`${label} must be positive`);
  return normalized;
}

function finite(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be finite`);
  }
  return value;
}

function assertRecord(value: unknown, label: string): asserts value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
}

function assertExactKeys(
  value: Record<string, unknown>,
  expected: readonly string[],
  label: string,
): void {
  const actual = Object.keys(value).sort();
  const keys = [...expected].sort();
  if (actual.length !== keys.length || actual.some((key, index) => key !== keys[index])) {
    throw new TypeError(`${label} has unknown or missing fields`);
  }
}

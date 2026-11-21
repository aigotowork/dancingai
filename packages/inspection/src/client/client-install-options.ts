import { inspectionWebSocketBasePath } from "@dancingai/inspection-contracts/protocol";
/** @aiPurpose Define browser installation options and immutable local or authenticated project scope. */
import type { NetworkCaptureOptions } from "../runtime/browser/index.js";
import type {ClientConsoleErrorRead} from './evidence/console-error-reader.js';
import type { HookSourceMapLookup } from "../runtime/react/index.js";
import type {
  RuntimeWsAuthenticatedBinding,
  RuntimeWsConnection,
} from "../transport/index.js";
import type { LocalProjectConnectionOptions } from "./connection/local-project-contract.js";
import type { ClientLocalComponentsLease } from "./identity/local-component-contract.js";
import type { ClientComponentAutomationLease, ComponentAutomationAuthority } from "./automation/component-automation-contract.js";
import type { ClientStyleHintSource } from "./evidence/style-hint-lifecycle.js";
import type {
  ComponentIdentityInitialOutcome,
  ComponentIdentityStatus,
  DebugDefinitionSource,
} from "./identity/identity-lifecycle.js";
import type {
  ClientPageHostLease,
  OpenClientReviewPageHostOptions,
} from "./page/page-host-lifecycle.js";
import type {
  ClientAdapterContext,
  ClientAdapterContextSource,
} from "./providers/adapter-context-lifecycle.js";
import type { ClientAuditRunProvider, ClientIssuePromotionProvider } from "./review/providers.js";
import type { ClientScreenshotProviderSource } from "./screenshot/screenshot-provider-authority.js";

export type ClientRuntimeBinding = RuntimeWsAuthenticatedBinding;
/** A fresh in-memory ticket acquisition for one connection attempt. */
export interface ClientRuntimeTicketRequest {
  readonly binding: ClientRuntimeBinding;
  readonly signal: AbortSignal;
}
/** Trusted development-host seam; no long-lived bearer credentials belong here. */
export interface ClientRuntimeAuthenticationOptions {
  readonly binding: ClientRuntimeBinding;
  acquireTicket(request: ClientRuntimeTicketRequest): Promise<unknown>;
}

const DEFAULT_SERVER_URL = "ws://localhost:5177/runtime";
export interface InstallDebugToolsOptions {
  /** Explicit finite local request/response text capture; omitted preserves metadata only. */
  networkCapture?: NetworkCaptureOptions;
  /** Optional development-host discovery with automatic fresh-session reconnect. */
  localProject?: LocalProjectConnectionOptions;
  authentication?: ClientRuntimeAuthenticationOptions;
  serverUrl?: string;
  appName?: string;
  /** Local immutable evidence scope; must match the local Server project. Authentication owns its own binding. */
  projectId?: string;
  route?: string;
  url?: string;
  definitionSource?: DebugDefinitionSource;
  /** Host application import completion; defers only the initial identity scheduling deadline. */
  applicationReady?: PromiseLike<void>;
  hookSourceMapLookup?: HookSourceMapLookup;
  adapterContext?: ClientAdapterContext;
  adapterContextSource?: ClientAdapterContextSource;
  styleHintSource?: ClientStyleHintSource;
  screenshotProviderSource?: ClientScreenshotProviderSource;
  auditRunProvider?: ClientAuditRunProvider;
  /** Defaults to true; false withdraws only audit providers in development. */
  auditEnabled?: boolean;
  issuePromotionProvider?: ClientIssuePromotionProvider;
}

export interface DebugToolsInstance {
  readonly ready: RuntimeWsConnection["ready"];
  readonly identityReady: Promise<ComponentIdentityInitialOutcome>;
  readonly identityStatus: ComponentIdentityStatus;
  /** Borrow this installation's original producer for exactly its Document.
   * Undefined when absent, bootstrap-pending, identity-disabled, disposed or mismatched.
   * Does not install, connect, wait for WS ready or change installation options. */
  acquireLocalComponents(document: Document): ClientLocalComponentsLease | undefined;
  /** Explicit development-only component operations; separate from read-only DOM borrowing. */
  acquireComponentAutomation(document: Document, authority: ComponentAutomationAuthority): ClientComponentAutomationLease | undefined;
  /** Read bounded original error facts for this exact active Document/session. No collection or connection. */
  readConsoleErrors(document: Document, limit?: number): ClientConsoleErrorRead;
  reconnect(): RuntimeWsConnection["ready"];
  openReviewPageHost(options: OpenClientReviewPageHostOptions): ClientPageHostLease | undefined;
  setAuditEnabled(enabled: boolean): void;
  dispose(): void;
}

export interface ResolvedInstallOptions {
  networkCapture?: NetworkCaptureOptions;
  reportPresence?: boolean;
  routeFromLocation?: boolean;
  urlFromLocation?: boolean;
  serverUrl: string;
  appName: string;
  projectId?: string;
  route?: string;
  url?: string;
  userAgent?: string;
  definitionSource?: DebugDefinitionSource;
  applicationReady?: PromiseLike<void>;
  hookSourceMapLookup?: HookSourceMapLookup;
  adapterContext?: ClientAdapterContext;
  adapterContextSource?: ClientAdapterContextSource;
  styleHintSource?: ClientStyleHintSource;
  screenshotProviderSource?: ClientScreenshotProviderSource;
  auditRunProvider?: ClientAuditRunProvider;
  auditEnabled: boolean;
  issuePromotionProvider?: ClientIssuePromotionProvider;
}

export function resolveOptions(options: InstallDebugToolsOptions): ResolvedInstallOptions {
  if (typeof options !== "object" || options === null) {
    throw new TypeError("installDebugTools options must be an object");
  }

  const browserLocation = globalThis.location;
  if (options.localProject && (options.authentication || options.projectId || options.serverUrl))
    throw new TypeError("localProject owns projectId and serverUrl and cannot use authentication");
  if (options.authentication) inspectionWebSocketBasePath(options.serverUrl ?? DEFAULT_SERVER_URL, "runtime");
  const serverUrl = normalizeServerUrl(options.serverUrl ?? DEFAULT_SERVER_URL);
  const appName =
    normalizeOptionalString(options.appName, "appName") ??
    normalizeOptionalString(globalThis.document?.title, "document.title") ??
    normalizeOptionalString(browserLocation?.hostname, "location.hostname") ??
    "browser-app";
  const projectId = options.projectId;
  if (
    projectId !== undefined &&
    (typeof projectId !== "string" ||
      projectId.length === 0 ||
      projectId.length > 256 ||
      projectId.includes("\0") ||
      projectId.trim() !== projectId)
  )
    throw new TypeError("projectId must be a canonical non-empty string of at most 256 characters");
  if (projectId !== undefined && options.authentication !== undefined)
    throw new TypeError("projectId is local-only; authentication.binding owns project scope");
  const route = normalizeOptionalString(options.route ?? browserLocation?.pathname, "route");
  const url = normalizeOptionalString(options.url ?? browserLocation?.href, "url");
  const userAgent = normalizeOptionalString(globalThis.navigator?.userAgent, "navigator.userAgent");
  const hookSourceMapLookup = normalizeHookSourceMapLookup(options.hookSourceMapLookup);
  if (hookSourceMapLookup !== undefined && options.definitionSource === undefined) {
    throw new TypeError("hookSourceMapLookup requires definitionSource");
  }
  if (options.styleHintSource !== undefined && options.definitionSource === undefined) {
    throw new TypeError("styleHintSource requires definitionSource");
  }
  if (options.screenshotProviderSource !== undefined && options.definitionSource === undefined) {
    throw new TypeError("screenshotProviderSource requires definitionSource");
  }
  if (options.adapterContext !== undefined && options.definitionSource === undefined) {
    throw new TypeError("adapterContext requires definitionSource");
  }
  if (options.adapterContextSource !== undefined && options.definitionSource === undefined) {
    throw new TypeError("adapterContextSource requires definitionSource");
  }
  if (options.adapterContext !== undefined && options.adapterContextSource !== undefined) {
    throw new TypeError("adapterContext and adapterContextSource are mutually exclusive");
  }
  if (options.applicationReady !== undefined && options.definitionSource === undefined) {
    throw new TypeError("applicationReady requires definitionSource");
  }
  if (options.applicationReady !== undefined && typeof options.applicationReady?.then !== "function") {
    throw new TypeError("applicationReady must be a promise-like application startup signal");
  }

  return {
    serverUrl,
    appName,
    routeFromLocation: options.route === undefined,
    urlFromLocation: options.url === undefined,
    ...(projectId === undefined ? {} : { projectId }),
    auditEnabled: options.auditEnabled !== false,
    ...(options.networkCapture === undefined ? {} : { networkCapture: structuredClone(options.networkCapture) }),
    ...(route === undefined ? {} : { route }),
    ...(url === undefined ? {} : { url }),
    ...(userAgent === undefined ? {} : { userAgent }),
    ...(options.definitionSource === undefined
      ? {}
      : { definitionSource: options.definitionSource }),
    ...(options.applicationReady === undefined ? {} : { applicationReady: options.applicationReady }),
    ...(hookSourceMapLookup === undefined ? {} : { hookSourceMapLookup }),
    ...(options.adapterContext === undefined ? {} : { adapterContext: options.adapterContext }),
    ...(options.adapterContextSource === undefined
      ? {}
      : { adapterContextSource: options.adapterContextSource }),
    ...(options.styleHintSource === undefined ? {} : { styleHintSource: options.styleHintSource }),
    ...(options.screenshotProviderSource === undefined
      ? {}
      : { screenshotProviderSource: options.screenshotProviderSource }),
    ...(options.auditRunProvider === undefined
      ? {}
      : { auditRunProvider: options.auditRunProvider }),
    ...(options.issuePromotionProvider === undefined
      ? {}
      : { issuePromotionProvider: options.issuePromotionProvider }),
  };
}

function normalizeHookSourceMapLookup(value: unknown): HookSourceMapLookup | undefined {
  if (value === undefined) return undefined;
  if (typeof value === "function") return value as HookSourceMapLookup;
  if (typeof value !== "object" || value === null) {
    throw new TypeError("hookSourceMapLookup must be a function or provider object");
  }
  let get: unknown;
  try {
    get = Reflect.get(value, "get");
  } catch {
    throw new TypeError("hookSourceMapLookup provider get must be callable");
  }
  if (typeof get !== "function") {
    throw new TypeError("hookSourceMapLookup provider get must be callable");
  }
  return get.bind(value) as HookSourceMapLookup;
}

function normalizeServerUrl(value: string): string {
  const normalized = normalizeOptionalString(value, "serverUrl");
  if (normalized === undefined) {
    throw new TypeError("serverUrl must not be empty");
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new TypeError("serverUrl must be an absolute WebSocket URL");
  }

  if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") {
    throw new TypeError("serverUrl must use the ws: or wss: protocol");
  }
  return parsed.href;
}

function normalizeOptionalString(value: string | undefined, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new TypeError(`${field} must be a string`);
  }
  const normalized = value.trim();
  return normalized.length === 0 ? undefined : normalized;
}

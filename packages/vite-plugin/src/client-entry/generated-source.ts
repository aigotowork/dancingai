/** @aiPurpose Generate the development-only installation and owned optional entry resources. */
import { createLocalPageHostLines } from "../page-host/local-generated-source.js";
import { localProjectSource } from "../local-project/generated-source.js";
import type { LocalProjectIdentity } from "@dancingai/inspection/client";
import {
  createPageHostPreparationLines,
  createPageHostMountLines,
  PAGE_HOST_LIFECYCLE,
} from "../page-host/generated-source.js";
import type { ResolvedAdapterContextEntry } from "../adapter-context/generated-source.js";
import { VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID } from "../adapter-context/generated-source.js";
import { VIRTUAL_DEFINITIONS_ID } from "../definitions/virtual-source.js";
import { VIRTUAL_HOOK_SOURCE_MAPS_ID } from "../hooks/virtual-source.js";
import type { ResolvedScreenshotProviderEntry } from "../runtime-review/generated-source.js";
import { VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID } from "../runtime-review/generated-source.js";
import { VIRTUAL_STYLE_HINTS_ID } from "../styles/virtual-source.js";
import type { TrustedDevelopmentBrowserOptions } from "../trusted-host/contracts.js";
import { createTokenBrowserSource } from "../trusted-host/token-browser.js";
import { createTrustedAcquisitionSource, createPageClientAcquisitionSource } from "../trusted-host/generated-source.js";

/** Internal virtual module contract for the generated development Client entry. */
export const VIRTUAL_CLIENT_ENTRY_ID = "virtual:dancingai-client";
export const RESOLVED_VIRTUAL_CLIENT_ENTRY_ID = `\0${VIRTUAL_CLIENT_ENTRY_ID}`;
export const VIRTUAL_CLIENT_ENTRY_URL = `/@id/__x00__${VIRTUAL_CLIENT_ENTRY_ID}`;
export const CLIENT_ENTRY_MARKER = "data-dancingai-client-entry";
export const VIRTUAL_E2E_INSTALLATION_ORACLE_ID = "virtual:dancingai-e2e-installation-oracle";
export const RESOLVED_VIRTUAL_E2E_INSTALLATION_ORACLE_ID = `\0${VIRTUAL_E2E_INSTALLATION_ORACLE_ID}`;

export interface ClientEntrySourceOptions {
  readonly deferPageHost?: boolean;
  readonly localProject?: LocalProjectIdentity & { readonly status: boolean };
  readonly reviewPageHostEntry?: string;
  readonly authentication?: TrustedDevelopmentBrowserOptions;
  readonly serverUrl?: string;
  readonly projectId?: string;
  /** Immutable data expression prepared by createNetworkCaptureSource. */
  readonly networkCaptureSource?: string;
  readonly hookSourceMaps: boolean;
  readonly styleHints: boolean;
  readonly e2eInstallationOracle: boolean;
  readonly adapterContextEntry?: ResolvedAdapterContextEntry;
  readonly screenshotProviderEntry?: ResolvedScreenshotProviderEntry;
}

/**
 * @aiPurpose Generate the sole development Client installation and optional host-entry lifecycles.
 * @aiUsage Supply resolved plugin options; authenticated entries omit the unsupported anonymous page Control.
 */
export function createClientEntrySource(options: ClientEntrySourceOptions): string {
  const pageHostEntry = options.authentication && !options.authentication.pageClient ? undefined : options.reviewPageHostEntry;
  const pageMount = pageHostEntry === undefined ? [] : options.localProject ? createLocalPageHostLines(pageHostEntry) : createPageHostMountLines(pageHostEntry, options.serverUrl, options.authentication);
  const clientImports = [
    ...(options.adapterContextEntry === undefined ? [] : ["createClientAdapterContextAuthority"]),
    ...(options.screenshotProviderEntry === undefined
      ? []
      : ["createClientScreenshotProviderAuthority"]),
    "installDebugTools",
    ...(options.localProject ? ["LocalProjectConnectionError"] : []),
    ...(pageHostEntry === undefined ? [] : ["isClientReviewPageHostActivation"]),
  ];
  const imports = [
    `import { ${clientImports.join(", ")} } from "@dancingai/inspection/client";`,
    ...(pageHostEntry === undefined
      ? []
      : [`import { setPageHostPruneHandler } from ${JSON.stringify(PAGE_HOST_LIFECYCLE)};`]),
    `import { definitionSource } from ${JSON.stringify(VIRTUAL_DEFINITIONS_ID)};`,
  ];
  const installFields = [
    ...(options.projectId === undefined ? [] : [`projectId: ${JSON.stringify(options.projectId)}`]),
    ...(options.serverUrl === undefined ? [] : [`serverUrl: ${JSON.stringify(options.serverUrl)}`]),
    ...(options.networkCaptureSource === undefined ? [] : [`networkCapture: ${options.networkCaptureSource}`]),
    "definitionSource",
  ];
  const beforeInstall: string[] = [];
  const afterInstall: string[] = [];
  const hotAccepts: string[] = [];
  const entryCleanups: string[] = [];
  const authorityCleanups: string[] = [];
  const startup: string[] = [];
  if (options.authentication?.applicationEntry) {
    beforeInstall.push(
      "let __dancingaiResolveApplicationReady;",
      "const __dancingaiApplicationReady = new Promise(resolve => { __dancingaiResolveApplicationReady = resolve; });",
    );
    installFields.push("applicationReady: __dancingaiApplicationReady");
  }
  if (options.localProject) {
    beforeInstall.push(localProjectSource(options.localProject.status, options.localProject));
    installFields.push("localProject: __dancingaiLocalProject");
    entryCleanups.push("__dancingaiDisposeProjectStatus");
  }
  if (options.authentication) {
    if (options.authentication.tokenStorageOrigin) beforeInstall.push(createTokenBrowserSource(options.authentication));
    beforeInstall.push(createTrustedAcquisitionSource(options.authentication));
    if (options.authentication.pageClient) beforeInstall.push(createPageClientAcquisitionSource(options.authentication));
    if (options.authentication.tokenStorageOrigin) beforeInstall.push("await __dancingaiAuthenticationLifecycle.prepare();");
    installFields.push("authentication: __dancingaiAuthenticationLifecycle.options");
  }
  if (options.hookSourceMaps) {
    imports.push(
      `import { getHookSourceMap } from ${JSON.stringify(VIRTUAL_HOOK_SOURCE_MAPS_ID)};`,
    );
    installFields.push("hookSourceMapLookup: getHookSourceMap");
  }
  if (options.styleHints) {
    imports.push(`import { styleHintSource } from ${JSON.stringify(VIRTUAL_STYLE_HINTS_ID)};`);
    installFields.push("styleHintSource");
  }
  if (options.adapterContextEntry !== undefined) {
    imports.push(
      ...(options.authentication
        ? []
        : [
            `import getDancingAiAdapterContext from ${JSON.stringify(options.adapterContextEntry.importSpecifier)};`,
          ]),
      `import { setAdapterContextEntryPruneHandler } from ${JSON.stringify(VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID)};`,
    );
    installFields.push("adapterContextSource: __dancingaiAdapterContextAuthority");
    beforeInstall.push(
      "const __dancingaiAdapterContextAuthority = createClientAdapterContextAuthority();",
    );
    afterInstall.push(
      "let __dancingaiAdapterContextRegistration;",
      "const __dancingaiRemoveAdapterContext = () => {",
      "  const registration = __dancingaiAdapterContextRegistration;",
      "  __dancingaiAdapterContextRegistration = undefined;",
      "  registration?.dispose();",
      "};",
      "const __dancingaiApplyAdapterContext = (provider) => {",
      "  if (typeof provider !== 'function') throw new TypeError('adapterContextEntry default export must be a synchronous provider function');",
      "  const nextContext = provider();",
      "  if (typeof nextContext !== 'object' || nextContext === null || Array.isArray(nextContext) || typeof nextContext.then === 'function') throw new TypeError('adapterContextEntry provider must return a synchronous ClientAdapterContext object');",
      "  if (__dancingaiAdapterContextRegistration === undefined) __dancingaiAdapterContextRegistration = __dancingaiAdapterContextAuthority.register(nextContext);",
      "  else __dancingaiAdapterContextRegistration.update(nextContext);",
      "};",
      "const __dancingaiReleaseAdapterContextPruneHandler = setAdapterContextEntryPruneHandler(__dancingaiRemoveAdapterContext);",
    );
    hotAccepts.push(
      `import.meta.hot.accept(${JSON.stringify(options.adapterContextEntry.importSpecifier)}, (nextModule) => { if (nextModule !== undefined) __dancingaiApplyAdapterContext(nextModule.default); });`,
    );
    entryCleanups.push(
      "__dancingaiRemoveAdapterContext",
      "__dancingaiReleaseAdapterContextPruneHandler",
    );
    authorityCleanups.push("() => __dancingaiAdapterContextAuthority.dispose()");
    if (options.authentication)
      startup.push(
        `const { default: getDancingAiAdapterContext } = await __dancingaiAuthenticationLifecycle.waitForReady(import(${JSON.stringify(options.adapterContextEntry.importSpecifier)}));`,
        "if (__dancingaiEntryDisposed) throw new Error('DancingAI entry disposed');",
      );
    startup.push("__dancingaiApplyAdapterContext(getDancingAiAdapterContext);");
  }
  if (options.screenshotProviderEntry !== undefined) {
    imports.push(
      ...(options.authentication
        ? []
        : [
            `import * as dancingAiScreenshotProviderModule from ${JSON.stringify(options.screenshotProviderEntry.importSpecifier)};`,
          ]),
      `import { setScreenshotProviderEntryPruneHandler } from ${JSON.stringify(VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID)};`,
    );
    installFields.push("screenshotProviderSource: __dancingaiScreenshotProviderAuthority");
    beforeInstall.push(
      "const __dancingaiScreenshotProviderAuthority = createClientScreenshotProviderAuthority();",
    );
    afterInstall.push(
      "let __dancingaiScreenshotProviderRegistration;",
      "const __dancingaiRemoveScreenshotProvider = () => {",
      "  const registration = __dancingaiScreenshotProviderRegistration;",
      "  __dancingaiScreenshotProviderRegistration = undefined;",
      "  registration?.dispose();",
      "};",
      "const __dancingaiApplyScreenshotProviderModule = (providerModule) => {",
      "  const provider = providerModule.default;",
      "  if (typeof provider !== 'function') throw new TypeError('screenshotProviderEntry default export must be a ClientScreenshotProvider function');",
      "  const screenshotHost = providerModule.screenshotHost;",
      "  if (__dancingaiScreenshotProviderRegistration === undefined) __dancingaiScreenshotProviderRegistration = screenshotHost === undefined ? __dancingaiScreenshotProviderAuthority.register(provider) : __dancingaiScreenshotProviderAuthority.register(provider, screenshotHost);",
      "  else if (screenshotHost === undefined) __dancingaiScreenshotProviderRegistration.update(provider);",
      "  else __dancingaiScreenshotProviderRegistration.update(provider, screenshotHost);",
      "};",
      "const __dancingaiReleaseScreenshotProviderPruneHandler = setScreenshotProviderEntryPruneHandler(__dancingaiRemoveScreenshotProvider);",
    );
    hotAccepts.push(
      `import.meta.hot.accept(${JSON.stringify(options.screenshotProviderEntry.importSpecifier)}, (nextModule) => { if (nextModule !== undefined) __dancingaiApplyScreenshotProviderModule(nextModule); });`,
    );
    entryCleanups.push(
      "__dancingaiRemoveScreenshotProvider",
      "__dancingaiReleaseScreenshotProviderPruneHandler",
    );
    authorityCleanups.push("() => __dancingaiScreenshotProviderAuthority.dispose()");
    if (options.authentication)
      startup.push(
        `const dancingAiScreenshotProviderModule = await __dancingaiAuthenticationLifecycle.waitForReady(import(${JSON.stringify(options.screenshotProviderEntry.importSpecifier)}));`,
        "if (__dancingaiEntryDisposed) throw new Error('DancingAI entry disposed');",
      );
    startup.push("__dancingaiApplyScreenshotProviderModule(dancingAiScreenshotProviderModule);");
  }

  const e2eLines = options.e2eInstallationOracle ? createE2eInstallationOracleLines() : [];
  const orderedCleanups = [
    "() => { __dancingaiEntryDisposed = true; }",
    ...(options.authentication
      ? [
          "() => __dancingaiAuthenticationLifecycle.dispose()",
          ...(options.authentication.tokenStorageOrigin ? ["() => __dancingaiTokenAccess.dispose()"] : []),
          ...(options.authentication.pageClient ? ["() => __dancingaiPageAuthenticationLifecycle.dispose()"] : []),
          "() => clearTimeout(__dancingaiStartupTimer)",
          "() => globalThis.removeEventListener('pagehide', __dancingaiDisposeEntry)",
        ]
      : []),
    ...(pageHostEntry === undefined
      ? []
      : ["__dancingaiClosePageHost", "__dancingaiReleasePageHostPrune", ...(options.localProject ? ["__dancingaiDisposePageTools"] : [])]),
    "() => __dancingaiInstallation.dispose()",
    ...entryCleanups,
    ...authorityCleanups,
    ...(options.e2eInstallationOracle ? ["__dancingaiClearE2eInstallationOracle"] : []),
  ];
  return [
    ...imports,
    ...beforeInstall,
    `const __dancingaiInstallation = installDebugTools({ ${installFields.join(", ")} });`,
    ...e2eLines,
    ...afterInstall,
    "let __dancingaiEntryDisposed = false;",
    ...(pageHostEntry === undefined ? [] : createPageHostPreparationLines()),
    ...(options.authentication ? ["let __dancingaiStartupTimer;"] : []),
    "const __dancingaiDisposeEntry = () => {",
    "    if (__dancingaiEntryDisposed) return;",
    "    let firstError;",
    `    for (const cleanup of [${orderedCleanups.join(", ")}]) {`,
    "      try { cleanup(); } catch (error) { firstError ??= error; }",
    "    }",
    "    if (firstError !== undefined) throw firstError;",
    "};",
    "if (import.meta.hot) {",
    ...hotAccepts.map((line) => `  ${line}`),
    "  import.meta.hot.prune(__dancingaiDisposeEntry);",
    ...(options.authentication || options.localProject ? ["  import.meta.hot.dispose(__dancingaiDisposeEntry);"] : []),
    "}",
    ...(options.deferPageHost ? [
      "let __dancingaiFrameworkPageStarted = false;",
      "export async function startFrameworkPageHost(appRouter) {",
      "  if (__dancingaiFrameworkPageStarted || __dancingaiEntryDisposed) return;",
      "  __dancingaiFrameworkPageStarted = true;",
      ...(pageMount.length ? [
        "  try {",
        "  const deadline = Date.now() + 15000;",
        // The selected vinext adapter marks this only after document hydrateRoot has installed its listeners.
        "  while (appRouter && globalThis.__VINEXT_RSC_BOOTSTRAP_STATE__ !== 'hydrated') {",
        "    if (__dancingaiEntryDisposed) return;",
        "    if (Date.now() >= deadline) throw new Error('DancingAI Page requires completed vinext document bootstrap');",
        "    await new Promise(resolve => setTimeout(resolve, 25));",
        "  }",
        "  if (__dancingaiEntryDisposed) return;",
        ...pageMount,
        "  } catch (error) { __dancingaiDisposeEntry(); throw error; }",
      ] : []),
      "}",
    ] : []),
    ...(options.authentication
      ? [
          "globalThis.addEventListener('pagehide', __dancingaiDisposeEntry, { once: true });",
          `__dancingaiStartupTimer = setTimeout(() => { try { __dancingaiDisposeEntry(); } catch {} }, ${options.authentication.deadlineMs * 2});`,
          "try {",
          "await __dancingaiAuthenticationLifecycle.waitForReady(__dancingaiInstallation.ready);",
          "if (__dancingaiEntryDisposed) throw new Error('DancingAI entry disposed');",
        ]
      : []),
    ...startup,
    ...(options.authentication?.tokenStorageOrigin ? ["clearTimeout(__dancingaiStartupTimer);", "__dancingaiTokenAccess.connected();"] : []),
    // Page authentication is independent from the Runtime installation.
    ...(options.deferPageHost ? [] : pageMount),
    ...(options.authentication
      ? [
          "if (__dancingaiEntryDisposed) throw new Error('DancingAI entry disposed');",
          ...(options.authentication.applicationEntry ? [
            `await __dancingaiAuthenticationLifecycle.waitForReady(import(${JSON.stringify(options.authentication.applicationEntry)}));`,
            "__dancingaiResolveApplicationReady();",
          ] : []),
          "clearTimeout(__dancingaiStartupTimer);",
          "} catch { __dancingaiDisposeEntry(); throw new Error('DancingAI authenticated startup unavailable'); }",
        ]
      : []),
  ].join("\n");
}

function createE2eInstallationOracleLines(): readonly string[] {
  return [
    "const __dancingaiE2eInstallationOracleKey = Symbol.for('@dancingai/vite-plugin/e2e-installation-oracle');",
    "const __dancingaiExistingE2eInstallationOracle = globalThis[__dancingaiE2eInstallationOracleKey];",
    "export const dancingAiE2eInstallationOracle = __dancingaiExistingE2eInstallationOracle ?? Object.freeze({ identity: Object.freeze({}), get identityStatus() { return __dancingaiInstallation.identityStatus; }, get identityReady() { return __dancingaiInstallation.identityReady; }, reconnect() { return __dancingaiInstallation.reconnect(); } });",
    "globalThis[__dancingaiE2eInstallationOracleKey] = dancingAiE2eInstallationOracle;",
    "const __dancingaiClearE2eInstallationOracle = () => { if (globalThis[__dancingaiE2eInstallationOracleKey] === dancingAiE2eInstallationOracle) Reflect.deleteProperty(globalThis, __dancingaiE2eInstallationOracleKey); };",
  ];
}

/** Generates the E2E-only virtual module that exposes the bounded installation oracle. */
export function createE2eInstallationOracleSource(): string {
  return `export { dancingAiE2eInstallationOracle } from ${JSON.stringify(VIRTUAL_CLIENT_ENTRY_ID)};`;
}

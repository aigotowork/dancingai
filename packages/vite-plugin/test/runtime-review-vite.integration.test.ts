import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import nodePath from "node:path";
import { fileURLToPath } from "node:url";
import {
  build,
  createServer,
  createServerModuleRunner,
  type Plugin,
  type ViteDevServer,
} from "vite";
import type { ModuleRunner } from "vite/module-runner";
import { afterEach, describe, expect, it } from "vitest";
import {
  RESOLVED_VIRTUAL_CLIENT_ENTRY_ID,
  VIRTUAL_CLIENT_ENTRY_ID,
} from "../src/client-entry/generated-source.js";
import { debugToolsPlugin } from "../src/index.js";
import { VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID } from "../src/runtime-review/generated-source.js";
import { findAcceptingOwner, queueModuleUpdate } from "./helpers/module-runner-hmr.js";

const PACKAGE_ROOT = nodePath.resolve(fileURLToPath(new URL("..", import.meta.url)));
const PROVIDER_MODULE_URL = "/src/screenshot-provider.ts";
const PROVIDER_MARKER = "DANCINGAI_SCREENSHOT_PROVIDER_FIXTURE_MARKER";
const HOST_MANIFEST_MARKER = "DANCINGAI_SCREENSHOT_HOST_MANIFEST_FIXTURE_MARKER";
const HOST_AUTHORITY_MARKER = "DANCINGAI_SCREENSHOT_HOST_AUTHORITY_FIXTURE_MARKER";
const CAPTURE_KEY = Symbol.for("@dancingai/vite-plugin/runtime-review-entry-test-capture");
const DEVTOOLS_EVALUATION_GATE_KEY = Symbol.for(
  "@dancingai/vite-plugin/runtime-review-devtools-evaluation-gate",
);
const DEVTOOLS_EVALUATION_FAILURE_KEY = Symbol.for(
  "@dancingai/vite-plugin/runtime-review-devtools-evaluation-failure",
);
const PAGE_CONTROL_MOUNT_FAILURE_KEY = Symbol.for(
  "@dancingai/vite-plugin/runtime-review-page-control-mount-failure",
);
const REACT_ORDER_KEY = Symbol.for("@dancingai/vite-plugin/runtime-review-react-order");
const ORIGINAL_LOCATION = Object.getOwnPropertyDescriptor(globalThis, "location");
const servers: ViteDevServer[] = [];
const runners: ModuleRunner[] = [];
const roots: string[] = [];

afterEach(async () => {
  while (runners.length > 0) await runners.pop()?.close();
  while (servers.length > 0) await servers.pop()?.close();
  while (roots.length > 0) {
    const root = roots.pop();
    if (root !== undefined) await rm(root, { recursive: true, force: true });
  }
  Reflect.deleteProperty(globalThis, CAPTURE_KEY);
  Reflect.deleteProperty(globalThis, DEVTOOLS_EVALUATION_GATE_KEY);
  Reflect.deleteProperty(globalThis, DEVTOOLS_EVALUATION_FAILURE_KEY);
  Reflect.deleteProperty(globalThis, PAGE_CONTROL_MOUNT_FAILURE_KEY);
  Reflect.deleteProperty(globalThis, REACT_ORDER_KEY);
  if (ORIGINAL_LOCATION === undefined) Reflect.deleteProperty(globalThis, "location");
  else Object.defineProperty(globalThis, "location", ORIGINAL_LOCATION);
});

interface RuntimeReviewCapture {
  classifierCalls: number;
  classifierSearches: string[];
  authorityCalls: number;
  authorityDisposals: number;
  installCalls: number;
  installDisposals: number;
  sourceSubscriptions: number;
  sourceUnsubscriptions: number;
  registrationCalls: number;
  registrationUpdates: number;
  registrationDisposals: number;
  pageHostOpenCalls: number;
  pageHostMounts: number;
  pageHostCloses: number;
  pageHostDisposals: number;
  pageHostSearches: string[];
  pageControlMounts: number;
  pageControlDisposals: number;
  pageControlServerUrls: Array<string | undefined>;
  events: string[];
  observed: Array<{ generation: number; marker?: string; hostManifestId?: string }>;
  pageControlBridge?: { bridgeIdentity: string };
  pageControlCloseHost?: () => void;
  pageHostLease?: { close(): void; dispose(): void };
}

describe("Runtime Review Vite entry delivery", () => {
  it("reuses one installation across page activation, provider HMR, close, prune, and disposal", async () => {
    const root = await createFixture("initial");
    const modulePath = nodePath.join(root, "src/screenshot-provider.ts");
    setLocationSearch("?dancingai=true");
    const server = await createServer({
      appType: "custom",
      configFile: false,
      root,
      plugins: [
        clientEntrySpyPlugin(),
        debugToolsPlugin({
          reviewPageHostEntry: "@dancingai/inspection-page",
          serverUrl: "wss://debug.example.test/runtime",
          screenshotProviderEntry: PROVIDER_MODULE_URL,
          inject: { hookSourceMap: false, styleHints: false },
        }),
      ],
      optimizeDeps: { noDiscovery: true },
      server: { middlewareMode: true, watch: null, hmr: { port: 24_794 } },
    });
    servers.push(server);
    const runner = createServerModuleRunner(server.environments.ssr);
    runners.push(runner);

    await runner.import(VIRTUAL_CLIENT_ENTRY_ID);
    const capture = Reflect.get(globalThis, CAPTURE_KEY) as RuntimeReviewCapture | undefined;
    expect(capture).toMatchObject({
      authorityCalls: 1,
      classifierCalls: 2,
      classifierSearches: ["?dancingai=true", "?dancingai=true"],
      authorityDisposals: 0,
      installCalls: 1,
      installDisposals: 0,
      sourceSubscriptions: 1,
      sourceUnsubscriptions: 0,
      registrationCalls: 1,
      registrationUpdates: 0,
      registrationDisposals: 0,
      pageHostOpenCalls: 1,
      pageHostMounts: 1,
      pageHostCloses: 0,
      pageHostDisposals: 0,
      pageHostSearches: ["?dancingai=true"],
      pageControlMounts: 1,
      pageControlDisposals: 0,
      pageControlServerUrls: ["wss://debug.example.test/runtime"],
    });
    expect(capture?.pageControlBridge).toEqual({ bridgeIdentity: "client-page-host" });
    expect(capture?.observed.at(-1)).toEqual({ generation: 1, marker: "initial" });
    const clientOwner = findAcceptingOwner(runner, PROVIDER_MODULE_URL);

    await writeFile(modulePath, providerSource("replacement"));
    await queueModuleUpdate({
      server,
      runner,
      modulePath,
      moduleUrl: PROVIDER_MODULE_URL,
      acceptingOwner: clientOwner,
    });
    expect(capture).toMatchObject({
      authorityCalls: 1,
      installCalls: 1,
      registrationCalls: 1,
      registrationUpdates: 1,
      pageHostMounts: 1,
      pageControlMounts: 1,
    });
    expect(capture?.observed.at(-1)).toEqual({ generation: 2, marker: "replacement" });

    await writeFile(modulePath, "export default { invalid: true };\n");
    await expect(
      queueModuleUpdate({
        server,
        runner,
        modulePath,
        moduleUrl: PROVIDER_MODULE_URL,
        acceptingOwner: clientOwner,
      }),
    ).rejects.toThrow(
      "screenshotProviderEntry default export must be a ClientScreenshotProvider function",
    );
    expect(capture?.registrationUpdates).toBe(1);
    expect(capture?.observed.at(-1)).toEqual({ generation: 2, marker: "replacement" });

    capture?.pageControlCloseHost?.();
    expect(capture).toMatchObject({
      pageHostCloses: 1,
      pageControlDisposals: 1,
      installDisposals: 0,
      registrationDisposals: 0,
    });

    const prunePaths = [...(runner.hmrClient?.pruneMap.keys() ?? [])].filter(
      (path) => path === PROVIDER_MODULE_URL,
    );
    expect(prunePaths).toEqual([PROVIDER_MODULE_URL]);
    await runner.hmrClient?.prunePaths(prunePaths);
    expect(capture).toMatchObject({
      registrationDisposals: 1,
      installDisposals: 0,
      authorityDisposals: 0,
    });
    expect(capture?.observed.at(-1)).toEqual({ generation: 3 });

    await runner.hmrClient?.prunePaths([clientOwner]);
    expect(capture).toMatchObject({
      installDisposals: 1,
      sourceUnsubscriptions: 1,
      registrationDisposals: 1,
      authorityDisposals: 1,
      pageHostCloses: 1,
      pageHostDisposals: 1,
      pageControlMounts: 1,
      pageControlDisposals: 1,
    });
    expect(capture?.events).toEqual([
      "client-release-reset",
      "devtools-page-control-dispose",
      "focus-restored",
      "provider-registration-dispose",
      "page-host-lease-dispose",
      "installation-dispose",
      "provider-authority-dispose",
    ]);
  });

  it("installs before DevTools evaluation and prevents a late mount after entry prune", async () => {
    const root = await createFixture("delayed");
    setLocationSearch("?dancingai=true");
    let releaseDevtools: (() => void) | undefined;
    const devtoolsGate = new Promise<void>((resolve) => {
      releaseDevtools = resolve;
    });
    Reflect.set(globalThis, DEVTOOLS_EVALUATION_GATE_KEY, devtoolsGate);
    const reactOrder: string[] = [];
    Reflect.set(globalThis, REACT_ORDER_KEY, reactOrder);
    const server = await createServer({
      appType: "custom",
      configFile: false,
      root,
      plugins: [
        clientEntrySpyPlugin(),
        debugToolsPlugin({
          reviewPageHostEntry: "@dancingai/inspection-page",
          screenshotProviderEntry: PROVIDER_MODULE_URL,
          inject: { hookSourceMap: false, styleHints: false },
        }),
      ],
      optimizeDeps: { noDiscovery: true },
      server: { hmr: { port: 24_796 }, middlewareMode: true, watch: null },
    });
    servers.push(server);
    const runner = createServerModuleRunner(server.environments.ssr);
    runners.push(runner);

    const pendingEntry = runner.import(VIRTUAL_CLIENT_ENTRY_ID);
    await waitForCapture((capture) => capture.registrationCalls === 1);
    const capture = Reflect.get(globalThis, CAPTURE_KEY) as RuntimeReviewCapture | undefined;
    expect(capture).toMatchObject({
      installCalls: 1,
      registrationCalls: 1,
      classifierCalls: 1,
      classifierSearches: ["?dancingai=true"],
      pageHostOpenCalls: 0,
      pageControlMounts: 0,
    });
    expect(reactOrder).toEqual(["client-install"]);

    const clientOwner = findAcceptingOwner(runner, PROVIDER_MODULE_URL);
    await runner.hmrClient?.prunePaths([clientOwner]);
    expect(capture).toMatchObject({
      installDisposals: 1,
      registrationDisposals: 1,
      authorityDisposals: 1,
      pageHostOpenCalls: 0,
      pageControlMounts: 0,
    });

    releaseDevtools?.();
    await pendingEntry;
    expect(reactOrder).toEqual(["client-install", "devtools-evaluate"]);
    expect(capture).toMatchObject({
      installCalls: 1,
      pageHostOpenCalls: 0,
      pageHostMounts: 0,
      pageControlMounts: 0,
    });
  });

  it.each(["import", "mount"] as const)(
    "keeps an accepted-activation DevTools %s failure visible",
    async (failureStage) => {
      const root = await createFixture(`failure-${failureStage}`);
      setLocationSearch("?dancingai=true");
      if (failureStage === "import") {
        Reflect.set(globalThis, DEVTOOLS_EVALUATION_FAILURE_KEY, new Error("import-failure"));
      } else {
        Reflect.set(
          globalThis,
          PAGE_CONTROL_MOUNT_FAILURE_KEY,
          new Error("page-control-mount-failure"),
        );
      }
      const server = await createServer({
        appType: "custom",
        configFile: false,
        root,
        plugins: [
          clientEntrySpyPlugin(),
          debugToolsPlugin({
            reviewPageHostEntry: "@dancingai/inspection-page",
            screenshotProviderEntry: PROVIDER_MODULE_URL,
            inject: { hookSourceMap: false, styleHints: false },
          }),
        ],
        optimizeDeps: { noDiscovery: true },
        server: { hmr: false, middlewareMode: true, watch: null },
      });
      servers.push(server);
      const runner = createServerModuleRunner(server.environments.ssr);
      runners.push(runner);

      const pendingEntry = runner.import(VIRTUAL_CLIENT_ENTRY_ID);
      await expect(pendingEntry).rejects.toThrow(`${failureStage}-failure`);
    },
  );

  it.each([
    "",
    "?dai-p=Review",
    "?dai-p=review&extra=1",
    "?dai-p=review&dai-p=review",
    "?dai-p",
    "?dai-p=",
    "?dai-p=%72eview",
    "?dai-p=%E0%A4%A",
    "?dai-p=review#fragment",
    "?other=review",
    "/?dai-p=review",
  ])("keeps non-exact Runtime Review search inert: %s", async (search) => {
    const root = await createFixture("inert");
    setLocationSearch(search);
    const reactOrder: string[] = [];
    Reflect.set(globalThis, REACT_ORDER_KEY, reactOrder);
    const server = await createServer({
      appType: "custom",
      configFile: false,
      root,
      plugins: [
        clientEntrySpyPlugin(),
        debugToolsPlugin({
          reviewPageHostEntry: "@dancingai/inspection-page",
          screenshotProviderEntry: PROVIDER_MODULE_URL,
          inject: { hookSourceMap: false, styleHints: false },
        }),
      ],
      optimizeDeps: { noDiscovery: true },
      server: { hmr: false, middlewareMode: true, watch: null },
    });
    servers.push(server);
    const runner = createServerModuleRunner(server.environments.ssr);
    runners.push(runner);

    await runner.import(VIRTUAL_CLIENT_ENTRY_ID);
    const capture = Reflect.get(globalThis, CAPTURE_KEY) as RuntimeReviewCapture | undefined;
    expect(capture).toMatchObject({
      installCalls: 1,
      classifierCalls: 1,
      classifierSearches: [search],
      pageHostOpenCalls: 0,
      pageHostMounts: 0,
      pageHostSearches: [],
      pageControlMounts: 0,
      pageControlDisposals: 0,
    });
    expect(reactOrder).toEqual(["client-install"]);
  });

  it("replaces the optional Screenshot host atomically and removes it when HMR omits the export", async () => {
    const root = await createFixture("unused");
    const modulePath = nodePath.join(root, "src/screenshot-provider.ts");
    await writeFile(modulePath, hostAwareProviderSource("initial", "host-initial"));
    setLocationSearch("?dancingai=true");
    const server = await createServer({
      appType: "custom",
      configFile: false,
      root,
      plugins: [
        clientEntrySpyPlugin(),
        debugToolsPlugin({
          reviewPageHostEntry: "@dancingai/inspection-page",
          screenshotProviderEntry: PROVIDER_MODULE_URL,
          inject: { hookSourceMap: false, styleHints: false },
        }),
      ],
      optimizeDeps: { noDiscovery: true },
      server: { middlewareMode: true, watch: null, hmr: { port: 24_795 } },
    });
    servers.push(server);
    const runner = createServerModuleRunner(server.environments.ssr);
    runners.push(runner);

    await runner.import(VIRTUAL_CLIENT_ENTRY_ID);
    const capture = Reflect.get(globalThis, CAPTURE_KEY) as RuntimeReviewCapture | undefined;
    expect(capture?.observed.at(-1)).toEqual({
      generation: 1,
      marker: "initial",
      hostManifestId: "host-initial",
    });
    const clientOwner = findAcceptingOwner(runner, PROVIDER_MODULE_URL);

    await writeFile(modulePath, hostAwareProviderSource("replacement", "host-replacement"));
    await queueModuleUpdate({
      server,
      runner,
      modulePath,
      moduleUrl: PROVIDER_MODULE_URL,
      acceptingOwner: clientOwner,
    });
    expect(capture).toMatchObject({
      installCalls: 1,
      registrationCalls: 1,
      registrationUpdates: 1,
      pageControlMounts: 1,
    });
    expect(capture?.observed.at(-1)).toEqual({
      generation: 2,
      marker: "replacement",
      hostManifestId: "host-replacement",
    });

    await writeFile(modulePath, invalidHostProviderSource("invalid"));
    await expect(
      queueModuleUpdate({
        server,
        runner,
        modulePath,
        moduleUrl: PROVIDER_MODULE_URL,
        acceptingOwner: clientOwner,
      }),
    ).rejects.toThrow("screenshotHost must contain a manifest and authority source");
    expect(capture?.registrationUpdates).toBe(1);
    expect(capture?.observed.at(-1)).toEqual({
      generation: 2,
      marker: "replacement",
      hostManifestId: "host-replacement",
    });

    await writeFile(modulePath, providerSource("legacy"));
    await queueModuleUpdate({
      server,
      runner,
      modulePath,
      moduleUrl: PROVIDER_MODULE_URL,
      acceptingOwner: clientOwner,
    });
    expect(capture?.observed.at(-1)).toEqual({ generation: 3, marker: "legacy" });

    await writeFile(modulePath, hostAwareProviderSource("recovered", "host-recovered"));
    await queueModuleUpdate({
      server,
      runner,
      modulePath,
      moduleUrl: PROVIDER_MODULE_URL,
      acceptingOwner: clientOwner,
    });
    expect(capture?.observed.at(-1)).toEqual({
      generation: 4,
      marker: "recovered",
      hostManifestId: "host-recovered",
    });
    expect(capture).toMatchObject({
      installCalls: 1,
      registrationCalls: 1,
      registrationUpdates: 3,
      pageControlMounts: 1,
    });

    await runner.hmrClient?.prunePaths([PROVIDER_MODULE_URL]);
    expect(capture?.observed.at(-1)).toEqual({ generation: 5 });
    expect(capture).toMatchObject({ registrationDisposals: 1, pageControlDisposals: 0 });

    await runner.hmrClient?.prunePaths([clientOwner]);
    expect(capture).toMatchObject({
      installDisposals: 1,
      authorityDisposals: 1,
      pageControlMounts: 1,
      pageControlDisposals: 1,
    });
  });

  it("keeps provider entry, Runtime Review activation, Client, and source text out of build output", async () => {
    const root = await createFixture(PROVIDER_MARKER);
    await writeFile(
      nodePath.join(root, "src/screenshot-provider.ts"),
      hostAwareProviderSource(PROVIDER_MARKER, HOST_MANIFEST_MARKER, HOST_AUTHORITY_MARKER),
    );
    const result = await build({
      configFile: false,
      root,
      plugins: [
        debugToolsPlugin({
          reviewPageHostEntry: "@dancingai/inspection-page",
          serverUrl: "ws://127.0.0.1:5177/runtime-review-production-audit",
          screenshotProviderEntry: PROVIDER_MODULE_URL,
        }),
      ],
      build: { write: false, sourcemap: true, outDir: nodePath.join(root, "dist") },
      logLevel: "silent",
    });
    const output = (Array.isArray(result) ? result : [result]).flatMap((environment) =>
      "output" in environment ? environment.output : [],
    );
    const emittedText = output
      .map((item) =>
        "code" in item
          ? `${item.code}\n${JSON.stringify(item.map)}`
          : typeof item.source === "string"
            ? item.source
            : Buffer.from(item.source).toString("utf8"),
      )
      .join("\n");

    expect(emittedText).not.toContain(PROVIDER_MARKER);
    expect(emittedText).not.toContain(HOST_MANIFEST_MARKER);
    expect(emittedText).not.toContain(HOST_AUTHORITY_MARKER);
    expect(emittedText).not.toContain("screenshotHost");
    expect(emittedText).not.toContain("dai-p");
    expect(emittedText).not.toContain("screenshotProviderEntry");
    expect(emittedText).not.toContain(VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID);
    expect(emittedText).not.toContain("@dancingai/inspection/client");
    expect(emittedText).not.toContain("@dancingai/devtools-web");
    expect(emittedText).not.toContain("isClientReviewPageHostActivation");
    expect(emittedText).not.toContain("mountDevtoolsReviewPageControl");
    expect(emittedText).not.toContain("runtime-review-production-audit");
    expect(emittedText).not.toContain("sourcesContent");
    expect(emittedText).not.toContain(root);
  });
});

function clientEntrySpyPlugin(): Plugin {
  const clientStubId = "\0dancingai-runtime-review-client-spy";
  const devtoolsStubId = "\0dancingai-runtime-review-devtools-spy";
  return {
    name: "dancingai-runtime-review-client-spy",
    enforce: "pre",
    resolveId(source, importer) {
      if (source === "@dancingai/inspection/client" && importer === RESOLVED_VIRTUAL_CLIENT_ENTRY_ID) {
        return clientStubId;
      }
      if (
        source === "@dancingai/inspection-page" &&
        importer === RESOLVED_VIRTUAL_CLIENT_ENTRY_ID
      ) {
        return devtoolsStubId;
      }
      return undefined;
    },
    load(id) {
      if (id === devtoolsStubId) {
        return [
          `const key = Symbol.for(${JSON.stringify(Symbol.keyFor(CAPTURE_KEY))});`,
          `const gateKey = Symbol.for(${JSON.stringify(Symbol.keyFor(DEVTOOLS_EVALUATION_GATE_KEY))});`,
          `const evaluationFailureKey = Symbol.for(${JSON.stringify(Symbol.keyFor(DEVTOOLS_EVALUATION_FAILURE_KEY))});`,
          `const mountFailureKey = Symbol.for(${JSON.stringify(Symbol.keyFor(PAGE_CONTROL_MOUNT_FAILURE_KEY))});`,
          `const orderKey = Symbol.for(${JSON.stringify(Symbol.keyFor(REACT_ORDER_KEY))});`,
          "if (globalThis[evaluationFailureKey] !== undefined) throw globalThis[evaluationFailureKey];",
          "await globalThis[gateKey];",
          "globalThis[orderKey]?.push('devtools-evaluate');",
          "const readCapture = () => globalThis[key] ?? { classifierCalls: 0, classifierSearches: [], authorityCalls: 0, authorityDisposals: 0, installCalls: 0, installDisposals: 0, sourceSubscriptions: 0, sourceUnsubscriptions: 0, registrationCalls: 0, registrationUpdates: 0, registrationDisposals: 0, pageHostOpenCalls: 0, pageHostMounts: 0, pageHostCloses: 0, pageHostDisposals: 0, pageHostSearches: [], pageControlMounts: 0, pageControlDisposals: 0, pageControlServerUrls: [], events: [], observed: [] };",
          "export default function mountDevtoolsReviewPageControl(bridge, options) {",
          "  if (globalThis[mountFailureKey] !== undefined) throw globalThis[mountFailureKey];",
          "  const capture = readCapture(); capture.pageControlMounts += 1; capture.pageControlBridge = bridge; capture.pageControlServerUrls.push(options.serverUrl); capture.pageControlCloseHost = options.closeHost; let disposed = false;",
          "  globalThis[key] = capture;",
          "  return { dispose() { if (disposed) return; disposed = true; capture.pageControlDisposals += 1; capture.events.push('devtools-page-control-dispose'); capture.events.push('focus-restored'); } };",
          "}",
          "",
        ].join("\n");
      }
      if (id !== clientStubId) return null;
      return [
        `const key = Symbol.for(${JSON.stringify(Symbol.keyFor(CAPTURE_KEY))});`,
        `const orderKey = Symbol.for(${JSON.stringify(Symbol.keyFor(REACT_ORDER_KEY))});`,
        "const readCapture = () => globalThis[key] ?? { classifierCalls: 0, classifierSearches: [], authorityCalls: 0, authorityDisposals: 0, installCalls: 0, installDisposals: 0, sourceSubscriptions: 0, sourceUnsubscriptions: 0, registrationCalls: 0, registrationUpdates: 0, registrationDisposals: 0, pageHostOpenCalls: 0, pageHostMounts: 0, pageHostCloses: 0, pageHostDisposals: 0, pageHostSearches: [], pageControlMounts: 0, pageControlDisposals: 0, pageControlServerUrls: [], events: [], observed: [] };",
        "export function isClientReviewPageHostActivation(search) { const capture = readCapture(); capture.classifierCalls += 1; capture.classifierSearches.push(search); globalThis[key] = capture; return search === '?dancingai=true'; }",
        "export function createClientScreenshotProviderAuthority() {",
        "  const capture = readCapture(); capture.authorityCalls += 1;",
        "  let generation = 0; let provider; let host; let registrationActive = false; let authorityDisposed = false; const listeners = new Set();",
        "  let snapshot = Object.freeze({ generation });",
        "  const publish = () => { snapshot = Object.freeze(provider === undefined ? { generation } : host === undefined ? { generation, provider } : { generation, provider, host }); for (const listener of listeners) listener(snapshot); };",
        "  const setProvider = (next, nextHost) => { if (typeof next !== 'function') throw new TypeError('Screenshot provider must be callable'); if (nextHost !== undefined && (typeof nextHost !== 'object' || nextHost === null || typeof nextHost.manifest !== 'object' || nextHost.manifest === null || typeof nextHost.manifest.manifestId !== 'string' || nextHost.manifest.manifestId.length === 0 || typeof nextHost.authority !== 'object' || nextHost.authority === null || typeof nextHost.authority.getSnapshot !== 'function' || typeof nextHost.authority.subscribe !== 'function')) throw new TypeError('screenshotHost must contain a manifest and authority source'); provider = next; host = nextHost; generation += 1; publish(); };",
        "  const authority = {",
        "    getSnapshot: () => snapshot,",
        "    subscribe(listener) { listeners.add(listener); let active = true; return () => { if (!active) return; active = false; listeners.delete(listener); }; },",
        "    register(next, nextHost) { if (authorityDisposed) throw new Error('authority disposed'); if (registrationActive) throw new Error('provider already registered'); setProvider(next, nextHost); registrationActive = true; capture.registrationCalls += 1; let active = true; return { update(replacement, replacementHost) { if (!active) throw new Error('registration disposed'); setProvider(replacement, replacementHost); capture.registrationUpdates += 1; }, dispose() { if (!active) return; active = false; registrationActive = false; provider = undefined; host = undefined; generation += 1; capture.registrationDisposals += 1; capture.events.push('provider-registration-dispose'); publish(); } }; },",
        "    dispose() { if (authorityDisposed) return; authorityDisposed = true; capture.authorityDisposals += 1; capture.events.push('provider-authority-dispose'); listeners.clear(); },",
        "  };",
        "  capture.source = authority; globalThis[key] = capture; return authority;",
        "}",
        "export function installDebugTools(options) {",
        "  globalThis[orderKey]?.push('client-install'); const capture = readCapture(); capture.installCalls += 1; capture.source = options.screenshotProviderSource; capture.observed.push(readProviderSnapshot(options.screenshotProviderSource.getSnapshot())); capture.sourceSubscriptions += 1;",
        "  const unsubscribe = options.screenshotProviderSource.subscribe((snapshot) => capture.observed.push(readProviderSnapshot(snapshot))); let disposed = false; let pageHostLease;",
        "  const instance = {",
        "    openReviewPageHost(openOptions) { capture.pageHostOpenCalls += 1; const search = openOptions.search ?? ''; capture.pageHostSearches.push(search); if (!isClientReviewPageHostActivation(search)) return undefined; if (pageHostLease !== undefined) return pageHostLease; capture.pageHostMounts += 1; const mountedControl = openOptions.mount(Object.freeze({ bridgeIdentity: 'client-page-host' })); let closed = false; let leaseDisposed = false; pageHostLease = { close() { if (closed) return; closed = true; capture.pageHostCloses += 1; capture.events.push('client-release-reset'); mountedControl?.dispose(); }, dispose() { if (leaseDisposed) return; leaseDisposed = true; pageHostLease.close(); capture.pageHostDisposals += 1; capture.events.push('page-host-lease-dispose'); } }; capture.pageHostLease = pageHostLease; return pageHostLease; },",
        "    dispose() { if (disposed) return; disposed = true; pageHostLease?.dispose(); capture.installDisposals += 1; capture.events.push('installation-dispose'); unsubscribe(); capture.sourceUnsubscriptions += 1; },",
        "  };",
        "  globalThis[key] = capture; return instance;",
        "}",
        "const readProviderSnapshot = (snapshot) => snapshot.provider === undefined ? { generation: snapshot.generation } : snapshot.host === undefined ? { generation: snapshot.generation, marker: snapshot.provider.marker } : { generation: snapshot.generation, marker: snapshot.provider.marker, hostManifestId: snapshot.host.manifest.manifestId };",
        "",
      ].join("\n");
    },
  };
}

async function waitForCapture(
  predicate: (capture: RuntimeReviewCapture) => boolean,
): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const capture = Reflect.get(globalThis, CAPTURE_KEY) as RuntimeReviewCapture | undefined;
    if (capture !== undefined && predicate(capture)) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error("Timed out waiting for the Runtime Review generated-entry capture");
}

async function createFixture(marker: string): Promise<string> {
  const root = await mkdtemp(nodePath.join(PACKAGE_ROOT, "tmp-runtime-review-"));
  roots.push(root);
  await mkdir(nodePath.join(root, "src"));
  await writeFile(
    nodePath.join(root, "index.html"),
    '<!doctype html><html><body><script type="module" src="/src/main.ts"></script></body></html>',
  );
  await writeFile(nodePath.join(root, "src/main.ts"), 'document.body.dataset.app = "ready";\n');
  await writeFile(nodePath.join(root, "src/screenshot-provider.ts"), providerSource(marker));
  return root;
}

function providerSource(marker: string): string {
  return [
    "const screenshotProvider = async () => ({ status: 'unavailable', code: 'capture-unsupported' });",
    `screenshotProvider.marker = ${JSON.stringify(marker)};`,
    "export default screenshotProvider;",
    "",
  ].join("\n");
}

function hostAwareProviderSource(
  marker: string,
  manifestId: string,
  authorityMarker = "test-host-authority",
): string {
  return [
    "const screenshotProvider = async () => ({ status: 'unavailable', code: 'capture-unsupported' });",
    `screenshotProvider.marker = ${JSON.stringify(marker)};`,
    `const hostAuthorityMarker = ${JSON.stringify(authorityMarker)};`,
    "const authority = { getSnapshot: () => ({ generation: 1, status: 'bootstrapping', marker: hostAuthorityMarker }), subscribe: () => () => {} };",
    `export const screenshotHost = { manifest: { manifestId: ${JSON.stringify(manifestId)} }, authority };`,
    "export default screenshotProvider;",
    "",
  ].join("\n");
}

function invalidHostProviderSource(marker: string): string {
  return [
    "const screenshotProvider = async () => ({ status: 'unavailable', code: 'capture-unsupported' });",
    `screenshotProvider.marker = ${JSON.stringify(marker)};`,
    "export const screenshotHost = { manifest: { manifestId: '' }, authority: {} };",
    "export default screenshotProvider;",
    "",
  ].join("\n");
}

function setLocationSearch(search: string): void {
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    value: Object.freeze({ search }),
  });
}

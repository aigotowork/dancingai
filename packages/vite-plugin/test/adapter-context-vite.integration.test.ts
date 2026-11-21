import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import nodePath from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, createServerModuleRunner, type Plugin, type ViteDevServer } from "vite";
import type { ModuleRunner } from "vite/module-runner";
import { afterEach, describe, expect, it } from "vitest";
import {
  RESOLVED_VIRTUAL_CLIENT_ENTRY_ID,
  VIRTUAL_CLIENT_ENTRY_ID,
} from "../src/client-entry/generated-source.js";
import { debugToolsPlugin } from "../src/index.js";
import { INERT_CLIENT_REVIEW_PAGE_HOST_CLASSIFIER_SOURCE } from "./helpers/client-page-host-classifier.js";
import { findAcceptingOwner, queueModuleUpdate } from "./helpers/module-runner-hmr.js";

const PACKAGE_ROOT = nodePath.resolve(fileURLToPath(new URL("..", import.meta.url)));
const CLIENT_DIST_ENTRY = nodePath.resolve(PACKAGE_ROOT, "../client/dist/index.js");
const CONTEXT_MODULE_URL = "/src/adapter-context.ts";
const CAPTURE_KEY = Symbol.for("@dancingai/vite-plugin/adapter-context-entry-test-capture");
const servers: ViteDevServer[] = [];
const runners: ModuleRunner[] = [];
const roots: string[] = [];

interface AdapterContextSnapshot {
  readonly generation: number;
  readonly publicApis: ReadonlyArray<{
    readonly id: string;
    readonly kind: string;
    readonly handle: { readonly marker: string };
  }>;
  readonly libraryVersions: Readonly<Record<string, string>>;
}

interface AdapterContextCapture {
  authorityCalls: number;
  authorityDisposals: number;
  installCalls: number;
  installDisposals: number;
  sourceSubscriptions: number;
  sourceUnsubscriptions: number;
  registrationCalls: number;
  registrationUpdates: number;
  acceptedRegistrationUpdates: number;
  registrationDisposals: number;
  source: {
    getSnapshot(): AdapterContextSnapshot;
    subscribe(listener: (snapshot: AdapterContextSnapshot) => void): () => void;
  };
  observed: AdapterContextSnapshot[];
}

afterEach(async () => {
  while (runners.length > 0) await runners.pop()?.close();
  while (servers.length > 0) await servers.pop()?.close();
  while (roots.length > 0) {
    const root = roots.pop();
    if (root !== undefined) await rm(root, { recursive: true, force: true });
  }
  Reflect.deleteProperty(globalThis, CAPTURE_KEY);
});

function clientEntrySpyPlugin(): Plugin {
  const stubId = "\0dancingai-adapter-context-client-spy";
  return {
    name: "dancingai-adapter-context-client-spy",
    enforce: "pre",
    resolveId(source, importer) {
      if (source === "@dancingai/inspection/client" && importer === RESOLVED_VIRTUAL_CLIENT_ENTRY_ID) {
        return stubId;
      }
      return undefined;
    },
    load(id) {
      if (id !== stubId) return null;
      return [
        `import { createClientAdapterContextAuthority as createAuthority } from ${JSON.stringify(CLIENT_DIST_ENTRY)};`,
        `const key = Symbol.for(${JSON.stringify(Symbol.keyFor(CAPTURE_KEY))});`,
        "const readCapture = () => globalThis[key] ?? { authorityCalls: 0, authorityDisposals: 0, installCalls: 0, installDisposals: 0, sourceSubscriptions: 0, sourceUnsubscriptions: 0, registrationCalls: 0, registrationUpdates: 0, acceptedRegistrationUpdates: 0, registrationDisposals: 0, observed: [] };",
        INERT_CLIENT_REVIEW_PAGE_HOST_CLASSIFIER_SOURCE,
        "export function createClientAdapterContextAuthority() { const capture = readCapture(); capture.authorityCalls += 1; const authority = createAuthority(); const source = { getSnapshot: () => authority.getSnapshot(), subscribe: (listener) => authority.subscribe(listener), register(context) { capture.registrationCalls += 1; const registration = authority.register(context); return { update(next) { capture.registrationUpdates += 1; registration.update(next); capture.acceptedRegistrationUpdates += 1; }, dispose() { capture.registrationDisposals += 1; registration.dispose(); } }; }, dispose() { capture.authorityDisposals += 1; authority.dispose(); } }; capture.source = source; globalThis[key] = capture; return source; }",
        "export function installDebugTools(options) { const capture = readCapture(); capture.installCalls += 1; capture.source = options.adapterContextSource; capture.observed.push(options.adapterContextSource.getSnapshot()); capture.sourceSubscriptions += 1; const unsubscribe = options.adapterContextSource.subscribe((snapshot) => capture.observed.push(snapshot)); let disposed = false; globalThis[key] = capture; return { openReviewPageHost() { return undefined; }, dispose() { if (disposed) return; disposed = true; capture.installDisposals += 1; unsubscribe(); capture.sourceUnsubscriptions += 1; } }; }",
        "",
      ].join("\n");
    },
  };
}

describe("real Vite adapter context entry delivery", () => {
  it("keeps one authority and registration across valid/invalid HMR, then removes it on prune", async () => {
    const root = await createFixture("initial", "5.0.0");
    const modulePath = nodePath.join(root, "src/adapter-context.ts");
    const server = await createServer({
      appType: "custom",
      configFile: false,
      root,
      plugins: [
        clientEntrySpyPlugin(),
        debugToolsPlugin({
          adapterContextEntry: CONTEXT_MODULE_URL,
          inject: { hookSourceMap: false, styleHints: false },
        }),
      ],
      optimizeDeps: { noDiscovery: true },
      server: { middlewareMode: true, watch: null, hmr: { port: 24_793 } },
    });
    servers.push(server);
    const runner = createServerModuleRunner(server.environments.ssr);
    runners.push(runner);

    await runner.import(VIRTUAL_CLIENT_ENTRY_ID);
    const capture = Reflect.get(globalThis, CAPTURE_KEY) as AdapterContextCapture | undefined;
    expect(capture).toMatchObject({
      authorityCalls: 1,
      authorityDisposals: 0,
      installCalls: 1,
      installDisposals: 0,
      sourceSubscriptions: 1,
      sourceUnsubscriptions: 0,
      registrationCalls: 1,
      registrationUpdates: 0,
      acceptedRegistrationUpdates: 0,
      registrationDisposals: 0,
    });
    const source = capture?.source;
    expect(source).toBeDefined();
    expect(source?.getSnapshot()).toMatchObject({
      generation: 1,
      publicApis: [{ id: "state-store", kind: "zustand-store", handle: { marker: "initial" } }],
      libraryVersions: { zustand: "5.0.0" },
    });
    const initialSource = source;
    const initialHandle = source?.getSnapshot().publicApis[0]?.handle;
    const clientOwner = findAcceptingOwner(runner, CONTEXT_MODULE_URL);

    await writeFile(modulePath, validProviderSource("replacement", "5.1.0"));
    await queueModuleUpdate({
      server,
      runner,
      modulePath,
      moduleUrl: CONTEXT_MODULE_URL,
      acceptingOwner: clientOwner,
    });
    expect(capture?.authorityCalls).toBe(1);
    expect(capture?.installCalls).toBe(1);
    expect(capture).toMatchObject({
      registrationCalls: 1,
      registrationUpdates: 1,
      acceptedRegistrationUpdates: 1,
    });
    expect(capture?.source).toBe(initialSource);
    expect(source?.getSnapshot()).toMatchObject({
      generation: 2,
      publicApis: [{ id: "state-store", kind: "zustand-store", handle: { marker: "replacement" } }],
      libraryVersions: { zustand: "5.1.0" },
    });
    const replacementSnapshot = source?.getSnapshot();
    const replacementHandle = replacementSnapshot?.publicApis[0]?.handle;
    expect(replacementHandle).not.toBe(initialHandle);

    await writeFile(modulePath, throwingProviderSource());
    await expect(
      queueModuleUpdate({
        server,
        runner,
        modulePath,
        moduleUrl: CONTEXT_MODULE_URL,
        acceptingOwner: clientOwner,
      }),
    ).rejects.toThrow("ADAPTER_CONTEXT_PROVIDER_THROW");
    expect(source?.getSnapshot()).toBe(replacementSnapshot);
    expect(capture).toMatchObject({
      registrationUpdates: 1,
      acceptedRegistrationUpdates: 1,
    });

    await writeFile(modulePath, invalidProviderSource());
    await expect(
      queueModuleUpdate({
        server,
        runner,
        modulePath,
        moduleUrl: CONTEXT_MODULE_URL,
        acceptingOwner: clientOwner,
      }),
    ).rejects.toThrow(/public API is invalid/);
    expect(source?.getSnapshot()).toBe(replacementSnapshot);
    expect(capture).toMatchObject({
      registrationUpdates: 2,
      acceptedRegistrationUpdates: 1,
    });

    await writeFile(modulePath, validProviderSource("recovered", "5.2.0"));
    await queueModuleUpdate({
      server,
      runner,
      modulePath,
      moduleUrl: CONTEXT_MODULE_URL,
      acceptingOwner: clientOwner,
    });
    expect(source?.getSnapshot()).toMatchObject({
      generation: 3,
      publicApis: [{ handle: { marker: "recovered" } }],
      libraryVersions: { zustand: "5.2.0" },
    });
    expect(capture?.authorityCalls).toBe(1);
    expect(capture?.installCalls).toBe(1);
    expect(capture).toMatchObject({
      registrationCalls: 1,
      registrationUpdates: 3,
      acceptedRegistrationUpdates: 2,
    });

    const prunePaths = [...(runner.hmrClient?.pruneMap.keys() ?? [])].filter(
      (path) => path === CONTEXT_MODULE_URL,
    );
    expect(prunePaths).toEqual([CONTEXT_MODULE_URL]);
    await runner.hmrClient?.prunePaths(prunePaths);
    expect(source?.getSnapshot()).toMatchObject({
      generation: 4,
      publicApis: [],
      libraryVersions: {},
    });
    expect(source?.getSnapshot().publicApis).not.toContainEqual(
      expect.objectContaining({ handle: replacementHandle }),
    );
    expect(capture?.installDisposals).toBe(0);
    expect(capture?.registrationDisposals).toBe(1);

    await runner.hmrClient?.prunePaths([clientOwner]);
    expect(capture).toMatchObject({
      installDisposals: 1,
      sourceUnsubscriptions: 1,
      authorityDisposals: 1,
      registrationDisposals: 1,
    });
  });
});

async function createFixture(marker: string, version: string): Promise<string> {
  const root = await mkdtemp(nodePath.join(PACKAGE_ROOT, "tmp-adapter-context-"));
  roots.push(root);
  await mkdir(nodePath.join(root, "src"));
  await writeFile(
    nodePath.join(root, "src/adapter-context.ts"),
    validProviderSource(marker, version),
  );
  return root;
}

function validProviderSource(marker: string, version: string): string {
  return [
    `const handle = Object.freeze({ marker: ${JSON.stringify(marker)} });`,
    "export default function getDancingAiAdapterContext() {",
    `  return { publicApis: [{ id: "state-store", kind: "zustand-store", handle }], libraryVersions: { zustand: ${JSON.stringify(version)} } };`,
    "}",
    "",
  ].join("\n");
}

function throwingProviderSource(): string {
  return 'export default function getDancingAiAdapterContext() { throw new Error("ADAPTER_CONTEXT_PROVIDER_THROW"); }\n';
}

function invalidProviderSource(): string {
  return 'export default function getDancingAiAdapterContext() { return { publicApis: [{ id: "state-store", kind: "zustand-store", handle: null }], libraryVersions: { zustand: "invalid" } }; }\n';
}

/** @aiPurpose Verify generated Client handoffs and production exclusion through actual Vite modules and artifacts. */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import nodePath from "node:path";
import { fileURLToPath } from "node:url";
import { build, createServer, type Plugin, type PluginOption, type ViteDevServer } from "vite";
import { afterEach, describe, expect, it } from "vitest";
import {
  RESOLVED_VIRTUAL_CLIENT_ENTRY_ID,
  VIRTUAL_CLIENT_ENTRY_ID,
  VIRTUAL_E2E_INSTALLATION_ORACLE_ID,
} from "../src/client-entry/generated-source.js";
import { VIRTUAL_HOOK_SOURCE_MAPS_ID } from "../src/hooks/virtual-source.js";
import { createUseSiteId } from "../src/identity/use-site-id.js";
import { debugToolsPlugin } from "../src/index.js";
import { INERT_CLIENT_REVIEW_PAGE_HOST_CLASSIFIER_SOURCE } from "./helpers/client-page-host-classifier.js";

const PACKAGE_ROOT = nodePath.resolve(fileURLToPath(new URL("..", import.meta.url)));
const EXAMPLE_ROOT = nodePath.resolve(PACKAGE_ROOT, "test/fixtures/react-basic");
const exampleRequire = createRequire(nodePath.join(EXAMPLE_ROOT, "package.json"));
const reactFactory = ((exampleRequire("@vitejs/plugin-react") as { default?: unknown }).default ??
  exampleRequire("@vitejs/plugin-react")) as () => PluginOption;
const servers: ViteDevServer[] = [];
const INSTALL_CAPTURE_KEY = Symbol.for("@dancingai/vite-plugin/test-install-capture");

afterEach(async () => {
  while (servers.length > 0) await servers.pop()?.close();
  Reflect.deleteProperty(globalThis, INSTALL_CAPTURE_KEY);
});

function clientEntrySpyPlugin(): Plugin {
  const stubId = "\0dancingai-client-entry-spy";
  return {
    name: "dancingai-client-entry-spy",
    enforce: "pre",
    resolveId(source, importer) {
      if (source === "@dancingai/inspection/client" && importer === RESOLVED_VIRTUAL_CLIENT_ENTRY_ID) {
        return stubId;
      }
      return undefined;
    },
    load(id) {
      if (id !== stubId) return null;
      return `const key = Symbol.for(${JSON.stringify(Symbol.keyFor(INSTALL_CAPTURE_KEY))});\n${INERT_CLIENT_REVIEW_PAGE_HOST_CLASSIFIER_SOURCE}\nexport function installDebugTools(options) { const capture = globalThis[key] ?? { calls: 0 }; capture.calls += 1; capture.options = options; globalThis[key] = capture; return { openReviewPageHost() { return undefined; }, dispose() {} }; }\n`;
    },
  };
}

describe("real Vite production artifacts", () => {
  it("removes sourcesContent and absolute paths from sourcemap-enabled output", async () => {
    const root = await mkdtemp(nodePath.join(PACKAGE_ROOT, "tmp-production-map-"));
    try {
      await mkdir(nodePath.join(root, "src"));
      await writeFile(
        nodePath.join(root, "index.html"),
        '<!doctype html><html><body><script type="module" src="/src/main.tsx"></script></body></html>',
      );
      await writeFile(
        nodePath.join(root, "src/main.tsx"),
        'const Panel = () => <section>ok</section>; export default <Panel debugName="SECRET_DEBUG" debugMeta={{ domain: "billing" }} />;',
      );
      await writeFile(
        nodePath.join(root, "src/adapter-context.ts"),
        'const SECRET_ADAPTER_HANDLE = { value: "SECRET_ADAPTER_VALUE" }; export default () => ({ publicApis: [{ id: "store", kind: "zustand-store", handle: SECRET_ADAPTER_HANDLE }], libraryVersions: { zustand: "SECRET_ADAPTER_VERSION" } });',
      );

      const result = await build({
        root,
        resolve: { alias: { react: nodePath.dirname(exampleRequire.resolve("react/package.json")) } },
        plugins: [debugToolsPlugin({
          adapterContextEntry: "/src/adapter-context.ts",
          networkCapture: { request: true, response: true, urlIncludes: ["SECRET_NETWORK_SCOPE"] },
        })],
        build: { write: false, sourcemap: true, outDir: nodePath.join(root, "dist") },
      });
      const outputs = (Array.isArray(result) ? result : [result]).flatMap((environment) =>
        "output" in environment ? environment.output : [],
      );
      const maps = outputs.filter(
        (output) => output.type === "asset" && output.fileName.endsWith(".map"),
      );
      expect(maps.length).toBeGreaterThan(0);
      for (const output of maps) {
        if (output.type !== "asset") continue;
        const source =
          typeof output.source === "string"
            ? output.source
            : new TextDecoder().decode(output.source);
        const map = JSON.parse(source) as { sources?: unknown; sourcesContent?: unknown };
        expect(map).not.toHaveProperty("sourcesContent");
        expect(map.sources).toEqual(expect.any(Array));
        const sources = map.sources as unknown[];
        for (const entry of sources) {
          expect(typeof entry).toBe("string");
          if (typeof entry !== "string") continue;
          expect(entry).not.toContain(root);
          expect(entry).not.toMatch(/^(?:[A-Za-z]:[\\/]|\/)/);
        }
      }
      const emittedText = outputs
        .map((output) => (output.type === "chunk" ? output.code : String(output.source)))
        .join("\n");
      expect(emittedText).not.toMatch(/SECRET_DEBUG|debugName|debugMeta|__dancingaiUseSiteId/);
      expect(emittedText).not.toContain("@dancingai/inspection/client");
      expect(emittedText).not.toMatch(/networkCapture|SECRET_NETWORK_SCOPE/);
      expect(emittedText).not.toContain("@dancingai/devtools-web");
      expect(emittedText).not.toContain("mountDevtoolsReviewPageControl");
      expect(emittedText).not.toContain("virtual:dancingai");
      expect(emittedText).not.toContain("registerHookSourceMap");
      expect(emittedText).not.toContain("getHookSourceMap");
      expect(emittedText).not.toContain("hookSourceMapLookup");
      expect(emittedText).not.toContain("virtual:dancingai-style-hints");
      expect(emittedText).not.toContain("styleHintSource");
      expect(emittedText).not.toContain("registerStyleHintModule");
      expect(emittedText).not.toContain("removeStyleHintModule");
      expect(emittedText).not.toMatch(
        /adapter-context|adapterContextSource|createClientAdapterContextAuthority|SECRET_ADAPTER_HANDLE|SECRET_ADAPTER_VALUE|SECRET_ADAPTER_VERSION/,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("plugin-only consumer entry", () => {
  it("fetches and invokes the bounded generated-entry oracle from the real example root", async () => {
    const previousOracleSetting = process.env.DANCINGAI_E2E_INSTALLATION_ORACLE;
    process.env.DANCINGAI_E2E_INSTALLATION_ORACLE = "1";
    const server = await createServer({
      root: EXAMPLE_ROOT,
      configFile: false,
      plugins: [debugToolsPlugin({ serverUrl: "ws://localhost:5177/runtime" })],
      server: { host: "127.0.0.1", port: 0, strictPort: false },
    });
    servers.push(server);
    await server.listen();
    const address = server.httpServer?.address();
    if (address === null || typeof address === "string" || address === undefined) {
      throw new Error("Vite test server did not expose a TCP address");
    }
    const url = `http://127.0.0.1:${address.port}`;
    const response = await fetch(`${url}/@id/__x00__${VIRTUAL_CLIENT_ENTRY_ID}`);
    expect(response.status).toBe(200);
    const entry = await response.text();
    expect(entry).toMatch(/(?:@dancingai[\/_]inspection[\/_](?:dist[\/_])?client|packages\/inspection\/dist\/client\/index)/);
    expect(entry).not.toContain("@dancingai/devtools-web");
    expect(entry).not.toContain("openReviewPageHost");
    expect(entry).toContain("definitionSource");

    const previousWebSocket = (globalThis as { WebSocket?: unknown }).WebSocket;
    class NoopWebSocket {
      readonly readyState = 0;
      addEventListener(): void {}
      close(): void {}
      send(): void {}
    }
    (globalThis as { WebSocket?: unknown }).WebSocket = NoopWebSocket;
    try {
      const oracleModule = await server.ssrLoadModule(VIRTUAL_E2E_INSTALLATION_ORACLE_ID);
      const oracle = oracleModule.dancingAiE2eInstallationOracle as
        | {
            identity: object;
            identityStatus: { status: string };
            identityReady: Promise<{ status: string }>;
            reconnect: () => Promise<void>;
          }
        | undefined;
      if (oracle === undefined) throw new Error("E2E installation oracle was not generated");
      expect(oracle.identity).toBeDefined();
      expect(oracle.identityStatus.status).toBeDefined();
      expect(oracle.identityReady).toBeInstanceOf(Promise);
      const reconnectReady = oracle.reconnect();
      expect(reconnectReady).toBeInstanceOf(Promise);
      const secondOracleModule = await server.ssrLoadModule(VIRTUAL_E2E_INSTALLATION_ORACLE_ID);
      expect(secondOracleModule.dancingAiE2eInstallationOracle.identity).toBe(oracle.identity);
    } finally {
      if (previousWebSocket === undefined) delete (globalThis as { WebSocket?: unknown }).WebSocket;
      else (globalThis as { WebSocket?: unknown }).WebSocket = previousWebSocket;
      if (previousOracleSetting === undefined) delete process.env.DANCINGAI_E2E_INSTALLATION_ORACLE;
      else process.env.DANCINGAI_E2E_INSTALLATION_ORACLE = previousOracleSetting;
    }
  });
});

describe("real Vite Hook-map delivery", () => {
  it("delivers configured network data through the actual generated module", async () => {
    const networkCapture = {
      request: true, response: true, urlIncludes: ['/api/"quoted"'], methods: ["POST"],
      maxBodyBytes: 8192, maxTotalBytes: 32768, maxConcurrentReads: 2, timeoutMs: 500,
    };
    const expected = structuredClone(networkCapture);
    const plugin = debugToolsPlugin({ networkCapture });
    networkCapture.urlIncludes.push("/later");
    const server = await createServer({
      appType: "custom", configFile: false, root: EXAMPLE_ROOT,
      plugins: [clientEntrySpyPlugin(), plugin], server: { middlewareMode: true },
    });
    servers.push(server);
    await server.ssrLoadModule(VIRTUAL_CLIENT_ENTRY_ID);
    const capture = Reflect.get(globalThis, INSTALL_CAPTURE_KEY) as {
      calls: number; options: { networkCapture?: unknown };
    };
    expect(capture.calls).toBe(1);
    expect(capture.options.networkCapture).toEqual(expected);
    await server.ssrLoadModule(VIRTUAL_CLIENT_ENTRY_ID);
    expect(capture.calls).toBe(1);
  });

  it("passes the exact virtual lookup through one generated Client installation", async () => {
    const server = await createServer({
      appType: "custom",
      configFile: false,
      plugins: [clientEntrySpyPlugin(), reactFactory(), debugToolsPlugin()],
      root: EXAMPLE_ROOT,
      server: { middlewareMode: true },
    });
    servers.push(server);

    await server.ssrLoadModule(VIRTUAL_CLIENT_ENTRY_ID);
    const capture = Reflect.get(globalThis, INSTALL_CAPTURE_KEY) as
      | {
          calls: number;
          options: {
            definitionSource?: unknown;
            hookSourceMapLookup?: (component: object) => unknown;
          };
        }
      | undefined;
    expect(capture?.calls).toBe(1);
    expect(capture?.options.definitionSource).toBeDefined();
    expect(capture?.options.hookSourceMapLookup).toEqual(expect.any(Function));

    const hookVirtualModule = await server.ssrLoadModule(VIRTUAL_HOOK_SOURCE_MAPS_ID);
    expect(capture?.options.hookSourceMapLookup).toBe(hookVirtualModule.getHookSourceMap);
    const appModule = await server.ssrLoadModule("/src/App.tsx");
    const initialMap = capture?.options.hookSourceMapLookup?.(appModule.App) as
      | { displayName: string; hooks: readonly unknown[] }
      | undefined;
    expect(initialMap).toMatchObject({ displayName: "App" });

    hookVirtualModule.registerHookSourceMap(appModule.App, {
      ...initialMap,
      displayName: "App after HMR registration",
    });
    expect(capture?.options.hookSourceMapLookup?.(appModule.App)).toMatchObject({
      displayName: "App after HMR registration",
    });
    expect(capture?.calls).toBe(1);
  });

  it("omits the lookup import and option when Hook maps are disabled", async () => {
    const server = await createServer({
      appType: "custom",
      configFile: false,
      plugins: [
        clientEntrySpyPlugin(),
        reactFactory(),
        debugToolsPlugin({ inject: { hookSourceMap: false } }),
      ],
      root: EXAMPLE_ROOT,
      server: { middlewareMode: true },
    });
    servers.push(server);

    await server.ssrLoadModule(VIRTUAL_CLIENT_ENTRY_ID);
    const capture = Reflect.get(globalThis, INSTALL_CAPTURE_KEY) as
      | { calls: number; options: Record<string, unknown> }
      | undefined;
    expect(capture).toMatchObject({ calls: 1 });
    expect(capture?.options.definitionSource).toBeDefined();
    expect(capture?.options).not.toHaveProperty("hookSourceMapLookup");
    await expect(server.ssrLoadModule(VIRTUAL_HOOK_SOURCE_MAPS_ID)).rejects.toThrow();
  });
});

describe("real Vite source coordinate ordering", () => {
  it("preserves raw coordinates and IDs for React-first and debug-first plugins", async () => {
    const expected = [
      { displayName: "WorkQueuePage", source: { file: "src/App.tsx", line: 33, column: 22 } },
      {
        displayName: "WorkItemRow",
        source: { file: "src/business/WorkItemList.tsx", line: 19, column: 10 },
      },
      {
        displayName: "QueueSummary",
        source: { file: "src/business/WorkQueuePage.tsx", line: 13, column: 8 },
      },
      {
        displayName: "WorkItemList",
        source: { file: "src/business/WorkQueuePage.tsx", line: 14, column: 8 },
      },
      { displayName: "App", source: { file: "src/main.tsx", line: 14, column: 4 } },
    ];
    const observations: Array<
      Array<{
        displayName: string;
        source: { file: string; line: number; column: number };
        useSiteId: string;
      }>
    > = [];

    for (const plugins of [
      [reactFactory(), debugToolsPlugin()],
      [debugToolsPlugin(), reactFactory()],
    ]) {
      const server = await createServer({
        appType: "custom",
        configFile: false,
        plugins,
        root: EXAMPLE_ROOT,
        server: { middlewareMode: true },
      });
      try {
        const appModule = await server.ssrLoadModule("/src/App.tsx");
        try {
          await server.ssrLoadModule("/src/main.tsx");
        } catch {
          // main.tsx reaches the browser-only document lookup after its transform runs.
        }
        const { definitionSource } = await server.ssrLoadModule("virtual:dancingai-definitions");
        const { getHookSourceMap } = await server.ssrLoadModule(VIRTUAL_HOOK_SOURCE_MAPS_ID);
        const appHookMap = getHookSourceMap(appModule.App) as {
          complete: boolean;
          diagnostics: Array<{ code: string; hookName?: string }>;
          hooks: Array<{ index: number; name?: string; setterName?: string; kind: string }>;
        };
        expect(appHookMap).toMatchObject({
          complete: true,
          diagnostics: [],
          hooks: [
            { index: 0, name: "reviewRound", setterName: "setReviewRound", kind: "useState" },
            {
              index: 1,
              name: "queueMounted",
              setterName: "setQueueMounted",
              kind: "useState",
            },
            { index: 2, name: "pageTitleId", kind: "unknown" },
            { index: 3, name: "counterTitleId", kind: "unknown" },
          ],
        });
        const definitions = definitionSource.getSnapshot().definitions as Array<{
          displayName: string;
          source: { file: string; line: number; column: number };
          useSiteId: string;
        }>;
        const selected = definitions
          .filter(({ displayName }) => expected.some((entry) => entry.displayName === displayName))
          .map(({ displayName, source, useSiteId }) => ({ displayName, source, useSiteId }));
        expect(selected).toHaveLength(expected.length);
        expect(selected.map(({ displayName, source }) => ({ displayName, source }))).toEqual(
          expect.arrayContaining(expected),
        );
        for (const entry of expected) {
          expect(selected).toContainEqual({
            displayName: entry.displayName,
            source: entry.source,
            useSiteId: createUseSiteId(
              entry.source.file,
              entry.source.line,
              entry.source.column,
              entry.displayName,
            ),
          });
        }
        observations.push(selected);
      } finally {
        await server.close();
      }
    }

    expect(observations[1]).toEqual(observations[0]);
  });
});

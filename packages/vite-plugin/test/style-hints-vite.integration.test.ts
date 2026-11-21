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
import { createUseSiteId } from "../src/identity/use-site-id.js";
import { debugToolsPlugin } from "../src/index.js";
import { VIRTUAL_STYLE_HINTS_ID } from "../src/styles/virtual-source.js";
import { INERT_CLIENT_REVIEW_PAGE_HOST_CLASSIFIER_SOURCE } from "./helpers/client-page-host-classifier.js";

const PACKAGE_ROOT = nodePath.resolve(fileURLToPath(new URL("..", import.meta.url)));
const servers: ViteDevServer[] = [];
const runners: ModuleRunner[] = [];
const roots: string[] = [];
const INSTALL_CAPTURE_KEY = Symbol.for("@dancingai/vite-plugin/style-entry-test-capture");

afterEach(async () => {
  while (runners.length > 0) await runners.pop()?.close();
  while (servers.length > 0) await servers.pop()?.close();
  while (roots.length > 0) {
    const root = roots.pop();
    if (root !== undefined) await rm(root, { recursive: true, force: true });
  }
  Reflect.deleteProperty(globalThis, INSTALL_CAPTURE_KEY);
});

interface CapturedStyleHintSource {
  getSnapshot(): {
    generation: number;
    hintsByUseSite: Readonly<Record<string, ReadonlyArray<{ className?: string }>>>;
  };
  getStyleSourceHints(useSiteId: string): ReadonlyArray<{
    kind: string;
    className?: string;
    moduleName?: string;
  }>;
  subscribe(listener: (snapshot: { generation: number }) => void): () => void;
}

function clientEntrySpyPlugin(): Plugin {
  const stubId = "\0dancingai-style-entry-client-spy";
  return {
    name: "dancingai-style-entry-client-spy",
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

describe("real Vite style hint delivery", () => {
  it("passes one exact source through initial install, HMR replacement, and real prune", async () => {
    const root = await createStyleFixture();
    const modulePath = nodePath.join(root, "src/App.tsx");
    const server = await createServer({
      appType: "custom",
      configFile: false,
      root,
      esbuild: { jsx: "transform", jsxFactory: "React.createElement" },
      plugins: [clientEntrySpyPlugin(), debugToolsPlugin()],
      optimizeDeps: { noDiscovery: true },
      // This fixture drives invalidation explicitly; filesystem HMR must not race it.
      server: { middlewareMode: true, watch: null, hmr: { port: 24_792 } },
    });
    servers.push(server);
    const runner = createServerModuleRunner(server.environments.ssr);
    runners.push(runner);

    await runner.import(VIRTUAL_CLIENT_ENTRY_ID);
    const capture = Reflect.get(globalThis, INSTALL_CAPTURE_KEY) as
      | {
          calls: number;
          options: {
            definitionSource?: { getSnapshot(): { definitions: readonly unknown[] } };
            styleHintSource?: CapturedStyleHintSource;
          };
        }
      | undefined;
    expect(capture?.calls).toBe(1);
    expect(capture?.options.definitionSource).toBeDefined();
    expect(capture?.options.styleHintSource).toBeDefined();

    const styleModule = await runner.import<{ styleHintSource: CapturedStyleHintSource }>(
      VIRTUAL_STYLE_HINTS_ID,
    );
    const source = capture?.options.styleHintSource;
    expect(source).toBe(styleModule.styleHintSource);
    const observedGenerations: number[] = [];
    const unsubscribe = source?.subscribe((snapshot) =>
      observedGenerations.push(snapshot.generation),
    );

    await runner.import("/src/App.tsx");
    const useSiteId = createUseSiteId("src/App.tsx", 5, 2, "Panel");
    expect(source?.getStyleSourceHints(useSiteId)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "tailwind", className: "p-4" }),
        expect.objectContaining({ kind: "css-module", className: "button" }),
      ]),
    );
    const initialGeneration = source?.getSnapshot().generation ?? 0;
    expect(observedGenerations).toEqual([initialGeneration]);

    await writeFile(modulePath, sourceWithClasses("gap-2", "active"));
    await invalidateAndImportRunner(server, runner, modulePath);
    expect(capture?.calls).toBe(1);
    expect(capture?.options.styleHintSource).toBe(source);
    expect(source?.getSnapshot().generation).toBeGreaterThan(initialGeneration);
    expect(source?.getStyleSourceHints(useSiteId)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "tailwind", className: "gap-2" }),
        expect.objectContaining({ kind: "css-module", className: "active" }),
      ]),
    );
    expect(source?.getStyleSourceHints(useSiteId)).toHaveLength(2);
    expect(observedGenerations.at(-1)).toBe(source?.getSnapshot().generation);

    const ownerPaths = [...(runner.hmrClient?.pruneMap.keys() ?? [])].filter((path) =>
      path.endsWith("/src/App.tsx"),
    );
    expect(ownerPaths).toEqual(["/src/App.tsx"]);
    await runner.hmrClient?.prunePaths(ownerPaths);
    expect(capture?.calls).toBe(1);
    expect(capture?.options.styleHintSource).toBe(source);
    expect(source?.getStyleSourceHints(useSiteId)).toEqual([]);
    expect(capture?.options.definitionSource?.getSnapshot().definitions).toEqual([]);
    expect(observedGenerations.at(-1)).toBe(source?.getSnapshot().generation);
    expect(observedGenerations).toHaveLength(3);
    unsubscribe?.();
  });

  it("delivers selected use-site hints and replaces or removes them across invalidations", async () => {
    const root = await createStyleFixture();
    const modulePath = nodePath.join(root, "src/App.tsx");

    const server = await createServer({
      appType: "custom",
      configFile: false,
      root,
      esbuild: { jsx: "transform", jsxFactory: "React.createElement" },
      plugins: [debugToolsPlugin({ inject: { runtimeEntry: false } })],
      optimizeDeps: { noDiscovery: true },
      server: { middlewareMode: true, watch: null, hmr: { port: 24_792 } },
    });
    servers.push(server);

    await server.ssrLoadModule("/src/App.tsx");
    const styleModule = (await server.ssrLoadModule(VIRTUAL_STYLE_HINTS_ID)) as {
      getStyleSourceHints(useSiteId: string): ReadonlyArray<{
        kind: string;
        className?: string;
        moduleName?: string;
      }>;
    };
    const useSiteId = createUseSiteId("src/App.tsx", 5, 2, "Panel");
    expect(styleModule.getStyleSourceHints(useSiteId)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "tailwind", className: "p-4" }),
        expect.objectContaining({
          kind: "css-module",
          className: "button",
          moduleName: "./Button.module.css",
        }),
      ]),
    );

    await writeFile(modulePath, sourceWithClasses("gap-2", "active"));
    await invalidateAndLoad(server, modulePath);
    expect(styleModule.getStyleSourceHints(useSiteId)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "tailwind", className: "gap-2" }),
        expect.objectContaining({ kind: "css-module", className: "active" }),
      ]),
    );
    expect(styleModule.getStyleSourceHints(useSiteId)).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ className: "p-4" }),
        expect.objectContaining({ className: "button" }),
      ]),
    );

    await writeFile(modulePath, sourceWithoutClasses());
    await invalidateAndLoad(server, modulePath);
    expect(styleModule.getStyleSourceHints(useSiteId)).toEqual([]);
  });
});

async function createStyleFixture(): Promise<string> {
  const root = await mkdtemp(nodePath.join(PACKAGE_ROOT, "tmp-style-hints-"));
  roots.push(root);
  await mkdir(nodePath.join(root, "src"));
  await writeFile(
    nodePath.join(root, "src/Button.module.css"),
    ".button { color: red; }\n.active { color: green; }\n",
  );
  await writeFile(nodePath.join(root, "src/App.tsx"), sourceWithClasses("p-4", "button"));
  return root;
}

function sourceWithClasses(tailwind: string, localName: string): string {
  return `const React = { createElement: (...args: unknown[]) => args };\nimport styles from "./Button.module.css";\nexport function Panel() { return null; }\nexport const view = (\n  <Panel className={["${tailwind}", styles.${localName}] as unknown as string} />\n);\n`;
}

function sourceWithoutClasses(): string {
  return `const React = { createElement: (...args: unknown[]) => args };\nimport styles from "./Button.module.css";\nexport function Panel() { return null; }\nexport const view = (\n  <Panel />\n);\nvoid styles;\n`;
}

async function invalidateAndLoad(server: ViteDevServer, modulePath: string): Promise<void> {
  const module = server.moduleGraph.getModuleById(modulePath);
  if (module !== undefined) server.moduleGraph.invalidateModule(module);
  await server.ssrLoadModule("/src/App.tsx");
}

async function invalidateAndImportRunner(
  server: ViteDevServer,
  runner: ModuleRunner,
  modulePath: string,
): Promise<void> {
  for (const module of server.environments.ssr.moduleGraph.getModulesByFile(modulePath) ?? []) {
    server.environments.ssr.moduleGraph.invalidateModule(module);
  }
  for (const module of runner.evaluatedModules.getModulesByFile(modulePath) ?? []) {
    runner.evaluatedModules.invalidateModule(module);
  }
  await runner.import("/src/App.tsx");
}

import { mkdtemp, mkdir, realpath, rm, writeFile } from "node:fs/promises";
import nodePath from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";
import { afterEach, describe, expect, it } from "vitest";
import type { ComponentHookSourceMap } from "../src/hooks/contracts.js";
import { VIRTUAL_HOOK_SOURCE_MAPS_ID } from "../src/hooks/virtual-source.js";
import { debugToolsPlugin } from "../src/index.js";

const PAGE_ROOT = fileURLToPath(new URL("../../page", import.meta.url));
const servers: ViteDevServer[] = [];
const roots: string[] = [];

afterEach(async () => {
  while (servers.length) await servers.pop()?.close();
  while (roots.length) await rm(roots.pop()!, { recursive: true, force: true });
});

async function start(root: string) {
  const server = await createServer({
    appType: "custom",
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    plugins: [debugToolsPlugin({ inject: { runtimeEntry: false, styleHints: false } })],
    root,
    server: { middlewareMode: true, watch: null, hmr: false },
  });
  servers.push(server);
  return server;
}

describe("imported custom Hook Vite producer", () => {
  it("registers all eight real ToolPanel slots, including panel-layout.ts ref/effect", async () => {
    const server = await start(PAGE_ROOT);
    const { ToolPanel } = await server.ssrLoadModule("/src/v2/layouts/two-panel-layout.tsx");
    const { getHookSourceMap } = await server.ssrLoadModule(VIRTUAL_HOOK_SOURCE_MAPS_ID);
    const map = getHookSourceMap(ToolPanel) as ComponentHookSourceMap;
    expect(map).toMatchObject({ displayName: "ToolPanel", complete: true, diagnostics: [] });
    expect(map.hooks.map(({ index, kind, name }) => ({ index, kind, name }))).toEqual([
      { index: 0, kind: "useRef", name: "shell" },
      { index: 1, kind: "useState", name: "height" },
      { index: 2, kind: "useRef", name: "heading" },
      { index: 3, kind: "useRef", name: "drag" },
      { index: 4, kind: "unknown", name: undefined },
      { index: 5, kind: "unknown", name: undefined },
      { index: 6, kind: "useRef", name: "release" },
      { index: 7, kind: "unknown", name: undefined },
    ]);
    expect(map.hooks.slice(6).map(({ source }) => source)).toEqual([
      { file: "src/v2/panel-layout.ts", line: 12, column: 17 },
      { file: "src/v2/panel-layout.ts", line: 13, column: 1 },
    ]);
    expect(getHookSourceMap(() => null)).toBeUndefined();
  });

  it("resolves .js imports to local .ts, keeps transitive source and invalidates on edits", async () => {
    const root = await realpath(await mkdtemp(nodePath.join(tmpdir(), "hook-map-")));
    roots.push(root);
    await mkdir(nodePath.join(root, "src"));
    const hookFile = nodePath.join(root, "src/layout.ts");
    const innerFile = nodePath.join(root, "src/inner.ts");
    await writeFile(
      nodePath.join(root, "src/Panel.tsx"),
      'import {useLayout} from "./layout.js"; export function Panel() { useLayout(); useLayout(); return null; }',
    );
    await writeFile(
      hookFile,
      'import {useInner} from "./inner.js"; export function useLayout() { useInner(); }',
    );
    await writeFile(innerFile, "export function useInner() {}");
    const server = await start(root);
    const first = await server.ssrLoadModule("/src/Panel.tsx");
    const { getHookSourceMap } = await server.ssrLoadModule(VIRTUAL_HOOK_SOURCE_MAPS_ID);
    expect(getHookSourceMap(first.Panel)).toMatchObject({
      complete: true,
      hooks: [],
      diagnostics: [],
    });
    expect(
      server.moduleGraph.getModuleById(nodePath.join(root, "src/Panel.tsx"))?.importedModules.size,
    ).toBeGreaterThan(1);

    // Model the ordinary file-change invalidation without touching a maintained host.
    await writeFile(innerFile, "export function useInner() { useMissing(); }");
    server.moduleGraph.onFileChange(innerFile);
    const producer = server.config.plugins.find(({ name }) => name === "@dancingai/vite-plugin")!;
    const hotUpdate =
      typeof producer.hotUpdate === "function" ? producer.hotUpdate : producer.hotUpdate!.handler;
    await Reflect.apply(hotUpdate, { environment: server.environments.ssr }, [
      {
        type: "update",
        file: innerFile,
        timestamp: Date.now(),
        modules: [...(server.environments.ssr!.moduleGraph.getModulesByFile(innerFile) ?? [])],
      },
    ]);
    const second = await server.ssrLoadModule("/src/Panel.tsx");
    expect(second.Panel).not.toBe(first.Panel);
    expect(getHookSourceMap(second.Panel)).toMatchObject({
      complete: false,
      diagnostics: [
        { code: "custom-hook-call", hookName: "useMissing", source: { file: "src/inner.ts" } },
        { code: "custom-hook-call", hookName: "useMissing", source: { file: "src/inner.ts" } },
      ],
    });
  });
});

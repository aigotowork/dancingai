/** @aiPurpose Verify exact Refund component hook maps with the retained local business fixture. */
import { createRequire } from "node:module";
import nodePath from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, type PluginOption, type ViteDevServer } from "vite";
import { afterEach, describe, expect, it } from "vitest";
import { VIRTUAL_HOOK_SOURCE_MAPS_ID } from "../src/hooks/virtual-source.js";
import { debugToolsPlugin } from "../src/index.js";

const PACKAGE_ROOT = nodePath.resolve(fileURLToPath(new URL("..", import.meta.url)));
const REFUND_EXAMPLE_ROOT = nodePath.resolve(
  PACKAGE_ROOT,
  "test/fixtures/refund-resolution",
);
const refundExampleRequire = createRequire(nodePath.join(REFUND_EXAMPLE_ROOT, "package.json"));
const reactFactory = ((refundExampleRequire("@vitejs/plugin-react") as { default?: unknown })
  .default ?? refundExampleRequire("@vitejs/plugin-react")) as () => PluginOption;
const servers: ViteDevServer[] = [];

afterEach(async () => {
  while (servers.length > 0) await servers.pop()?.close();
});

describe("Refund Hook-map Vite integration", () => {
  it("registers a complete exact map for the real RefundCasePage reducer", async () => {
    const server = await createServer({
      appType: "custom",
      configFile: false,
      optimizeDeps: { noDiscovery: true },
      plugins: [debugToolsPlugin({ serverUrl: "ws://127.0.0.1:5177/runtime" }), reactFactory()],
      root: REFUND_EXAMPLE_ROOT,
      server: { middlewareMode: true },
    });
    servers.push(server);

    const { RefundCasePage } = await server.ssrLoadModule("/src/business/RefundCasePage.tsx");
    const { getHookSourceMap } = await server.ssrLoadModule(VIRTUAL_HOOK_SOURCE_MAPS_ID);
    const sourceMap = getHookSourceMap(RefundCasePage) as
      | {
          complete: boolean;
          diagnostics: Array<{ code: string }>;
          hooks: Array<{ index: number; kind: string; name?: string; setterName?: string }>;
        }
      | undefined;

    expect(sourceMap).toMatchObject({ complete: true, diagnostics: [] });
    expect(sourceMap?.hooks[0]).toMatchObject({
      index: 0,
      kind: "useReducer",
      name: "refundState",
      setterName: "dispatchRefundAction",
    });
  });
});

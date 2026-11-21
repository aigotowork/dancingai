/** @aiPurpose Verify exact Incident component hook maps with the retained local business fixture. */
import { createRequire } from "node:module";
import nodePath from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, type PluginOption, type ViteDevServer } from "vite";
import { afterEach, describe, expect, it } from "vitest";
import { VIRTUAL_HOOK_SOURCE_MAPS_ID } from "../src/hooks/virtual-source.js";
import { debugToolsPlugin } from "@dancingai/vite-plugin";

const PACKAGE_ROOT = nodePath.resolve(fileURLToPath(new URL("..", import.meta.url)));
const INCIDENT_EXAMPLE_ROOT = nodePath.resolve(
  PACKAGE_ROOT,
  "test/fixtures/incident-triage",
);
const incidentRequire = createRequire(nodePath.join(INCIDENT_EXAMPLE_ROOT, "package.json"));
const reactFactory = ((incidentRequire("@vitejs/plugin-react") as { default?: unknown }).default ??
  incidentRequire("@vitejs/plugin-react")) as () => PluginOption;
const servers: ViteDevServer[] = [];

afterEach(async () => {
  while (servers.length > 0) await servers.pop()?.close();
});

describe("Incident Hook-map Vite integration", () => {
  it("publishes a complete map keyed by the exact IncidentConsole component value", async () => {
    const server = await createServer({
      appType: "custom",
      configFile: false,
      optimizeDeps: { noDiscovery: true },
      plugins: [debugToolsPlugin(), reactFactory()],
      root: INCIDENT_EXAMPLE_ROOT,
      server: { middlewareMode: true },
    });
    servers.push(server);

    const appModule = await server.ssrLoadModule("/src/incident/IncidentConsole.tsx");
    const hookModule = await server.ssrLoadModule(VIRTUAL_HOOK_SOURCE_MAPS_ID);
    const sourceMap = hookModule.getHookSourceMap(appModule.IncidentConsole) as
      | {
          displayName: string;
          source: { file: string; line: number; column: number };
          complete: boolean;
          diagnostics: readonly unknown[];
          hooks: readonly {
            index: number;
            kind: string;
            name?: string;
            setterName?: string;
          }[];
        }
      | undefined;

    expect(sourceMap).toMatchObject({
      displayName: "IncidentConsole",
      source: { file: "src/incident/IncidentConsole.tsx", line: 38, column: 7 },
      complete: true,
      diagnostics: [],
    });
    expect(sourceMap?.hooks[0]).toMatchObject({
      index: 0,
      kind: "useReducer",
      name: "incidentState",
      setterName: "dispatchIncident",
    });
    expect(sourceMap?.hooks).toHaveLength(16);
  });
});

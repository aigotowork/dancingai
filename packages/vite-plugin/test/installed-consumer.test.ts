import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import nodePath from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { INERT_CLIENT_REVIEW_PAGE_HOST_CLASSIFIER_SOURCE } from "./helpers/client-page-host-classifier.js";

const PACKAGE_ROOT = nodePath.resolve(fileURLToPath(new URL("..", import.meta.url)));
const BUILT_PLUGIN_ENTRY = nodePath.join(PACKAGE_ROOT, "dist/index.js");
const RUNTIME_DEPENDENCIES = [
  "@babel/parser",
  "@babel/traverse",
  "@babel/types",
  "@dancingai/inspection-contracts/protocol",
  "magic-string",
  "picomatch",
] as const;
const roots: string[] = [];

afterEach(async () => {
  while (roots.length > 0) {
    const root = roots.pop();
    if (root !== undefined) await rm(root, { recursive: true, force: true });
  }
});

describe("packed flattened consumer", () => {
  it("resolves Client from a flattened installation without any terminal UI installed", async () => {
    expect(existsSync(BUILT_PLUGIN_ENTRY)).toBe(true);
    const root = await mkdtemp(nodePath.join(tmpdir(), "dancingai-vite-plugin-consumer-"));
    roots.push(root);
    const pluginDirectory = nodePath.join(root, "node_modules/@dancingai/vite-plugin");
    const clientDirectory = nodePath.join(root, "node_modules/@dancingai/client");
    const devtoolsDirectory = nodePath.join(root, "node_modules/@dancingai/devtools-web");
    await mkdir(nodePath.join(pluginDirectory, "dist"), { recursive: true });
    await mkdir(nodePath.join(clientDirectory, "dist"), { recursive: true });
    await copyFile(BUILT_PLUGIN_ENTRY, nodePath.join(pluginDirectory, "dist/index.js"));
    await copyFile(
      nodePath.join(PACKAGE_ROOT, "package.json"),
      nodePath.join(pluginDirectory, "package.json"),
    );
    await writeFile(
      nodePath.join(clientDirectory, "package.json"),
      JSON.stringify({
        name: "@dancingai/inspection/client",
        type: "module",
        exports: { ".": { import: "./dist/index.js" } },
      }),
    );
    await writeFile(
      nodePath.join(clientDirectory, "dist/index.js"),
      `${INERT_CLIENT_REVIEW_PAGE_HOST_CLASSIFIER_SOURCE}\nexport class LocalProjectConnectionError extends Error {}\nexport function validateLocalProjectConnection(value) { return value; }\nexport function localProjectDiagnostic() { throw new Error('Unused local project stub'); }\nexport function installDebugTools() { return { openReviewPageHost() { return undefined; }, dispose() {} }; }\n`,
    );
    for (const dependency of RUNTIME_DEPENDENCIES) {
      const destination = nodePath.join(root, "node_modules", dependency);
      await mkdir(nodePath.dirname(destination), { recursive: true });
      await symlink(nodePath.join(PACKAGE_ROOT, "node_modules", dependency), destination);
    }

    expect(existsSync(nodePath.join(pluginDirectory, "node_modules/@dancingai/client"))).toBe(
      false,
    );
    expect(existsSync(nodePath.join(pluginDirectory, "node_modules/@dancingai/devtools-web"))).toBe(
      false,
    );
    const installedPlugin = (await import(
      pathToFileURL(nodePath.join(pluginDirectory, "dist/index.js")).href
    )) as {
      debugToolsPlugin(): {
        configResolved?: unknown;
        resolveId?: unknown;
        load?: unknown;
      };
    };
    const plugin = installedPlugin.debugToolsPlugin();
    const configure = plugin.configResolved as (config: { command: "serve"; root: string }) => void;
    configure({ command: "serve", root });
    const resolve = plugin.resolveId as (
      source: string,
      importer: string,
    ) => string | Promise<string>;

    await expect(
      Promise.resolve(resolve("@dancingai/inspection/client", "\0virtual:dancingai-client")),
    ).resolves.toBe(await realpath(nodePath.join(clientDirectory, "dist/index.js")));
    expect(existsSync(devtoolsDirectory)).toBe(false);

    const load = plugin.load as (id: string) => string;
    const generatedEntry = load("\0virtual:dancingai-client");
    expect(generatedEntry.match(/installDebugTools\(/g)).toHaveLength(1);
    expect(generatedEntry).not.toContain("isClientReviewPageHostActivation");
    expect(generatedEntry).not.toContain("openReviewPageHost");
    expect(generatedEntry).not.toContain("@dancingai/devtools-web");
  });
});

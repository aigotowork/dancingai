/** Native Vite config resolution, without optimizer execution, sockets or application evaluation. */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveConfig, type UserConfig } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { debugToolsPlugin, type DebugToolsPluginOptions } from "../src/index.js";

const roots: string[] = [];
afterEach(async () => {for (const root of roots.splice(0)) await rm(root, {recursive: true, force: true});});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "inspection-dependencies-"));
  roots.push(root);
  await mkdir(join(root, "src"));
  await writeFile(join(root, "index.html"), '<div id="root"></div>');
  await writeFile(join(root, "src/main.tsx"), 'throw new Error("Dependency preparation must not evaluate the application");');
  const authorizeDocument = vi.fn(() => false), issueTicket = vi.fn(async () => undefined);
  const options: DebugToolsPluginOptions = {
    serverUrl: "wss://service.example/team/tools/inspect/runtime",
    reviewPageHostEntry: "@dancingai/inspection-page/host",
    authentication: {
      applicationEntry: "/src/main.tsx",
      binding: {role: "runtime", profile: "durable-v1", projectId: "project", reviewSessionId: "review", origin: "https://app.example"},
      authorizeDocument, issueTicket,
      pageClient: {
        url: "wss://service.example/team/tools/inspect/client",
        binding: {role: "client", profile: "durable-v1", projectId: "project", origin: "https://app.example"},
        authorizeDocument, issueTicket,
      },
    },
  };
  const configure = (input: UserConfig = {}, selected = options, command: "serve" | "build" = "serve") =>
    resolveConfig({configFile: false, root, ...input, plugins: [debugToolsPlugin(selected)]}, command);
  return {root, options, configure, authorizeDocument, issueTicket};
}

describe("authenticated application dependency preparation", () => {
  it("scans the gated business module and shares official Page React peers before browser startup", async () => {
    const f = await fixture();
    const config = await f.configure();
    expect(config.optimizeDeps.entries).toEqual(expect.arrayContaining([join(f.root, "src/main.tsx"), "**/*.html"]));
    expect(config.optimizeDeps.include).toEqual(expect.arrayContaining([
      "@dancingai/inspection-page/host", "react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime",
    ]));
    expect(config.resolve.dedupe).toEqual(expect.arrayContaining(["react", "react-dom"]));
    expect(f.authorizeDocument).not.toHaveBeenCalled();
    expect(f.issueTicket).not.toHaveBeenCalled();
  });

  it.each([{entries: "src/other.ts"}, {entries: ["src/other.ts", "!src/ignored.ts"]}])("retains user scan patterns and dependency policy: %j", async ({entries}) => {
    const f = await fixture();
    const input: UserConfig = {optimizeDeps: {entries, include: ["other-package"], exclude: ["custom-package"], noDiscovery: true}, resolve: {dedupe: ["other-peer"], alias: {custom: "/custom/module.js"}}};
    const original = structuredClone(input);
    const config = await f.configure(input);
    expect(config.optimizeDeps.entries).toEqual(expect.arrayContaining([...(typeof entries === "string" ? [entries] : entries), join(f.root, "src/main.tsx")]));
    expect(config.optimizeDeps.include).toContain("other-package");
    expect(config.optimizeDeps.exclude).toContain("custom-package");
    expect(config.optimizeDeps.noDiscovery).toBe(true);
    expect(config.resolve.dedupe).toContain("other-peer");
    expect(config.resolve.alias).toContainEqual(expect.objectContaining({find: "custom", replacement: "/custom/module.js"}));
    expect(input).toEqual(original);
  });

  it("retains configured build entries when adding the otherwise hidden application", async () => {
    const f = await fixture();
    const config = await f.configure({build: {rollupOptions: {input: {main: join(f.root, "index.html")}}}});
    expect(config.optimizeDeps.entries).toEqual(expect.arrayContaining([join(f.root, "index.html"), join(f.root, "src/main.tsx")]));
  });

  it("leaves custom Page dependency choices with the embedding while still scanning its application", async () => {
    const f = await fixture();
    await writeFile(join(f.root, "host.ts"), "export default () => undefined;");
    const config = await f.configure({}, {...f.options, reviewPageHostEntry: "/host.ts"});
    expect(config.optimizeDeps.entries).toContain(join(f.root, "src/main.tsx"));
    expect(config.optimizeDeps.include).not.toContain("@dancingai/inspection-page/host");
    expect(config.optimizeDeps.include).not.toContain("react-dom/client");
    expect(config.resolve.dedupe).not.toContain("react");
  });

  it("does not prebundle a Page omitted for lack of independent Client admission", async () => {
    const f = await fixture();
    const {pageClient: _client, ...authentication} = f.options.authentication!;
    const config = await f.configure({}, {...f.options, authentication});
    expect(config.optimizeDeps.entries).toContain(join(f.root, "src/main.tsx"));
    expect(config.optimizeDeps.include).not.toContain("@dancingai/inspection-page/host");
    expect(config.resolve.dedupe).not.toContain("react");
  });

  it("preserves explicit optimizer disablement", async () => {
    const f = await fixture();
    const config = await f.configure({optimizeDeps: {noDiscovery: true, include: []}});
    expect(config.optimizeDeps.entries).toBeUndefined();
    expect(config.optimizeDeps.include).toEqual([]);
    expect(config.resolve.dedupe).not.toContain("react");
  });

  it.each(["disabled", "local", "vinext", "build"] as const)("does not add authenticated scan or React peers in %s mode", async mode => {
    const f = await fixture();
    let options = f.options;
    if (mode === "disabled") options = {...options, enabled: false};
    if (mode === "local") {const {authentication: _authentication, ...local} = options; options = local;}
    if (mode === "vinext") {
      const {applicationEntry: _entry, ...authentication} = options.authentication!;
      options = {...options, framework: "vinext", authentication};
    }
    const config = await f.configure({}, options, mode === "build" ? "build" : "serve");
    expect(config.optimizeDeps.entries).toBeUndefined();
    expect(config.optimizeDeps.include).not.toContain("@dancingai/inspection-page/host");
    expect(config.resolve.dedupe).not.toContain("react");
  });
});

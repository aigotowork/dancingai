/** @aiPurpose Keep framework bootstrap, SSR separation and explicit shared-source admission bounded. */
import { describe, expect, it } from "vitest";
import { debugToolsPlugin } from "../src/index.js";
import type { DebugToolsPluginOptions } from "../src/plugin-options.js";

async function configured(options: DebugToolsPluginOptions, command: "serve" | "build" = "serve") {
  const plugin = debugToolsPlugin(options);
  const configure = plugin.configResolved as unknown as (config: { root: string; command: string }) => Promise<void>;
  await configure({ root: "/workspace/apps/web", command });
  const hook = plugin.transform as unknown as { handler: (this: unknown, source: string, id: string) => Promise<{ code: string; map?: {sources: string[]} } | null> };
  return {
    load: (id: string) => (plugin.load as (id: string) => unknown)(id),
    transform: (source: string, id: string, name = "client") => hook.handler.call({ environment: { name, config: { consumer: name === "client" ? "client" : "server" } } }, source, id),
    html: (html: string) => (plugin.transformIndexHtml as (html: string) => unknown)(html),
  };
}

describe("framework and workspace integration", () => {
  it("bootstraps vinext after its outer RSC preamble without adding an HTML entry", async () => {
    const plugin = await configured({ framework: "vinext" });
    for (const id of ["\0virtual:vinext-app-browser-entry", "\0virtual:vinext-client-entry"]) {
      expect((await plugin.transform('import "react-dom/client";', id))?.code).toBe('import "virtual:dancingai-client";\nimport "react-dom/client";');
      expect(await plugin.transform('import "react-dom/client";', id, "rsc")).toBeNull();
    }
    expect(await plugin.transform("refreshPreamble();", "\0virtual:vite-rsc/entry-browser")).toBeNull();
    expect(plugin.html("<html></html>")).toBe("<html></html>");
  });

  it("gates the authenticated vinext renderer behind a dynamic browser entry", async () => {
    const authentication = {
      binding: {role: "runtime", profile: "durable-v1", projectId: "project", reviewSessionId: "review", origin: "http://127.0.0.1:15296"} as const,
      authorizeDocument: () => false,
      issueTicket: async () => undefined,
    };
    const plugin = await configured({framework: "vinext", serverUrl: "wss://central.example/runtime", authentication});
    const source = 'import "react-dom/client"; globalThis.frameworkRendered = true;';
    const wrapped = (await plugin.transform(source, "\0virtual:vinext-app-browser-entry"))!.code;
    expect(wrapped).toContain('import { startFrameworkPageHost } from "virtual:dancingai-client";');
    expect(wrapped).toContain('await startFrameworkPageHost(true)');
    expect(wrapped.indexOf('await import(')).toBeLessThan(wrapped.indexOf('await startFrameworkPageHost'));
    expect(wrapped).toContain('await import(');
    expect(wrapped).not.toContain('react-dom');
    expect(plugin.load("\0virtual:dancingai-gated-app")).toBe(source);
    expect(plugin.load("\0virtual:dancingai-client")).not.toContain('import(undefined)');
    expect(plugin.html("<script>frameworkPreamble()</script>")).toBe("<script>frameworkPreamble()</script>");
    expect(await plugin.transform(source, "\0virtual:vinext-app-browser-entry", "rsc")).toBeNull();
  });

  it("never bootstraps production, disabled or manual integrations", async () => {
    for (const [options, command] of [[{}, "build"], [{ enabled: false }, "serve"], [{ inject: { runtimeEntry: false } }, "serve"]] as const) {
      const plugin = await configured({ framework: "vinext", ...options }, command);
      expect(await plugin.transform('import "react-dom/client";', "\0virtual:vite-rsc/entry-browser")).toBeNull();
    }
  });

  it("keeps RSC server components free of browser registrations while SSR and browser agree", async () => {
    const plugin = await configured({ framework: "vinext", include: ["app/**/*.tsx"] });
    const source = '"use client"; export function Panel(){return <Counter/>;}';
    const id = "/workspace/apps/web/app/Panel.tsx";
    expect(await plugin.transform(source, id, "rsc")).toBeNull();
    const client = await plugin.transform(source, id);
    expect(client?.code).toContain("data-dancingai-use-site-id");
    expect((await plugin.transform(source, id, "ssr"))?.code).toBe(client?.code);
  });

  it("instruments explicitly admitted shared sources and sanitizes them beyond development filters", async () => {
    const options = { sourceRoot: "../..", include: ["packages/ui/**/*.tsx"] };
    const dev = await configured(options);
    const id = "/workspace/packages/ui/Panel.tsx";
    const source = 'export function Panel(){return <Counter debugName="Shared"/>;}';
    const transformed = await dev.transform(source, id);
    expect(transformed?.code).toContain('"file":"packages/ui/Panel.tsx"');
    expect(transformed?.map?.sources).toEqual([id]);
    expect(await dev.transform(source, "/outside/Panel.tsx")).toBeNull();
    expect(await dev.transform(source, "/workspace/node_modules/ui/Panel.tsx")).toBeNull();
    const prod = await configured({ ...options, include: ["nothing/**"], exclude: ["**/*"] }, "build");
    const sanitized = (await prod.transform(source, id))?.code;
    expect(sanitized).toBe('export function Panel(){return <Counter />;}');
  });

  it("rejects roots outside the application ancestry and invalid authenticated vinext authority", async () => {
    await expect(configured({ sourceRoot: "/other" })).rejects.toThrow("sourceRoot must contain");
    await expect(configured({ framework: "vinext", authentication: {} as never })).rejects.toThrow("authentication requires durable runtime binding");
  });
});

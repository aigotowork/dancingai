import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import { describe, expect, it } from "vitest";
import {
  RESOLVED_VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID,
  VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID,
} from "../src/adapter-context/generated-source.js";
import {
  RESOLVED_VIRTUAL_CLIENT_ENTRY_ID,
  VIRTUAL_CLIENT_ENTRY_ID,
  VIRTUAL_CLIENT_ENTRY_URL,
} from "../src/client-entry/generated-source.js";
import {
  createDefinitionRegistry,
  RESOLVED_VIRTUAL_DEFINITIONS_ID,
  VIRTUAL_DEFINITIONS_ID,
} from "../src/definitions/virtual-source.js";
import {
  RESOLVED_VIRTUAL_HOOK_SOURCE_MAPS_ID,
  VIRTUAL_HOOK_SOURCE_MAPS_ID,
} from "../src/hooks/virtual-source.js";
import {
  createUseSiteId,
  DANCINGAI_USE_SITE_MARKER,
  normalizeSourceFile,
} from "../src/identity/use-site-id.js";
import { debugToolsPlugin } from "../src/index.js";
import {
  RESOLVED_VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID,
  VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID,
} from "../src/runtime-review/generated-source.js";
import {
  RESOLVED_VIRTUAL_STYLE_HINTS_ID,
  VIRTUAL_STYLE_HINTS_ID,
} from "../src/styles/virtual-source.js";

const ROOT = fileURLToPath(new URL("../", import.meta.url)).replace(/\/$/, "");
const ADAPTER_CONTEXT_ENTRY = "test/consumer-typecheck.ts";
const ADAPTER_CONTEXT_ENTRY_ID = `${ROOT}/${ADAPTER_CONTEXT_ENTRY}`;
const SCREENSHOT_PROVIDER_ENTRY = "test/consumer-typecheck.ts";
const SCREENSHOT_PROVIDER_ENTRY_ID = `${ROOT}/${SCREENSHOT_PROVIDER_ENTRY}`;

interface TestConfig {
  command: "serve" | "build";
  root?: string;
}

async function configure(
  plugin: ReturnType<typeof debugToolsPlugin>,
  command: TestConfig["command"],
  root = ROOT,
): Promise<void> {
  const hook = plugin.configResolved as unknown as (config: TestConfig) => Promise<void>;
  await hook({ command, root });
}

function applies(
  plugin: ReturnType<typeof debugToolsPlugin>,
  command: TestConfig["command"],
): boolean {
  const hook = plugin.apply as unknown as (
    config: Record<string, never>,
    env: TestConfig,
  ) => boolean;
  return hook({}, { command });
}

function resolve(plugin: ReturnType<typeof debugToolsPlugin>, source: string): unknown {
  const hook = plugin.resolveId as unknown as (id: string) => unknown;
  return hook(source);
}

function load(plugin: ReturnType<typeof debugToolsPlugin>, id: string): unknown {
  const hook = plugin.load as unknown as (id: string) => unknown;
  return hook(id);
}

function transform(
  plugin: ReturnType<typeof debugToolsPlugin>,
  source: string,
  id = `${ROOT}/src/Panel.tsx`,
): unknown {
  const rawHook = plugin.transform as unknown as
    | ((source: string, id: string) => unknown)
    | { handler: (source: string, id: string) => unknown };
  const hook = typeof rawHook === "function" ? rawHook : rawHook.handler;
  return hook(source, id);
}

function transformIndexHtml(plugin: ReturnType<typeof debugToolsPlugin>, html: string): unknown {
  const hook = plugin.transformIndexHtml as unknown as (html: string) => unknown;
  return hook(html);
}

describe("debugToolsPlugin lifecycle", async () => {
  it("injects one client entry and exposes the definition source in dev serve mode", async () => {
    const plugin = debugToolsPlugin({
      reviewPageHostEntry: "@dancingai/inspection-page",
      serverUrl: "ws://localhost:5177/runtime",
    });
    expect(applies(plugin, "serve")).toBe(true);
    await configure(plugin, "serve");

    expect(resolve(plugin, VIRTUAL_CLIENT_ENTRY_ID)).toBe(RESOLVED_VIRTUAL_CLIENT_ENTRY_ID);
    expect(resolve(plugin, VIRTUAL_DEFINITIONS_ID)).toBe(RESOLVED_VIRTUAL_DEFINITIONS_ID);
    expect(resolve(plugin, VIRTUAL_STYLE_HINTS_ID)).toBe(RESOLVED_VIRTUAL_STYLE_HINTS_ID);

    const source = (await load(plugin, RESOLVED_VIRTUAL_CLIENT_ENTRY_ID));
    expect(source).toContain('from "@dancingai/inspection/client"');
    expect(source).toContain('import("@dancingai/inspection-page")');
    expect(String(source).indexOf("installDebugTools(")).toBeLessThan(
      String(source).indexOf('import("@dancingai/inspection-page")'),
    );
    expect(source).toContain("ws://localhost:5177/runtime");
    expect(source).toContain("definitionSource");
    expect(source).toContain(`from "${VIRTUAL_HOOK_SOURCE_MAPS_ID}"`);
    expect(source).toContain("hookSourceMapLookup: getHookSourceMap");
    expect(source).toContain(`import { styleHintSource } from "${VIRTUAL_STYLE_HINTS_ID}"`);
    expect(source).toContain(
      "definitionSource, hookSourceMapLookup: getHookSourceMap, styleHintSource",
    );
    expect(String(source).match(/@dancingai\/inspection\/client/g)).toHaveLength(1);
    expect(String(source).match(/@dancingai\/inspection-page/g)).toHaveLength(2);
    expect(String(source).match(/installDebugTools\(/g)).toHaveLength(1);
    expect(source).toContain("openReviewPageHost");
    expect(source).toContain("mountReviewPageHost");
    expect(source).toContain("closeHost: () => __dancingaiReviewPageHostLease?.close()");
    expect(String(source).match(/virtual:dancingai-hook-source-maps/g)).toHaveLength(1);
    expect((await load(plugin, RESOLVED_VIRTUAL_DEFINITIONS_ID))).toContain("registerDefinitionModule");
    expect((await load(plugin, RESOLVED_VIRTUAL_DEFINITIONS_ID))).toContain("definitionManifest");
    expect((await load(plugin, RESOLVED_VIRTUAL_STYLE_HINTS_ID))).toContain("registerStyleHintModule");
    expect(resolve(plugin, VIRTUAL_HOOK_SOURCE_MAPS_ID)).toBe(RESOLVED_VIRTUAL_HOOK_SOURCE_MAPS_ID);
    expect((await load(plugin, RESOLVED_VIRTUAL_HOOK_SOURCE_MAPS_ID))).toContain("registerHookSourceMap");

    const result = transformIndexHtml(
      plugin,
      "<!doctype html><html><head></head><body></body></html>",
    ) as {
      html: string;
      tags: Array<{ attrs?: Record<string, string> }>;
    };
    expect(result.tags).toHaveLength(1);
    expect(result.tags[0]?.attrs?.src).toBe(VIRTUAL_CLIENT_ENTRY_URL);
    expect(result.tags[0]?.attrs?.["data-dancingai-client-entry"]).toBe("true");

    const alreadyInjected = transformIndexHtml(
      plugin,
      '<html><head><script data-dancingai-client-entry="true"></script></head></html>',
    );
    expect(alreadyInjected).toBe(
      '<html><head><script data-dancingai-client-entry="true"></script></head></html>',
    );
  });

  it("transforms eligible JSX with deterministic identity and static metadata", async () => {
    const plugin = debugToolsPlugin();
    await configure(plugin, "serve");
    const result = (await transform(
      plugin,
      `import React from "react";\nexport const view = <Form.Panel debugName=" Refund form " debugMeta={{ role: "form", tags: ["critical", "critical"] }} />;`,
    )) as { code: string; map: { toString(): string } };
    expect(result.code).not.toContain("__dancingaiUseSiteId");
    expect(result.code).toContain(DANCINGAI_USE_SITE_MARKER);
    expect(result.code).toContain("virtual:dancingai-definitions");
    expect(result.code).not.toContain("debugName");
    expect(result.code).not.toContain("debugMeta");
    expect(result.map.toString()).not.toContain("sourcesContent");

    const againPlugin = debugToolsPlugin();
    await configure(againPlugin, "serve");
    const again = (await transform(
      againPlugin,
      `import React from "react";\nexport const view = <Form.Panel debugName=" Other " />;`,
    )) as { code: string };
    expect(result.code.match(/dus_[0-9a-f]{32}/)?.[0]).toMatch(/^dus_[0-9a-f]{32}$/);
    expect(again.code).toContain("dus_");

    const quoted = (await transform(
      againPlugin,
      'export const view = <Panel title=">" debugName="quoted" />;',
    )) as { code: string };
    expect(quoted.code).toMatch(/title=">"\s+data-dancingai-use-site-id=/);
  });

  it("marks conditional, fragment, memo, and forwardRef use sites independently", async () => {
    const plugin = debugToolsPlugin();
    await configure(plugin, "serve");
    const result = (await transform(
      plugin,
      [
        'import React from "react";',
        "const Memo = React.memo(() => <Panel />);",
        "const Forward = React.forwardRef(() => <Panel />);",
        "export const view = <> {true ? <Memo /> : <Forward />} </>;",
      ].join("\n"),
    )) as { code: string };
    expect(result.code.match(/data-dancingai-use-site-id=/g)).toHaveLength(4);
    expect(result.code).not.toContain("__dancingaiUseSiteId");
  });

  it("emits component-value Hook registrations after declarations", async () => {
    const plugin = debugToolsPlugin();
    await configure(plugin, "serve");
    const result = (await transform(
      plugin,
      'import { useState as state } from "react"; export function Panel() { const [value, setValue] = state(0); return <div>{value}</div>; }',
    )) as { code: string };
    expect(result.code).toContain(`from "${VIRTUAL_HOOK_SOURCE_MAPS_ID}"`);
    expect(result.code).toContain("registerHookSourceMap");
    expect(result.code).toContain('"name":"value"');
    expect(result.code).toContain('"setterName":"setValue"');
    expect(result.code.indexOf("__dancingaiRegisterHookSourceMap(Panel")).toBeGreaterThan(
      result.code.indexOf("export function Panel"),
    );
  });

  it("publishes canonical definitions and markers for React createElement component calls", async () => {
    const plugin = debugToolsPlugin();
    await configure(plugin, "serve");
    const result = (await transform(
      plugin,
      'import { createElement } from "react"; export function ReceiptTarget() { return createElement("div", null); } export const view = createElement(ReceiptTarget, null);',
      `${ROOT}/src/Receipt.tsx`,
    )) as { code: string };
    expect(() => parse(result.code, { sourceType: "module", plugins: ["jsx"] })).not.toThrow();
    expect(result.code).toContain("__dancingaiRegisterDefinitionModule");
    expect(result.code).toContain('"displayName":"ReceiptTarget"');
    expect(result.code).not.toContain("__dancingaiUseSiteId");
    expect(result.code).toContain(DANCINGAI_USE_SITE_MARKER);
  });

  it("rejects dynamic metadata and removes annotations in build mode", async () => {
    const servePlugin = debugToolsPlugin();
    await configure(servePlugin, "serve");
    await expect(transform(servePlugin, "const label = name; export const x = <Panel debugName={label} />;"),
    ).rejects.toThrow(/debugName must be a non-empty string literal/);

    const buildPlugin = debugToolsPlugin();
    await configure(buildPlugin, "build");
    const result = (await transform(
      buildPlugin,
      'export const x = <Panel debugName="Build only" debugMeta={{ domain: "billing" }} />;',
    )) as { code: string };
    expect(result.code).not.toContain("debugName");
    expect(result.code).not.toContain("debugMeta");
    expect(result.code).not.toContain("__dancingaiUseSiteId");
    expect(result.code).not.toContain(DANCINGAI_USE_SITE_MARKER);
    expect(result.code).not.toContain("virtual:dancingai");
  });

  it("rejects authored identity markers", async () => {
    const servePlugin = debugToolsPlugin();
    await configure(servePlugin, "serve");
    await expect(transform(
        servePlugin,
        `export const view = <Panel ${DANCINGAI_USE_SITE_MARKER}="dus_${"a".repeat(32)}" />;`,
      ),
    ).rejects.toThrow(/Reserved prop data-dancingai-use-site-id is authored/);
  });

  it("excludes React Fragment bindings and respects component filters", async () => {
    const plugin = debugToolsPlugin({ components: { exclude: ["Excluded"] } });
    await configure(plugin, "serve");
    await expect(transform(
        plugin,
        'import { Fragment as F } from "react"; export const x = <F debugName="bad" />;',
      ),
    ).rejects.toThrow(/eligible component/);
    await expect(transform(
        plugin,
        'import * as R from "react"; export const x = <R.Fragment debugMeta={{ role: "bad" }} />;',
      ),
    ).rejects.toThrow(/eligible component/);
    await expect(transform(plugin, 'export const x = <Excluded debugName="bad" />;')).rejects.toThrow(
      /eligible component/,
    );

    const filtered = debugToolsPlugin({ components: { include: ["Form.*"] } });
    await configure(filtered, "serve");
    const filteredResult = (await transform(filtered, "export const x = <Form.Panel />;")) as {
      code: string;
    };
    expect(filteredResult.code).toContain(DANCINGAI_USE_SITE_MARKER);
    const excludedResult = (await transform(filtered, "export const x = <Other />;")) as { code: string };
    expect(excludedResult.code).not.toContain(DANCINGAI_USE_SITE_MARKER);
  });

  it("accepts transparent static annotation wrappers and appends identity after spreads", async () => {
    const plugin = debugToolsPlugin();
    await configure(plugin, "serve");
    const result = (await transform(
      plugin,
      'export const x = <Panel {...props} debugName={("Form") as const} debugMeta={({ role: ("field"), tags: ["a", "a"] } satisfies object)} />;',
    )) as { code: string };
    expect(result.code).toMatch(/\.\.\.props\}\s+data-dancingai-use-site-id=/);
    expect(result.code).not.toContain("debugName");
    expect(result.code).not.toContain("debugMeta");
  });

  it("keeps the client lifecycle inert in disabled serve mode and sanitizes builds", async () => {
    const disabled = debugToolsPlugin({ enabled: false });
    expect(applies(disabled, "serve")).toBe(false);
    await configure(disabled, "serve");
    expect(resolve(disabled, VIRTUAL_CLIENT_ENTRY_ID)).toBeUndefined();
    expect(resolve(disabled, VIRTUAL_STYLE_HINTS_ID)).toBeUndefined();
    expect((await load(disabled, RESOLVED_VIRTUAL_CLIENT_ENTRY_ID))).toBeNull();
    expect(transformIndexHtml(disabled, "<html></html>")).toBe("<html></html>");

    const build = debugToolsPlugin({ enabled: false });
    expect(applies(build, "build")).toBe(true);
    await configure(build, "build");
    expect(
      ((await transform(build, 'export const x = <Panel debugName="clean" />;')) as { code: string }).code,
    ).not.toContain("debugName");
  });

  it("does not resolve a runtime entry when explicitly disabled", async () => {
    const plugin = debugToolsPlugin({ inject: { runtimeEntry: false } });
    await configure(plugin, "serve");
    expect(resolve(plugin, VIRTUAL_CLIENT_ENTRY_ID)).toBeUndefined();
    expect((await load(plugin, RESOLVED_VIRTUAL_CLIENT_ENTRY_ID))).toBeNull();
    expect(resolve(plugin, VIRTUAL_DEFINITIONS_ID)).toBe(RESOLVED_VIRTUAL_DEFINITIONS_ID);
  });

  it("can disable Hook source maps without changing the definition source", async () => {
    const plugin = debugToolsPlugin({ inject: { hookSourceMap: false } });
    await configure(plugin, "serve");
    expect(resolve(plugin, VIRTUAL_HOOK_SOURCE_MAPS_ID)).toBeUndefined();
    expect((await load(plugin, RESOLVED_VIRTUAL_HOOK_SOURCE_MAPS_ID))).toBeNull();
    const clientEntry = String((await load(plugin, RESOLVED_VIRTUAL_CLIENT_ENTRY_ID)));
    expect(clientEntry).toContain("definitionSource");
    expect(clientEntry).not.toContain(VIRTUAL_HOOK_SOURCE_MAPS_ID);
    expect(clientEntry).not.toContain("getHookSourceMap");
    expect(clientEntry).not.toContain("hookSourceMapLookup");
    expect(clientEntry).toContain(VIRTUAL_STYLE_HINTS_ID);
    expect(clientEntry).toContain("styleHintSource");
    expect(clientEntry.match(/installDebugTools\(/g)).toHaveLength(1);
    const result = (await transform(
      plugin,
      'import { useState } from "react"; export function Panel() { const [value] = useState(0); return <div>{value}</div>; }',
    )) as { code: string };
    expect(result.code).not.toContain(VIRTUAL_HOOK_SOURCE_MAPS_ID);
  });

  it("can disable style hints without changing JSX identity", async () => {
    const plugin = debugToolsPlugin({ inject: { styleHints: false } });
    await configure(plugin, "serve");
    expect(resolve(plugin, VIRTUAL_STYLE_HINTS_ID)).toBeUndefined();
    expect((await load(plugin, RESOLVED_VIRTUAL_STYLE_HINTS_ID))).toBeNull();
    const clientEntry = String((await load(plugin, RESOLVED_VIRTUAL_CLIENT_ENTRY_ID)));
    expect(clientEntry).toContain("definitionSource");
    expect(clientEntry).not.toContain(VIRTUAL_STYLE_HINTS_ID);
    expect(clientEntry).not.toContain("styleHintSource");
    expect(clientEntry.match(/installDebugTools\(/g)).toHaveLength(1);
    const result = (await transform(plugin, 'export const view = <Panel className="p-4" />;')) as {
      code: string;
    };
    expect(result.code).not.toContain("__dancingaiUseSiteId");
    expect(result.code).not.toContain(VIRTUAL_STYLE_HINTS_ID);
    expect(result.code).not.toContain("registerStyleHintModule");
  });

  it("owns one dynamic adapter context authority in the generated entry", async () => {
    const plugin = debugToolsPlugin({ adapterContextEntry: ADAPTER_CONTEXT_ENTRY });
    await configure(plugin, "serve");

    const clientEntry = String((await load(plugin, RESOLVED_VIRTUAL_CLIENT_ENTRY_ID)));
    expect(clientEntry).toContain("createClientAdapterContextAuthority");
    expect(clientEntry).toContain(`from "/${ADAPTER_CONTEXT_ENTRY}"`);
    expect(clientEntry).toContain("adapterContextSource: __dancingaiAdapterContextAuthority");
    expect(clientEntry).toContain("__dancingaiAdapterContextAuthority.register(nextContext)");
    expect(clientEntry).toContain("__dancingaiAdapterContextRegistration.update(nextContext)");
    expect(clientEntry).toContain(`import.meta.hot.accept("/${ADAPTER_CONTEXT_ENTRY}"`);
    expect(clientEntry.match(/installDebugTools\(/g)).toHaveLength(1);
    expect(clientEntry.match(/createClientAdapterContextAuthority\(/g)).toHaveLength(1);

    expect(resolve(plugin, VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID)).toBe(
      RESOLVED_VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID,
    );
    expect((await load(plugin, RESOLVED_VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID))).toContain(
      "notifyAdapterContextEntryPruned",
    );
    const transformed = (await transform(
      plugin,
      "export default function getContext() { return { publicApis: [] }; }",
      ADAPTER_CONTEXT_ENTRY_ID,
    )) as { code: string };
    expect(transformed.code).toContain(VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID);
    expect(transformed.code).toContain("notifyAdapterContextEntryPruned");
    expect(transformed.code.match(/import\.meta\.hot\?\.prune/g)).toHaveLength(1);
  });

  it("shares one prune callback with definition and style lifecycles", async () => {
    const exampleRoot = fileURLToPath(new URL("./fixtures/react-basic", import.meta.url));
    const entry = "src/App.tsx";
    const plugin = debugToolsPlugin({ adapterContextEntry: entry });
    await configure(plugin, "serve", exampleRoot);
    const transformed = (await transform(
      plugin,
      'export const Panel = () => null; export default function getContext() { return {}; } export const view = <Panel className="p-4" />;',
      `${exampleRoot}/${entry}`,
    )) as { code: string };

    expect(transformed.code.match(/import\.meta\.hot\?\.prune/g)).toHaveLength(1);
    expect(transformed.code).toContain("__dancingaiRemoveDefinitionModule");
    expect(transformed.code).toContain("__dancingaiRemoveStyleHintModule");
    expect(transformed.code).toContain("__dancingaiNotifyAdapterContextEntryPruned");
  });

  it("hands the Runtime Review provider through the existing Client entry", async () => {
    const plugin = debugToolsPlugin({
      reviewPageHostEntry: "@dancingai/inspection-page",
      screenshotProviderEntry: SCREENSHOT_PROVIDER_ENTRY,
    });
    await configure(plugin, "serve");

    expect(resolve(plugin, VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID)).toBe(
      RESOLVED_VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID,
    );
    expect((await load(plugin, RESOLVED_VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID))).toContain(
      "notifyScreenshotProviderEntryPruned",
    );
    const clientEntry = String((await load(plugin, RESOLVED_VIRTUAL_CLIENT_ENTRY_ID)));
    expect(clientEntry.match(/installDebugTools\(/g)).toHaveLength(1);
    expect(clientEntry).toContain("createClientScreenshotProviderAuthority");
    expect(clientEntry).toContain(
      "screenshotProviderSource: __dancingaiScreenshotProviderAuthority",
    );
    expect(clientEntry).toContain("import * as dancingAiScreenshotProviderModule");
    expect(clientEntry).toContain("providerModule.screenshotHost");
    expect(clientEntry).not.toContain("screenshotHost.manifest");
    expect(clientEntry).not.toContain("screenshotHost.authority");
    expect(clientEntry).toContain(`from "/${SCREENSHOT_PROVIDER_ENTRY}"`);
    expect(clientEntry).toContain("openReviewPageHost");
    expect(clientEntry).not.toContain("dai-p");

    const transformed = (await transform(
      plugin,
      "export default function captureScreenshot() { return undefined; }",
      SCREENSHOT_PROVIDER_ENTRY_ID,
    )) as { code: string };
    expect(transformed.code).toContain(VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID);
    expect(transformed.code).toContain("notifyScreenshotProviderEntryPruned");
    expect(transformed.code.match(/import\.meta\.hot\?\.prune/g)).toHaveLength(1);
  });

  it("keeps Adapter and Runtime Review prune notifications in one module callback", async () => {
    const exampleRoot = fileURLToPath(new URL("./fixtures/react-basic", import.meta.url));
    const entry = "src/App.tsx";
    const plugin = debugToolsPlugin({
      adapterContextEntry: entry,
      screenshotProviderEntry: entry,
    });
    await configure(plugin, "serve", exampleRoot);
    const transformed = (await transform(
      plugin,
      "export default function provider() { return {}; }",
      `${exampleRoot}/${entry}`,
    )) as { code: string };

    expect(transformed.code.match(/import\.meta\.hot\?\.prune/g)).toHaveLength(1);
    expect(transformed.code).toContain("__dancingaiNotifyAdapterContextEntryPruned");
    expect(transformed.code).toContain("__dancingaiNotifyScreenshotProviderEntryPruned");
  });

  it("keeps adapter context delivery inert outside an enabled generated serve entry", async () => {
    const runtimeDisabled = debugToolsPlugin({
      adapterContextEntry: "src/not-created.ts",
      inject: { runtimeEntry: false },
    });
    await configure(runtimeDisabled, "serve");
    expect(resolve(runtimeDisabled, VIRTUAL_CLIENT_ENTRY_ID)).toBeUndefined();
    expect(resolve(runtimeDisabled, VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID)).toBeUndefined();
    expect((await transform(runtimeDisabled, "export default () => ({})", ADAPTER_CONTEXT_ENTRY_ID))).toBe(
      null,
    );

    const disabled = debugToolsPlugin({
      enabled: false,
      adapterContextEntry: "src/not-created.ts",
    });
    await configure(disabled, "serve");
    expect(resolve(disabled, VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID)).toBeUndefined();

    const build = debugToolsPlugin({ adapterContextEntry: "src/not-created.ts" });
    await configure(build, "build");
    expect(resolve(build, VIRTUAL_ADAPTER_CONTEXT_ENTRY_LIFECYCLE_ID)).toBeUndefined();
    expect((await load(build, RESOLVED_VIRTUAL_CLIENT_ENTRY_ID))).toBeNull();
  });

  it("keeps the Runtime Review provider skeleton inert outside an enabled generated serve entry", async () => {
    const runtimeDisabled = debugToolsPlugin({
      screenshotProviderEntry: "src/not-created.ts",
      inject: { runtimeEntry: false },
    });
    await configure(runtimeDisabled, "serve");
    expect(resolve(runtimeDisabled, VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID)).toBeUndefined();
    expect(
      (await transform(runtimeDisabled, "export default () => undefined", SCREENSHOT_PROVIDER_ENTRY_ID)),
    ).toBe(null);

    const disabled = debugToolsPlugin({
      enabled: false,
      screenshotProviderEntry: "src/not-created.ts",
    });
    await configure(disabled, "serve");
    expect(resolve(disabled, VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID)).toBeUndefined();

    const build = debugToolsPlugin({ screenshotProviderEntry: "src/not-created.ts" });
    await configure(build, "build");
    expect(resolve(build, VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID)).toBeUndefined();
    expect((await load(build, RESOLVED_VIRTUAL_RUNTIME_REVIEW_ENTRY_LIFECYCLE_ID))).toBeNull();
  });

  it("rejects adapter context entries that escape the Vite root", async () => {
    const plugin = debugToolsPlugin({ adapterContextEntry: "../outside.ts" });
    await expect(configure(plugin, "serve")).rejects.toThrow(/stay within the Vite root/);
  });

  it("rejects Screenshot provider entries that escape the Vite root", async () => {
    const plugin = debugToolsPlugin({ screenshotProviderEntry: "../outside.ts" });
    await expect(configure(plugin, "serve")).rejects.toThrow(/stay within the Vite root/);
  });
});

describe("identity and definition registry", () => {
  it("normalizes roots, separators, and query variants before hashing", () => {
    expect(normalizeSourceFile("/workspace/app", "/workspace/app/src\\Panel.tsx?import")).toBe(
      "src/Panel.tsx",
    );
    expect(
      normalizeSourceFile("C:\\workspace\\app", "C:\\workspace\\app\\src\\Panel.tsx?import"),
    ).toBe("src/Panel.tsx");
    expect(normalizeSourceFile("/workspace/app", "/outside/Panel.tsx")).toBeUndefined();
    expect(createUseSiteId("src/Panel.tsx", 12, 4, "Form.Panel")).toBe(
      "dus_0890904ff97c1acb63713c021cf0d87c",
    );
  });

  it("replaces modules atomically, coalesces unchanged definitions, and prunes", () => {
    const registry = createDefinitionRegistry();
    const updates: number[] = [];
    registry.subscribe((snapshot) => updates.push(snapshot.generation));
    const definition = {
      useSiteId: "dus_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      displayName: "Panel",
      source: { file: "src/Panel.tsx", line: 1, column: 0 },
    } as const;
    registry.register({
      moduleId: "src/Panel.tsx",
      moduleRevision: "one",
      definitions: [definition],
    });
    registry.register({
      moduleId: "src/Panel.tsx",
      moduleRevision: "one",
      definitions: [definition],
    });
    expect(registry.getSnapshot().definitions).toHaveLength(1);
    expect(registry.getManifest()).toEqual({
      version: "dancingai-identity/v1",
      generation: 1,
      components: [definition],
    });
    expect(updates).toEqual([1]);
    expect(() =>
      registry.register({
        moduleId: "src/Other.tsx",
        moduleRevision: "conflict",
        definitions: [definition],
      }),
    ).toThrow(/Conflicting definition ID/);
    registry.remove("src/Panel.tsx");
    expect(registry.getSnapshot().definitions).toHaveLength(0);
    expect(registry.getManifest()).toEqual({
      version: "dancingai-identity/v1",
      generation: 2,
      components: [],
    });
    expect(updates).toEqual([1, 2]);
  });
});

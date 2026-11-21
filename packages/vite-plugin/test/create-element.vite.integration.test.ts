/** @aiPurpose Verify createElement instrumentation against the owned React fixture and built public plugin. */
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import nodePath from "node:path";
import { fileURLToPath } from "node:url";
import type { DebugDefinitionSnapshot } from "@dancingai/inspection-contracts/values";
import { debugToolsPlugin as installedPlugin } from "@dancingai/vite-plugin";
import { build, createServer, createServerModuleRunner } from "vite";
import { describe, expect, it, vi } from "vitest";
import { VIRTUAL_DEFINITIONS_ID } from "../src/definitions/virtual-source.js";
import { createUseSiteId, DANCINGAI_USE_SITE_MARKER } from "../src/identity/use-site-id.js";
import { debugToolsPlugin } from "../src/index.js";
import { queueModuleUpdate } from "./helpers/module-runner-hmr.js";

const PACKAGE_ROOT = fileURLToPath(new URL("..", import.meta.url));
const exampleRequire = createRequire(
  nodePath.resolve(PACKAGE_ROOT, "test/fixtures/react-basic/package.json"),
);
const MODULE_URL = "/src/App.tsx";
const SOURCE = `import React, { createElement as h, memo, forwardRef } from "react";
import * as R from "react";
export function Panel() { return null; }
export const wrappers = { memo: memo(Panel), forward: forwardRef(() => null) };
const Widgets = { Panel };
export const reference = { current: null };
export const onClick = () => "clicked";
export const events = [];
export const original = Object.freeze({ title: "spread", onClick });
export const views = {
  missing: h(Panel),
  trailingArgument: h(Panel, /* trailing argument */),
  nil: h(Panel, null),
  empty: h(Panel, {}),
  commented: h(Panel, { /* empty props */ }),
  object: React.createElement(Panel, { key: "stable", ref: reference, onClick, title: (events.push("props"), "title") }, (events.push("child"), "child")),
  trailingObject: h(Panel, { title: "trailing", /* keep comma */ }),
  spread: h(Panel, { ...original, /* keep spread */ }),
  namespace: R.createElement(Widgets.Panel, null),
  nested: h(Panel, { child: h(Panel, {}) }),
  jsx: <Panel child={h(Panel, null)} />,
  memo: h(wrappers.memo, null),
  forward: h(wrappers.forward, {}),
};
export const intrinsic = h("div", null, "host");
import.meta.hot?.accept();
`;

interface ElementValue {
  readonly type: unknown;
  readonly key: string | null;
  readonly props: Record<string, unknown>;
}

interface FixtureModule {
  readonly Panel: unknown;
  readonly wrappers: { readonly memo: unknown; readonly forward: unknown };
  readonly reference: unknown;
  readonly onClick: unknown;
  readonly events: readonly string[];
  readonly original: Readonly<Record<string, unknown>>;
  readonly views: Readonly<Record<string, ElementValue>>;
  readonly intrinsic: ElementValue;
}

async function createFixture(): Promise<string> {
  const root = await mkdtemp(nodePath.join(PACKAGE_ROOT, "tmp-create-element-"));
  await mkdir(nodePath.join(root, "src"));
  await mkdir(nodePath.join(root, "node_modules"));
  await symlink(
    nodePath.dirname(exampleRequire.resolve("react")),
    nodePath.join(root, "node_modules/react"),
    "dir",
  );
  await writeFile(nodePath.join(root, MODULE_URL), SOURCE);
  return root;
}

describe("createElement executable Vite publication", () => {
  it("renders forwarded JSX and createElement props on SVG without React attribute warnings", async () => {
    const root = await createFixture();
    await symlink(
      nodePath.dirname(exampleRequire.resolve("react-dom")),
      nodePath.join(root, "node_modules/react-dom"),
      "dir",
    );
    await writeFile(nodePath.join(root, MODULE_URL), `
      import React, { createElement } from "react";
      import { renderToString } from "react-dom/server";
      function Icon(props) { return <svg {...props}><path d="M0 0" /></svg>; }
      export const html = renderToString(<>{<Icon aria-label="jsx" />}{createElement(Icon, { "aria-label": "call" })}</>);
    `);
    const server = await createServer({
      appType: "custom", configFile: false, root,
      plugins: [installedPlugin({ inject: { runtimeEntry: false } })],
      ssr: { external: ["react", "react-dom/server"] },
      optimizeDeps: { noDiscovery: true },
      server: { middlewareMode: true, watch: null },
    });
    const runner = createServerModuleRunner(server.environments.ssr);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { html } = await runner.import<{ html: string }>(MODULE_URL);
      expect(html.match(/data-dancingai-use-site-id="dus_[a-f0-9]{32}"/g)).toHaveLength(2);
      expect(html).not.toContain("__dancingaiUseSiteId");
      expect(error).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
      await runner.close();
      await server.close();
      await rm(root, { recursive: true, force: true });
    }
  });

  it.each([
    { name: "source", factory: debugToolsPlugin },
    { name: "rebuilt package", factory: installedPlugin },
  ])(
    "executes $name output and preserves definitions through HMR and prune",
    async ({ factory }) => {
      const root = await createFixture();
      const server = await createServer({
        appType: "custom",
        configFile: false,
        root,
        plugins: [factory()],
        ssr: { external: ["react"] },
        optimizeDeps: { noDiscovery: true },
        server: { middlewareMode: true, watch: null },
      });
      const runner = createServerModuleRunner(server.environments.ssr);
      try {
        const { definitionSource } = await runner.import<{
          definitionSource: { getSnapshot(): DebugDefinitionSnapshot };
        }>(VIRTUAL_DEFINITIONS_ID);
        expect(definitionSource.getSnapshot().definitions).toEqual([]);
        const module = await runner.import<FixtureModule>(MODULE_URL);
        const snapshot = definitionSource.getSnapshot();
        expect(snapshot.definitions).toHaveLength(15);
        const ids = new Set(snapshot.definitions.map((definition) => definition.useSiteId));
        expect(ids.size).toBe(15);
        for (const definition of snapshot.definitions) {
          expect(definition.useSiteId).toBe(
            createUseSiteId(
              "src/App.tsx",
              definition.source.line,
              definition.source.column ?? 0,
              definition.displayName,
            ),
          );
        }
        const { views } = module;
        const nested = views.nested?.props.child as ElementValue;
        const jsxChild = views.jsx?.props.child as ElementValue;
        for (const view of [...Object.values(views), nested, jsxChild]) {
          const id = view.props[DANCINGAI_USE_SITE_MARKER];
          expect(ids.has(id as string)).toBe(true);
          expect(view.props).not.toHaveProperty("__dancingaiUseSiteId");
          const expectedType =
            view === views.memo
              ? module.wrappers.memo
              : view === views.forward
                ? module.wrappers.forward
                : module.Panel;
          expect(view.type).toBe(expectedType);
        }
        expect(views.object?.key).toBe("stable");
        expect(views.object?.props).toMatchObject({
          ref: module.reference,
          onClick: module.onClick,
          title: "title",
          children: "child",
        });
        expect(module.events).toEqual(["props", "child"]);
        expect(views.trailingObject?.props.title).toBe("trailing");
        expect(views.spread?.props).toMatchObject(module.original);
        expect(Object.keys(module.original)).toEqual(["title", "onClick"]);
        expect(module.intrinsic.props).toEqual({ children: "host" });

        const modulePath = nodePath.join(root, MODULE_URL);
        await writeFile(modulePath, `${SOURCE}\nexport const extra = h(Panel);\n`);
        await queueModuleUpdate({
          server,
          runner,
          modulePath,
          moduleUrl: MODULE_URL,
          acceptingOwner: MODULE_URL,
        });
        const replacement = definitionSource.getSnapshot();
        expect(replacement.generation).toBeGreaterThan(snapshot.generation);
        expect(replacement.definitions).toHaveLength(16);
        expect(replacement.definitions.slice(0, 15)).toEqual(snapshot.definitions);
        expect(runner.hmrClient?.pruneMap.has(MODULE_URL)).toBe(true);
        await runner.hmrClient?.prunePaths([MODULE_URL]);
        expect(definitionSource.getSnapshot().definitions).toEqual([]);
        expect(definitionSource.getSnapshot().generation).toBeGreaterThan(replacement.generation);
      } finally {
        await runner.close();
        await server.close();
        await rm(root, { recursive: true, force: true });
      }
    },
  );

  it("keeps emitted production chunks free of identity and runtime instrumentation", async () => {
    const root = await createFixture();
    try {
      const result = await build({
        configFile: false,
        root,
        plugins: [installedPlugin()],
        build: {
          write: false,
          minify: false,
          rollupOptions: {
            input: nodePath.join(root, MODULE_URL),
            external: ["react"],
            preserveEntrySignatures: "strict",
          },
        },
      });
      const outputs = (Array.isArray(result) ? result : [result]).flatMap((entry) =>
        "output" in entry ? entry.output : [],
      );
      const chunks = outputs.filter((entry) => entry.type === "chunk");
      expect(chunks.length).toBeGreaterThan(0);
      for (const chunk of chunks) {
        expect(chunk.code).not.toMatch(
          /__dancingai|data-dancingai|virtual:dancingai|registerDefinitionModule|@dancingai\/client|registerHookSourceMap/,
        );
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

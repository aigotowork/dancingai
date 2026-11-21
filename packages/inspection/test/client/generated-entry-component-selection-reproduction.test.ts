// @vitest-environment jsdom

import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import type { DebugDefinitionSnapshot } from "@dancingai/inspection-contracts/values";
import { afterEach, describe, expect, it } from "vitest";
import {
  createIdentityLifecycle,
  type DebugDefinitionSource,
} from "../../src/client/identity/identity-lifecycle.js";

const USE_SITE_ID = `dus_${"a".repeat(32)}`;
const PAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../page",
);
const PAGE_ENTRY_URL = pathToFileURL(path.join(PAGE_ROOT, "dist/index.js")).href;
const requireFromPage = createRequire(path.join(PAGE_ROOT, "package.json"));

afterEach(() => {
  document.body.replaceChildren();
  Reflect.deleteProperty(globalThis, "__REACT_DEVTOOLS_GLOBAL_HOOK__");
});

describe("generated-entry component selection reproduction", () => {
  it("fails closed when the generated DevTools import initializes React DOM before Client identity", async () => {
    expect(Reflect.has(globalThis, "__REACT_DEVTOOLS_GLOBAL_HOOK__")).toBe(false);

    // The Vite generated entry imports this package before its installDebugTools call.
    await import(PAGE_ENTRY_URL);
    expect(Reflect.has(globalThis, "__REACT_DEVTOOLS_GLOBAL_HOOK__")).toBe(false);

    const React = requireFromPage("react") as {
      createElement(type: unknown, props?: Record<string, unknown>): unknown;
    };
    const { createRoot } = requireFromPage("react-dom/client") as {
      createRoot(container: Element): { render(node: unknown): void; unmount(): void };
    };
    const { flushSync } = requireFromPage("react-dom") as {
      flushSync(action: () => void): void;
    };
    const bus = new ComponentDebugBus({ appName: "generated-entry-reproduction" });
    const lifecycle = createIdentityLifecycle({ source: definitionSource(), bus, scope: document });
    const hook = Reflect.get(globalThis, "__REACT_DEVTOOLS_GLOBAL_HOOK__") as {
      renderers?: Map<unknown, unknown>;
    };
    expect(hook.renderers).toBeInstanceOf(Map);
    expect(hook.renderers).toHaveLength(0);

    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const BusinessComponent = () => React.createElement("button", undefined);
    flushSync(() => {
      root.render(
        React.createElement(BusinessComponent, {
          __dancingaiUseSiteId: USE_SITE_ID,
        }),
      );
    });

    await expect(lifecycle.identityReady).resolves.toEqual({
      status: "unsupported",
      diagnostic: {
        stage: "runtime-react",
        code: "unsupported-react-version",
        detail: "renderer-version-unverifiable",
      },
    });
    expect(bus.getComponentIndexStatus().componentCount).toBe(0);
    expect(hook.renderers).toHaveLength(0);

    root.unmount();
    lifecycle.beginDispose();
    lifecycle.finishDispose();
  });
});

function definitionSource(): DebugDefinitionSource {
  const snapshot: DebugDefinitionSnapshot = {
    generation: 1,
    definitions: [
      {
        useSiteId: USE_SITE_ID,
        displayName: "BusinessComponent",
        source: { file: "src/main.tsx", line: 1, column: 0 },
      },
    ],
  };
  return {
    getSnapshot: () => snapshot,
    subscribe: () => () => undefined,
  };
}

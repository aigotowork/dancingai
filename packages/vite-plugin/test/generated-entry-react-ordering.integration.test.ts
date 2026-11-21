/** @aiPurpose Verify generated entry ordering against the public React Client and Page outputs. */
// @vitest-environment jsdom

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import nodePath from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { createPageHostLifecycleSource } from "../src/page-host/generated-source.js";
import { createClientEntrySource } from "../src/client-entry/generated-source.js";
import { createDefinitionsVirtualModule } from "../src/definitions/virtual-source.js";

const USE_SITE_ID = `dus_${"b".repeat(32)}`;
const SESSION_ID = "session-generated-react";
const requireFromPage = createRequire(import.meta.url);
const PACKAGE_ROOT = nodePath.resolve(nodePath.dirname(fileURLToPath(import.meta.url)), "..");
const CLIENT_ENTRY_URL = pathToFileURL(nodePath.resolve(PACKAGE_ROOT, "../inspection/dist/client/index.js")).href;
const PAGE_ENTRY_URL = pathToFileURL(nodePath.resolve(PACKAGE_ROOT, "../page/dist/index.js")).href;
const HOT_KEY = Symbol.for("@dancingai/vite-plugin/generated-react-ordering-test-hot");
const ORIGINAL_WEBSOCKET = Object.getOwnPropertyDescriptor(globalThis, "WebSocket");
const ORIGINAL_ELEMENT_FROM_POINT = Object.getOwnPropertyDescriptor(document, "elementFromPoint");
const roots: string[] = [];

afterEach(async () => {
  while (roots.length > 0) {
    const root = roots.pop();
    if (root !== undefined) await rm(root, { recursive: true, force: true });
  }
  document.body.replaceChildren();
  restoreProperty(globalThis, "WebSocket", ORIGINAL_WEBSOCKET);
  restoreProperty(document, "elementFromPoint", ORIGINAL_ELEMENT_FROM_POINT);
  Reflect.deleteProperty(globalThis, "__REACT_DEVTOOLS_GLOBAL_HOOK__");
  Reflect.deleteProperty(globalThis, HOT_KEY);
  MemoryWebSocket.reset();
});

describe("generated entry React ordering", () => {
  it("keeps an inert entry free of DevTools evaluation and observes the business React renderer", async () => {
    Object.defineProperty(globalThis, "WebSocket", {
      configurable: true,
      value: MemoryWebSocket,
      writable: true,
    });
    const fixtureRoot = await mkdtemp(nodePath.join(PACKAGE_ROOT, "tmp-generated-react-ordering-"));
    roots.push(fixtureRoot);
    await mkdir(nodePath.join(fixtureRoot, "virtual"));
    const definitionsPath = nodePath.join(fixtureRoot, "virtual/definitions.mjs");
    const lifecyclePath = nodePath.join(fixtureRoot, "virtual/page-host.mjs");
    await writeFile(lifecyclePath, createPageHostLifecycleSource());
    const generatedEntryPath = nodePath.join(fixtureRoot, "generated-entry.mjs");
    await writeFile(definitionsPath, createDefinitionsVirtualModule());
    const definitionUrl = pathToFileURL(definitionsPath).href;
    const generatedSource = createClientEntrySource({
      reviewPageHostEntry: "@dancingai/inspection-page",
      hookSourceMaps: false,
      styleHints: false,
      e2eInstallationOracle: true,
    });
    expect(generatedSource).toContain('from "@dancingai/inspection/client"');
    expect(generatedSource).toContain('import("@dancingai/inspection-page")');
    expect(generatedSource.indexOf("installDebugTools(")).toBeLessThan(
      generatedSource.indexOf("isClientReviewPageHostActivation("),
    );
    expect(generatedSource.indexOf("isClientReviewPageHostActivation(")).toBeLessThan(
      generatedSource.indexOf('import("@dancingai/inspection-page")'),
    );
    const hotCallbacks: Array<() => void> = [];
    Reflect.set(globalThis, HOT_KEY, {
      prune(callback: () => void) {
        hotCallbacks.push(callback);
      },
    });
    await writeFile(
      generatedEntryPath,
      generatedSource
        .replace('from "@dancingai/inspection/client"', `from ${JSON.stringify(CLIENT_ENTRY_URL)}`)
        .replace(
          'from "virtual:dancingai-page-host-lifecycle"',
          `from ${JSON.stringify(pathToFileURL(lifecyclePath).href)}`,
        )
        .replace('from "virtual:dancingai-definitions"', `from ${JSON.stringify(definitionUrl)}`)
        .replace(
          'import("@dancingai/inspection-page")',
          `import(${JSON.stringify(PAGE_ENTRY_URL)})`,
        )
        .replaceAll(
          "import.meta.hot",
          `globalThis[Symbol.for(${JSON.stringify(Symbol.keyFor(HOT_KEY))})]`,
        ),
    );

    expect(Reflect.has(globalThis, "__REACT_DEVTOOLS_GLOBAL_HOOK__")).toBe(false);
    const oracleModule = await import(pathToFileURL(generatedEntryPath).href);
    const oracle = oracleModule.dancingAiE2eInstallationOracle as {
      readonly identityReady: Promise<{
        readonly status: string;
        readonly componentCount?: number;
      }>;
      readonly identityStatus: { readonly status: string };
    };
    const hook = Reflect.get(globalThis, "__REACT_DEVTOOLS_GLOBAL_HOOK__") as {
      readonly renderers?: Map<unknown, unknown>;
    };
    expect(hook.renderers).toBeInstanceOf(Map);
    expect(hook.renderers?.size).toBe(0);
    expect(MemoryWebSocket.instances).toHaveLength(1);
    const socket = MemoryWebSocket.instances[0];
    if (socket === undefined) throw new Error("Generated Client did not open its runtime socket");
    await socket.ready;

    const definitions = await import(definitionUrl);
    definitions.registerDefinitionModule({
      moduleId: "/src/generated-business.tsx",
      moduleRevision: "generated-business-r1",
      definitions: [
        {
          useSiteId: USE_SITE_ID,
          displayName: "GeneratedBusinessComponent",
          source: { file: "src/generated-business.tsx", line: 1, column: 0 },
        },
      ],
    });

    const React = requireFromPage("react") as {
      createElement(
        type: unknown,
        props?: Record<string, unknown>,
        ...children: unknown[]
      ): unknown;
    };
    const { createRoot } = requireFromPage("react-dom/client") as {
      createRoot(container: Element): { render(node: unknown): void; unmount(): void };
    };
    const { flushSync } = requireFromPage("react-dom") as {
      flushSync(action: () => void): void;
    };
    const container = document.createElement("main");
    document.body.append(container);
    const reactRoot = createRoot(container);
    const GeneratedBusinessComponent = () =>
      React.createElement("button", { type: "button" }, "Inspect generated component");
    flushSync(() => {
      reactRoot.render(
        React.createElement(GeneratedBusinessComponent, {
          __dancingaiUseSiteId: USE_SITE_ID,
        }),
      );
    });
    expect(hook.renderers?.size).toBeGreaterThan(0);
    const businessButton = container.querySelector("button");
    if (businessButton === null) throw new Error("Real React consumer did not render its button");
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => businessButton,
    });

    await expect(oracle.identityReady).resolves.toMatchObject({ status: "committed" });
    await expect
      .poll(async () => {
        const response = await socket.request("runtime-info", "get_runtime_info", {});
        const componentCount = response.ok ? response.result?.componentCount : undefined;
        return typeof componentCount === "number" ? componentCount : 0;
      })
      .toBeGreaterThan(0);
    expect(oracle.identityStatus.status).toBe("ready");

    const search = await socket.request("search", "search_components", {
      text: "GeneratedBusinessComponent",
    });
    expect(search).toMatchObject({ ok: true, result: { truncated: false } });
    const components = search.result?.components as Array<{ id: string }> | undefined;
    expect(components).toHaveLength(1);
    const componentId = components?.[0]?.id;
    expect(componentId).toMatch(/^component_[A-Za-z0-9_-]+$/);
    if (componentId === undefined) throw new Error("Public component search returned no ID");

    await expect(
      socket.request("inspect", "overlay.set_inspect_mode", { enabled: true }),
    ).resolves.toMatchObject({ ok: true, result: { enabled: true } });
    await expect(
      socket.request("highlight", "overlay.highlight_component", { componentId }),
    ).resolves.toMatchObject({ ok: true });

    document.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 10, clientY: 10 }));
    const selection = await socket.waitForEvent("component_selected");
    expect(selection).toMatchObject({
      sessionId: SESSION_ID,
      payload: { componentId },
    });

    reactRoot.unmount();
    expect(hotCallbacks).toHaveLength(1);
    hotCallbacks[0]?.();
    expect(socket.readyState).toBe(3);
  });
});

interface WireResponse {
  readonly id: string;
  readonly type: "response";
  readonly ok: boolean;
  readonly result?: Record<string, unknown>;
  readonly error?: { readonly code: string; readonly message: string };
}

interface WireEvent {
  readonly type: "event";
  readonly event: string;
  readonly payload?: Record<string, unknown>;
  readonly sessionId?: string;
}

class MemoryWebSocket {
  static readonly instances: MemoryWebSocket[] = [];

  static reset(): void {
    MemoryWebSocket.instances.length = 0;
  }

  readyState = 0;
  readonly sent: string[] = [];
  readonly ready: Promise<void>;
  readonly #listeners = new Map<string, Array<(event: { data?: string }) => void>>();
  readonly #resolveReady: () => void;

  constructor(_url: string) {
    let resolveReady: () => void = () => undefined;
    this.ready = new Promise<void>((resolve) => {
      resolveReady = resolve;
    });
    this.#resolveReady = resolveReady;
    MemoryWebSocket.instances.push(this);
    queueMicrotask(() => {
      this.readyState = 1;
      this.#emit("open", {});
    });
  }

  send(data: string): void {
    this.sent.push(data);
    const message = JSON.parse(data) as {
      readonly id?: string;
      readonly type?: string;
      readonly method?: string;
    };
    if (message.type !== "request" || message.method !== "runtime.register") return;
    queueMicrotask(() => {
      this.#receive({
        id: message.id,
        type: "response",
        ok: true,
        result: {
          id: SESSION_ID,
          projectId: "generated-entry-react-ordering",
          appName: "generated-entry-react-ordering",
          connectedAt: 1,
        },
      });
      queueMicrotask(this.#resolveReady);
    });
  }

  close(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.#emit("close", {});
  }

  addEventListener(type: string, listener: (event: { data?: string }) => void): void {
    const listeners = this.#listeners.get(type) ?? [];
    listeners.push(listener);
    this.#listeners.set(type, listeners);
  }

  async request(
    id: string,
    method: string,
    params: Record<string, unknown>,
  ): Promise<WireResponse> {
    this.#receive({
      id,
      type: "request",
      method,
      params,
      sessionId: SESSION_ID,
      budget: { timeoutMs: 10_000, expiresAt: Date.now() + 10_000 },
    });
    await expect.poll(() => this.#findResponse(id)).not.toBeUndefined();
    const response = this.#findResponse(id);
    if (response === undefined) throw new Error(`Missing runtime response ${id}`);
    return response;
  }

  async waitForEvent(event: string): Promise<WireEvent> {
    await expect.poll(() => this.#findEvent(event)).not.toBeUndefined();
    const message = this.#findEvent(event);
    if (message === undefined) throw new Error(`Missing runtime event ${event}`);
    return message;
  }

  #findResponse(id: string): WireResponse | undefined {
    return this.sent
      .map((message) => JSON.parse(message) as WireResponse)
      .find((message) => message.type === "response" && message.id === id);
  }

  #findEvent(event: string): WireEvent | undefined {
    return this.sent
      .map((message) => JSON.parse(message) as WireEvent)
      .find((message) => message.type === "event" && message.event === event);
  }

  #receive(message: unknown): void {
    this.#emit("message", { data: JSON.stringify(message) });
  }

  #emit(type: string, event: { data?: string }): void {
    for (const listener of this.#listeners.get(type) ?? []) listener(event);
  }
}

function restoreProperty(
  target: object,
  key: PropertyKey,
  descriptor: PropertyDescriptor | undefined,
): void {
  if (descriptor === undefined) Reflect.deleteProperty(target, key);
  else Object.defineProperty(target, key, descriptor);
}

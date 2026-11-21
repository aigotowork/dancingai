/** @aiPurpose Verify emitted authenticated Client startup, cancellation and reconnect through cwd-independent public outputs. */
// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://127.0.0.1:43923/"}

import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import nodePath from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { TextDecoder } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocket, WebSocketServer } from "ws";
import { createClientEntrySource } from "../src/client-entry/generated-source.js";
import { createDefinitionsVirtualModule } from "../src/definitions/virtual-source.js";
import type { TrustedDevelopmentBrowserOptions } from "../src/trusted-host/contracts.js";

const roots: string[] = [];
const cleanups: Array<() => void> = [];
const binding = {
  profile: "durable-v1",
  role: "runtime",
  projectId: "project-not-display-name",
  reviewSessionId: "selected-review",
  origin: "http://127.0.0.1:43923",
} as const;
const require = createRequire(import.meta.url);
const testDirectory = nodePath.dirname(fileURLToPath(import.meta.url));
const clientUrl = pathToFileURL(nodePath.resolve(testDirectory, "../../inspection/dist/client/index.js")).href;
const stateKey = "__trustedHostTestState";
const rendererUrl = pathToFileURL(require.resolve("react-dom/client")).href;
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function fixture(deadlineMs = 1000, built = false) {
  const root = await mkdtemp(
    nodePath.resolve(testDirectory, "../tmp-trusted-entry-"),
  );
  roots.push(root);
  const state = {
    applicationEvaluations: 0,
    rendererHookPresent: false,
    hot: {
      prune: (fn: () => void) => cleanups.push(fn),
      dispose: (fn: () => void) => cleanups.push(fn),
    },
  };
  vi.stubGlobal(stateKey, state);
  vi.stubGlobal("TextDecoder", TextDecoder);
  await writeFile(nodePath.join(root, "definitions.mjs"), createDefinitionsVirtualModule());
  await writeFile(
    nodePath.join(root, "application.mjs"),
    `import { createRoot } from ${JSON.stringify(rendererUrl)}; globalThis.${stateKey}.applicationEvaluations++; globalThis.${stateKey}.rendererHookPresent = globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__?.renderers?.size > 0; void createRoot;`,
  );
  const options: TrustedDevelopmentBrowserOptions = {
    binding,
    deadlineMs,
    applicationEntry: pathToFileURL(nodePath.join(root, "application.mjs")).href,
  };
  let source = createClientEntrySource({
    serverUrl: "ws://127.0.0.1:43924/runtime",
    hookSourceMaps: false,
    styleHints: false,
    e2eInstallationOracle: true,
    authentication: options,
  });
  if (built) {
    const { debugToolsPlugin } = await import(
      pathToFileURL(nodePath.resolve(testDirectory, "../dist/index.js")).href
    );
    const plugin = debugToolsPlugin({
      serverUrl: "ws://127.0.0.1:43924/runtime",
      inject: { hookSourceMap: false, styleHints: false },
      authentication: {
        ...options,
        applicationEntry: "/application.mjs",
        authorizeDocument: () => false,
        issueTicket: async () => undefined,
      },
    });
    plugin.configResolved({ command: "serve", root });
    source = plugin
      .load("\0virtual:dancingai-client")
      .replace('import("/application.mjs")', `import(${JSON.stringify(options.applicationEntry)})`);
    // Enable the existing test-only projection for reconnect without exposing Client internals.
    source += "\nexport const hostTestReconnect = () => __dancingaiInstallation.reconnect();";
  }
  expect(source).toContain('from "@dancingai/inspection/client"');
  await writeFile(
    nodePath.join(root, "entry.mjs"),
    source
      .replace('from "@dancingai/inspection/client"', `from ${JSON.stringify(clientUrl)}`)
      .replace(
        'from "virtual:dancingai-definitions"',
        `from ${JSON.stringify(pathToFileURL(nodePath.join(root, "definitions.mjs")).href)}`,
      )
      .replaceAll("import.meta.hot", `globalThis.${stateKey}.hot`),
  );
  return {
    root,
    state,
    source,
    load: () => import(pathToFileURL(nodePath.join(root, "entry.mjs")).href),
  };
}
function response() {
  const issuedAt = Date.now();
  return new Response(
    JSON.stringify({ binding, ticket: randomUUID(), issuedAt, expiresAt: issuedAt + 30_000 }),
    { headers: { "Content-Type": "application/json" } },
  );
}

afterEach(async () => {
  globalThis.history.replaceState(null, "", "/");
  for (const cleanup of cleanups.splice(0)) cleanup();
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, "__REACT_DEVTOOLS_GLOBAL_HOOK__");
});

describe("generated authenticated public Client consumer", () => {
  it.each([
    { built: true, search: "" },
    { built: false, search: "?dancingai=true" },
  ])(
    "authenticates Client, starts the app and reconnects without anonymous clients: %j",
    async ({ built, search }) => {
      globalThis.history.replaceState(null, "", `/${search}`);
      const sockets = new WebSocketServer({ host: "127.0.0.1", port: 43924 });
      await new Promise<void>((resolve) => sockets.once("listening", resolve));
      vi.stubGlobal("WebSocket", WebSocket);
      const register = deferred<void>();
      const releaseRegistration = deferred<void>();
      const registrations: Array<Record<string, unknown>> = [];
      const redeemed: string[] = [];
      const connectionPaths: string[] = [];
      sockets.on("connection", (_socket, request) => connectionPaths.push(request.url ?? ""));
      sockets.on("connection", (socket) =>
        socket.on("message", async (bytes) => {
          const message = JSON.parse(String(bytes));
          if (message.method === "server.authenticate") {
            redeemed.push(message.params.ticket);
            socket.send(
              JSON.stringify({
                type: "response",
                id: message.id,
                ok: true,
                result: {
                  binding,
                  authenticatedAt: Date.now(),
                  expiresAt: Date.now() + 60_000,
                  methods: ["runtime.register_authenticated"],
                },
              }),
            );
          } else if (message.method === "runtime.register_authenticated") {
            registrations.push(message.params);
            register.resolve();
            await releaseRegistration.promise;
            socket.send(
              JSON.stringify({
                type: "response",
                id: message.id,
                ok: true,
                result: {
                  binding,
                  session: {
                    id: `runtime-${registrations.length}`,
                    projectId: binding.projectId,
                    appName: message.params.appName,
                    route: message.params.route,
                    url: message.params.url,
                    connectedAt: Date.now(),
                  },
                },
              }),
            );
          }
        }),
      );
      const fetches = vi.fn(async () => response());
      vi.stubGlobal("fetch", fetches);
      const peer = await fixture(1000, built);
      if (!built) {
        expect(peer.source).not.toContain("@dancingai/devtools-web");
        expect(peer.source).not.toContain("openReviewPageHost");
      }
      const loaded = peer.load();
      try {
        await register.promise;
        expect(peer.state.applicationEvaluations).toBe(0);
        releaseRegistration.resolve();
        const module = await loaded;
        expect(peer.state.applicationEvaluations).toBe(1);
        // React DOM is process-cached; only the first consumer evaluates its renderer import.
        if (built) expect(peer.state.rendererHookPresent).toBe(true);
        expect(registrations[0]?.appName).not.toBe(binding.projectId);
        expect(connectionPaths).toEqual(["/runtime"]);
        if (built) await module.hostTestReconnect();
        else await module.dancingAiE2eInstallationOracle.reconnect();
        expect(connectionPaths).toEqual(["/runtime", "/runtime"]);
        expect(fetches).toHaveBeenCalledTimes(2);
        expect(new Set(redeemed).size).toBe(2);
        expect(peer.state.applicationEvaluations).toBe(1);
      } finally {
        for (const cleanup of cleanups.splice(0)) cleanup();
        for (const socket of sockets.clients) socket.terminate();
        await new Promise<void>((resolve) => sockets.close(() => resolve()));
      }
    },
  );

  it.each(["prune", "replacement", "pagehide"])(
    "%s aborts acquisition and prevents late application evaluation",
    async (action) => {
      const entered = deferred<AbortSignal>();
      const late = deferred<Response>();
      vi.stubGlobal("fetch", (_url: unknown, init: RequestInit) => {
        entered.resolve(init.signal as AbortSignal);
        return late.promise;
      });
      const peer = await fixture();
      const loaded = peer.load();
      const rejection = expect(loaded).rejects.toThrow("authenticated startup unavailable");
      const signal = await entered.promise;
      if (action === "pagehide") globalThis.dispatchEvent(new Event("pagehide"));
      else cleanups[action === "prune" ? 0 : 1]?.();
      await rejection;
      expect(signal.aborted).toBe(true);
      late.resolve(response());
      expect(peer.state.applicationEvaluations).toBe(0);
    },
  );

  it("bounds unresponsive acquisition without local fallback", async () => {
    const entered = deferred<AbortSignal>();
    vi.stubGlobal("fetch", (_url: unknown, init: RequestInit) => {
      entered.resolve(init.signal as AbortSignal);
      return new Promise<Response>(() => {});
    });
    const peer = await fixture(50);
    const loaded = peer.load();
    const rejection = expect(loaded).rejects.toThrow("authenticated startup unavailable");
    const signal = await entered.promise;
    await rejection;
    expect(signal.aborted).toBe(true);
    expect(peer.state.applicationEvaluations).toBe(0);
  });

  it("bounds a stalled application import and disposes the installation", async () => {
    const peer = await fixture(50);
    const gate = deferred<void>();
    const host = { gate: gate.promise, evaluations: 0, disposals: 0 };
    vi.stubGlobal("__trustedHostDelayedImport", host);
    await writeFile(
      nodePath.join(peer.root, "client-peer.mjs"),
      "export function installDebugTools() { return { ready: Promise.resolve(), dispose() { globalThis.__trustedHostDelayedImport.disposals++; } }; }",
    );
    await writeFile(
      nodePath.join(peer.root, "application.mjs"),
      "await globalThis.__trustedHostDelayedImport.gate; globalThis.__trustedHostDelayedImport.evaluations++;",
    );
    const source = peer.source
      .replace(
        'from "@dancingai/inspection/client"',
        `from ${JSON.stringify(pathToFileURL(nodePath.join(peer.root, "client-peer.mjs")).href)}`,
      )
      .replace(
        'from "virtual:dancingai-definitions"',
        `from ${JSON.stringify(pathToFileURL(nodePath.join(peer.root, "definitions.mjs")).href)}`,
      )
      .replaceAll("import.meta.hot", `globalThis.${stateKey}.hot`);
    await writeFile(nodePath.join(peer.root, "stalled.mjs"), source);
    await expect(
      import(pathToFileURL(nodePath.join(peer.root, "stalled.mjs")).href),
    ).rejects.toThrow("authenticated startup unavailable");
    expect(host.disposals).toBe(1);
    gate.resolve();
    await import(pathToFileURL(nodePath.join(peer.root, "application.mjs")).href);
    // Native import evaluation cannot be cancelled; its late result cannot revive Client.
    expect(host.evaluations).toBe(1);
    expect(host.disposals).toBe(1);
    expect(peer.state.applicationEvaluations).toBe(0);
  });

  it.each(["foreign", "oversize", "denied"])(
    "rejects %s broker results before application startup",
    async (kind) => {
      vi.stubGlobal("fetch", async () =>
        kind === "denied"
          ? new Response("DENIED_SECRET", { status: 403 })
          : kind === "oversize"
            ? new Response("x".repeat(8193), { headers: { "Content-Type": "application/json" } })
            : new Response(
                JSON.stringify({
                  ...(await response().json()),
                  binding: { ...binding, projectId: "foreign" },
                }),
                { headers: { "Content-Type": "application/json" } },
              ),
      );
      const peer = await fixture();
      await expect(peer.load()).rejects.toThrow("authenticated startup unavailable");
      expect(peer.state.applicationEvaluations).toBe(0);
    },
  );
});

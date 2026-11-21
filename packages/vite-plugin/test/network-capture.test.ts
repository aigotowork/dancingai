/** @aiPurpose Check the public Vite-to-Client network handoff, data snapshot and inactive-mode exclusion. */
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { parse } from "@babel/parser";
import type { InstallDebugToolsOptions } from "@dancingai/inspection/client";
import { describe, expect, it } from "vitest";
import {
  RESOLVED_VIRTUAL_CLIENT_ENTRY_ID,
  VIRTUAL_CLIENT_ENTRY_ID,
} from "../src/client-entry/generated-source.js";
import { type DebugToolsPluginOptions, debugToolsPlugin } from "../src/index.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const networkCapture: NonNullable<InstallDebugToolsOptions["networkCapture"]> = {
  request: true,
  response: false,
  urlIncludes: ["/api/", 'quotes"\\\n</script>\u2028\u2029'],
  methods: ["post", "PATCH"],
  maxBodyBytes: 1234,
  maxTotalBytes: 8192,
  maxConcurrentReads: 2,
  timeoutMs: 321,
};

async function configure(plugin: ReturnType<typeof debugToolsPlugin>, command: "serve" | "build") {
  await (plugin.configResolved as (config: unknown) => unknown)({ command, root });
}

function load(plugin: ReturnType<typeof debugToolsPlugin>) {
  return (plugin.load as (id: string) => unknown)(RESOLVED_VIRTUAL_CLIENT_ENTRY_ID);
}

function installationNetworkOptions(source: string): unknown {
  const ast = parse(source, { sourceType: "module" });
  const declaration = ast.program.body.find(
    (node) =>
      node.type === "VariableDeclaration" &&
      node.declarations.some(
        (item) => item.id.type === "Identifier" && item.id.name === "__dancingaiInstallation",
      ),
  );
  if (declaration?.type !== "VariableDeclaration") throw new Error("Missing Client installation");
  const call = declaration.declarations[0]?.init;
  if (call?.type !== "CallExpression" || call.arguments[0]?.type !== "ObjectExpression")
    throw new Error("Missing Client install options");
  const property = call.arguments[0].properties.find(
    (item) =>
      item.type === "ObjectProperty" &&
      item.key.type === "Identifier" &&
      item.key.name === "networkCapture",
  );
  if (property?.type !== "ObjectProperty") return undefined;
  const { start, end } = property.value;
  if (start == null || end == null) throw new Error("Missing network option source span");
  return runInNewContext(source.slice(start, end));
}

describe("Vite network capture configuration", () => {
  const modes: { name: string; options: DebugToolsPluginOptions }[] = [
    {
      name: "direct",
      options: { projectId: "explicit-project", serverUrl: "ws://localhost:5177/runtime" },
    },
    {
      name: "localProject",
      options: {
        localProject: {
          status: false,
          registration: {
            readProject: async () => ({ projectId: "registered-project", appName: "App" }),
            connect: async () => {
              throw new Error("No registration during source generation");
            },
          },
        },
      },
    },
    {
      name: "authenticated",
      options: {
        serverUrl: "ws://localhost:5177/runtime",
        authentication: {
          binding: {
            role: "runtime",
            profile: "durable-v1",
            projectId: "approved-project",
            reviewSessionId: "review",
            origin: "http://localhost:5173",
          },
          applicationEntry: "/test/consumer-typecheck.ts",
          authorizeDocument: () => false,
          issueTicket: async () => undefined,
        },
      },
    },
  ];

  it.each(modes)("passes unchanged data into one $name installation", async ({ options }) => {
    const plugin = debugToolsPlugin({ ...options, networkCapture });
    await configure(plugin, "serve");
    const source = String(load(plugin));
    expect(source.match(/installDebugTools\(/g)).toHaveLength(1);
    expect(installationNetworkOptions(source)).toEqual(networkCapture);
    expect(source).not.toContain("</script>");
    expect(source).not.toContain("\u2028");
    expect(source).not.toContain("\u2029");
    if (options.projectId) expect(source).toContain('projectId: "explicit-project"');
    if (options.localProject) expect(source).toContain("localProject: __dancingaiLocalProject");
    if (options.authentication) {
      expect(source).toContain("authentication: __dancingaiAuthenticationLifecycle.options");
      expect(source).toContain("waitForReady(__dancingaiInstallation.ready)");
    }
  });

  it("captures caller data at factory creation without filling policy defaults", async () => {
    const input = { request: true, urlIncludes: ["/original"] };
    const options: DebugToolsPluginOptions = { networkCapture: input };
    const plugin = debugToolsPlugin(options);
    input.request = false;
    input.urlIncludes.push("/later");
    options.networkCapture = { response: true };
    await configure(plugin, "serve");
    const source = String(load(plugin));
    expect(installationNetworkOptions(source)).toEqual({
      request: true,
      urlIncludes: ["/original"],
    });
    input.urlIncludes[0] = "/changed-again";
    expect(load(plugin)).toBe(source);
  });

  it.each([undefined, {}, { request: false, response: false }])(
    "preserves omitted/empty/disabled policy %j",
    async (capture) => {
      const plugin = debugToolsPlugin({ networkCapture: capture });
      await configure(plugin, "serve");
      const source = String(load(plugin));
      expect(installationNetworkOptions(source)).toEqual(capture);
      if (capture === undefined) expect(source).not.toContain("networkCapture");
    },
  );

  it.each([
    { command: "serve" as const, options: { enabled: false } },
    { command: "serve" as const, options: { inject: { runtimeEntry: false } } },
    { command: "build" as const, options: {} },
  ])("has no automatic entry in $command with $options", async ({ command, options }) => {
    const plugin = debugToolsPlugin({ ...options, networkCapture });
    await configure(plugin, command);
    expect((plugin.resolveId as (id: string) => unknown)(VIRTUAL_CLIENT_ENTRY_ID)).toBeUndefined();
    expect(load(plugin)).toBeNull();
    const html = "<html><head></head><body></body></html>";
    expect((plugin.transformIndexHtml as (html: string) => unknown)(html)).toBe(html);
  });

  it("rejects non-data inputs without invoking accessors or toJSON", () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    let invoked = false;
    const getter = {
      get request() {
        invoked = true;
        return true;
      },
    };
    const toJSON = {
      toJSON() {
        invoked = true;
        return {};
      },
    };
    for (const input of [
      null,
      [],
      cycle,
      getter,
      toJSON,
      { maxBodyBytes: NaN },
      { timeoutMs: Infinity },
      { methods: [/POST/] },
      { methods: [undefined] },
      { methods: new Array(1) },
      { response: () => true },
      { value: 1n },
      { value: Symbol("capture") },
      new Date(),
    ]) {
      expect(() => debugToolsPlugin({ networkCapture: input as never })).toThrow(
        /plain finite JSON data/,
      );
    }
    expect(invoked).toBe(false);
  });

  it("retains plain data keys without object-literal prototype effects", async () => {
    const capture = JSON.parse('{"request":true,"__proto__":{"response":true}}');
    const plugin = debugToolsPlugin({ networkCapture: capture });
    await configure(plugin, "serve");
    const received = installationNetworkOptions(String(load(plugin))) as Record<string, unknown>;
    expect(Object.hasOwn(received, "__proto__")).toBe(true);
    expect(received.response).toBeUndefined();
  });
});

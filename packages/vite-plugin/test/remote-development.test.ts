/** @aiPurpose Exercise private local approval, role isolation and credential boundaries. */
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile, chmod, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { request as httpRequest } from "node:http";
import { createDocumentApproval, listenForDocumentApproval, requestRemoteDevelopmentApproval } from "../src/trusted-host/document-approval.js";
import { readRemoteDevelopmentConfiguration, createRemoteDevelopmentHost } from "../src/trusted-host/remote-development.js";
import { createClientEntrySource } from "../src/client-entry/generated-source.js";

const cleanups: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs();});
const binding = {role: "runtime", profile: "durable-v1", projectId: "project", reviewSessionId: "review", origin: "http://127.0.0.1:15298"} as const;
const clientBinding = {role: "client", profile: "durable-v1", projectId: "project", origin: binding.origin} as const;
async function directory() {const root = await mkdtemp(join(tmpdir(), "dai-")); cleanups.push(() => rm(root, {recursive: true, force: true})); return root;}

describe("remote developer host", () => {
  it.each([undefined, "/team/tools/inspect/"])("defaults to one env token for both bounded brokers without approval socket or generated secret (basePath=%s)", async basePath => {
    const root = await directory(); const app = join(root, "app"); await mkdir(app);
    await writeFile(join(app, "main.js"), "document.body.textContent = 'app';");
    const configFile = join(root, "private.json");
    const token = "same-project-editor-token"; vi.stubEnv("DANCINGAI_TOKEN", token);
    const mount = basePath ?? "/";
    await writeFile(configFile, JSON.stringify({...(basePath === undefined ? {} : {basePath}), serverOrigin: "https://central.example", runtimeServerUrl: "wss://central.example" + mount + "runtime", clientServerUrl: "wss://central.example" + mount + "client", projectId: "project", reviewSessionId: "review", origin: "http://127.0.0.1:43929", runtimeCredential: "unused-runtime-credential", clientCredential: "fallback-editor-credential"}), {mode: 0o600});
    const upstream = vi.fn(async (_url: unknown, init: RequestInit) => {
      const request = JSON.parse(init.body as string); const issuedAt = Date.now();
      return new Response(JSON.stringify({type: "response", id: request.id, ok: true, result: {binding: request.params, ticket: randomUUID(), issuedAt, expiresAt: issuedAt + 30000}}), {headers: {"content-type": "application/json"}});
    });
    vi.stubGlobal("fetch", upstream);
    const server = await createServer({root: app, configFile: false, logLevel: "silent", plugins: createRemoteDevelopmentHost({configFile, applicationEntry: "/main.js"}).plugins, server: {host: "127.0.0.1", port: 43929}});
    cleanups.push(() => server.close()); await server.listen();
    const send = (role: string, credential: string) => new Promise<number>((resolve, reject) => {
      const request = httpRequest(`http://127.0.0.1:43929/__dancingai/${role === "runtime" ? "connection" : "client"}-ticket`, {method: "POST", headers: {Origin: "http://127.0.0.1:43929", "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Mode": "same-origin", "Sec-Fetch-Dest": "empty", "Content-Type": "application/json", "X-DancingAI-Document": randomUUID(), Authorization: `Bearer ${credential}`}}, response => {response.resume(); response.on("end", () => resolve(response.statusCode!));});
      request.on("error", reject); request.end("{}");
    });
    expect(await send("runtime", "wrong-project-token")).toBe(403); expect(upstream).not.toHaveBeenCalled();
    expect(await send("runtime", token)).toBe(200); expect(await send("client", token)).toBe(200);
    expect(upstream.mock.calls.map(([, init]) => JSON.parse(init.body as string).params.role)).toEqual(["runtime", "client"]);
    for (const [url, init] of upstream.mock.calls) {
      expect(url).toBe("https://central.example" + mount + "api/v1/connection-tickets");
      expect(init.headers).toMatchObject({Authorization: `Bearer ${token}`});
    }
    upstream.mockResolvedValueOnce(new Response("{}", {status: 401})); expect(await send("client", token)).toBe(401);
    upstream.mockRejectedValueOnce(new Error("offline")); expect(await send("client", token)).toBe(502);
    const source = await server.pluginContainer.load("\0virtual:dancingai-client");
    expect(JSON.stringify(source)).not.toContain(token); expect(JSON.stringify(source)).not.toContain("fallback-editor-credential");
    expect(JSON.stringify(source)).toContain("tokenAccess");
  });
  it("requires explicit exact per-role approval and retains it only for the original Document", async () => {
    const authority = createDocumentApproval({lifetimeMs: 60_000}); cleanups.push(() => authority.dispose());
    const root = await directory(); const socketPath = join(root, "approval.sock");
    const server = await listenForDocumentApproval(socketPath, authority); cleanups.push(() => new Promise<void>(done => server.close(() => done())));
    const controller = new AbortController(); cleanups.push(() => controller.abort());
    const documentId = randomUUID();
    const runtime = authority.authorizeDocument({binding, documentId, signal: controller.signal});
    expect(authority.approve("client", documentId)).toBe(false);
    const listed = await requestRemoteDevelopmentApproval({socketPath, action: "list"}) as {documents: unknown[]}; expect(listed.documents).toHaveLength(1);
    expect(await requestRemoteDevelopmentApproval({socketPath, action: "approve", role: "runtime", documentId})).toEqual({approved: true});
    expect(await runtime).toBe(true);
    expect(await authority.authorizeDocument({binding, documentId, signal: controller.signal})).toBe(true);
    const client = authority.authorizeDocument({binding: clientBinding, documentId, signal: controller.signal});
    expect(authority.list().find(item => item.binding.role === "client")?.approved).toBe(false);
    expect(authority.approve("client", documentId)).toBe(true); expect(await client).toBe(true);
    const pending = authority.authorizeDocument({binding, documentId: randomUUID(), signal: controller.signal});
    controller.abort(); expect(await pending).toBe(false);
    expect(await requestRemoteDevelopmentApproval({socketPath, action: "revoke"})).toEqual({revoked: true});
    expect(await authority.authorizeDocument({binding, documentId, signal: new AbortController().signal})).toBe(false);
  });

  it("rejects expired grants, unknown selectors and non-private configuration", async () => {
    const authority = createDocumentApproval({lifetimeMs: 1});
    await new Promise(done => setTimeout(done, 5));
    expect(await authority.authorizeDocument({binding, documentId: randomUUID(), signal: new AbortController().signal})).toBe(false);
    expect(authority.approve("runtime", randomUUID())).toBe(false);
    const root = await directory(); const path = join(root, "developer.json");
    const config = {serverOrigin: "https://central.example", runtimeServerUrl: "wss://central.example/runtime", clientServerUrl: "wss://central.example/client", projectId: "project", reviewSessionId: "review", origin: binding.origin, runtimeCredential: "runtime-private-credential", clientCredential: "client-private-credential"};
    await writeFile(path, JSON.stringify(config), {mode: 0o600});
    expect(readRemoteDevelopmentConfiguration(path)).toEqual(config);
    expect(createRemoteDevelopmentHost({configFile: path, approvalSocket: join(root, "approve.sock"), applicationEntry: "/src/main.tsx"}).plugins).toHaveLength(2);
    await chmod(path, 0o644); expect(() => readRemoteDevelopmentConfiguration(path)).toThrow("private");
    await chmod(path, 0o600); await writeFile(path, JSON.stringify({...config, clientServerUrl: "wss://evil.example/client"}));
    expect(() => readRemoteDevelopmentConfiguration(path)).toThrow("private");
  });

  it("awaits owned approval socket closure before Vite restarts", async () => {
    const root = await directory();
    const app = join(root, "app"); await mkdir(app);
    await writeFile(join(app, "main.js"), "document.body.textContent = 'application';");
    const configFile = join(root, "private.json"); const socketPath = join(root, "approval.sock");
    await writeFile(configFile, JSON.stringify({serverOrigin: "https://central.example", runtimeServerUrl: "wss://central.example/runtime", clientServerUrl: "wss://central.example/client", projectId: "project", reviewSessionId: "review", origin: "http://127.0.0.1:43929", runtimeCredential: "runtime-private-credential", clientCredential: "client-private-credential"}), {mode: 0o600});
    const host = createRemoteDevelopmentHost({configFile, approvalSocket: socketPath, accessMode: "document-approval", applicationEntry: "/main.js"});
    const server = await createServer({root: app, configFile: false, logLevel: "silent", plugins: host.plugins, server: {host: "127.0.0.1", port: 43929, strictPort: true}});
    cleanups.push(() => server.close());
    await server.listen();
    expect(await requestRemoteDevelopmentApproval({socketPath, action: "list"})).toEqual({documents: []});
    await server.restart();
    expect(await requestRemoteDevelopmentApproval({socketPath, action: "list"})).toEqual({documents: []});
  });

  it("projects only independent browser bindings and suppliers, retaining authenticated page activation", () => {
    const source = createClientEntrySource({hookSourceMaps: false, styleHints: false, e2eInstallationOracle: false, reviewPageHostEntry: "@dancingai/inspection-page", authentication: {binding, deadlineMs: 15000, pageClient: {binding: clientBinding, url: "wss://central.example/client"}}});
    expect(source).toContain('"/__dancingai/client-ticket"');
    expect(source).toContain('"/__dancingai/connection-ticket"');
    expect(source).toContain("authentication: __dancingaiPageAuthenticationLifecycle.options");
    expect(source).toContain('inspectionClientUrl: "wss://central.example/client"');
    expect(source).not.toContain("Credential");
    expect(source).not.toContain("import(undefined)");
  });
});

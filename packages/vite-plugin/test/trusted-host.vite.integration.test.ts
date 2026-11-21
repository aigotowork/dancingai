/** @aiPurpose Verify authenticated broker admission and generated Vite host behavior in disposable fixtures. */
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import nodePath from "node:path";
import { build, createServer, type ViteDevServer } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { debugToolsPlugin, type TrustedDevelopmentHostOptions } from "../src/index.js";
import { TRUSTED_TICKET_PATH } from "../src/trusted-host/broker.js";
import { resolveTrustedDevelopmentHost } from "../src/trusted-host/options.js";

const origin = "http://127.0.0.1:43921";
const binding = {
  profile: "durable-v1",
  role: "runtime",
  projectId: "authorized-project",
  reviewSessionId: "review-one",
  origin,
} as const;
const selectedDocument = randomUUID();
const roots: string[] = [];
const servers: ViteDevServer[] = [];
const runtimeUrl = "ws://127.0.0.1:43922/runtime";

function ticket() {
  const issuedAt = Date.now();
  return { binding, ticket: randomUUID(), issuedAt, expiresAt: issuedAt + 30_000 };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function fixture(overrides: Partial<TrustedDevelopmentHostOptions> = {}) {
  const root = await mkdtemp(
    nodePath.join(tmpdir(), "trusted-host-"),
  );
  roots.push(root);
  await writeFile(
    nodePath.join(root, "index.html"),
    '<html><body><div id="root"></div></body></html>',
  );
  await writeFile(
    nodePath.join(root, "main.js"),
    'document.getElementById("root").textContent = "BUSINESS_ENTRY_EXECUTED";',
  );
  // Independent fixture session and selected Document grant; neither is inferred from the request.
  const authorizeDocument = vi.fn(
    ({ request, documentId }: Parameters<TrustedDevelopmentHostOptions["authorizeDocument"]>[0]) =>
      request.headers.cookie === "fixture-session=authenticated" && documentId === selectedDocument,
  );
  const issueTicket = vi.fn(async () => ticket());
  const authentication = {
    binding,
    applicationEntry: "/main.js",
    authorizeDocument,
    issueTicket,
    ...overrides,
  };
  const server = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    server: { host: "127.0.0.1", port: 43921, strictPort: true, cors: false },
    plugins: [debugToolsPlugin({ serverUrl: runtimeUrl, authentication })],
  });
  servers.push(server);
  await server.listen();
  return { server, root, authorizeDocument, issueTicket, authentication };
}
function send(
  overrides: {
    headers?: Record<string, string>;
    body?: string;
    method?: string;
    path?: string;
  } = {},
) {
  let request!: ReturnType<typeof httpRequest>;
  const promise = new Promise<{ status: number; body: string; headers: Record<string, unknown> }>(
    (resolve, reject) => {
      request = httpRequest(
        `${origin}${overrides.path ?? TRUSTED_TICKET_PATH}`,
        {
          method: overrides.method ?? "POST",
          headers: {
            Origin: origin,
            Host: "127.0.0.1:43921",
            "Sec-Fetch-Site": "same-origin",
            "Sec-Fetch-Mode": "same-origin",
            "Sec-Fetch-Dest": "empty",
            "Content-Type": "application/json",
            "X-DancingAI-Document": selectedDocument,
            Cookie: "fixture-session=authenticated",
            ...overrides.headers,
          },
        },
        (response) => {
          let body = "";
          response.on("data", (chunk) => {
            body += String(chunk);
          });
          response.on("end", () =>
            resolve({ status: response.statusCode ?? 0, body, headers: response.headers }),
          );
        },
      );
      request.on("error", reject);
      request.end(overrides.body ?? "{}");
    },
  );
  return { promise, abort: () => request.destroy() };
}
afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

describe("trusted Vite middleware", () => {
  it("permits only configured bounded past clock skew and still rejects ticket reuse", async () => {
    const peer = await fixture({maxClockSkewMs: 1000});
    const issuedAt = Date.now() - 500;
    const original = {binding, ticket: randomUUID(), issuedAt, expiresAt: issuedAt + 30_000};
    peer.issueTicket.mockImplementation(async () => original);
    expect((await send().promise).status).toBe(200);
    expect((await send().promise).status).toBe(502);
    peer.issueTicket.mockImplementation(async () => {
      const old = Date.now() - 2000;
      return {binding, ticket: randomUUID(), issuedAt: old, expiresAt: old + 30_000};
    });
    expect((await send().promise).status).toBe(502);
  });

  it("authorizes the independently selected Document twice and returns distinct no-store tickets", async () => {
    const peer = await fixture();
    const first = await send().promise;
    const second = await send().promise;
    expect(first.status).toBe(200);
    expect(JSON.parse(first.body).binding).toEqual(binding);
    expect(JSON.parse(first.body).ticket).not.toBe(JSON.parse(second.body).ticket);
    expect(first.headers["cache-control"]).toBe("no-store");
    expect(first.headers["access-control-allow-origin"]).toBeUndefined();
    expect(peer.authorizeDocument).toHaveBeenCalledTimes(4);
    expect(peer.issueTicket).toHaveBeenCalledTimes(2);
  });

  it.each([
    { headers: { Origin: "https://evil.example" } },
    { headers: { Host: "evil.example" } },
    { headers: { Origin: "null" } },
    { headers: { "Sec-Fetch-Site": "cross-site" } },
    { headers: { "Sec-Fetch-Mode": "cors" } },
    { headers: { "Content-Type": "text/plain" } },
    { headers: { "Content-Encoding": "gzip" } },
    { method: "GET" },
    { method: "OPTIONS" },
    { path: `${TRUSTED_TICKET_PATH}?projectId=other` },
    { body: '{"projectId":"other"}' },
    { body: `"${"x".repeat(70)}"`, headers: { "Content-Length": "72" } },
  ])("rejects adversarial envelope before calling host ports: %j", async (overrides) => {
    const peer = await fixture();
    const result = await send(overrides).promise;
    expect(result.status).toBeGreaterThanOrEqual(400);
    expect(peer.authorizeDocument).not.toHaveBeenCalled();
    expect(peer.issueTicket).not.toHaveBeenCalled();
  });

  it.each([{ Cookie: "" }, { "X-DancingAI-Document": randomUUID() }])(
    "denies missing authority even for a valid same-origin selector",
    async (headers) => {
      const peer = await fixture();
      expect((await send({ headers }).promise).status).toBe(403);
      expect(peer.issueTicket).not.toHaveBeenCalled();
    },
  );

  it("rejects malformed, foreign, stale and repeated upstream tickets without leaking errors", async () => {
    let next: () => unknown = () => ({
      ...ticket(),
      binding: { ...binding, projectId: "foreign" },
    });
    await fixture({ issueTicket: async () => next() });
    expect((await send().promise).status).toBe(502);
    next = () => ({ ticket: "secret" });
    expect((await send().promise).status).toBe(502);
    next = () => {
      const value = ticket();
      return { ...value, issuedAt: value.issuedAt - 1_000, expiresAt: value.expiresAt - 1_000 };
    };
    expect((await send().promise).status).toBe(502);
    next = () => ({ ...ticket(), ticket: "same-ticket-0123456789abcdef-0123456789abcdef" });
    expect((await send().promise).status).toBe(200);
    expect((await send().promise).status).toBe(502);
    next = () => {
      throw new Error("BEARER_SECRET_SENTINEL");
    };
    expect((await send().promise).body).not.toContain("BEARER_SECRET_SENTINEL");
  });

  it("rechecks Document authorization after issuance", async () => {
    let grant = true;
    await fixture({
      authorizeDocument: () => grant,
      issueTicket: async () => {
        grant = false;
        return ticket();
      },
    });
    expect((await send().promise).status).toBe(403);
  });

  it("bounds a noncooperative port and keeps its orphan capacity reserved", async () => {
    const pending = deferred<unknown>();
    const entered = deferred<AbortSignal>();
    await fixture({
      deadlineMs: 60,
      maxConcurrent: 1,
      issueTicket: ({ signal }) => {
        entered.resolve(signal);
        return pending.promise;
      },
    });
    const first = send().promise.catch(() => ({ status: 503 }));
    const signal = await entered.promise;
    expect((await first).status).toBe(503);
    expect(signal.aborted).toBe(true);
    expect((await send().promise).status).toBe(429);
    pending.resolve(ticket());
  });

  it("disconnect and server shutdown abort outstanding work and suppress late results", async () => {
    const entered = deferred<AbortSignal>();
    const pending = deferred<unknown>();
    const peer = await fixture({
      issueTicket: ({ signal }) => {
        entered.resolve(signal);
        return pending.promise;
      },
    });
    const call = send();
    const result = call.promise.catch(() => undefined);
    const signal = await entered.promise;
    call.abort();
    await result;
    await vi.waitFor(() => expect(signal.aborted).toBe(true));
    pending.resolve(ticket());
    await peer.server.close();
  });

  it("does not let an unauthorized caller cancel authorized in-flight work", async () => {
    const entered = deferred<AbortSignal>();
    const pending = deferred<unknown>();
    await fixture({
      issueTicket: ({ signal }) => {
        entered.resolve(signal);
        return pending.promise;
      },
    });
    const first = send().promise;
    const signal = await entered.promise;
    expect((await send({ headers: { Cookie: "untrusted" } }).promise).status).toBe(403);
    expect(signal.aborted).toBe(false);
    pending.resolve(ticket());
    expect((await first).status).toBe(200);
  });

  it("shutdown aborts pending authorization before Vite stops", async () => {
    const entered = deferred<AbortSignal>();
    const pending = deferred<boolean>();
    const peer = await fixture({
      authorizeDocument: ({ signal }) => {
        entered.resolve(signal);
        return pending.promise;
      },
    });
    const first = send().promise.catch(() => ({ status: 503 }));
    const signal = await entered.promise;
    await peer.server.close();
    expect(signal.aborted).toBe(true);
    expect((await first).status).toBe(503);
    pending.resolve(true);
    expect(peer.issueTicket).not.toHaveBeenCalled();
  });

  it("replaces same-Document work without publishing a late superseded ticket", async () => {
    const firstEntered = deferred<AbortSignal>();
    const pending = deferred<unknown>();
    let count = 0;
    await fixture({
      issueTicket: async ({ signal }) => {
        if (++count === 1) {
          firstEntered.resolve(signal);
          return pending.promise;
        }
        return ticket();
      },
    });
    const first = send().promise.catch(() => ({ status: 503 }));
    const signal = await firstEntered.promise;
    expect((await send().promise).status).toBe(200);
    expect(signal.aborted).toBe(true);
    pending.resolve(ticket());
    expect((await first).status).toBe(503);
  });

  it("gates authored scripts, emits public contracts, and builds only the application with maps", async () => {
    const peer = await fixture();
    const html = await fetch(origin).then((response) => response.text());
    expect(html).toContain("data-dancingai-client-entry");
    await expect(
      peer.server.transformIndexHtml("/", '<script type="module" src="/main.js"></script>'),
    ).rejects.toThrow("no authored scripts");
    const entry = await peer.server.transformRequest("virtual:dancingai-client");
    expect(entry?.code).toContain("acquireTicket");
    expect(entry?.code).not.toContain("authorizeDocument");
    await peer.server.close();
    await build({
      root: peer.root,
      configFile: false,
      logLevel: "silent",
      build: { sourcemap: true, minify: false },
      plugins: [
        debugToolsPlugin({
          serverUrl: runtimeUrl,
          authentication: {
            ...peer.authentication,
            issueTicket: async () => {
              throw new Error("BEARER_SECRET_SENTINEL");
            },
          },
        }),
      ],
    });
    const assets = await readdir(nodePath.join(peer.root, "dist/assets"));
    const output =
      (
        await Promise.all(
          assets.map((name) => readFile(nodePath.join(peer.root, "dist/assets", name), "utf8")),
        )
      ).join("\n") + (await readFile(nodePath.join(peer.root, "dist/index.html"), "utf8"));
    expect(output).toContain("BUSINESS_ENTRY_EXECUTED");
    for (const forbidden of [
      "dancingai",
      "authorized-project",
      "review-one",
      "BEARER_SECRET_SENTINEL",
      "43922",
      "authorizeDocument",
      "acquireTicket",
      "sourcesContent",
    ])
      expect(output).not.toContain(forbidden);
  });

  it("rejects unsafe or implicit host configurations", () => {
    const base = {
      binding,
      applicationEntry: "/main.js",
      authorizeDocument: () => true,
      issueTicket: async () => ticket(),
    };
    for (const invalid of [
      { ...base, binding: { ...binding, origin: "http://remote.example" } },
      { ...base, maxConcurrent: 0 },
      { ...base, deadlineMs: Infinity },
      { ...base, binding: { ...binding, profile: "authenticated-v1" } },
      null,
    ])
      expect(() =>
        resolveTrustedDevelopmentHost(invalid as TrustedDevelopmentHostOptions, runtimeUrl),
      ).toThrow();
    expect(() =>
      resolveTrustedDevelopmentHost(base, "wss://secret@server.example/runtime?token=secret"),
    ).toThrow();
    expect(() => resolveTrustedDevelopmentHost(base, undefined)).toThrow();
  });
});

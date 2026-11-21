/** @aiPurpose Exercise listener ownership, admission and resource cleanup with real HTTP/WS. */

import { once } from "node:events";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer } from "node:http";
import { Duplex } from "node:stream";
import { expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import {
  createAuthenticatedInspectionBinding,
  createLocalInspectionBinding,
  createLocalRepositories,
  VolatileStorage,
} from "../../../src/inspection/server/index.js";

it("leaves raw path aliases untouched before native admission", async () => {
  const binding = createLocalInspectionBinding({ basePath: "/team/tools/inspect/" });
  const paths = [
    "/other/../team/tools/inspect/health",
    "/other/%2e%2e/team/tools/inspect/health",
    "/team/tools/inspect/./health",
    "/team/tools/inspect/devtools/../health",
    "/team/tools/inspect/devtools/%2E%2e/health",
    "/team/tools/inspect/devtools/./index.html",
    "/team/tools/inspect\\health",
    "/team/tools/inspect/\thealth",
    "http://localhost/team/tools/inspect/health",
    "//localhost/team/tools/inspect/health",
    "/team/tools/inspect/health#fragment",
  ];
  const response = { writeHead: vi.fn(), end: vi.fn() };
  const socket = new Duplex({ read() {}, write(_chunk, _encoding, done) { done(); } });
  try {
    for (const url of paths) {
      const request = { url, on: vi.fn(), resume: vi.fn() };
      expect(binding.handleRequest(request as unknown as IncomingMessage, response as unknown as ServerResponse)).toBe(false);
      expect(request.on).not.toHaveBeenCalled();
      expect(request.resume).not.toHaveBeenCalled();
    }
    for (const url of [
      "/team/tools/inspect/../inspect/client",
      "/team/tools/inspect/%2e%2e/inspect/runtime",
      "/team/tools/inspect\\client",
      "/team/tools/inspect/\tclient",
      "/team/tools/inspect/client?token=x",
      "/team/tools/inspect/runtime?",
      "http://localhost/team/tools/inspect/client",
      "//localhost/team/tools/inspect/runtime",
    ]) {
      expect(binding.handleUpgrade({url} as IncomingMessage, socket, Buffer.alloc(0))).toBe(false);
      expect(socket.destroyed).toBe(false);
    }
    expect(response.writeHead).not.toHaveBeenCalled();
    expect(response.end).not.toHaveBeenCalled();
  } finally {
    socket.destroy();
    await binding.close();
  }
});

it("keeps HTTP and native WebSocket claims under a deep mount", async () => {
  const binding = createLocalInspectionBinding({ basePath: "/team/tools/inspect", projectId: "deep-project" });
  const http = createServer((request, response) => {
    if (!binding.handleRequest(request, response)) response.end("other-capability");
  });
  http.on("upgrade", (request, socket, head) => {
    if (!binding.handleUpgrade(request, socket, head)) socket.destroy();
  });
  await binding.open();
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const address = http.address();
  if (!address || typeof address === "string") throw new Error("Expected TCP address");
  const origin = `http://127.0.0.1:${address.port}`;
  const socket = new WebSocket(`ws://127.0.0.1:${address.port}/team/tools/inspect/client`);
  try {
    await once(socket, "open");
    expect((await fetch(`${origin}/team/tools/inspect/health`)).status).toBe(200);
    expect(await (await fetch(`${origin}/health`)).text()).toBe("other-capability");
    expect(await (await fetch(`${origin}/team/tools/inspect-other/health`)).text()).toBe("other-capability");
    expect(binding.httpRoutes.map(route => route.path)).toContain("/team/tools/inspect/health");
    expect(binding.websocketPaths).toEqual([
      "/team/tools/inspect/runtime",
      "/team/tools/inspect/client",
    ]);
  } finally {
    socket.terminate();
    await binding.close();
    http.closeAllConnections();
    await new Promise<void>(resolve => http.close(() => resolve()));
  }
});

it("mounts inspection on a borrowed listener and leaves unrelated routes and sockets untouched", async () => {
  const binding = createLocalInspectionBinding({ projectId: "fixed-project" });
  const http = createServer((request, response) => {
    if (!binding.handleRequest(request, response)) response.end("other-capability");
  });
  http.on("upgrade", (request, socket, head) => {
    if (!binding.handleUpgrade(request, socket, head)) socket.destroy();
  });
  await binding.open();
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const address = http.address();
  if (!address || typeof address === "string") throw new Error("Expected TCP address");
  const url = `http://127.0.0.1:${address.port}`;
  const socket = new WebSocket(`ws://127.0.0.1:${address.port}/client`);
  try {
    await once(socket, "open");
    const message = once(socket, "message");
    socket.send(JSON.stringify({ id: "list", type: "request", method: "server.list_sessions" }));
    const [data] = await message;
    expect(JSON.parse(String(data))).toMatchObject({
      id: "list",
      ok: true,
      result: { sessions: [] },
    });
    expect(await (await fetch(`${url}/feedback`)).text()).toBe("other-capability");
    const closed = once(socket, "close");
    await Promise.all([binding.close(), binding.close()]);
    await closed;
    expect(http.listening).toBe(true);
    expect((await fetch(`${url}/health`)).status).toBe(503);
    expect(await (await fetch(`${url}/feedback`)).text()).toBe("other-capability");
    expect(binding.inspection.listSessions()).toEqual([]);
    const unknown = new Duplex({
      read() {},
      write(_chunk, _encoding, done) {
        done();
      },
    });
    expect(
      binding.handleUpgrade({ url: "/other" } as IncomingMessage, unknown, Buffer.alloc(0)),
    ).toBe(false);
    expect(unknown.destroyed).toBe(false);
    unknown.destroy();
  } finally {
    socket.terminate();
    await binding.close();
    http.closeAllConnections();
    await new Promise<void>((resolve) => http.close(() => resolve()));
  }
});

it("closes partially acquired authenticated resources once and rejects reuse", async () => {
  const repositories = createLocalRepositories();
  const failure = new Error("failed-open");
  const open = vi.spyOn(repositories, "open").mockRejectedValue(failure);
  const dispose = vi.spyOn(repositories, "dispose");
  const binding = createAuthenticatedInspectionBinding({
    mode: "authenticated-local",
    profile: "authenticated-v1",
    foundation: {
      repositories,
      operatorSecret: "test-operator-secret-with-at-least-32-characters",
    },
  });
  await expect(binding.open()).rejects.toBe(failure);
  await Promise.all([binding.close(), binding.close()]);
  await expect(binding.open()).rejects.toMatchObject({ code: "unavailable" });
  expect(open).toHaveBeenCalledTimes(1);
  expect(dispose).toHaveBeenCalledTimes(1);
});

it("blocks admissions while a concurrent open is being closed and preserves local reopen", async () => {
  const storage = new VolatileStorage();
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  const originalOpen = storage.open.bind(storage);
  vi.spyOn(storage, "open").mockImplementationOnce(async () => {
    await wait;
    await originalOpen();
  });
  const dispose = vi.spyOn(storage, "dispose");
  const binding = createLocalInspectionBinding({ storage });
  const opening = binding.open();
  const closing = binding.close();
  const response = { writeHead: vi.fn(), end: vi.fn() };
  expect(
    binding.handleRequest(
      { url: "/health" } as IncomingMessage,
      response as unknown as ServerResponse,
    ),
  ).toBe(true);
  expect(response.writeHead).toHaveBeenCalledWith(503);
  release();
  await Promise.all([opening, closing]);
  expect(dispose).toHaveBeenCalledTimes(1);
  await binding.open();
  await binding.close();
  expect(dispose).toHaveBeenCalledTimes(2);
});

it("settles an incomplete authenticated HTTP body before disposing storage without closing the host", async () => {
  const binding = createAuthenticatedInspectionBinding({
    mode: "authenticated-local",
    profile: "authenticated-v1",
    foundation: {
      repositories: createLocalRepositories(),
      operatorSecret: "test-operator-secret-with-at-least-32-characters",
    },
  });
  const http = createServer((request, response) => {
    if (!binding.handleRequest(request, response)) response.end("other-capability");
  });
  await binding.open();
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const address = http.address();
  if (!address || typeof address === "string") throw new Error("Expected TCP address");
  const { request } = await import("node:http");
  const upload = request(`http://127.0.0.1:${address.port}/api/v1/projects/get`, {
    method: "POST",
    headers: { "content-type": "application/json" },
  });
  const received = once(http, "request");
  const response = once(upload, "response");
  upload.write('{"id":"partial"');
  try {
    await received;
    await binding.close();
    const [rejected] = await response;
    expect(rejected.statusCode).toBe(503);
    rejected.resume();
    expect(http.listening).toBe(true);
    expect(await (await fetch(`http://127.0.0.1:${address.port}/other`)).text()).toBe(
      "other-capability",
    );
  } finally {
    upload.destroy();
    await binding.close();
    http.closeAllConnections();
    await new Promise<void>((resolve) => http.close(() => resolve()));
  }
});

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

// Observe browser-owned headers from the accepted installed Worker; no ticket or product mutation.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(root, ".controller/reports/server-saas.extension-auth-001-origin");
const profile = resolve(output, "profile");
await mkdir(output, { recursive: true });
const observed = [];
const record = (req, transport) =>
  observed.push({
    transport,
    method: req.method,
    path: req.url,
    origin: req.headers.origin ?? null,
    host: req.headers.host,
    fetchSite: req.headers["sec-fetch-site"] ?? null,
    fetchMode: req.headers["sec-fetch-mode"] ?? null,
  });
const server = createServer((req, res) => {
  record(req, "fetch");
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end("{}");
});
server.on("upgrade", (req, socket) => {
  record(req, "websocket");
  socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const port = server.address().port;
let context;
try {
  context = await chromium.launchPersistentContext(profile, {
    channel: "chrome",
    headless: true,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging"],
  });
  const browser = context.browser();
  assert(browser);
  const cdp = await browser.newBrowserCDPSession();
  const installation = await cdp.send("Extensions.loadUnpacked", { path: resolve(root, "dist") });
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${installation.id}/sidepanel/index.html`);
  const worker =
    context.serviceWorkers().find((item) => item.url().includes(installation.id)) ??
    (await context.waitForEvent("serviceworker", { timeout: 5000 }));
  assert(worker.url().includes(installation.id));
  const result = await worker.evaluate(
    async ({ port }) => {
      const socket = await new Promise((done) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/client`);
        const timer = setTimeout(() => {
          ws.close();
          done("timeout");
        }, 5000);
        ws.onerror = () => {
          clearTimeout(timer);
          done("rejected-after-observation");
        };
      });
      const response = await fetch(`http://127.0.0.1:${port}/extension-ticket-observation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
      });
      return { origin: location.origin, socket, fetchStatus: response.status };
    },
    { port },
  );
  const fingerprints = {};
  for (const file of ["manifest.json", "service-worker.js"]) {
    const bytes = await readFile(resolve(root, "dist", file));
    fingerprints[file] = {
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  }
  const evidence = {
    observedAt: new Date().toISOString(),
    browserVersion: browser.version(),
    installation,
    workerUrl: worker.url(),
    diagnostic:
      "New WebSocket and fetch evaluated in installed Worker; no product patch or authentication",
    result,
    observed,
    fingerprints,
  };
  await writeFile(resolve(output, "result.json"), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(JSON.stringify(evidence, null, 2));
} finally {
  await context?.close();
  await new Promise((done) => server.close(done));
  await rm(profile, { recursive: true, force: true });
}

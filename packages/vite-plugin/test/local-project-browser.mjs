/** @aiPurpose Exercise real API registration, React/Vite producer, late Server startup, restart and production exclusion. */
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import { WebSocket } from "ws";
import { createMultiProjectApplication } from "../../api/dist/index.js";
import {
  initializeLocalProject,
  projectRegistration,
  registerLocalProject,
} from "../../api/dist/projects/node.js";
import { createProjectDirectoryClient } from "../../api/dist/projects/client.js";
import { debugToolsPlugin } from "../dist/index.js";

const workspace = fileURLToPath(
  new URL("../../../../.tools/inspection-development/", import.meta.url),
);
const example = resolve(workspace, "../../examples/admin");
const require = createRequire(join(example, "package.json"));
const { createServer, build } = await import(pathToFileURL(require.resolve("vite")));
const react = (await import(pathToFileURL(require.resolve("@vitejs/plugin-react")))).default;
const fixture = await mkdtemp(fileURLToPath(new URL("../tmp-local-project-", import.meta.url)));
const apiPort = await unusedPort(),
  vitePort = await unusedPort();
const origin = `http://127.0.0.1:${apiPort}`;
const pageOrigin = `http://127.0.0.1:${vitePort}`;
const registryPath = join(fixture, "registry.json");
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.PLAYWRIGHT_CHROME_EXECUTABLE ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
let host, vite;
const evidence = [];
const checkpoints = [];
const evidenceDirectory = process.env.DAI_LOCAL_PROJECT_EVIDENCE
  ? resolve(process.env.DAI_LOCAL_PROJECT_EVIDENCE)
  : undefined;
if (evidenceDirectory) await mkdir(evidenceDirectory, { recursive: true });
async function checkpoint(page, name, code) {
  const node = page.locator("[data-dancingai-project-status]");
  await poll(async () => (await node.getAttribute("data-code")) === code);
  const observation = {
    name,
    code,
    state: await node.getAttribute("data-state"),
    text: await node.textContent(),
  };
  assert.ok(observation.text.length > 0);
  if (evidenceDirectory) {
    await page.screenshot({ path: join(evidenceDirectory, name + ".png") });
    observation.screenshot = name + ".png";
  }
  checkpoints.push(observation);
  return observation;
}
const originalNodeEnv = process.env.NODE_ENV;
try {
  await symlink(join(example, "node_modules"), join(fixture, "node_modules"), "dir");
  await mkdir(join(fixture, "src"));
  await writeFile(
    join(fixture, "index.html"),
    '<html><head><title>Real project</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
  );
  await writeFile(
    join(fixture, "src/main.tsx"),
    'import React from "react";import {createRoot} from "react-dom/client";import {App} from "./App";createRoot(document.getElementById("root")!).render(<App/>);',
  );
  const appSource = (label) =>
    `import {useState} from "react";export function App(){const [count,setCount]=useState(0);return <main><h1>${label}</h1><button onClick={()=>setCount(count+1)}>Count {count}</button></main>}`;
  await writeFile(join(fixture, "src/App.tsx"), appSource("Business works"));
  const project = await initializeLocalProject({
    projectRoot: fixture,
    name: "Real project",
    runtimeOrigins: [pageOrigin],
  });
  const registration = projectRegistration({
    origin,
    descriptorPath: project.descriptorPath,
  });
  const config = {
    root: fixture,
    configFile: false,
    cacheDir: join(fixture, ".vite"),
    logLevel: "error",
    optimizeDeps: { include: ["react", "react-dom/client"] },
    resolve: { dedupe: ["react", "react-dom"] },
    plugins: [react(), debugToolsPlugin({ localProject: { registration } })],
    server: {
      host: "127.0.0.1",
      port: vitePort,
      strictPort: true,
      fs: { allow: [resolve(workspace, "../..")] },
    },
  };
  vite = await createServer(config);
  await vite.listen();
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(pageOrigin + "/first");
  await page.getByRole("button", { name: "Count 0" }).click();
  await page.getByRole("button", { name: "Count 1" }).waitFor();
  assert.notEqual(
    await page.locator("[data-dancingai-project-status]").getAttribute("data-state"),
    "connected",
  );
  const offline = await checkpoint(page, "server-offline", "unavailable");
  assert.match(offline.text, /启动.*Server/);
  evidence.push(
    "business React renders/interacts while shared Server is absent with actionable unavailable diagnosis",
  );

  host = await createMultiProjectApplication({ registryPath, port: apiPort });
  await host.start();
  const directory = createProjectDirectoryClient({
    origin,
    fetch: (input, init) => {
      const request = new Request(input, init);
      const headers = new Headers(request.headers);
      headers.set("origin", origin);
      return fetch(new Request(request, { headers }));
    },
  });
  await poll(
    async () =>
      (await directory.list()).projects[0]?.pages?.[0]?.presence?.componentReadiness === "ready",
  );
  const first = (await directory.list()).projects[0];
  await page.locator('[data-dancingai-project-status][data-state="connected"]').waitFor();
  assert.equal(first.projectId, project.descriptor.projectId);
  assert.equal(first.pages[0].presence.url, pageOrigin + "/first");
  assert.ok(first.pages[0].presence.capabilities.includes("component-index"));
  evidence.push("late Server startup registers project and real React capability becomes ready");

  const inspector = new WebSocket(origin.replace("http:", "ws:") + first.clientPath, { origin });
  await once(inspector, "open");
  const searchReply = once(inspector, "message");
  inspector.send(
    JSON.stringify({
      id: "real-components",
      type: "request",
      method: "search_components",
      sessionId: first.sessions[0].id,
      params: { text: "App" },
    }),
  );
  const search = JSON.parse((await searchReply)[0].toString());
  assert.equal(search.ok, true, JSON.stringify(search));
  assert.ok(search.result.components.length > 0);
  inspector.close();
  evidence.push("actual shared API forwards component search to real Vite React producer");

  await page.evaluate(() => {
    history.pushState({}, "", "/next");
    document.title = "Next route";
  });
  await poll(
    async () => (await directory.list()).projects[0]?.pages?.[0]?.presence?.route === "/next",
  );
  await writeFile(join(fixture, "src/App.tsx"), appSource("Updated by HMR"));
  await page.getByRole("heading", { name: "Updated by HMR" }).waitFor();
  await page.getByRole("button", { name: "Count 1" }).waitFor();
  assert.equal((await directory.list()).projects[0].sessions[0].id, first.sessions[0].id);
  evidence.push("SPA route presence and normal React HMR preserve current session/business state");

  await host.close();
  await host.whenClosed();
  host = undefined;
  await poll(
    async () =>
      (await page.locator("[data-dancingai-project-status]").getAttribute("data-state")) !==
      "connected",
  );
  await page.getByRole("button", { name: "Count 1" }).click();
  await page.getByRole("button", { name: "Count 2" }).waitFor();
  host = await createMultiProjectApplication({ registryPath, port: apiPort });
  await host.start();
  await poll(async () => {
    const current = (await directory.list()).projects[0];
    return (
      current?.sessions.length === 1 && current.pages?.[0]?.presence?.componentReadiness === "ready"
    );
  });
  const second = (await directory.list()).projects[0];
  assert.notEqual(second.instanceId, first.instanceId);
  assert.notEqual(second.sessions[0].id, first.sessions[0].id);
  assert.equal(second.projectId, first.projectId);
  assert.equal(second.pages[0].presence.route, "/next");
  await page.getByRole("button", { name: "Count 2" }).waitFor();
  evidence.push(
    "Server-only restart automatically reacquires fresh scoped endpoint/session without page or Vite restart",
  );

  const snapshot = await directory.list();
  await directory.remove(second.projectId, snapshot.instanceId);
  await poll(
    async () =>
      (await page.locator("[data-dancingai-project-status]").getAttribute("data-state")) !==
      "connected",
  );
  const removed = await checkpoint(page, "project-removed", "removed");
  assert.match(removed.text, /显式恢复/);
  await page.setViewportSize({ width: 360, height: 640 });
  await checkpoint(page, "project-removed-narrow", "removed");
  const statusBox = await page.locator("[data-dancingai-project-status]").boundingBox();
  assert.ok(statusBox.x >= 0 && statusBox.x + statusBox.width <= 360);
  await page.setViewportSize({ width: 1280, height: 720 });
  await new Promise((resolve) => setTimeout(resolve, 1200));
  assert.equal((await directory.list()).projects.length, 0);
  evidence.push(
    "removed tombstone is visible with explicit restore instruction and resists automatic re-registration",
  );
  const restored = await registerLocalProject({
    origin,
    descriptorPath: project.descriptorPath,
    restore: true,
  });
  await page.locator('[data-dancingai-project-status][data-state="connected"]').waitFor();
  assert.notEqual(restored.instanceId, second.instanceId);
  await checkpoint(page, "explicit-restore-connected", "");
  evidence.push("explicit Node restore reconnects the same page/project to a fresh session");

  const descriptorText = await readFile(project.descriptorPath, "utf8");
  const conflicting = JSON.parse(descriptorText);
  conflicting.application.workbench.journalDirectory = "inspection";
  await writeFile(project.descriptorPath, JSON.stringify(conflicting));
  await host.close();
  await host.whenClosed();
  host = await createMultiProjectApplication({ registryPath, port: apiPort });
  await host.start();
  const conflict = await checkpoint(page, "configuration-conflict", "conflict");
  assert.match(conflict.text, /配置冲突/);
  assert.doesNotMatch(conflict.text, /显式恢复/);
  await writeFile(project.descriptorPath, descriptorText);
  await page.locator('[data-dancingai-project-status][data-state="connected"]').waitFor();
  evidence.push(
    "real descriptor directory overlap stays conflict, fixing original config reconnects without restore",
  );

  await host.close();
  await host.whenClosed();
  const store = join(fixture, ".harness", "feedback");
  await rename(store, store + "-unavailable");
  host = await createMultiProjectApplication({ registryPath, port: apiPort });
  await host.start();
  const unavailable = await checkpoint(page, "original-store-unavailable", "project-unavailable");
  assert.match(unavailable.text, /原数据目录/);
  await assert.rejects(readFile(join(store, "metadata.sqlite")), { code: "ENOENT" });
  await rename(store + "-unavailable", store);
  await page.locator('[data-dancingai-project-status][data-state="connected"]').waitFor();
  await checkpoint(page, "original-store-recovered", "");
  evidence.push(
    "missing original store has its own recovery step and never initializes a replacement; restoring it reconnects",
  );
  await page.getByRole("button", { name: "Count 2" }).waitFor();
  assert.deepEqual(errors, []);
  await page.close();
  await vite.close();
  vite = undefined;
  process.env.NODE_ENV = "production";
  const buildResult = await build({
    ...config,
    plugins: [
      react(),
      debugToolsPlugin({
        localProject: {
          registration: {
            readProject() {
              throw new Error("production read");
            },
            connect() {
              throw new Error("production connect");
            },
          },
        },
      }),
    ],
    build: { write: false },
  });
  const text = (Array.isArray(buildResult) ? buildResult : [buildResult])
    .flatMap((result) => result.output ?? [])
    .map((output) => (output.type === "chunk" ? output.code : String(output.source)))
    .join("\n");
  const leaked = text.match(
    /@dancingai|dancingai-project-status|local-project|runtimeUrl|__dancingaiUseSiteId/,
  );
  assert.equal(
    leaked?.[0],
    undefined,
    leaked ? text.slice(Math.max(0, leaked.index - 100), leaked.index + 150) : undefined,
  );
  evidence.push(
    "production output excludes Runtime/status/registration and never reads project metadata",
  );
  if (evidenceDirectory)
    await writeFile(
      join(evidenceDirectory, "result.json"),
      JSON.stringify({ passed: true, evidence, checkpoints }, null, 2) + "\n",
    );
  console.log(JSON.stringify({ passed: true, evidence, checkpoints }, null, 2));
} finally {
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
  await browser.close();
  await vite?.close();
  if (host) {
    await host.close();
    await host.whenClosed();
  }
  await rm(fixture, { recursive: true, force: true });
}
async function unusedPort() {
  const server = createHttpServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
async function poll(read) {
  const until = Date.now() + 30000;
  while (Date.now() < until) {
    try {
      if (await read()) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Timed out waiting for real integration state");
}

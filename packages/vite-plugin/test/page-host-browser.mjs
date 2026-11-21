/** @aiPurpose Verify public build integration, optional real host composition and cleanup in isolated Chrome. */
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import {
  beginPagePick,
  installPageControlProbe,
  verifyPageControlJourney,
} from "../../page/test/inspection-ui/control/browser-journey.mjs";
import {
  DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
  DOCUMENT_ASSOCIATION_MESSAGES,
} from "../../inspection-contracts/dist/protocol/index.js";
import { createLocalInspectionBinding } from "../../api/dist/inspection/server/index.js";
import { debugToolsPlugin } from "../dist/index.js";

const workspace = fileURLToPath(new URL("../../../../.tools/inspection-development/", import.meta.url));
const example = join(workspace, "examples/react-basic");
const require = createRequire(join(example, "package.json"));
const { createServer, build } = await import(pathToFileURL(require.resolve("vite")));
const react = require("@vitejs/plugin-react");
const fixture = await mkdtemp(join(example, "inspection-integration-"));
const binding = createLocalInspectionBinding({ projectId: "browser-integration" });
const http = createHttpServer((req, res) => {
  if (!binding.handleRequest(req, res)) res.writeHead(404).end();
});
http.on("upgrade", (req, socket, head) => {
  if (!binding.handleUpgrade(req, socket, head)) socket.destroy();
});
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.PLAYWRIGHT_CHROME_EXECUTABLE ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const evidence = [];
let vite;
try {
  await mkdir(join(fixture, "src"));
  await writeFile(
    join(fixture, "index.html"),
    '<html><head><title>Inspection integration</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
  );
  await writeFile(
    join(fixture, "src/main.tsx"),
    'import React from "react"; import {createRoot} from "react-dom/client"; import {App} from "./App"; createRoot(document.getElementById("root")!).render(<App/>);',
  );
  await writeFile(
    join(fixture, "src/App.tsx"),
    'import {useState} from "react"; export function App(){const [count,setCount]=useState(0);return <main><h1>Observed business</h1><button onClick={()=>setCount(count+1)}>Business count {count}</button></main>}',
  );
  await writeFile(join(fixture, "src/host.ts"), hostSource("first"));
  if (process.env.INSPECTION_FEATURE_CAPTURE === "1") await writeFile(join(fixture, "src/screenshot.ts"), 'export { default } from "@dancingai/inspection-page/screenshot-provider";');
  await binding.open();
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const serverUrl = `ws://127.0.0.1:${http.address().port}/runtime`;
  process.env.DANCINGAI_E2E_INSTALLATION_ORACLE = "1";
  const config = (entry) => ({
    root: fixture,
    cacheDir: join(
      fixture,
      "node_modules/.vite",
      entry === undefined ? "none" : entry.replaceAll(/[^a-z0-9]/gi, "_"),
    ),
    configFile: false,
    optimizeDeps: {
      include: ["react", "react-dom/client", ...(entry?.startsWith("@") ? [entry] : [])],
    },
    resolve: { dedupe: ["react", "react-dom"] },
    logLevel: "error",
    plugins: [
      react(),
      debugToolsPlugin({
        serverUrl,
        projectId: "browser-integration",
        ...(entry === undefined ? {} : { reviewPageHostEntry: entry }),
        ...(process.env.INSPECTION_FEATURE_CAPTURE === "1" && entry === "@dancingai/inspection-page" ? {screenshotProviderEntry: "/src/screenshot.ts"} : {}),
      }),
    ],
    server: { host: "127.0.0.1", port: 0, fs: { allow: [resolve(workspace, "../..")] } },
  });
  for (const entry of [
    undefined,
    "@dancingai/inspection-page",
    "@dancingai/inspection-page",
    "/src/host.ts",
  ]) {
    vite = await createServer(config(entry));
    await vite.listen();
    const page = await browser.newPage();
    if (entry !== undefined) await installPageControlProbe(page);
    const errors = [];
    const requests = [];
    page.on("pageerror", (e) => errors.push(e.stack));
    page.on("request", (r) => requests.push(r.url()));
    const url = `http://127.0.0.1:${vite.httpServer.address().port}`;
    try {
      // Exact activation still cannot invent an omitted host.
      await page.goto(url + "/?dancingai=true");
      await page.waitForFunction(async () => {
        const { dancingAiE2eInstallationOracle: o } = await import(
          "/@id/__x00__virtual:dancingai-e2e-installation-oracle"
        );
        return (await o.identityReady).status === "committed";
      });
      await poll(() => binding.inspection.listSessions().length === 1);
      const session = binding.inspection.listSessions()[0];
      assert.equal(session.projectId, "browser-integration");
      assert.equal(session.appName, "Inspection integration");
      const challenge = { challengeId: "0123456789abcdef0123456789abcdef", issuedAt: Date.now() };
      await page.evaluate(
        ({ challenge, messages, version }) =>
          new Promise((done, reject) => {
            const timer = setTimeout(() => {
              window.removeEventListener("message", observed);
              reject(new Error("Document challenge was not observed"));
            }, 3000);
            function observed(event) {
              if (
                event.source === window &&
                event.origin === location.origin &&
                event.data?.type === messages.observed &&
                event.data.challengeId === challenge.challengeId
              ) {
                clearTimeout(timer);
                window.removeEventListener("message", observed);
                done(undefined);
              }
            }
            window.addEventListener("message", observed);
            window.postMessage(
              { type: messages.challenge, version, ...challenge },
              location.origin,
            );
          }),
        {
          challenge,
          messages: DOCUMENT_ASSOCIATION_MESSAGES,
          version: DOCUMENT_ASSOCIATION_BRIDGE_VERSION,
        },
      );
      const proof = await binding.inspection.callRuntime(
        session.id,
        "prove_runtime_document",
        challenge,
      );
      assert.deepEqual(proof, {
        status: "matched",
        projectId: "browser-integration",
        sessionId: session.id,
        ...challenge,
      });
      const snapshot = await binding.inspection.callRuntime(session.id, "get_page_snapshot", {
        limit: 100,
      });
      assert(
        snapshot.components.some(
          (c) =>
            c.displayName === "App" &&
            c.source?.file === "src/main.tsx" &&
            c.useSiteId.startsWith("dus_"),
        ),
      );
      let foundState = false;
      const states = [];
      for (const component of snapshot.components) {
        const state = await binding.inspection.callRuntime(session.id, "get_component_state", {
          componentId: component.id,
        });
        states.push(state);
        if (state.status === "found" && state.snapshot?.hooks?.length) foundState = true;
      }
      assert(
        foundState,
        "Named state must be callable through public RPC: " + JSON.stringify({ snapshot, states }),
      );
      await page.getByRole("button", { name: "Business count 0", exact: true }).click();
      await page.getByRole("button", { name: "Business count 1", exact: true }).waitFor();
      if (entry === undefined) {
        assert.equal(await page.locator("[data-dancingai-review-control-host]").count(), 0);
        assert(!requests.some((u) => u.includes("devtools-web")));
      } else if (entry.startsWith("@")) {
        await page.locator("[data-dancingai-review-control-host]").waitFor();
        if (entry === "@dancingai/inspection-page") {
          assert(
            !requests.some((u) => u.includes("devtools-web")),
            "Independent host must not request DevTools",
          );
          assert.equal(
            await page.evaluate(() =>
              globalThis.inspectionClosedRoots.some((root) =>
                root.querySelector('[data-dai-action="open-devtools"]'),
              ),
            ),
            false,
          );
        }
        evidence.push(
          await verifyPageControlJourney(
            page,
            session,
            binding,
            entry === "@dancingai/inspection-page"
              ? process.env.INSPECTION_FEATURE_SCREENSHOT
              : undefined,
          ),
        );
      } else {
        await page.locator('[data-test-host="first"]').waitFor();
        const originalSession = session.id;
        await beginPagePick(page);
        await writeFile(join(fixture, "src/host.ts"), hostSource("second"));
        await page.locator('[data-test-host="second"]').waitFor();
        assert.equal(await page.locator("[data-test-host]").count(), 1);
        assert.equal(
          binding.inspection.listSessions()[0].id,
          originalSession,
          "Host replacement must preserve Runtime session",
        );
        assert.deepEqual(await page.evaluate(() => globalThis.hostEvidence), {
          evaluated: 2,
          mounted: 2,
          disposed: 1,
        });
        await beginPagePick(page);
        await page.evaluate(async () => {
          const lifecycle = await import("/@id/__x00__virtual:dancingai-page-host-lifecycle");
          lifecycle.notifyPageHostPruned();
        });
        assert.equal(await page.locator("[data-test-host]").count(), 0);
        assert.equal(await page.evaluate(() => globalThis.hostEvidence.disposed), 2);
        assert.equal(await page.locator("[data-dancingai-review-control-host]").count(), 0);
        await page.getByRole("button", { name: "Business count 1", exact: true }).click();
        await page.getByRole("button", { name: "Business count 2", exact: true }).waitFor();
        assert.equal(binding.inspection.listSessions()[0].id, originalSession);
      }
      assert.deepEqual(errors, [], String(entry));
      evidence.push({
        entry: entry ?? null,
        components: snapshot.components.length,
        stateRpc: true,
        documentProof: "matched",
        projectId: session.projectId,
        appName: session.appName,
        businessInteraction: true,
        hostHmr: entry === "/src/host.ts",
      });
      // Explicit disabling must not evaluate an explicitly selected terminal host.
      if (entry !== undefined) {
        requests.length = 0;
        await page.goto(url + "/?dancingai=false");
        await page.getByText("Observed business").waitFor();
        assert.equal(
          await page.locator("[data-dancingai-review-control-host],[data-test-host]").count(),
          0,
        );
        assert.equal(await page.evaluate(() => globalThis.hostEvidence), undefined);
        assert(!requests.some((u) => u.includes("devtools-web")));
      }
    } catch (error) {
      console.error(JSON.stringify({entry, url: page.url(), errors}, null, 2));
      throw error;
    } finally {
      await page.close();
      await vite.close();
      vite = undefined;
      await poll(() => binding.inspection.listSessions().length === 0);
    }
  }
  const production = await build({
    ...config("/src/host.ts"),
    build: { write: false, sourcemap: true },
  });
  const outputs = (Array.isArray(production) ? production : [production]).flatMap((v) => v.output);
  const code = outputs
    .filter((v) => v.type === "chunk")
    .map((v) => v.code)
    .join("\n");
  assert(
    !/installDebugTools|virtual:dancingai|data-test-host|hostEvidence|__dancingaiUseSiteId/.test(
      code,
    ),
  );
  for (const output of outputs.filter((v) => v.fileName.endsWith(".map")))
    assert(!Object.hasOwn(JSON.parse(String(output.source)), "sourcesContent"));
  const serving = createHttpServer((req, res) => {
    const output = outputs.find(
      (v) => v.fileName === (req.url === "/" ? "index.html" : req.url.slice(1)),
    );
    if (!output) return res.writeHead(404).end();
    if (output.fileName.endsWith(".js")) res.setHeader("content-type", "text/javascript");
    res.end(output.type === "chunk" ? output.code : output.source);
  });
  serving.listen(0, "127.0.0.1");
  await once(serving, "listening");
  const page = await browser.newPage();
  const sockets = [];
  page.on("websocket", (s) => sockets.push(s.url()));
  try {
    await page.goto(`http://127.0.0.1:${serving.address().port}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Business count 0" }).waitFor();
    assert.deepEqual(sockets, []);
  } finally {
    await page.close();
    await new Promise((r) => serving.close(r));
  }
  console.log(
    JSON.stringify(
      { evidence, production: { renders: true, debugCode: false, sockets: 0 } },
      null,
      2,
    ),
  );
} finally {
  await vite?.close();
  await browser.close();
  await binding.close();
  await new Promise((r) => http.close(r));
  await rm(fixture, { recursive: true, force: true });
}

function hostSource(label) {
  return `import {mountInspectionPage} from "@dancingai/inspection-page";globalThis.hostEvidence ??= {evaluated:0,mounted:0,disposed:0};globalThis.hostEvidence.evaluated++;export default function mount(bridge,options){globalThis.hostEvidence.mounted++;const mount=mountInspectionPage(bridge,options);mount.element.dataset.testHost=${JSON.stringify(label)};let disposed=false;return {...mount,dispose(){if(disposed)return;disposed=true;globalThis.hostEvidence.disposed++;mount.dispose()}};}`;
}
async function poll(check) {
  for (let n = 0; n < 100; n++) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert(check(), "Timed out waiting for binding lifecycle");
}

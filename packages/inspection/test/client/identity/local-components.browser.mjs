/** Real public Client + React consumer with offline transport and production exclusion. */
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { debugToolsPlugin } from "../../../../vite-plugin/dist/index.js";

const repository = fileURLToPath(new URL("../../../../../", import.meta.url));
const client = join(repository, "capabilities/inspection/client");
const require = createRequire(join(repository, ".tools/inspection-development/package.json"));
const viteRequire = createRequire(
  join(repository, "capabilities/inspection/vite-plugin/package.json"),
);
const reactRequire = createRequire(
  join(repository, "capabilities/inspection/workspace/package.json"),
);
const { chromium, expect } = require("@playwright/test");
const { createServer, build: buildVite } = await import(pathToFileURL(viteRequire.resolve("vite")));
const { build: bundle } = createRequire(viteRequire.resolve("vite"))("esbuild");
const fixture = await mkdtemp(join(client, ".local-components-"));
const evidence = await mkdtemp(join(tmpdir(), "inspection-local-components-"));
let vite, browser;
const checks = [],
  errors = [];
const previousNodeEnv = process.env.NODE_ENV;
try {
  await mkdir(join(fixture, "src"));
  await bundle({
    entryPoints: [join(client, "dist/index.js")],
    outfile: join(fixture, "client.js"),
    bundle: true,
    format: "esm",
    platform: "browser",
    logLevel: "error",
  });
  await writeFile(
    join(fixture, "index.html"),
    '<!doctype html><title>Original Client local observation</title><style>body{font:18px sans-serif;padding:32px}button,input{font:inherit;margin:12px}section{border:1px solid #789;padding:12px;margin:12px}</style><div id="root"></div><iframe id="other" src="about:blank"></iframe><script type="module" src="/src/boot.ts"></script>',
  );
  await writeFile(
    join(fixture, "src/boot.ts"),
    `
if (import.meta.env.DEV) {
  const { getActiveDebugTools, installDebugTools } = await import('@dancingai/inspection/client');
  const { definitionSource } = await import('virtual:dancingai-definitions');
  const sourceListeners = new Set(); let override;
  const source = { getSnapshot: () => override ?? definitionSource.getSnapshot(), subscribe(listener) {
    sourceListeners.add(listener); const off = definitionSource.subscribe(listener);
    return () => { sourceListeners.delete(listener); off(); };
  } };
  const mode = new URL(location.href).searchParams.get('mode');
  const options = mode === 'socket' ? { serverUrl: 'ws://127.0.0.1:9/runtime', appName: 'lease-fixture', definitionSource: source }
    : { definitionSource: source, localProject: { projectId: 'lease-fixture', appName: 'Lease fixture', connect: async () => { throw new Error('Deliberately offline'); } } };
  const absent = getActiveDebugTools() === undefined;
  const instance = installDebugTools(options);
  const lease = instance.acquireLocalComponents(document);
  window.observation = { absent, instance, lease, getActiveDebugTools, installDebugTools, options, statuses: [], readyRejected: false,
    changeDefinitions() { const current = source.getSnapshot(); override = { ...current, generation: current.generation + 100 }; for (const listener of sourceListeners) listener(override); },
  };
  lease.subscribe(() => window.observation.statuses.push(lease.getSnapshot().status));
  instance.ready.catch(() => { window.observation.readyRejected = true; });
}
await import('./App.js');
`,
  );
  await writeFile(
    join(fixture, "src/App.tsx"),
    `
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
function Row({ name }) { const [count, setCount] = useState(0); return <section data-row={name}><h2>{name}</h2><button onClick={() => setCount(count+1)}>{name}: {count}</button><input aria-label={name+' text'} /></section>; }
function App() { const [shown, setShown] = useState(true); return <main><h1>Original Client observation</h1>{shown && ['Alpha','Beta'].map(name => <Row key={name} name={name}/>)}<button id="toggle" onClick={() => setShown(!shown)}>Toggle rows</button></main>; }
createRoot(document.getElementById('root')).render(<App/>);
`,
  );
  const config = {
    configFile: false,
    logLevel: "error",
    root: fixture,
    cacheDir: join(fixture, "cache"),
    resolve: {
      dedupe: ["react", "react-dom"],
      alias: {
        "@dancingai/inspection/client": join(fixture, "client.js"),
        react: dirname(reactRequire.resolve("react/package.json")),
        "react-dom": dirname(reactRequire.resolve("react-dom/package.json")),
      },
    },
    esbuild: { jsx: "automatic" },
    optimizeDeps: {
      noDiscovery: true,
      include: ["react", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime"],
    },
    plugins: [
      debugToolsPlugin({
        inject: { runtimeEntry: false },
        wrapper: false,
        include: ["src/**/*.tsx"],
        exclude: [],
      }),
    ],
  };
  vite = await createServer({
    ...config,
    server: { host: "127.0.0.1", port: 0, fs: { allow: [repository] } },
  });
  await vite.listen();
  browser = await chromium.launch({
    headless: false,
    executablePath:
      process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  });
  const context = await browser.newContext({ viewport: { width: 1050, height: 780 } });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
  await page.goto(origin);
  await page.waitForLoadState("networkidle");
  await expect(async () => {
    expect(await page.evaluate(() => window.observation?.lease?.getSnapshot().status)).toBe(
      "ready",
    );
  }).toPass();
  await expect.poll(() => page.evaluate(() => window.observation?.readyRejected)).toBe(true);
  const original = await page.evaluate(() => {
    const o = window.observation,
      snapshot = o.lease.getSnapshot(),
      rows = snapshot.records.filter((record) => record.displayName === "Row");
    return {
      absent: o.absent,
      discovered: o.getActiveDebugTools() === o.instance,
      rows,
      repeated: o.installDebugTools({ appName: "ignored" }) === o.instance,
      otherDocumentRefused:
        o.instance.acquireLocalComponents(document.querySelector("iframe").contentDocument) ===
        undefined,
      foreignElement: o.lease.resolveComponentFromElement(
        document.querySelector("iframe").contentDocument.body,
      ).status,
    };
  });
  assert.equal(original.absent, true);
  assert.equal(original.discovered, true);
  assert.equal(original.repeated, true);
  assert.equal(original.otherDocumentRefused, true);
  assert.equal(original.foreignElement, "not-found");
  assert.equal(original.rows.length, 2);
  assert.notEqual(original.rows[0].id, original.rows[1].id);
  assert.equal(original.rows[0].useSiteId, original.rows[1].useSiteId);
  assert.match(original.rows[0].source.file, /src\/App\.tsx$/);
  checks.push(
    "offline original producer; public discovery; singleton reuse; exact Document; two instances at one JSX use-site",
  );
  await page.getByRole("button", { name: "Alpha: 0" }).click();
  await expect(page.getByRole("button", { name: "Alpha: 1" })).toBeVisible();
  await page.getByRole("textbox", { name: "Alpha text" }).fill("Native input still works");
  await expect
    .poll(() => page.evaluate(() => window.observation.lease.getSnapshot().status))
    .toBe("ready");
  const geometry = await page.evaluate(() => {
    const o = window.observation,
      resolved = o.lease.resolveComponentFromElement(
        document.querySelector('[data-row="Alpha"] button'),
      );
    if (resolved.status !== "ok") return resolved;
    const boxes = [],
      result = o.lease.withComponentDomRoots(resolved.value.id, (root) => {
        root.scrollIntoView({ block: "nearest" });
        const r = root.getBoundingClientRect();
        boxes.push({
          width: r.width,
          height: r.height,
          sameDocument: root.ownerDocument === document,
        });
      });
    return { status: result.status, boxes, id: resolved.value.id };
  });
  assert.equal(geometry.status, "ok");
  assert(geometry.boxes.length > 0);
  assert(geometry.boxes.every((box) => box.width > 0 && box.height > 0 && box.sameDocument));
  checks.push(
    "ordinary button/input events; original Element association; synchronous same-Document geometry/reveal",
  );
  await page.screenshot({ path: join(evidence, "observation.png"), fullPage: true });
  const transition = await page.evaluate(() => {
    const o = window.observation,
      before = o.lease.getSnapshot();
    o.changeDefinitions();
    return { before: before.definitionGeneration, during: o.lease.getSnapshot() };
  });
  assert.equal(transition.during.status, "pending");
  assert.deepEqual(transition.during.records, []);
  await expect
    .poll(() => page.evaluate(() => window.observation.lease.getSnapshot().status))
    .toBe("ready");
  assert(
    await page.evaluate(
      (before) => window.observation.lease.getSnapshot().definitionGeneration > before,
      transition.before,
    ),
  );
  await page.getByRole("button", { name: "Toggle rows" }).click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const snapshot = window.observation.lease.getSnapshot();
        return (
          snapshot.status === "ready" &&
          snapshot.records.filter((record) => record.displayName === "Row").length === 0
        );
      }),
    )
    .toBe(true);
  checks.push(
    "definition replacement withdraws old records synchronously; original commit removes unmounted instances",
  );
  const cleanup = await page.evaluate(() => {
    const o = window.observation,
      sibling = o.instance.acquireLocalComponents(document);
    o.lease.dispose();
    const borrowedOnly =
      sibling.getSnapshot().status === "ready" && o.getActiveDebugTools() === o.instance;
    o.instance.dispose();
    const oldStatus = sibling.getSnapshot().status,
      absent = o.getActiveDebugTools() === undefined;
    const next = o.installDebugTools(o.options),
      nextLease = next.acquireLocalComponents(document);
    const replaced =
      next !== o.instance && nextLease !== sibling && sibling.getSnapshot().status === "revoked";
    next.dispose();
    return { borrowedOnly, oldStatus, absent, replaced };
  });
  assert.deepEqual(cleanup, {
    borrowedOnly: true,
    oldStatus: "revoked",
    absent: true,
    replaced: true,
  });
  checks.push(
    "borrower release preserves Client; Client disposal revokes siblings; replacement never revives old leases",
  );
  await page.goto(`${origin}/?mode=socket`);
  await expect.poll(() => page.evaluate(() => window.observation?.readyRejected)).toBe(true);
  await expect
    .poll(() => page.evaluate(() => window.observation.lease.getSnapshot().status))
    .toBe("ready");
  await page.evaluate(() => window.observation.instance.dispose());
  checks.push("explicit local WebSocket failure leaves component observation independent");
  assert.deepEqual(errors, []);
  // Vite serve and build share this process; restore the normal build environment.
  process.env.NODE_ENV = "production";
  const output = await buildVite({
    ...config,
    plugins: [debugToolsPlugin({ inject: { runtimeEntry: false }, wrapper: false })],
    build: { write: false, minify: false, target: "esnext" },
  });
  const artifacts = (Array.isArray(output) ? output : [output]).flatMap((result) => result.output);
  const production = artifacts
    .map((item) => (item.type === "chunk" ? item.code : String(item.source)))
    .join("\n");
  assert(
    !/acquireLocalComponents|@dancingai|virtual:dancingai|dus_[a-f0-9]{32}|data-dai-/i.test(
      production,
    ),
  );
  checks.push(
    "production build contains ordinary app and excludes Client/local lease/instrumentation",
  );
  await writeFile(
    join(evidence, "result.json"),
    JSON.stringify({ status: "passed", checks, errors, original, geometry, cleanup }, null, 2),
  );
  console.log(JSON.stringify({ status: "passed", evidence, checks }, null, 2));
} catch (error) {
  await writeFile(
    join(evidence, "result.json"),
    JSON.stringify({ status: "failed", checks, errors, error: String(error) }, null, 2),
  );
  console.error(JSON.stringify({ evidence, checks, errors }));
  throw error;
} finally {
  if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = previousNodeEnv;
  await browser?.close();
  await vite?.close();
  await rm(fixture, { recursive: true, force: true });
}

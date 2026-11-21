/** Real public automation over original Client + React, with independent native browser controls. */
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
const fixture = await mkdtemp(join(client, ".component-automation-"));
const evidence = await mkdtemp(join(tmpdir(), "inspection-component-automation-"));
let vite, browser;
const checks = [],
  errors = [];
const previousNodeEnv = process.env.NODE_ENV;
try {
  await mkdir(join(fixture, "src"));
  await bundle({ entryPoints: [join(client, "dist/index.js")], outfile: join(fixture, "client.js"), bundle: true, format: "esm", platform: "browser", logLevel: "error" });
  await writeFile(join(fixture, "index.html"), '<!doctype html><title>Component automation</title><div id="root"></div><iframe src="about:blank"></iframe><script type="module" src="/src/boot.ts"></script>');
  await writeFile(join(fixture, "src/boot.ts"), `
if (import.meta.env.DEV) {
  const { installDebugTools } = await import('@dancingai/inspection/client');
  const { definitionSource } = await import('virtual:dancingai-definitions');
  let override; const listeners = new Set();
  const source = { getSnapshot: () => override ?? definitionSource.getSnapshot(), subscribe(listener) { listeners.add(listener); const off = definitionSource.subscribe(listener); return () => { listeners.delete(listener); off(); }; } };
  const instance = installDebugTools({ definitionSource: source, projectId: 'automation-fixture', appName: 'Automation', serverUrl: 'ws://127.0.0.1:9/runtime' });
  instance.ready.catch(() => {});
  window.automation = { instance, acquire: () => instance.acquireComponentAutomation(document, { initiator: 'human' }), changeDefinitions() { const value = source.getSnapshot(); override = { ...value, generation: value.generation + 1 }; for (const listener of listeners) listener(override); } };
}
await import('./App.js');
`);
  await writeFile(join(fixture, "src/App.tsx"), `
import React, { useState, useRef, createRef, useImperativeHandle } from 'react';
import { createRoot } from 'react-dom/client';
function Editor({ account, ref }) {
  const [value, setValue] = useState(account), [saved, setSaved] = useState(account), [submits, setSubmits] = useState(0);
  useImperativeHandle(ref, () => ({ setValue(value) { setValue(value); }, submit() { setSaved(value); setSubmits(count => count + 1); return { submitted: value }; }, getSnapshot() { return { account, value, saved, submits }; } }), [value, saved, submits]);
  return <section data-account={account}><label>{account}<input aria-label={account} value={value} onChange={event => setValue(event.target.value)} /></label><button onClick={() => { setSaved(value); setSubmits(count => count + 1); }}>Save {account}</button><output>{JSON.stringify({ account, value, saved, submits })}</output></section>;
}
function Scene() {
  const [keys, setKeys] = useState(['A','B']), [shown, setShown] = useState(true);
  const refs = useRef({ A: createRef(), B: createRef() });
  return <main>{shown && keys.map(key => <Editor debugName="ProfileEditor" key={key} account={key} ref={refs.current[key]} />)}<button id="reorder" onClick={() => setKeys([...keys].reverse())}>Reorder</button><button id="toggle" onClick={() => setShown(!shown)}>Toggle</button></main>;
}
createRoot(document.getElementById('root')).render(<Scene debugName="AccountScene" />);
`);
  const config = {
    configFile: false, logLevel: 'error', root: fixture, cacheDir: join(fixture, 'cache'),
    resolve: { dedupe: ['react','react-dom'], alias: { '@dancingai/inspection/client': join(fixture, 'client.js'), react: dirname(reactRequire.resolve('react/package.json')), 'react-dom': dirname(reactRequire.resolve('react-dom/package.json')) } },
    esbuild: { jsx: 'automatic' },
    optimizeDeps: { noDiscovery: true, include: ['react','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime'] },
    plugins: [debugToolsPlugin({ inject: { runtimeEntry: false }, wrapper: false, include: ['src/**/*.tsx'], exclude: [] })],
  };
  vite = await createServer({ ...config, server: { host: '127.0.0.1', port: 0, fs: { allow: [repository] } } });
  await vite.listen();
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const page = await browser.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}`);
  await expect(page.getByRole('textbox', { name: 'A', exact: true })).toBeVisible();
  await page.evaluate(() => {
    const a = window.automation;
    a.lease = a.acquire();
    a.target = { name: 'ProfileEditor', key: 'A', scope: { name: 'AccountScene' } };
    a.resolve = async () => { const result = await a.lease.waitFor(a.target, { timeoutMs: 4000 }); if (result.status !== 'resolved') throw new Error(JSON.stringify(result)); return result.handle; };
    a.operation = async name => { const discovery = await a.lease.discover(await a.resolve()); if (discovery.status !== 'discovered') throw new Error(JSON.stringify(discovery)); const operations = discovery.operations.filter(op => op.descriptor.name === name && op.descriptor.source === 'ref'); if (operations.length !== 1) throw new Error('No unique operation: '+JSON.stringify(discovery)); return operations[0]; };
  });
  const initial = await page.evaluate(async () => {
    const a = window.automation; a.old = await a.resolve();
    return { id: a.old.component.id, target: a.old.target,
      foreignDocument: a.instance.acquireComponentAutomation(document.querySelector('iframe').contentDocument, { initiator: 'human' }) === undefined,
      operations: (await a.lease.discover(a.old)).operations.map(op => op.descriptor.name) };
  });
  assert.equal(initial.foreignDocument, true);
  assert(initial.operations.includes('setValue') && initial.operations.includes('submit'));
  const consoleAccess = await page.evaluate(async () => {
    const runtime = window.dancingai?.runtime;
    const snapshot = runtime?.components.list();
    const id = snapshot?.records.find(record => record.id === window.automation.old.component.id)?.id;
    const target = id ? { componentId: id } : undefined;
    return {
      sameInstance: runtime === window.automation.instance,
      status: snapshot?.status,
      read: target && runtime.components.read(target),
      state: target && await runtime.components.readState(target),
      discovery: target && await runtime.components.discoverOperations(target),
    };
  });
  assert.equal(consoleAccess.sameInstance, true);
  assert.equal(consoleAccess.status, 'ready');
  assert.equal(consoleAccess.read.status, 'found');
  assert.equal(consoleAccess.read.component.id, initial.id);
  assert.equal(consoleAccess.state.status, 'observed');
  assert(consoleAccess.discovery.operations.some(operation => operation.name === 'submit'));
  checks.push('window.dancingai.runtime is the original instance; listed ID reads current component, Core state and public operations');
  assert.equal(await page.evaluate(() => window.automation.lease.resolve({ name: 'ProfileEditor', scope: { name: 'AccountScene' } }).status), 'ambiguous');
  checks.push('original offline Client; scoped semantic key; ambiguous name rejected; exact Document; real ref discovery');
  const denied = await page.evaluate(async () => { const a = window.automation; return a.lease.invoke(await a.operation('submit')); });
  assert.equal(denied.result.trace.terminal.code, 'confirmation-required');
  const edited = await page.evaluate(async () => { const a = window.automation; return a.lease.invoke(await a.operation('setValue'), { args: ['Protocol value'] }); });
  assert.equal(edited.result.status, 'succeeded');
  await expect(page.getByRole('textbox', { name: 'A', exact: true })).toHaveValue('Protocol value');
  await expect(page.getByRole('textbox', { name: 'B', exact: true })).toHaveValue('B');
  const submitted = await page.evaluate(async () => { const a = window.automation; a.submit = await a.operation('submit'); return a.lease.invoke(a.submit, { confirmed: true }); });
  assert.equal(submitted.result.status, 'succeeded');
  assert.equal(await page.evaluate(() => window.automation.lease.invoke(window.automation.submit, { confirmed: true }).then(value => value.status)), 'used');
  checks.push('Core confirmation enforced; public setValue/submit affects A only; original trace; one-use grant rejects replay');
  await page.locator('#reorder').click();
  assert.equal(await page.evaluate(async () => (await window.automation.resolve()).component.id), initial.id);
  assert.equal(await page.evaluate(() => window.automation.lease.discover(window.automation.old).then(value => value.status)), 'stale');
  const observation = await page.evaluate(async () => {
    const a = window.automation; const handle = await a.resolve(); let value;
    const result = a.lease.withDomRoots(handle, root => { value = root.getAttribute('data-account'); });
    const snapshot = await a.lease.invoke(await a.operation('getSnapshot'));
    return { result, account: value, value: snapshot.result.trace.terminal.value, snapshot, core: await a.lease.observe(handle) };
  });
  assert.equal(observation.result.status, 'ok');
  assert.deepEqual(observation.value, { account: 'A', value: 'Protocol value', saved: 'Protocol value', submits: 1 });
  assert.equal(observation.core.status, 'observed');
  checks.push('reordered business key resolves original instance; old capture handle stale; explicit public getSnapshot read via canonical Core invocation; synchronous DOM mapping observation; Core state result explicit');
  await page.getByRole('textbox', { name: 'A', exact: true }).fill('Native value');
  await page.getByRole('button', { name: 'Save A', exact: true }).click();
  await expect(page.locator('[data-account="A"] output')).toContainText('"submits":2');
  await page.evaluate(() => { const blocker = document.createElement('div'); blocker.id = 'blocker'; blocker.style.cssText = 'position:fixed;inset:0;z-index:99999;background:transparent'; document.body.append(blocker); });
  await assert.rejects(page.getByRole('button', { name: 'Save A', exact: true }).click({ timeout: 350 }), /Timeout/);
  const covered = await page.evaluate(async () => { const a = window.automation; return a.lease.invoke(await a.operation('submit'), { confirmed: true }); });
  assert.equal(covered.result.status, 'succeeded');
  const consoleDenied = await page.evaluate(() => window.dancingai.runtime.components.invokeOperation(
    window.automation.target, 'submit', { initiator: 'human' },
  ));
  assert.equal(consoleDenied.result.trace.terminal.code, 'confirmation-required');
  const consoleSubmitted = await page.evaluate(() => window.dancingai.runtime.components.invokeOperation(
    { componentId: window.automation.old.component.id }, 'submit', { initiator: 'human', confirmed: true },
  ));
  assert.equal(consoleSubmitted.result.status, 'succeeded');
  checks.push('Console operation uses original Core confirmation and one fresh finite lease');
  await page.evaluate(() => document.getElementById('blocker').remove());
  await expect(page.locator('[data-account="A"] output')).toContainText('"submits":4');
  checks.push('actual Playwright input path works; transparent overlay blocks actual click while explicit public method succeeds (distinct proof)');
  await page.evaluate(async () => { window.automation.beforeRemount = await window.automation.resolve(); });
  await page.locator('#toggle').click();
  await expect(page.locator('[data-account="A"]')).toHaveCount(0);
  await page.locator('#toggle').click();
  const remounted = await page.evaluate(async () => { const a = window.automation; const next = await a.resolve(); return { next: next.component.id, old: (await a.lease.discover(a.beforeRemount)).status }; });
  assert.notEqual(remounted.next, initial.id); assert.equal(remounted.old, 'stale');
  await page.evaluate(async () => { const a = window.automation; a.beforeDefinitions = await a.resolve(); a.changeDefinitions(); });
  assert.equal(await page.evaluate(() => window.automation.lease.discover(window.automation.beforeDefinitions).then(value => value.status)), 'stale');
  await page.evaluate(async () => { const a = window.automation; await a.resolve(); const url = location.href; history.pushState({}, '', '?elsewhere'); history.replaceState({}, '', url); });
  assert.equal(await page.evaluate(() => window.automation.lease.resolve(window.automation.target).status), 'revoked');
  await page.evaluate(async () => { const a = window.automation; a.lease = a.acquire(); await a.resolve(); a.instance.reconnect().catch(() => {}); });
  assert.equal(await page.evaluate(() => window.automation.lease.resolve(window.automation.target).status), 'revoked');
  const afterDispose = await page.evaluate(() => {
    const a = window.automation;
    a.lease = a.acquire();
    const namespace = window.dancingai;
    namespace.feedback = { host: true };
    a.instance.dispose();
    return {
      sameRoot: window.dancingai === namespace,
      hasRuntime: 'runtime' in namespace,
      feedback: namespace.feedback,
      oldRead: a.instance.components.read(a.target).status,
    };
  });
  assert.equal(await page.evaluate(() => window.automation.lease.resolve(window.automation.target).status), 'revoked');
  assert.deepEqual(afterDispose, { sameRoot: true, hasRuntime: false, feedback: { host: true }, oldRead: 'unsupported' });
  checks.push('remount changes mounted id; definitions invalidate handle; A-to-B-to-A navigation, reconnect and installation disposal revoke old authority');
  assert.deepEqual(errors, []);
  process.env.NODE_ENV = 'production';
  const output = await buildVite({ ...config, plugins: [debugToolsPlugin({ inject: { runtimeEntry: false }, wrapper: false })], build: { write: false, minify: false, target: 'esnext' } });
  const production = (Array.isArray(output) ? output : [output]).flatMap(result => result.output).map(item => item.type === 'chunk' ? item.code : String(item.source)).join('\n');
  assert(!/acquireComponentAutomation|@dancingai|virtual:dancingai|dus_[a-f0-9]{32}|data-dai-/i.test(production));
  checks.push('production bundle excludes Client automation/instrumentation');
  await writeFile(join(evidence, 'result.json'), JSON.stringify({ status: 'passed', environment: { node: process.version, react: reactRequire('react/package.json').version, browser: browser.version() }, checks, errors, initial, observation, submitted, remounted }, null, 2));
  console.log(JSON.stringify({ status: 'passed', evidence, checks }, null, 2));
} catch (error) {
  await writeFile(join(evidence, 'result.json'), JSON.stringify({ status: 'failed', checks, errors, error: String(error) }, null, 2));
  console.error(JSON.stringify({ evidence, checks, errors })); throw error;
} finally {
  if (previousNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previousNodeEnv;
  await browser?.close(); await vite?.close(); await rm(fixture, { recursive: true, force: true });
}

/** Finite build/closure and controlled DOM checks; no Chrome installation or native lookup proof. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, access, copyFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const app = fileURLToPath(new URL('../', import.meta.url));
const builder = join(app, 'scripts/build-feedback-host.mjs');
const evidence = process.env.BROWSER_HOST_BUILD_EVIDENCE;
const forbidden = /feedback-host\/project-(?:view|worker)|browser\/src\/(?:project-host|project-history|pending-intent|submission)\.js|delivery\/(?:coordinator|node)\.js|\/bridge\/session\.js/;

test('explicit independent capture preview and current/recovery build boundaries', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kulo-browser-build-'));
  const report = { kind: 'finite-build-and-controlled-DOM', chrome: 'not-run', nativeLookup: 'not-tested', checks: [] };
  try {
    for (const flags of [[], ['--native'], ['--temporary'], ['--capture-preview', '--native-current']]) {
      const output = join(root, `rejected-${report.checks.length}`);
      const result = spawnSync(process.execPath, [builder, output, ...flags], { encoding: 'utf8' });
      assert.notEqual(result.status, 0);
      await assert.rejects(access(output), { code: 'ENOENT' });
      report.checks.push({ flags, refusedBeforeOutput: true });
    }
    for (const profile of ['capture-preview', 'native-current']) {
      const output = join(root, profile);
      execFileSync(process.execPath, [builder, output, `--${profile}`], { encoding: 'utf8' });
      const metadata = JSON.parse(await readFile(join(output, 'host-build.json'), 'utf8'));
      const included = [...new Set(Object.values(metadata.outputs).flatMap(o => Object.entries(o.inputs).filter(([, v]) => v.bytesInOutput > 0).map(([p]) => p)))];
      assert.deepEqual(included.filter(p => forbidden.test(p)), []);
      const manifest = JSON.parse(await readFile(join(output, 'manifest.json'), 'utf8'));
      const files = (await readdir(output, { recursive: true })).sort();
      assert.ok(!files.some(p => /project-(worker|view)/.test(p)));
      const existing = spawnSync(process.execPath, [builder, output, `--${profile}`], { encoding: 'utf8' });
      assert.notEqual(existing.status, 0, 'Existing candidate cannot be overwritten');
      if (profile === 'native-current') {
        const original = JSON.parse(await readFile(join(app, 'profiles/native/manifest.json'), 'utf8'));
        assert.equal(manifest.key, original.key);
        assert.deepEqual(manifest.permissions, ['nativeMessaging']);
        for (const p of ['extension/current-view.js', 'extension/legacy-recovery.js', 'current-config.template.json', 'recovery-config.template.json']) assert.ok(files.includes(p), p);
      } else {
        assert.deepEqual(manifest.permissions, ['activeTab', 'scripting']);
        assert.equal(manifest.background.service_worker, 'extension/background.js');
        const module = join(root, 'capture-entry.mjs');
        await copyFile(join(output, 'src/index.js'), module);
        const api = await import(pathToFileURL(module));
        assert.equal(api.createBrowserProjectHistory, undefined);
        assert.equal(api.createBrowserProjectHost, undefined);
        assert.equal(typeof api.startBrowserReview, 'function');
        await captureFrozen(api);
      }
      report.checks.push({ profile, files, emittedInputs: included, oldProjectAssembly: 'absent' });
      if (evidence) await copyFile(join(output, 'host-build.json'), join(resolve(evidence), `${profile}-build.json`));
    }
    report.result = 'passed';
  } finally {
    await rm(root, { recursive: true, force: true });
    report.cleanup = 'Owned outputs and controlled DOM disposed; no Chrome/profile/provider opened';
    if (evidence) await writeFile(join(resolve(evidence), 'verification.json'), JSON.stringify(report, null, 2) + '\n');
  }
});

async function captureFrozen(api) {
  const dom = new JSDOM('<!doctype html><title>Capture</title><p>selected café 中文 😀</p>', { url: 'https://example.test/page?private=1' });
  const originalObserver = Object.getOwnPropertyDescriptor(globalThis, 'MutationObserver');
  Object.defineProperty(globalThis, 'MutationObserver', { configurable: true, value: dom.window.MutationObserver });
  const element = dom.window.document.querySelector('p');
  element.getBoundingClientRect = () => ({ x: 1, y: 2, width: 100, height: 20 });
  const source = api.createBrowserSource({ document: dom.window.document, artifact: { version: '0.1.0' }, isPagePermitted: () => true });
  let history;
  try {
    const captured = await source.capture({ selection: { kind: 'element', element }, policy: { context: 'selection', maxInlineBytes: 16384, maxCaptureBytes: 65536 } });
    assert.equal(captured.ok, true, JSON.stringify(captured));
    history = api.createBrowserHistory({ kind: 'local', facts: captured.value });
    element.textContent = 'changed page';
    assert.equal(history.read().text, 'selected café 中文 😀');
    assert.equal(history.read().provenance, 'local');
    assert.equal(history.read().scope, 'fragment');
    assert.ok(!JSON.stringify(captured.value.resourceHint).includes('private=1'));
    assert.ok(Object.isFrozen(captured.value));
    source.dispose();
    assert.equal((await source.capture({ selection: { kind: 'element', element }, policy: { context: 'selection', maxInlineBytes: 16384, maxCaptureBytes: 65536 } })).ok, false);
    history.dispose();
    assert.equal(history.read().outcome.status, 'unavailable');
  } finally {
    history?.dispose(); source.dispose(); dom.window.close();
    if (originalObserver) Object.defineProperty(globalThis, 'MutationObserver', originalObserver);
    else delete globalThis.MutationObserver;
  }
}

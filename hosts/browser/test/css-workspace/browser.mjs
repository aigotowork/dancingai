/** Native CSS acceptance only. Requires the controller's exact adopted examples receipt. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {attachTarget} from '../cdp-target.mjs';
import {verifyCss} from './flow.mjs';

const require = createRequire(new URL('../../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium, expect, selectors} = require('@playwright/test');
const host = process.env.CSS_HOST;
assert(['page', 'mv3'].includes(host), 'CSS_HOST must explicitly select page or mv3.');
for (const key of ['CSS_ADOPTED_RECEIPT', 'CSS_ADOPTED_BUILD_ID', 'CSS_EVIDENCE']) assert(process.env[key], `Require ${key}.`);
const receipt = resolve(process.env.CSS_ADOPTED_RECEIPT), build = JSON.parse(await readFile(receipt, 'utf8'));
assert.equal(build.status, 'adopted'); assert.equal(build.buildId, process.env.CSS_ADOPTED_BUILD_ID);
const evidence = resolve(process.env.CSS_EVIDENCE);
await mkdir(evidence, {recursive: true}); assert.deepEqual(await readdir(evidence), [], 'Use a new evidence directory for each attempt.');
assert(!process.env.CSS_SCENE || ['runtime', 'runtime-preview', 'editing'].includes(process.env.CSS_SCENE), 'Select an existing bounded CSS scene.');
const result = {passed: false, host, scene: process.env.CSS_SCENE ?? 'full', receipt, buildId: build.buildId, checks: [], gaps: [], admissionReads: [], blockedWrites: [], errors: [], runtimeRequests: [], cleanup: {}};
const json = (name, value) => writeFile(join(evidence, `${name}.json`), JSON.stringify(value, null, 2));
const temporary = await mkdtemp(join(tmpdir(), 'native-css-'));
let browser, context, page, worker, workerGuard, nativeTabId, nativeDocumentId;
try {
  if (host === 'page') {
    await selectors.register('cssTools', () => ({
      query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
      queryAll(root, selector) {return [...(window.__cssRoots.find(node => node.host.isConnected && node.host.matches('[data-dancingai-page-tools]'))?.querySelectorAll(selector) ?? [])];},
    }));
    browser = await chromium.launch({channel: 'chrome', headless: true});
    context = await browser.newContext({viewport: {width: 1600, height: 1100}, permissions: ['clipboard-read', 'clipboard-write']});
    await context.addInitScript(() => {
      window.__cssRoots = []; const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function(options) {const root = attach.call(this, options); window.__cssRoots.push(root); return root;};
    });
  } else {
    assert(process.env.BROWSER_CONTEXT_ARTIFACT, 'Select the exact controller-adopted extension artifact.');
    const artifact = resolve(process.env.BROWSER_CONTEXT_ARTIFACT);
    assert.equal(artifact, resolve(build.browser), 'Extension must match the adopted examples receipt.');
    result.artifact = artifact;
    context = await chromium.launchPersistentContext(join(temporary, 'chrome'), {
      channel: 'chrome', headless: false, viewport: {width: 1600, height: 1100},
      args: ['--enable-unsafe-extension-debugging', '--disable-background-networking', '--no-proxy-server'],
      ignoreDefaultArgs: ['--disable-extensions'],
    });
  }
  const forbidden = (method, address, body) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) return false;
    const url = new URL(address); let data; try {data = JSON.parse(body ?? '{}');} catch {return true;}
    // Existing daily bootstrap borrows only transient grants/read operations, never a record mutation.
    const admission = method === 'POST' && url.origin === 'http://127.0.0.1:6440' && !url.search && (
      ['/api/v1/local-feedback/session', '/api/v1/feedback-service/discovery'].includes(url.pathname) && Object.keys(data).length === 0 ||
      url.pathname === '/api/v1/local-feedback/rpc' && ['bind', 'revoke', 'directories', 'runtimeSessions'].includes(data.method)
    );
    if (admission) result.admissionReads.push({method: data.method ?? url.pathname});
    return !admission;
  };
  await context.route('**/*', async route => {
    const request = route.request();
    if (forbidden(request.method(), request.url(), request.postData())) {result.blockedWrites.push({method: request.method(), url: request.url()}); await route.abort('blockedbyclient');}
    else await route.continue();
  });
  let cdp, extension;
  if (host === 'mv3') {
    cdp = await context.browser().newBrowserCDPSession();
    extension = await cdp.send('Extensions.loadUnpacked', {path: result.artifact});
    await expect.poll(() => context.serviceWorkers().some(item => item.url().startsWith(`chrome-extension://${extension.id}/`))).toBe(true);
    worker = context.serviceWorkers().find(item => item.url().startsWith(`chrome-extension://${extension.id}/`));
    await expect.poll(() => worker.evaluate(() => chrome.action.onClicked.hasListeners())).toBe(true);
    const target = (await cdp.send('Target.getTargets')).targetInfos.find(item => item.type === 'service_worker' && item.url === worker.url()); assert(target);
    workerGuard = await attachTarget(cdp, target.targetId);
    workerGuard.on('Fetch.requestPaused', event => {
      const blocked = forbidden(event.request.method, event.request.url, event.request.postData);
      if (blocked) result.blockedWrites.push({method: event.request.method, url: event.request.url, surface: 'extension-worker'});
      void workerGuard.send(blocked ? 'Fetch.failRequest' : 'Fetch.continueRequest', {requestId: event.requestId, ...(blocked ? {errorReason: 'BlockedByClient'} : {})}).catch(error => result.errors.push(String(error)));
    });
    await workerGuard.send('Fetch.enable', {patterns: [{urlPattern: '*', requestStage: 'Request'}]});
    await worker.evaluate(() => {
      globalThis.__cssMessages = [];
      chrome.runtime.onMessage.addListener((message, sender) => {
        if (typeof message?.channel === 'string' && /page-context|file-feedback|page-picker/.test(message.channel))
          globalThis.__cssMessages.push({channel: message.channel, operation: message.operation, action: message.action, tabId: sender.tab?.id});
      });
    });
  }
  page = await context.newPage(); page.setDefaultTimeout(12000);
  page.on('pageerror', error => result.errors.push(error.message));
  page.on('websocket', socket => {
    const pending = new Map();
    socket.on('framesent', frame => {
      try {const message = JSON.parse(String(frame.payload)); if (message.method === 'get_computed_style' || message.method === 'get_style_sources') {
        const entry = {method: message.method, params: message.params, sentAt: Date.now()}; result.runtimeRequests.push(entry); pending.set(message.id, entry);
      }} catch {}
    });
    socket.on('framereceived', frame => {
      try {const message = JSON.parse(String(frame.payload)), entry = pending.get(message.id); if (entry) {entry.receivedAt = Date.now(); entry.result = message.result; entry.error = message.error; pending.delete(message.id);}} catch {}
    });
  });
  const origin = 'http://127.0.0.1:5440';
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {origin});
  await page.goto(`${origin}/?dancingai=true&surface=${host === 'page' ? 'runtime' : 'sidebar'}`); await page.bringToFront();
  if (host === 'mv3') {
    const target = (await cdp.send('Target.getTargets', {filter: [{type: 'tab', exclude: false}, {exclude: true}]})).targetInfos.find(item => item.url === page.url()); assert(target);
    await cdp.send('Extensions.triggerAction', {id: extension.id, targetId: target.targetId});
    result.nativeAction = {extensionId: extension.id, targetId: target.targetId, url: page.url()};
    nativeTabId = await worker.evaluate(async url => (await chrome.tabs.query({})).find(tab => tab.url === url)?.id, page.url()); assert(Number.isInteger(nativeTabId));
    const setup = await worker.evaluate(tabId => chrome.scripting.executeScript({target: {tabId}, func: () => {
      const state = globalThis.__cssNativeReceipts = {grants: [], calls: []};
      chrome.runtime.onMessage.addListener(message => {
        if (message?.channel === 'harness:page-picker/1' && message.action === 'start') state.grants.push({pickId: message.pickId, expiresAt: message.expiresAt, expected: message.expected, at: Date.now()});
      });
      const original = chrome.runtime.sendMessage;
      chrome.runtime.sendMessage = function(...args) {
        const message = args[0], returned = Reflect.apply(original, chrome.runtime, args);
        if (message?.channel !== 'harness:page-picker/1' || !['get_computed_style', 'get_style_sources'].includes(message.action) || !returned?.then) return returned;
        const receipt = {action: message.action, pickId: message.pickId, params: structuredClone(message.params), sentAt: Date.now()}; state.calls.push(receipt);
        return returned.then(value => {receipt.receivedAt = Date.now(); receipt.response = structuredClone(value); return value;}, error => {receipt.receivedAt = Date.now(); receipt.error = String(error); throw error;});
      };
    }}), nativeTabId);
    assert.equal(setup.length, 1); nativeDocumentId = setup[0].documentId; assert(nativeDocumentId);
    result.nativeAction.documentId = nativeDocumentId;
  }
  const locate = selector => host === 'page' ? page.locator(`cssTools=${selector}`) : page.locator(selector);
  const launcher = locate(host === 'page' ? '.dv-tool-launcher' : '[data-harness-tool-launcher]');
  const html = locate(host === 'page' ? '.dv-tool-panel[aria-label="HTML Inspection"]' : '[data-harness-inspection-panel="html"]');
  const css = locate(host === 'page' ? '.dv-tool-panel[data-surface="css"]' : '[data-harness-inspection-panel="css"]');
  const runtime = locate(host === 'page' ? '.dv-tool-panel[aria-label="Runtime Inspection"]' : '[data-harness-inspection-panel="runtime"]');
  await expect(launcher.getByRole('button', {name: 'CSS', exact: true})).toBeVisible();
  await verifyCss({page, expect, host, launcher, html, css, runtime, evidence, result, json});
  if (worker) {
    result.messages = await worker.evaluate(() => globalThis.__cssMessages);
    assert.deepEqual(result.messages.filter(message => ['retain-context', 'submit-composition', 'recover-composition'].includes(message.operation)), []);
  }
  assert.deepEqual(result.blockedWrites, []); assert.deepEqual(result.errors, []);
  result.passed = true;
} catch (error) {
  result.error = error.stack ?? String(error);
  if (page && !page.isClosed()) {
    await page.screenshot({path: join(evidence, 'failure.png')}).catch(() => {});
    await writeFile(join(evidence, 'failure.aria.yml'), await page.locator('body').ariaSnapshot().catch(() => '')).catch(() => {});
  }
} finally {
  if (worker) result.messages = await worker.evaluate(() => globalThis.__cssMessages).catch(() => []);
  if (worker && nativeDocumentId) result.nativeStyleReceipts = await worker.evaluate(async ({tabId, documentId}) => {
    const entries = await chrome.scripting.executeScript({target: {tabId, documentIds: [documentId]}, func: () => globalThis.__cssNativeReceipts});
    return entries.map(entry => ({documentId: entry.documentId, receipts: entry.result}));
  }, {tabId: nativeTabId, documentId: nativeDocumentId}).catch(error => ({error: String(error)}));
  if (page && !page.isClosed()) {
    result.cleanup.fixture = await page.evaluate(() => {
      document.querySelector('#css-verification-subject')?.remove(); document.querySelector('#css-verification-style')?.remove();
      document.documentElement.style.removeProperty('--CSSVerifyAccent');
      return {subjectAbsent: !document.querySelector('#css-verification-subject'), stylesheetAbsent: !document.querySelector('#css-verification-style'), rootOverride: document.documentElement.style.getPropertyValue('--CSSVerifyAccent')};
    }).catch(() => ({unavailable: true}));
  }
  await workerGuard?.close().catch(error => result.errors.push(String(error)));
  await context?.close(); await browser?.close(); result.cleanup.chromeClosed = true;
  await rm(temporary, {recursive: true, force: true}); result.cleanup.disposableProfileRemoved = true;
  result.finishedAt = new Date().toISOString(); await json('result', result);
}
console.log(`${result.passed ? 'PASS' : 'FAIL'} ${host} CSS ${evidence}`);
if (!result.passed) {console.error(result.error); process.exitCode = 1;}

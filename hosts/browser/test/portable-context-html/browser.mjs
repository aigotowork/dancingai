/** Narrow adopted-MV3 HTML details/menu gate; no service or other host scenes. */
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdir, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {chromium, expect} from '@playwright/test';
import {attachTarget} from '../cdp-target.mjs';

assert(process.env.BROWSER_CONTEXT_ARTIFACT, 'Select the controller-adopted artifact.');
assert(process.env.BROWSER_PORTABLE_EVIDENCE, 'Select a fresh evidence directory.');
assert(process.env.BROWSER_HTML_BUILD_RECEIPT, 'Identify the adopted build receipt.');
const candidate = resolve(process.env.BROWSER_CONTEXT_ARTIFACT);
const evidence = resolve(process.env.BROWSER_PORTABLE_EVIDENCE);
const receipt = resolve(process.env.BROWSER_HTML_BUILD_RECEIPT);
const build = JSON.parse(await readFile(receipt, 'utf8'));
assert.equal(build.status, 'adopted');
await readFile(join(candidate, 'manifest.json'), 'utf8');
await mkdir(evidence, {recursive: true});
assert.deepEqual(await readdir(evidence), [], 'Retain original attempts.');
const temporary = await mkdtemp(join(tmpdir(), 'inspection-html-mv3-'));
const fixtureHtml = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Local HTML inspection fixture</title>
<style>body{margin:0;background:#eef2ff;color:#18233b;font:18px system-ui;min-height:900px}h1{margin:50px 32px;font-size:26px}
#subject{position:absolute;left:820px;top:180px;width:470px;padding:22px;background:#fff;border:3px solid #6366f1;border-radius:12px}
section,article{padding:12px}article{background:#fef3c7;border-radius:8px}button{padding:12px 20px;background:#fb923c;border:2px solid #9a3412;border-radius:6px;font:inherit}h2{margin:6px 0}</style>
<h1>Local HTML · no Runtime or feedback service</h1>
<div id="subject" title="Local plan details" data-testid="context-target" data-section="plans" aria-expanded="false"
 onclick="this.dataset.clicks=String(+(this.dataset.clicks||0)+1)">
 <section aria-label="Plan levels"><article data-component="PlanCard"><h2>Local Team</h2><p>Five projects</p>
 <div data-section="plan-actions"><button>Continue locally</button></div></article></section>
</div><p id="other" style="position:absolute;left:850px;top:600px">Other local content</p></html>`;
await writeFile(join(evidence, 'fixture.html'), fixtureHtml);
const server = createServer((request, response) => {
  if (!['GET', 'HEAD'].includes(request.method)) {response.writeHead(405); response.end(); return;}
  response.setHeader('content-type', 'text/html; charset=utf-8'); response.end(fixtureHtml);
});
const result = {passed: false, artifact: candidate, buildId: build.buildId, receipt, checks: [], blockedWrites: [], errors: [], cleanup: {}};
const json = (name, value) => writeFile(join(evidence, `${name}.json`), JSON.stringify(value, null, 2));
const record = (name, facts) => result.checks.push({name, passed: true, ...facts});
const forbidden = method => !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
let context, cdp, worker, workerGuard, page, clipboardReader, tabId, documentId, serverStarted = false;
const counter = async () => {
  const entries = await worker.evaluate(async ({tabId, documentId}) => chrome.scripting.executeScript({
    target: {tabId, documentIds: [documentId]},
    func: () => ({projectionDocuments: globalThis.__htmlAcceptance.projectionDocuments, located: [...globalThis.__htmlAcceptance.located]}),
  }), {tabId, documentId});
  assert.equal(entries.length, 1, 'Only the original top-level Document is observed.');
  assert.equal(entries[0].documentId, documentId);
  return entries[0].result;
};
async function checkpoint(name, panel, state) {
  await writeFile(join(evidence, `${name}.aria.yml`), await panel.ariaSnapshot());
  await json(name, {url: page.url(), viewport: page.viewportSize(), at: new Date().toISOString(), state});
  await page.screenshot({path: join(evidence, `${name}.png`)});
}
try {
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); serverStarted = true;
  const origin = `http://127.0.0.1:${server.address().port}`, url = `http://inspection.test:${server.address().port}/`;
  context = await chromium.launchPersistentContext(join(temporary, 'chrome'), {
    executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: false, viewport: {width: 1440, height: 900}, deviceScaleFactor: 1,
    args: ['--enable-unsafe-extension-debugging', '--disable-background-networking', '--no-proxy-server', '--host-resolver-rules=MAP inspection.test 127.0.0.1'],
    ignoreDefaultArgs: ['--disable-extensions'],
  });
  await context.route('**/*', async route => {
    if (forbidden(route.request().method())) {result.blockedWrites.push({method: route.request().method(), url: route.request().url()}); await route.abort('blockedbyclient');}
    else await route.continue();
  });
  cdp = await context.browser().newBrowserCDPSession();
  const extension = await cdp.send('Extensions.loadUnpacked', {path: candidate});
  await expect.poll(() => context.serviceWorkers().some(item => item.url().startsWith(`chrome-extension://${extension.id}/`))).toBe(true);
  worker = context.serviceWorkers().find(item => item.url().startsWith(`chrome-extension://${extension.id}/`));
  await expect.poll(() => worker.evaluate(() => chrome.action.onClicked.hasListeners())).toBe(true);
  const workerTarget = (await cdp.send('Target.getTargets')).targetInfos.find(item => item.type === 'service_worker' && item.url === worker.url()); assert(workerTarget);
  workerGuard = await attachTarget(cdp, workerTarget.targetId);
  workerGuard.on('Fetch.requestPaused', event => {
    const blocked = forbidden(event.request.method);
    if (blocked) result.blockedWrites.push({method: event.request.method, url: event.request.url, surface: 'extension-worker'});
    void workerGuard.send(blocked ? 'Fetch.failRequest' : 'Fetch.continueRequest', {requestId: event.requestId, ...(blocked ? {errorReason: 'BlockedByClient'} : {})}).catch(error => result.errors.push(String(error)));
  });
  await workerGuard.send('Fetch.enable', {patterns: [{urlPattern: '*', requestStage: 'Request'}]});
  await worker.evaluate(() => {
    globalThis.__htmlAcceptanceMessages = [];
    chrome.runtime.onMessage.addListener((message, sender) => {
      if (typeof message?.channel === 'string' && /page-context|file-feedback|page-picker/.test(message.channel))
        globalThis.__htmlAcceptanceMessages.push({channel: message.channel, operation: message.operation, action: message.action, tabId: sender.tab?.id});
    });
  });
  clipboardReader = await context.newPage(); await clipboardReader.goto(origin);
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {origin});
  page = await context.newPage(); page.setDefaultTimeout(7000);
  page.on('pageerror', error => result.errors.push(error.message)); await page.goto(url); await page.bringToFront();
  assert.equal(await page.evaluate(() => isSecureContext), false, 'Native extension clipboard fallback is exercised.');
  const target = (await cdp.send('Target.getTargets', {filter: [{type: 'tab', exclude: false}, {exclude: true}]})).targetInfos.find(item => item.url === url); assert(target);
  await cdp.send('Extensions.triggerAction', {id: extension.id, targetId: target.targetId});
  const launcher = page.locator('[data-harness-tool-launcher]'); await expect(launcher).toBeVisible();
  tabId = await worker.evaluate(async url => (await chrome.tabs.query({})).find(tab => tab.url === url)?.id, url); assert(Number.isInteger(tabId));
  const instrumentation = await worker.evaluate(async tabId => chrome.scripting.executeScript({target: {tabId}, func: () => {
      // Delegate the actual native operations unchanged; count only in the extension's original isolated world.
      const state = globalThis.__htmlAcceptance = {projectionDocuments: 0, located: []};
      const create = DOMImplementation.prototype.createHTMLDocument;
      DOMImplementation.prototype.createHTMLDocument = function(...args) {state.projectionDocuments++; return create.apply(this, args);};
      const subject = document.querySelector('#subject'), scroll = subject.scrollIntoView;
      subject.scrollIntoView = function(...args) {state.located.push(this.id); return scroll.apply(this, args);};
    }}), tabId);
  assert.equal(instrumentation.length, 1); documentId = instrumentation[0].documentId; assert(documentId);
  await launcher.getByRole('button', {name: 'HTML Inspection', exact: true}).click();
  const panel = page.locator('[data-harness-inspection-panel="html"]');
  await panel.getByRole('button', {name: '选择元素', exact: true}).click();
  await expect(panel.getByRole('button', {name: '取消选择', exact: true})).toBeVisible();
  const box = await page.locator('#subject').boundingBox(); assert(box);
  await page.mouse.click(box.x + 10, box.y + 10);
  const details = panel.locator('[data-html-inspection-details]'), content = details.getByLabel('HTML 内容结构文本', {exact: true});
  await expect(details).toBeVisible(); await expect(content).toBeVisible(); await expect(details.locator('.html-content-depth')).toHaveText('深度 3');
  assert.equal(await page.locator('#subject').getAttribute('data-clicks'), null);
  const properties = await details.locator('dl dt').evaluateAll(terms => terms.map(term => ({key: term.textContent, value: term.nextElementSibling.textContent})));
  for (const [key, value] of [['name', 'Local plan details'], ['data-testid', 'context-target'], ['data-section', 'plans'], ['aria-expanded', 'false']])
    assert(properties.some(item => item.key === key && item.value === value), `Useful supplied ${key} is present.`);
  assert(!properties.some(item => /^(hidden|focusable)$/i.test(item.key) && item.value === 'false'));
  const text3 = await content.textContent();
  assert(!/DOM 事实与读取限制|未提供|直接子元素|直接子项|个子元素/.test(await details.textContent()));
  record('native action, actual root pick and supplied depth3 detail', {properties, text: text3, observation: await counter()});
  await checkpoint('depth3', panel, result.checks.at(-1));
  await details.getByRole('button', {name: '增加内容深度', exact: true}).click();
  await expect(details.locator('.html-content-depth')).toHaveText('深度 4'); await expect(content).toBeVisible();
  const text4 = await content.textContent(); assert.notEqual(text4, text3);
  for (const token of ['Local Team', 'Five projects', 'Continue locally']) assert.equal(text4.split(token).length - 1, 1, `${token} occurs once in nested content.`);
  const expected = ['属性', ...properties.map(({key, value}) => `${key}: ${value}`), '', '内容结构 · 深度 4', text4].join('\n');
  // A stable pre-copy interval separates existing inventory work from the explicit Copy operation.
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 450)));
  const beforeCopy = await counter(); assert(beforeCopy.projectionDocuments > 0);
  await details.getByRole('button', {name: '复制属性与内容结构', exact: true}).click();
  await expect(panel.getByRole('status').filter({hasText: '已复制属性与内容结构'})).toBeVisible();
  const afterCopy = await counter(); assert.equal(afterCopy.projectionDocuments, beforeCopy.projectionDocuments, 'Copy makes no new DOM projection.');
  await clipboardReader.bringToFront(); const clipboard = await clipboardReader.evaluate(() => navigator.clipboard.readText()); await page.bringToFront();
  assert.equal(clipboard, expected); await writeFile(join(evidence, 'clipboard.txt'), clipboard);
  record('depth4, exact native clipboard and no new projection during Copy', {text: text4, beforeCopy, afterCopy, clipboard});
  await checkpoint('depth4-copy', panel, result.checks.at(-1));
  const row = panel.locator('[data-tree-node-id][data-selected="true"]'); await expect(row).toHaveCount(1);
  const trigger = row.locator('button.exploration-actions'); await trigger.click();
  const menu = panel.locator('[role="menu"]:popover-open'); await expect(menu).toBeVisible();
  await row.evaluate(row => {const menu = row.querySelector('[role="menu"]'); globalThis.__htmlMenu = {row, trigger: row.querySelector('.exploration-actions'), menu, active: menu.getRootNode().activeElement};});
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 450)));
  assert(await row.evaluate(row => globalThis.__htmlMenu.row === row && globalThis.__htmlMenu.menu.matches(':popover-open')));
  const beforeChange = await counter();
  await page.evaluate(() => {document.querySelector('#subject').title = 'Local plan details updated'; document.querySelector('#other').textContent = 'Other local content updated';});
  await expect(row.locator('.exploration-name')).toContainText('Local plan details updated');
  assert(await row.evaluate(row => {const original = globalThis.__htmlMenu; return original.row === row && original.trigger === row.querySelector('.exploration-actions') && original.menu.isConnected && original.menu.matches(':popover-open') && original.active === original.menu.getRootNode().activeElement;}));
  const afterChange = await counter(); assert(afterChange.projectionDocuments > beforeChange.projectionDocuments);
  record('same row/menu/focus survives clean idle and legitimate subject refresh', {nodeId: await row.getAttribute('data-tree-node-id'), beforeChange, afterChange});
  await checkpoint('stable-menu', panel, result.checks.at(-1));
  await menu.getByRole('menuitem', {name: /^定位 /}).click();
  await expect(menu).toHaveCount(0); assert.deepEqual((await counter()).located, ['subject']);
  record('real Locate callback retains the original selected Element', {located: (await counter()).located});
  const messages = await worker.evaluate(() => globalThis.__htmlAcceptanceMessages); await json('messages', messages);
  assert.deepEqual(messages.filter(message => ['retain-context', 'submit-composition', 'recover-composition'].includes(message.operation)), []);
  assert.deepEqual(result.blockedWrites, []); assert.deepEqual(result.errors, []);
  record('no retain, submit or HTTP mutations', {}); result.passed = true;
} catch (error) {
  result.error = error.stack ?? String(error);
  if (page && !page.isClosed()) {
    await page.screenshot({path: join(evidence, 'failure.png')}).catch(() => {});
    await writeFile(join(evidence, 'failure.aria.yml'), await page.locator('body').ariaSnapshot().catch(() => '')).catch(() => {});
  }
} finally {
  await workerGuard?.close().catch(error => result.errors.push(String(error)));
  if (context) {await context.close(); result.cleanup.chromeClosed = true;}
  if (serverStarted) {await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); result.cleanup.fixtureClosed = true;}
  await rm(temporary, {recursive: true, force: true}); result.cleanup.disposableProfileRemoved = true;
  result.finishedAt = new Date().toISOString(); await json('result', result);
}
console.log(`${result.passed ? 'PASS' : 'FAIL'} ${evidence}`);
if (!result.passed) {console.error(result.error); process.exitCode = 1;}

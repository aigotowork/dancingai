/** Read-only actual extension Settings and original history against an explicitly selected deployment. */
import assert from 'node:assert/strict';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {chromium, expect} from '@playwright/test';
import {attachTarget} from './cdp-target.mjs';
const configFile = process.env.BROWSER_DEPLOYED_CONFIG;
assert(configFile, 'BROWSER_DEPLOYED_CONFIG must name a private developer JSON outside the repository');
const config = JSON.parse(await readFile(configFile, 'utf8'));
assert.equal(new URL(config.serverOrigin).protocol, 'https:');
const publicAccess = process.env.BROWSER_DEPLOYED_ACCESS === 'public';
const candidate = resolve(process.env.BROWSER_CONTEXT_ARTIFACT ?? '../../examples/extensions/browser/dist');
const evidence = resolve(process.env.BROWSER_DEPLOYED_EVIDENCE ?? '.artifacts/deployed-service-' + Date.now());
const temporary = await mkdtemp(join(tmpdir(), 'deployed-service-'));
await mkdir(evidence, {recursive: true});
let context, page, sidebar;
const checks = [];
try {
  context = await chromium.launchPersistentContext(join(temporary, 'profile'), {executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: false, viewport: {width: 1440, height: 900}, args: ['--enable-unsafe-extension-debugging'], ignoreDefaultArgs: ['--disable-extensions']});
  const cdp = await context.browser().newBrowserCDPSession();
  const extension = await cdp.send('Extensions.loadUnpacked', {path: candidate});
  await expect.poll(async () => context.serviceWorkers()[0]?.evaluate(() => chrome.action.onClicked.hasListeners()).catch(() => false)).toBe(true);
  page = await context.newPage(); await page.goto(config.serverOrigin + '/health'); await page.bringToFront();
  const {targetInfos} = await cdp.send('Target.getTargets', {filter: [{type: 'tab', exclude: false}, {exclude: true}]});
  await cdp.send('Extensions.triggerAction', {id: extension.id, targetId: targetInfos.find(t => t.url === page.url()).targetId});
  const launcher = page.locator('[data-harness-tool-launcher]'); await expect(launcher).toBeVisible();
  const pattern = `https://${new URL(config.serverOrigin).hostname}/*`;
  const contains = () => context.serviceWorkers()[0].evaluate(pattern => chrome.permissions.contains({origins: [pattern]}), pattern);
  if (!await contains()) {
    // A disposable-profile setup precondition: admit only the selected service host through Chrome's own extension manager.
    const manager = await context.newPage(); await manager.goto(`chrome://extensions/?id=${extension.id}`);
    await manager.evaluate(({id, pattern}) => new Promise((done, fail) => {
      chrome.developerPrivate.addHostPermission(id, pattern, () => chrome.runtime.lastError ? fail(new Error(chrome.runtime.lastError.message)) : done());
    }), {id: extension.id, pattern});
    await manager.close();
    checks.push({selectedHostSetup: 'Chrome extension manager in a disposable profile', pattern, containsAfter: await contains()});
  }
  await page.bringToFront(); await launcher.getByRole('button', {name: '连接与设置', exact: true}).click();
  let target; await expect.poll(async () => !!(target = (await cdp.send('Target.getTargets')).targetInfos.find(t => t.url === `chrome-extension://${extension.id}/sidepanel/index.html`))).toBe(true);
  sidebar = await attachTarget(cdp, target.targetId);
  await sidebar.wait(`document.querySelector('[aria-label="设置"]')`, 'Settings entry'); await sidebar.click('[aria-label="设置"]');
  await sidebar.wait(`document.querySelector('[aria-label="服务地址"]')`, 'connection form');
  await sidebar.evaluate(`document.querySelector('[aria-label="服务地址"]').select()`); await sidebar.send('Input.insertText', {text: config.serverOrigin});
  if (!publicAccess) {
    await sidebar.evaluate(`document.querySelector('[aria-label="访问凭据"]').focus()`); await sidebar.send('Input.insertText', {text: config.clientCredential});
  } else assert.equal(await sidebar.evaluate(`document.querySelector('[aria-label="访问凭据"]').value`), '');
  await sidebar.wait(`[...document.querySelectorAll('button')].some(el=>el.textContent.trim()==='连接服务'&&!el.disabled)`, 'connect action');
  await sidebar.clickText('连接服务');
  await expect.poll(async () => (await sidebar.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state?.connected, {timeout: 20000}).toBe(true);
  assert.equal(await sidebar.evaluate(`document.querySelector('[aria-label="访问凭据"]').value`), '');
  if (publicAccess) {
    const connected = (await sidebar.evaluate(`chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})`)).state;
    assert.equal(connected.discovery.access.mode, 'public');
    assert.equal(connected.discovery.inspection.mode, 'authenticated');
    assert.equal((await sidebar.evaluate(`chrome.storage.local.get('harness.feedback-service-credential.v1')`))['harness.feedback-service-credential.v1'], null);
    checks.push('Explicit blank-credential connection discovers public service access; no credential is stored and native Runtime admission stays distinct.');
  }
  await sidebar.click('[aria-label="返回内容"]');
  await sidebar.wait(`document.querySelector('[aria-label="反馈列表"] .service-row')`, 'original deployed feedback');
  await sidebar.screenshot(join(evidence, 'original-feedback-list.png'));
  await sidebar.click('[aria-label="反馈列表"] .service-row'); await sidebar.wait(`document.querySelector('[aria-label="讨论"]')`, 'original deployed discussion');
  await sidebar.screenshot(join(evidence, 'original-discussion.png'));
  const observed = await sidebar.evaluate(`({body:document.body.innerText})`);
  const exposed = await sidebar.evaluate(`Promise.all([chrome.storage.local.get(null),chrome.storage.session.get(null),chrome.runtime.sendMessage({channel:'harness:feedback-service/1',operation:'state'})])`);
  assert(!JSON.stringify(exposed).includes(config.clientCredential), 'credential absent from preferences/session/state');
  checks.push(publicAccess ? 'Trusted HTTPS Settings connects without a token; original Feedback/discussion remain readable; no token appears in storage or state.' : 'trusted HTTPS native Settings authentication, password clearing, original Feedback/discussion visible, no projected credential');
  await writeFile(join(evidence, 'result.json'), JSON.stringify({status: 'pass', candidate, serverOrigin: config.serverOrigin, extensionOrigin: `chrome-extension://${extension.id}`, projectId: config.projectId, checks, body: observed.body}, null, 2));
  console.log(JSON.stringify({evidence, checks}));
} catch (error) {
  await sidebar?.evaluate(`(()=>{const el=document.querySelector('[aria-label="访问凭据"]');if(el)el.value='';})()`).catch(() => {});
  await sidebar?.screenshot(join(evidence, 'failure-sidebar.png')).catch(() => {});
  await page?.screenshot({path: join(evidence, 'failure-page.png')}).catch(() => {});
  await writeFile(join(evidence, 'failure.json'), JSON.stringify({error: String(error).replaceAll(config.clientCredential, '[REDACTED]'), checks, sidebar: await sidebar?.evaluate('document.body.innerText').catch(() => null)}, null, 2));
  throw new Error('Deployed service browser verification failed; see retained redacted evidence: ' + evidence);
} finally {await sidebar?.close().catch(() => {}); await context?.close(); await rm(temporary, {recursive: true, force: true});}

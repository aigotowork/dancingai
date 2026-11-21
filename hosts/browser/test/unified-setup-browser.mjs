/** One actual MV3 setup feedback, public-client readback and the same Workbench. No setup operations. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdir, mkdtemp, readFile, writeFile, rm, cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium, expect} from '@playwright/test';
import {createFeedback} from '@dancingai/feedback/node';
import {attachTarget} from './cdp-target.mjs';

const required = key => {assert(process.env[key], 'Select explicit ' + key); return resolve(process.env[key]);};
const candidate = required('BROWSER_UNIFIED_ARTIFACT'), apiRoot = required('BROWSER_UNIFIED_API'), evidence = required('BROWSER_UNIFIED_EVIDENCE');
const externalOrigin = process.env.BROWSER_UNIFIED_SERVICE_ORIGIN;
const readOnly = process.env.BROWSER_UNIFIED_READ_ONLY === '1';
const workbench = externalOrigin ? undefined : required('BROWSER_UNIFIED_WORKBENCH');
const spaceId = externalOrigin ? process.env.BROWSER_UNIFIED_SPACE : 'setup';
const credential = process.env.BROWSER_UNIFIED_TOKEN_FILE ? (await readFile(process.env.BROWSER_UNIFIED_TOKEN_FILE, 'utf8')).trim() : undefined;
if (externalOrigin) {const address = new URL(externalOrigin); assert.equal(address.origin, externalOrigin); assert.equal(address.protocol, 'https:'); assert(spaceId, 'Select explicit BROWSER_UNIFIED_SPACE'); if (!readOnly) assert.equal(process.env.BROWSER_UNIFIED_ALLOW_CREATE, '1', 'External create requires an explicitly authorized operator invocation');}
const redact = value => credential ? String(value).replaceAll(credential, '[REDACTED]') : String(value);
const setupUrl = 'http://127.0.0.1:5185/';
const manifest = JSON.parse(await readFile(join(apiRoot, 'package.json'), 'utf8'));
const apiEntry = subpath => {const declaration = manifest.exports[subpath]; const entry = typeof declaration === 'string' ? declaration : declaration?.import; assert.equal(manifest.name, '@dancingai/api'); assert(entry?.startsWith('./')); return pathToFileURL(resolve(apiRoot, entry)).href;};
const {createFeedbackServiceBinding} = await import(apiEntry('./feedback/node'));
const {openFeedbackClient} = await import(apiEntry('./feedback'));
const {readWorkbenchAssets} = await import(apiEntry('.'));
await mkdir(evidence, {recursive: false});
const temporary = await mkdtemp(join(tmpdir(), 'unified-setup-mv3-'));
let context, provider, binding, server, page, panel, origin, extensionOrigin, result, setupHost;
const requests = [], checks = [], errors = [], title = 'Setup 页面反馈 · 当前统一服务', body = '实际 setup 页面 http://127.0.0.1:5185/：请在完成配置后的主操作附近持续显示下一步结果，便于核对当前进度。此条为明确的一次验收反馈。';
const attachment = Buffer.from('Setup feedback acceptance: explicit user-authored note. No environment values collected.\n');
try {
  if (process.env.BROWSER_UNIFIED_SETUP_SERVER) {
    const {startSetupWizard} = await import(pathToFileURL(resolve(process.env.BROWSER_UNIFIED_SETUP_SERVER)).href);
    setupHost = await startSetupWizard({port: 5185, getEnvironment: () => ({})});
  }
  const assets = workbench ? await readWorkbenchAssets(workbench) : undefined;
  context = await chromium.launchPersistentContext(join(temporary, 'profile'), {executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: false, viewport: {width: 1440, height: 1000}, args: ['--enable-unsafe-extension-debugging', '--disable-background-networking'], ignoreDefaultArgs: ['--disable-extensions']});
  const cdp = await context.browser().newBrowserCDPSession();
  const extension = await cdp.send('Extensions.loadUnpacked', {path: candidate}); extensionOrigin = 'chrome-extension://' + extension.id;
  await expect.poll(() => context.serviceWorkers().some(worker => worker.url().startsWith(extensionOrigin)), {timeout: 20000}).toBe(true);
  const worker = context.serviceWorkers().find(worker => worker.url().startsWith(extensionOrigin));
  await expect.poll(() => worker.evaluate(() => chrome.action.onClicked.hasListeners())).toBe(true);
  if (externalOrigin) {
    origin = externalOrigin;
    const pattern = 'https://' + new URL(origin).hostname + '/*';
    const manager = await context.newPage(); await manager.goto('chrome://extensions/?id=' + extension.id);
    await manager.evaluate(({id, pattern}) => new Promise((done, fail) => chrome.developerPrivate.addHostPermission(id, pattern, () => chrome.runtime.lastError ? fail(new Error(chrome.runtime.lastError.message)) : done())), {id: extension.id, pattern});
    await manager.close();
    checks.push('Exact service host permission admitted by Chrome extension manager in this temporary profile.');
  } else {
  const workspace = join(temporary, 'feedback'); await mkdir(workspace);
  provider = await createFeedback({cwd: workspace, workspaceRoot: workspace, configFile: false, storage: {kind: 'files'}});
  binding = createFeedbackServiceBinding({server: {id: 'unified-browser-setup', name: '统一服务临时验收'}, access: {mode: 'public'}, allowedOrigins: [extensionOrigin], spaces: [{id: 'setup', name: 'Setup 验收', feedback: provider, directory: 'annotations', contextDirectory: 'contexts'}], async actor(request) {return !request.headers.authorization && (!request.headers.origin || request.headers.origin === extensionOrigin || request.headers.origin === origin) ? {id: 'service:setup-acceptance'} : undefined;}});
  server = createServer((request, response) => {void (async () => {
    const address = new URL(request.url, origin ?? 'http://127.0.0.1');
    requests.push({method: request.method, path: address.pathname, origin: request.headers.origin ?? null});
    const supplied = request.headers.origin;
    if (supplied && supplied !== extensionOrigin && supplied !== origin) {response.writeHead(403); response.end(); return;}
    if (supplied) {response.setHeader('access-control-allow-origin', supplied); response.setHeader('vary', 'Origin');}
    if (request.method === 'OPTIONS') {response.writeHead(204, {'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type, x-feedback-server-id'}); response.end(); return;}
    if (await binding.handle(request, response)) return;
    const asset = assets.get(address.pathname === '/' ? '/index.html' : address.pathname);
    if (request.method === 'GET' && asset) {response.writeHead(200, {'content-type': asset.contentType}); response.end(asset.body); return;}
    response.writeHead(404); response.end();
  })().catch(error => {errors.push(String(error)); if (!response.headersSent) response.writeHead(500); response.end();});});
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); origin = 'http://127.0.0.1:' + server.address().port;
  }
  await writeFile(join(evidence, 'runtime.json'), JSON.stringify({candidate, apiRoot, workbench, origin, extensionOrigin, setupUrl, publicExports: {feedback: apiEntry('./feedback'), binding: apiEntry('./feedback/node')}}, null, 2));
  page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.goto(setupUrl); await expect(page.getByRole('heading').first()).toBeVisible();
  const setupWrites = []; page.on('request', request => {if (new URL(request.url()).origin === new URL(setupUrl).origin && request.method() !== 'GET') setupWrites.push({method: request.method(), path: new URL(request.url()).pathname});});
  await page.bringToFront();
  const targets = await cdp.send('Target.getTargets', {filter: [{type: 'tab', exclude: false}, {exclude: true}]});
  await cdp.send('Extensions.triggerAction', {id: extension.id, targetId: targets.targetInfos.find(target => target.url === page.url()).targetId});
  const launcher = page.locator('[data-harness-tool-launcher]'); await expect(launcher).toBeVisible();
  await launcher.getByRole('button', {name: 'Feedback', exact: true}).click();
  const composer = page.locator('html > [data-harness-page-context]'); await expect(composer).toBeVisible();
  await composer.locator('summary').filter({hasText: '反馈空间与恢复'}).click();
  await composer.getByRole('button', {name: '连接与提交设置', exact: true}).click();
  let target; await expect.poll(async () => !!(target = (await cdp.send('Target.getTargets')).targetInfos.find(value => value.url === extensionOrigin + '/sidepanel/index.html'))).toBe(true);
  panel = await attachTarget(cdp, target.targetId);
  await panel.wait('document.querySelector("[aria-label=设置]")', 'service settings'); await panel.click('[aria-label="设置"]');
  await panel.wait('document.querySelector("[aria-label=服务地址]")', 'explicit service form');
  assert.equal(await panel.evaluate('document.querySelector("[aria-label=服务地址]").value'), '', 'no localhost default');
  await panel.evaluate('document.querySelector("[aria-label=服务地址]").focus()'); await panel.send('Input.insertText', {text: origin});
  if (credential) {await panel.evaluate('document.querySelector("[aria-label=访问凭据]").focus()'); await panel.send('Input.insertText', {text: credential});}
  await panel.clickText('连接服务');
  const serviceState = async () => (await panel.evaluate('chrome.runtime.sendMessage({channel:"harness:feedback-service/1",operation:"state"})')).state;
  await expect.poll(async () => (await serviceState()).connected).toBe(true);
  let connected = await serviceState(); assert.equal(connected.discovery.protocol, 'feedback-service/v2');
  assert(connected.discovery.spaces.some(value => value.id === spaceId), 'Explicit space is admitted');
  if (connected.spaceId !== spaceId) {
    await panel.evaluate('(()=>{const element=document.querySelector("[aria-label=反馈空间]");element.value=' + JSON.stringify(spaceId) + ';element.dispatchEvent(new Event("change",{bubbles:true}));})()');
    await expect.poll(async () => (await serviceState()).spaceId).toBe(spaceId); connected = await serviceState();
  }
  const spaceLabel = connected.discovery.spaces.find(value => value.id === spaceId).name;
  assert.equal(connected.discovery.spaces.find(value => value.id === spaceId).capabilities.handling, true);
  assert.equal(await panel.evaluate('document.querySelector("[aria-label=访问凭据]").value'), '');
  await panel.click('[aria-label="返回内容"]');
  if (readOnly) {
    const workbenchPage = await context.newPage(); await workbenchPage.goto(origin + '/#/feedback?space=' + encodeURIComponent(spaceId));
    if (credential) {await workbenchPage.getByLabel('Feedback 访问令牌', {exact: true}).fill(credential); await workbenchPage.getByRole('button', {name: '连接', exact: true}).click();}
    await expect(workbenchPage.getByRole('region', {name: '反馈集合'})).toBeVisible({timeout: 20000});
    assert.equal(requests.filter(request => request.path === '/api/v1/feedback-service/create').length, 0);
    await workbenchPage.screenshot({path: join(evidence, 'read-only-workbench.png')});
    assert.equal(setupWrites.length, 0, 'no setup provider operation or settings mutation');
    assert.equal(errors.length, 0, JSON.stringify(errors));
    result = {status: 'pass', mode: 'read-only', candidate, apiRoot, workbench, origin, extensionOrigin, setupUrl, createCount: externalOrigin ? undefined : 0, explicitSubmitClicks: 0, setupWrites, checks: [...checks, 'Current MV3 explicit service admission and current Workbench read; no submit action.']};
  } else {
  await panel.clickText('新反馈'); await page.bringToFront();
  await composer.locator("summary").filter({hasText: "反馈空间与恢复"}).click();
  await expect(composer).toContainText(spaceLabel);
  await composer.getByRole("button", {name: "编辑反馈标题", exact: true}).click();
  await composer.getByRole("textbox", {name: "反馈标题", exact: true}).fill(title);
  await composer.getByRole('textbox', {name: '反馈正文', exact: true}).fill(body);
  await composer.locator('input[type="file"]').setInputFiles({name: 'setup-feedback.txt', mimeType: 'text/plain', buffer: attachment});
  await page.screenshot({path: join(evidence, 'setup-before-submit.png')});
  await composer.getByRole('button', {name: '提交反馈', exact: true}).click();
  await expect.poll(async () => (await serviceState()).attempt?.result.state, {timeout: 20000}).toBe('saved');
  const completed = await serviceState(), attempt = completed.attempt;
  await writeFile(join(evidence, "submission.json"), JSON.stringify(attempt, null, 2));
  assert.equal(attempt.content.references.length, 0, 'no environment/page state was captured');
  assert(!credential || !JSON.stringify(attempt).includes(credential), 'No credential collected in the feedback request/journal');
  const client = await openFeedbackClient({origin, serverId: completed.discovery.server.id, ...(credential ? {headers: {authorization: 'Bearer ' + credential}} : {})});
  const input = {spaceId: attempt.result.spaceId, feedbackId: attempt.result.feedbackId};
  const read = await client.readFeedback(input); assert.equal(read.record.state, 'valid'); assert(read.record.record.content.includes(body));
  const listed = await client.listFeedback({spaceId: input.spaceId, filter: {limit: 200}}); assert.equal(listed.items.filter(value => value.address === input.feedbackId).length, 1);
  await writeFile(join(evidence, 'saved-feedback.json'), JSON.stringify({attempt, read, listed}, null, 2));
  const authored = attempt.input.attachments.find(value => value.name.endsWith('setup-feedback.txt')); assert(authored, 'original uploaded note is in the frozen request');
  const resource = read.attachments.items.find(value => value.name === authored.name); assert(resource?.resourceId);
  const downloaded = await client.readAttachment({...input, resourceId: resource.resourceId}); assert.deepEqual(Buffer.from(downloaded.bytesBase64, 'base64'), attachment);
  assert.equal((await client.lookupRequest({spaceId: input.spaceId, requestId: attempt.input.requestId})).result.feedbackId, input.feedbackId);
  if (!externalOrigin) {
    assert.equal(requests.filter(request => request.path === '/api/v1/feedback-service/create').length, 1, 'one create, never replay');
    assert(requests.some(request => request.path.endsWith('/discovery') && request.origin === extensionOrigin), 'actual Chrome extension Origin reached API');
  }
  assert.equal(setupWrites.length, 0, 'no setup provider operation or settings mutation');
  checks.push('Actual setup Document and MV3 native action, explicit v2 connection, one feedback/attachment submit, independent public-client record/receipt/byte read; no environment capture or setup writes.');
  await writeFile(join(evidence, 'saved-feedback.json'), JSON.stringify({attempt, read, listed}, null, 2));
  await page.screenshot({path: join(evidence, 'setup-submitted.png')});
  const workbenchPage = await context.newPage(); workbenchPage.on('pageerror', error => errors.push(error.message));
  await workbenchPage.goto(origin + '/#/feedback?space=' + encodeURIComponent(spaceId));
  if (credential) {await workbenchPage.getByLabel('Feedback 访问令牌', {exact: true}).fill(credential); await workbenchPage.getByRole('button', {name: '连接', exact: true}).click();}
  const originalRow = workbenchPage.locator('a[data-feedback-id=' + JSON.stringify(input.feedbackId) + ']');
  await expect(originalRow).toBeVisible({timeout: 20000}); await originalRow.click();
  await expect(workbenchPage.getByRole('region', {name: '资源详情'})).toContainText(body);
  await workbenchPage.screenshot({path: join(evidence, 'workbench-feedback.png')});
  await writeFile(join(evidence, 'workbench.json'), JSON.stringify({url: workbenchPage.url(), text: await workbenchPage.locator('body').innerText(), regions: await workbenchPage.locator('[aria-label]').evaluateAll(elements => elements.filter(element => element.checkVisibility()).map(element => ({tag: element.tagName, label: element.getAttribute('aria-label')})))}, null, 2));
  checks.push('Same current Workbench assets discover and open the exact saved feedback through the same public API.');
  assert.equal(errors.length, 0, JSON.stringify(errors));
  result = {status: 'pass', candidate, apiRoot, workbench, origin, extensionOrigin, setupUrl, feedbackId: input.feedbackId, requestId: attempt.input.requestId, createCount: externalOrigin ? undefined : 1, explicitSubmitClicks: 1, canonicalAttachmentName: authored.name, setupWrites, checks, cleanup: externalOrigin ? 'Temporary Chrome profile closed; external saved record retained. Setup server owned by operator.' : 'Temporary Chrome profile, provider workspace and listener closed; setup server owned separately by task.'};
  }
} catch (error) {
  await page?.screenshot({path: join(evidence, 'failure-page.png')}).catch(() => {});
  await panel?.screenshot(join(evidence, 'failure-sidebar.png')).catch(() => {});
  const observedState = await panel?.evaluate('chrome.runtime.sendMessage({channel:"harness:feedback-service/1",operation:"state"})').catch(() => undefined);
  result = {status: 'fail', error: redact(error), candidate, apiRoot, workbench, origin, extensionOrigin, checks, requests, errors, observedState};
  throw new Error('Unified setup acceptance failed; inspect the original request in ' + evidence + '/result.json. Do not resubmit an unknown outcome.');
} finally {
  await panel?.close().catch(() => {}); await context?.close();
  binding?.stopAdmission(); await binding?.whenDrained();
  if (server) await new Promise(done => server.close(done));
  await binding?.dispose(); await provider?.close();
  if (!externalOrigin && result?.status === 'fail' && requests.some(request => request.path === '/api/v1/feedback-service/create')) {
    await cp(join(temporary, 'feedback'), join(evidence, 'provider'), {recursive: true});
    result.retainedProvider = join(evidence, 'provider'); result.recovery = 'Read original request/record only; no automatic resubmit.';
  }
  await rm(temporary, {recursive: true, force: true});
  if (setupHost) {const closed = once(setupHost.server, 'close'); setupHost.stop(); await closed;}
  await writeFile(join(evidence, 'result.json'), JSON.stringify(result, null, 2));
}
console.log(JSON.stringify(result));

/** SDK source journey on the live development host: one real send, admin readback, local finish and reconnect. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {installLocalPresentationObserver} from '../public-local-ui/browser.mjs';

const repository = fileURLToPath(new URL('../../../../', import.meta.url));
const require = createRequire(process.env.INSPECTION_BROWSER_PACKAGE ?? new URL('../../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium, selectors} = require(process.env.INSPECTION_BROWSER_PACKAGE ? 'playwright' : '@playwright/test');
if (!process.env.EXPERIENCE_URL) throw new Error('Set EXPERIENCE_URL to the running HTTPS Self Feedback host with the public service endpoint.');
const origin = new URL(process.env.EXPERIENCE_URL).origin;
const output = resolve(process.env.EXPERIENCE_EVIDENCE_DIR ?? `.tools/inspection-development/examples/self-feedback/.local/evidence/sdk-service-${Date.now()}`);
await mkdir(output, {recursive: true});
const api = JSON.parse(await readFile(resolve(repository, 'apps/api/package.json'), 'utf8'));
const localEntry = '/@fs/' + resolve(repository, 'apps/inspection-page/src/local/index.ts');
const feedbackEntry = '/@fs/' + resolve(repository, 'apps/api', api.exports['./feedback'].import);
const resumePath = process.env.EXPERIENCE_RESUME_RESULT;
const prior = resumePath ? JSON.parse(await readFile(resumePath, 'utf8')) : undefined;
if (prior) {assert.equal(prior.origin, origin); assert.equal(prior.receipt?.state, 'saved');}
const expectedWrites = prior ? 0 : 1;
const checks = [], errors = [], writes = [];
const result = {status: 'failed', origin, checks, errors, writes, scope: prior ? `Read-only continuation of saved submission from ${resumePath}; no new remote mutation.` : 'Live source SDK in an isolated browser context. Exactly one marked feedback is retained on this service; no existing feedback is changed.'};
const browser = await chromium.launch({headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/usr/bin/google-chrome'});
const context = await browser.newContext({ignoreHTTPSErrors: process.env.EXPERIENCE_IGNORE_HTTPS_ERRORS === 'true', viewport: {width: 1440, height: 1000}});
context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
const page = await context.newPage();
await installLocalPresentationObserver(page, selectors);
const ui = selector => page.locator(`local-ui=${selector}`);
const labelled = label => ui(`[aria-label="${label}"]`).filter({visible: true});
const action = label => ui('button').filter({hasText: new RegExp(`^${label}$`), visible: true});
page.on('request', request => {if (request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/feedback-service/create')) writes.push({url: request.url(), body: request.postDataJSON()});});
async function checkpoint(name) {
  checks.push(name);
  await page.screenshot({path: resolve(output, `${checks.length}-${name}.png`), fullPage: true});
}
try {
  // Only the fixture document is supplied here. All SDK/UI modules and HTTP operations are real.
  await page.route(`${origin}/__inspection_sdk_service_check`, route => route.fulfill({contentType: 'text/html', body: `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>SDK 共享界面检查</title><body><h1>SDK 共享 Runtime 界面</h1><p>业务页面；工具使用已有 Workspace。</p><button id="business">业务操作</button><output id="connection"></output>
<script type="module">import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type; window.__vite_plugin_react_preamble_installed__=true;</script>
<script type="module">
import {mountLocalInspectionPage} from ${JSON.stringify(localEntry)};
import {openFeedbackClient} from ${JSON.stringify(feedbackEntry)};
window.sdkStates = [];
window.sdk = mountLocalInspectionPage({initiallyOpen:true,service:{endpoint:location.origin+'/',managementUrl:location.origin+'/ui/',onStateChange(state){window.sdkStates.push(state);document.querySelector('#connection').dataset.state=state.state;document.querySelector('#connection').textContent=state.state==='connected'?'反馈服务已连接':state.message??state.state;}}});
window.readSaved = async receipt => {const client=await openFeedbackClient({endpoint:location.origin+'/',serverId:receipt.serverId});return client.readFeedback({spaceId:receipt.spaceId,feedbackId:receipt.feedbackId});};
</script></body></html>`}));
  await page.goto(`${origin}/__inspection_sdk_service_check`);
  await page.waitForFunction(() => ['connected','unreachable','unauthorized','incompatible','selection-required','not-found'].includes(document.querySelector('#connection').dataset.state), undefined, {timeout: 60000});
  assert.equal(await page.locator('#connection').getAttribute('data-state'), 'connected', await page.locator('#connection').textContent());
  const editor = labelled('想法正文');
  await editor.waitFor();
  assert.equal(await editor.count(), 1, 'one shared editor');
  for (const label of ['连接反馈服务', '保存到反馈服务', '连接设置', '功能与服务']) assert.equal(await ui('*').filter({hasText: new RegExp(`^${label}$`)}).count(), 0, `retired ${label}`);
  const management = labelled('打开反馈管理页');
  if (await labelled('切换标准模式').count()) await labelled('切换标准模式').click();
  assert.equal(await management.getAttribute('href'), `${origin}/ui/`);
  await checkpoint('connected-standard');
  const body = prior ? prior.writes[0].body.body : `[SDK共享界面清理验收] ${new Date().toISOString()}：在线提交、管理后台回读。`;
  await editor.fill(body);
  if (prior) result.receipt = prior.receipt;
  else {
    const response = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/feedback-service/create') && response.request().method() === 'POST');
    await action('发送反馈').click();
    const saved = await response;
    assert.equal(saved.status(), 200);
    result.receipt = await saved.json();
    assert.equal(result.receipt.state, 'saved');
  }
  const readback = await page.evaluate(receipt => window.readSaved(receipt), result.receipt);
  assert.equal(readback.record.state, 'valid');
  assert(readback.record.record.content.includes(body), 'public readback has the submitted body');
  result.readback = {body: readback.record.record.content, feedbackId: result.receipt.feedbackId};
  await checkpoint(prior ? 'existing-submission-readback' : 'remote-saved');
  await labelled('切换精简模式').click();
  await management.waitFor();
  assert.equal(await management.getAttribute('href'), `${origin}/ui/`);
  assert.equal(await editor.inputValue(), body);
  await checkpoint('lightweight-same-draft-and-admin');
  const popup = context.waitForEvent('page');
  await management.click();
  const admin = await popup;
  await admin.waitForLoadState('domcontentloaded');
  await admin.goto(`${origin}/ui/#/feedback?space=${encodeURIComponent(result.receipt.spaceId)}&feedback=${encodeURIComponent(result.receipt.feedbackId)}`);
  await admin.getByText(body, {exact: false}).first().waitFor({timeout: 30000});
  await admin.screenshot({path: resolve(output, 'admin-detail.png'), fullPage: true});
  checks.push('admin-detail-has-the-same-feedback');
  await admin.close();
  await labelled('切换标准模式').click();
  await page.evaluate(() => window.sdk.disconnectService());
  await page.locator('#connection[data-state="disconnected"]').waitFor({state: 'attached'});
  await labelled('新建想法').click();
  const localBody = `[本地验收，不发送] ${Date.now()}`;
  await editor.fill(localBody);
  await action('保存到本地').click();
  await editor.waitFor({state: 'hidden'});
  await page.evaluate(() => window.sdk.open());
  await ui('[role=tab]').filter({hasText: '查看想法', visible: true}).click();
  await ui('.ideas-row-open').filter({hasText: localBody}).first().waitFor();
  assert.equal(writes.length, expectedWrites, 'local finish made no remote mutation');
  await checkpoint('disconnected-local-idea');
  await page.evaluate(() => window.sdk.refreshService());
  await page.locator('#connection[data-state="connected"]').waitFor({state: 'attached'});
  assert.equal(writes.length, expectedWrites, 'reconnect made no replay');
  await checkpoint('reconnected-without-replay');
  assert.deepEqual(errors, []);
  result.status = 'passed';
} catch (error) {
  result.failure = error.stack;
  result.connection = await page.evaluate(() => window.sdkStates?.at(-1)).catch(() => null);
  await page.screenshot({path: resolve(output, 'failure.png'), fullPage: true}).catch(() => {});
  process.exitCode = 1;
} finally {
  await writeFile(resolve(output, 'result.json'), JSON.stringify(result, null, 2));
  await browser.close();
  console.log(JSON.stringify({status: result.status, checks, errors, failure: result.failure, output}, null, 2));
}

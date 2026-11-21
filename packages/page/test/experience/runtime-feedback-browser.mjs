/** Actual Self Feedback Runtime: select, send, start another, send and read both in Workbench. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const require = createRequire(process.env.INSPECTION_BROWSER_PACKAGE ?? new URL('../../../../.tools/inspection-development/package.json', import.meta.url)); const { chromium, selectors } = require(process.env.INSPECTION_BROWSER_PACKAGE ? 'playwright' : '@playwright/test');
const url = process.env.EXPERIENCE_URL ?? 'https://192.168.2.178:5440/?dancingai=true'; const origin = new URL(url).origin; const output = resolve(process.env.EXPERIENCE_EVIDENCE_DIR ?? `.tools/inspection-development/examples/self-feedback/.local/evidence/repeated-feedback-${Date.now()}`);
await mkdir(output, { recursive: true });
await selectors.register('runtime-feedback', () => ({
  query(root, selector) { return this.queryAll(root, selector)[0] ?? null; },
  queryAll(root, selector) {
    const boundary = root === document ? document.querySelector('[data-dancingai-review-control-host]') : root;
    if (!boundary) return [];
    const within = (element) => {
      let node = element;
      while (node) { if (node === boundary || boundary.contains(node)) return true; const scope = node.getRootNode(); node = scope instanceof ShadowRoot ? scope.host : null; }
      return false;
    };
    return [...new Set([boundary, ...(globalThis.__feedbackRoots ?? []).filter((scope) => scope.host.isConnected && within(scope.host))].flatMap((scope) => [...scope.querySelectorAll(selector)]))];
  },
}));
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/usr/bin/google-chrome' }); const context = await browser.newContext({ ignoreHTTPSErrors: process.env.EXPERIENCE_IGNORE_HTTPS_ERRORS === 'true', viewport: { width: 1600, height: 1100 } });
await context.addInitScript(() => { globalThis.__feedbackRoots = []; const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function (options) { const root = attach.call(this, options); globalThis.__feedbackRoots.push(root); return root; }; });
const page = await context.newPage(), errors = [], writes = [], checks = [], receipts = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('request', (request) => { if (request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/feedback-service/create')) writes.push(request.postDataJSON()); });
const ui = (selector) => page.locator(`runtime-feedback=${selector}`).filter({ visible: true });
const button = (label) => ui('button').filter({ hasText: new RegExp(`^${label}$`) });
const action = (label) => ui(`button[aria-label="${label}"]`);
const result = { status: 'failed', checks, errors, writes, receipts, scope: 'Two marked feedback records on the real Self Feedback service; original records retained.' };
async function checkpoint(name) { checks.push(name); await page.screenshot({ path: resolve(output, `${checks.length}-${name}.png`), fullPage: true }); }
async function open() { await page.locator('#feedback:not([disabled])').waitFor({ timeout: 60000 }); await page.locator('#feedback').click(); if (await action('切换标准模式').count()) await action('切换标准模式').click(); await ui('textarea[aria-label="想法正文"]').waitFor(); }
try {
  await page.goto(url);
  await open();
  for (let index = 1; index <= 2; index++) {
    if (index === 2) await action('新建想法').click();
    const editor = ui('textarea[aria-label="想法正文"]');
    await editor.waitFor();
    if (index === 2) assert.equal(await editor.inputValue(), '');
    await action('切换精简模式').click();
    await action('选择组件').click();
    await page.locator('#sample').getByRole('button', { name: '处理示例订单 0', exact: true }).click();
    await editor.waitFor();
    await editor.evaluate(
      (node) =>
        new Promise((resolve, reject) => {
          const deadline = Date.now() + 15000;
          const check = () => {
            if (/\[#\d+\]/.test(node.value)) resolve(true);
            else if (Date.now() > deadline) reject(new Error('Selected component reference did not reach the editor')); else setTimeout(check, 50);
          };
          check();
        }),
    );
    assert.match(await editor.inputValue(), /\[#\d+\]/);
    const marker = (await editor.inputValue()).match(/\[#\d+\]/)[0]; const body = `[连续反馈流程验收 ${index}/2] ${new Date().toISOString()} ${marker}`;
    await editor.fill(body);
    await action('切换标准模式').click();
    const reply = page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/feedback-service/create'));
    await button('提交反馈').click();
    const response = await reply;
    assert.equal(response.status(), 200);
    const receipt = await response.json();
    assert.equal(receipt.state, 'saved');
    receipts.push({ ...receipt, body });
    await ui('[aria-label="提交结果"]').filter({ hasText: '已提交' }).waitFor();
    assert.equal(await ui('[aria-label="提交结果"]').filter({ hasText: '未确认' }).count(), 0);
    await checkpoint(`feedback-${index}-saved`);
  }
  assert.equal(writes.length, 2);
  assert.notEqual(writes[0].requestId, writes[1].requestId);
  assert.notEqual(receipts[0].feedbackId, receipts[1].feedbackId);
  const api = JSON.parse(await readFile(new URL('../../../api/package.json', import.meta.url), 'utf8')); const entry = '/@fs/' + resolve(new URL('../../../api/', import.meta.url).pathname, api.exports['./feedback'].import);
  for (const receipt of receipts) {
    const read = await page.evaluate(async ({ entry, receipt, origin }) => { const { openFeedbackClient } = await import(entry); const client = await openFeedbackClient({ endpoint: origin + '/', serverId: receipt.serverId }); return client.readFeedback({ spaceId: receipt.spaceId, feedbackId: receipt.feedbackId }); }, { entry, receipt, origin });
    assert.equal(read.record.state, 'valid');
    assert.ok(read.record.record.content.includes(receipt.body));
    const popup = context.waitForEvent('page');
    await button('打开反馈').click();
    const admin = await popup;
    await admin.waitForURL((current) => current.origin === origin);
    const management = new URL(admin.url() || '/ui/', origin);
    management.hash = '/feedback?' + new URLSearchParams({ space: receipt.spaceId, feedback: receipt.feedbackId });
    await admin.goto(management.href);
    await admin.getByText(receipt.body, { exact: false }).first().waitFor({ timeout: 30000 });
    await admin.screenshot({ path: resolve(output, `admin-${receipts.indexOf(receipt)+1}.png`), fullPage: true });
    await admin.close();
  }
  await checkpoint('both-records-visible-in-admin');
  await page.reload();
  await open();
  await action('新建想法').click();
  const editor = ui('textarea[aria-label="想法正文"]');
  await editor.fill('[本地草稿，不发送] 刷新后仍可新建反馈');
  assert.equal(await button('提交反馈').isEnabled(), true);
  assert.equal(writes.length, 2);
  await checkpoint('reload-new-feedback-ready');
  assert.deepEqual(errors, []);
  result.status = 'passed';
} catch (error) {
  result.failure = error.stack;
  process.exitCode = 1;
  await page.screenshot({ path: resolve(output, 'failure.png'), fullPage: true }).catch(() => {});
} finally { await writeFile(resolve(output, 'result.json'), JSON.stringify(result, null, 2)); await browser.close(); console.log(JSON.stringify({ ...result, output }, null, 2)); }

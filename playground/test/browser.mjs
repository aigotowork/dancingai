/** @aiPurpose Verify self-feedback against the default development application with an owned server and temporary data. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, mkdir, readFile, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';
import {chromium, expect, selectors} from '@playwright/test';
import {openFeedbackClient} from '@dancingai/api/feedback';

const repository = fileURLToPath(new URL('../../', import.meta.url));
const temporary = await mkdtemp(join(tmpdir(), 'dancingai-playground-'));
const evidence = resolve(process.env.PLAYGROUND_EVIDENCE_DIR ?? join(repository, '.local/playground-check', String(Date.now())));
await mkdir(evidence, {recursive: true});
const reservation = createServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
const port = reservation.address().port; await new Promise(resolve => reservation.close(resolve));
const origin = `http://127.0.0.1:${port}`, endpoint = origin + '/dancingai/';
let server, browser, logs = '', sampleOriginal, sampleCandidate;
const checks = [], errors = [];
const samplePath = join(repository, 'playground/src/sample.tsx');

async function startServer() {
  server = spawn(process.execPath, ['scripts/dev.mjs'], {cwd: repository, env: {...process.env, DANCINGAI_DEV_HOST: '127.0.0.1', DANCINGAI_DEV_PORT: String(port), DANCINGAI_DEV_HMR: '0', DANCINGAI_PLAYGROUND_DATA: join(temporary, 'data')}, stdio: ['ignore', 'pipe', 'pipe']});
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Playground did not start.')), 60000);
    const data = chunk => {logs = (logs + chunk).slice(-24000); if (logs.includes(`"page":"${origin}/"`)) {clearTimeout(timeout); resolve();}};
    server.stdout.on('data', data); server.stderr.on('data', data);
    server.once('exit', code => {clearTimeout(timeout); reject(Error(`Playground exited: ${code}`));});
  });
}
async function stopServer() {
  if (!server || server.exitCode !== null) return;
  const ended = once(server, 'exit'); server.kill('SIGTERM');
  const timeout = setTimeout(() => server.kill('SIGKILL'), 10000);
  await ended; clearTimeout(timeout);
}
await selectors.register('observer', () => ({
  query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
  queryAll(_root, selector) {
    return window.__playgroundRoots.filter(root => {
      let host = root.host;
      while (host) {if (host.matches('[data-dancingai-page-tools]')) return host.isConnected; host = host.getRootNode().host;}
      return false;
    }).flatMap(root => [...root.querySelectorAll(selector)]);
  },
}));

try {
  await startServer();
  browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome'});
  const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.__playgroundRoots = [];
    const original = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function(options) {const root = original.call(this, options); window.__playgroundRoots.push(root); return root;};
  });
  const observer = selector => page.locator('observer=' + selector);
  await page.goto(origin + '/');
  await expect(page.locator('.playground-scene-status')).toHaveText('就绪', {timeout: 60000});
  await expect(page.getByLabel('场景视口', {exact: true})).toHaveValue('narrow');
  assert((await page.locator('.playground-stage').boundingBox()).width <= 390);
  await expect(page.locator('.playground-subject [data-surface="runtime"]')).toBeVisible();
  checks.push('default development entry opens the Runtime scene');
  const diagnostics = page.locator('.playground-subject button[aria-label="高级诊断"]');
  const mode = page.locator('.playground-subject select[aria-label="组件位置模式"]');
  await expect(mode).toBeHidden();
  await diagnostics.focus(); await page.keyboard.press('Enter');
  await expect(mode).toBeVisible();
  await mode.selectOption('observation');
  await expect(diagnostics).toContainText('位置观察');
  await expect(page.locator('.playground-subject')).toContainText(/位置观察 · 当前归属未知/);
  await page.keyboard.press('Escape');
  await expect(mode).toBeHidden(); await expect(diagnostics).toBeFocused();
  await diagnostics.click(); await mode.selectOption('fresh');
  await page.keyboard.press('Escape');
  await expect(diagnostics).not.toContainText('位置观察');
  checks.push('advanced diagnostics disclosure, sampling, explicit return and keyboard focus');
  await page.getByRole('button', {name: '反馈', exact: true}).click();
  await expect(page.locator('.playground-scene-status')).toHaveText('就绪', {timeout: 60000});
  const subjectEditor = page.locator('.playground-subject textarea[aria-label="反馈正文"]');
  await expect(subjectEditor).toBeVisible();
  assert(await subjectEditor.evaluate(element => element.getRootNode() === document));
  assert(await page.locator('.playground-subject').evaluate(element => ![...element.querySelectorAll('*')].some(child => child.shadowRoot)));
  await subjectEditor.fill('Subject scratch stays independent');
  assert.equal(await page.evaluate(() => {
    const probe = document.createElement('p'); document.body.append(probe);
    const margin = getComputedStyle(probe).marginTop; probe.remove(); return margin;
  }), '16px', 'Page presentation CSS must not change outside paragraphs');
  checks.push('ordinary nested editors, focus and CSS scope');

  await observer('button[aria-label="展开 Inspection"]').click();
  await observer('button[aria-label="React / Runtime Inspection"]').click();
  await observer('button[aria-label="选择 Runtime 组件"]').click();
  const box = await page.locator('.playground-subject [data-surface="feedback"] .dv-tool-heading h2').boundingBox();
  assert(box); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(observer('[aria-label="选中组件详情"] > header h3')).toHaveText('ToolPanel', {timeout: 15000});
  const sourceLocation = observer('button[aria-label^="复制源码位置"]');
  await expect(sourceLocation).toHaveAttribute('aria-label', /packages\/page\/src\/v2\/.+\.tsx:\d+/);
  const sourceFile = (await sourceLocation.getAttribute('title')).replace(/:\d+(?::\d+)?$/, '');
  await expect(observer('[aria-label="选中组件详情"]')).toContainText('height');
  checks.push('native pointer selection, original Page source and named Hooks');
  await observer('button').filter({hasText: /^添加到反馈$/}).filter({visible: true}).click();
  const editor = observer('textarea[aria-label="反馈正文"]');
  await expect(editor).toHaveValue(/\[#1\]/);
  await expect(subjectEditor).toHaveValue('Subject scratch stays independent');
  const marker = `Playground self-feedback ${Date.now()}`;
  await editor.fill(marker + '\n' + await editor.inputValue());
  const submitted = page.waitForResponse(response => response.url().endsWith('/feedback-service/create') && response.request().method() === 'POST');
  await observer('button').filter({hasText: /^提交反馈$/}).filter({visible: true}).click();
  const saved = await (await submitted).json(); assert.equal(saved.state, 'saved');
  const client = await openFeedbackClient({endpoint});
  const record = JSON.stringify(await client.readFeedback({spaceId: saved.spaceId, feedbackId: saved.feedbackId}));
  for (const text of [marker, 'ToolPanel', sourceFile]) assert(record.includes(text), `Saved feedback lacks ${text}`);
  checks.push('real Context attachment, feedback submission and SDK readback');
  await page.screenshot({path: join(evidence, 'self-feedback.png'), fullPage: true});

  await editor.fill('Observer scratch survives scene changes');
  await page.evaluate(() => {window.__observerHost = document.querySelector('[data-dancingai-page-tools]');});
  await observer('button[aria-label="关闭想法"]').filter({visible: true}).click();
  await observer('button[aria-label="关闭React / Runtime Inspection"]').filter({visible: true}).click();
  await observer('button[aria-label="收起 Inspection"]').click();
  for (const [name, scene, surface] of [['HTML 选取', 'html', 'html'], ['CSS 调试', 'css', 'css'], ['React / Runtime', 'runtime', 'runtime']]) {
    await page.getByRole('button', {name, exact: true}).click();
    await expect(page).toHaveURL(new RegExp(`scene=${scene}`));
    await expect(page.locator(`.playground-subject [data-surface="${surface}"]`)).toBeVisible();
    assert(await page.evaluate(() => window.__observerHost === document.querySelector('[data-dancingai-page-tools]')));
    await expect(editor).toHaveValue('Observer scratch survives scene changes');
  }
  await page.goBack(); await expect(page.locator('.playground-subject [data-surface="css"]')).toBeVisible();
  await page.goForward(); await expect(page.locator('.playground-subject [data-surface="runtime"]')).toBeVisible();
  checks.push('addressable scenes, history and preserved observer lifetime');

  await page.getByRole('button', {name: '计数 0', exact: true}).click();
  sampleOriginal = await readFile(samplePath, 'utf8');
  sampleCandidate = sampleOriginal.replace('<h2>交互样例</h2>', '<h2>交互样例 · 手动刷新</h2>');
  assert.notEqual(sampleCandidate, sampleOriginal);
  await writeFile(samplePath, sampleCandidate);
  await expect.poll(async () => (await (await page.request.get(origin + '/src/sample.tsx')).text()).includes('交互样例 · 手动刷新')).toBe(true);
  await expect(page.getByRole('heading', {name: '交互样例', exact: true})).toBeVisible();
  await expect(page.getByRole('button', {name: '计数 1', exact: true})).toBeVisible();
  await expect(editor).toHaveValue('Observer scratch survives scene changes');
  assert(await page.evaluate(() => window.__observerHost === document.querySelector('[data-dancingai-page-tools]')));
  await page.reload();
  await expect(page.getByRole('heading', {name: '交互样例 · 手动刷新', exact: true})).toBeVisible();
  await writeFile(samplePath, sampleOriginal); sampleOriginal = undefined;
  await page.reload();
  await expect(page.getByRole('heading', {name: '交互样例', exact: true})).toBeVisible();
  await expect(page.locator('.playground-scene-status')).toHaveText('就绪', {timeout: 30000});
  await page.getByRole('button', {name: '计数 0', exact: true}).click();
  await page.getByRole('button', {name: '重置场景', exact: true}).click();
  await expect(page.getByRole('button', {name: '计数 0', exact: true})).toBeVisible();
  assert.equal(await page.locator('[data-dancingai-page-tools]').count(), 1);
  checks.push('source edits preserve the page and feedback until manual refresh; reset preserves one observer');

  await page.getByLabel('场景视口', {exact: true}).selectOption('narrow');
  await page.getByLabel('长内容', {exact: true}).check();
  await page.setViewportSize({width: 390, height: 844});
  await expect(page.locator('.playground-subject [data-surface="runtime"]')).toBeVisible();
  await page.locator('.playground-subject button[aria-label="高级诊断"]').click();
  const popup = page.locator('.playground-subject [aria-label="Runtime 高级诊断"]');
  await expect(popup).toBeVisible();
  const popupBox = await popup.boundingBox(); assert(popupBox && popupBox.x >= 0 && popupBox.x + popupBox.width <= 390);
  await page.screenshot({path: join(evidence, 'narrow-diagnostics.png'), fullPage: true});
  await page.keyboard.press('Escape');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({path: join(evidence, 'narrow-runtime.png'), fullPage: true});
  checks.push('390px viewport and long content');

  await page.route('**/api/v1/feedback-service/discovery', route => route.fulfill({status: 503, contentType: 'application/json', body: '{"code":"service-unavailable"}'}));
  await page.reload();
  await expect(page.locator('.playground-scene-status')).toContainText('连接失败', {timeout: 30000});
  assert.equal(await page.locator('[data-dancingai-page-tools]').count(), 0);
  await page.unroute('**/api/v1/feedback-service/discovery');
  await page.getByRole('button', {name: '重新连接', exact: true}).click();
  await expect(page.locator('.playground-scene-status')).toHaveText('就绪', {timeout: 30000});
  await expect(page.locator('.playground-subject [data-surface="runtime"]')).toBeVisible();
  assert.equal(await page.locator('[data-dancingai-page-tools]').count(), 1);
  checks.push('failed service admission cleans up and can reconnect');

  assert.deepEqual(errors, []);
  await writeFile(join(evidence, 'report.json'), JSON.stringify({status: 'passed', checks, saved, errors}, null, 2));
  console.log(JSON.stringify({status: 'passed', checks, evidence}));
} catch (error) {
  await writeFile(join(evidence, 'report.json'), JSON.stringify({status: 'failed', checks, error: String(error), errors, logs}, null, 2));
  throw error;
} finally {
  if (sampleOriginal && await readFile(samplePath, 'utf8') === sampleCandidate) await writeFile(samplePath, sampleOriginal);
  await browser?.close(); await stopServer();
  await rm(temporary, {recursive: true, force: true});
}

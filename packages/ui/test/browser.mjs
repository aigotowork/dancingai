import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { serve } from '../scripts/serve.mjs';

const evidence = new URL('../../../uiux/evidence/foundation/', import.meta.url);
const run = new Date().toISOString().replaceAll(':', '-');
const output = new URL(`${run}/`, evidence);
await mkdir(output, { recursive: true });
const { server, url } = await serve();
const browser = await chromium.launch({ channel: process.env.UI_TEST_BROWSER === 'chromium' ? undefined : 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 1100 }, reducedMotion: 'reduce' });
const page = await context.newPage();
const errors = [];
const checks = [];
page.on('pageerror', error => errors.push(String(error)));
const record = (name, details) => { checks.push({ name, pass: true, details }); console.log(`PASS ${name}`); };
const capture = async (name, scene) => {
  await page.screenshot({ path: new URL(`${name}.png`, output).pathname, fullPage: true });
  const semantic = await page.locator('body').ariaSnapshot();
  const state = await page.evaluate(() => {
    const root = window.foundationTest.closedRoot ?? document;
    const surface = root.querySelector('.hui-root');
    return {
      theme: surface.dataset.huiTheme, density: surface.dataset.huiDensity,
      draft: root.querySelector('textarea')?.value,
      phase: root.querySelector('[data-phase]')?.getAttribute('data-phase') ?? 'idle',
      active: root.activeElement?.outerHTML,
      closedShadowControls: window.foundationTest.closedRoot ? [...root.querySelectorAll('button, input, textarea, select, summary, [role]')].map(node => ({ tag: node.tagName, role: node.getAttribute('role'), name: node.getAttribute('aria-label') ?? node.textContent, id: node.id })) : undefined,
      surface: surface.getBoundingClientRect().toJSON(),
      scrollWidth: surface.scrollWidth,
    };
  });
  await writeFile(new URL(`${name}.json`, output), JSON.stringify({ scene, state, semantic, viewport: page.viewportSize(), browser: browser.version() }, null, 2));
};
try {
  await page.goto(url);
  await page.getByLabel('反馈内容', { exact: true }).fill('主题、密度和页签切换后保留正文');
  const originalNode = await page.getByLabel('反馈内容', { exact: true }).elementHandle();
  await page.getByLabel('主题', { exact: true }).selectOption('dark');
  await page.getByLabel('密度', { exact: true }).selectOption('compact');
  assert.equal(await page.getByLabel('反馈内容', { exact: true }).inputValue(), '主题、密度和页签切换后保留正文');
  assert(await originalNode.evaluate(node => node.isConnected));
  record('theme-density-retain-input-and-node');

  await page.getByRole('tab', { name: '反馈', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'tab' && document.activeElement?.textContent === '检查');
  assert.equal(await page.getByRole('tab', { name: '检查', exact: true }).getAttribute('aria-selected'), 'false');
  await page.keyboard.press('Enter');
  assert.equal(await page.getByRole('tab', { name: '检查', exact: true }).getAttribute('aria-selected'), 'true');
  await page.getByLabel('调查笔记').fill('页签内未保存的笔记');
  await page.getByRole('tab', { name: '反馈', exact: true }).click();
  await page.getByRole('tab', { name: '检查', exact: true }).click();
  assert.equal(await page.getByLabel('调查笔记').inputValue(), '页签内未保存的笔记');
  await page.getByRole('tab', { name: '反馈', exact: true }).click();
  record('radix-tabs-manual-keyboard-and-draft-retention');

  await page.getByLabel('反馈内容', { exact: true }).fill('');
  await page.getByRole('button', { name: '演示保存', exact: true }).click();
  assert.equal(await page.getByLabel('反馈内容', { exact: true }).getAttribute('aria-invalid'), 'true');
  assert.match(await page.getByLabel('反馈内容', { exact: true }).getAttribute('aria-describedby'), /error/);
  await capture('field-invalid', 'invalid field association');
  await page.getByLabel('反馈内容', { exact: true }).fill('保留待核对的原正文');
  await page.getByRole('button', { name: '演示保存', exact: true }).click();
  const pending = page.getByRole('button', { name: '保存中…', exact: true });
  assert.equal(await pending.getAttribute('aria-busy'), 'true');
  assert.equal(await pending.evaluate(node => node === document.activeElement), true);
  await capture('save-pending', 'controlled pending state; no service writes');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await page.getByText('预览状态控制（不产生业务效果）', { exact: true }).click();
  assert.equal(await page.getByLabel('预览尝试数').textContent(), '1');
  await page.getByRole('button', { name: '注入未知结果' }).click();
  assert.equal(await page.getByLabel('反馈内容', { exact: true }).inputValue(), '保留待核对的原正文');
  assert.equal(await page.locator('[data-phase="unknown"]').count(), 1);
  record('invalid-association-pending-no-repeat-unknown-retention');

  await page.getByRole('button', { name: '查看保存范围', exact: true }).click();
  await page.getByRole('dialog', { name: '保存范围', exact: true }).waitFor();
  await page.getByLabel('范围备注').fill('弹层内部草稿');
  const parentDialog = page.getByRole('dialog', { name: '保存范围', exact: true });
  const nestedOpener = parentDialog.getByRole('button', { name: '查看内层材料', exact: true });
  await nestedOpener.click();
  const nestedDialog = page.getByRole('dialog', { name: '内层材料', exact: true });
  await nestedDialog.waitFor();
  await nestedDialog.getByLabel('内层备注', { exact: true }).fill('逐层关闭保留的阅读备注');
  await page.keyboard.press('Escape');
  await nestedDialog.waitFor({ state: 'hidden' });
  assert.equal(await parentDialog.isVisible(), true, 'Escape must close only the innermost native dialog');
  assert.equal(await nestedOpener.evaluate(node => node === document.activeElement), true);
  assert.equal(await page.getByLabel('范围备注').inputValue(), '弹层内部草稿');
  await nestedOpener.click();
  assert.equal(await nestedDialog.getByLabel('内层备注', { exact: true }).inputValue(), '逐层关闭保留的阅读备注');
  await nestedDialog.getByRole('button', { name: '关闭', exact: true }).click();
  assert.equal(await parentDialog.isVisible(), true);
  assert.equal(await nestedOpener.evaluate(node => node === document.activeElement), true);
  record('nested-native-dialog-cancel-and-close-stay-local-with-focus-return');
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => !document.hasFocus() || !!document.activeElement?.closest('dialog')), true);
  }
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('button', { name: '查看保存范围', exact: true }).evaluate(node => node === document.activeElement), true);
  await page.getByRole('button', { name: '查看保存范围', exact: true }).click();
  assert.equal(await page.getByLabel('范围备注').inputValue(), '弹层内部草稿');
  await page.keyboard.press('Escape');
  record('native-dialog-containment-return-focus-retained-input');
  await capture('workbench-dark-unknown', 'workbench');

  const css = await readFile(new URL('../dist/styles.css', import.meta.url), 'utf8');
  assert.equal(await page.evaluate(() => window.foundationTest.css), css);
  const isolation = await page.evaluate(() => {
    const outside = document.querySelector('#outside-button');
    const before = getComputedStyle(outside).backgroundColor;
    const a = window.foundationTest.installStyles(document);
    const b = window.foundationTest.installStyles(document);
    const count = document.querySelectorAll('style[data-hui-styles]').length;
    a.release(); a.release(); b.release();
    const after = getComputedStyle(outside).backgroundColor;
    const css = document.createElement('style');
    css.textContent = 'button { background: rgb(255, 0, 0); border: 9px solid green; font-size: 31px; } textarea { background: rgb(255, 0, 0); }';
    document.head.append(css);
    return { before, after, count, retained: document.querySelectorAll('style[data-hui-styles]').length,
      button: getComputedStyle(document.querySelector('.hui-button')).fontSize,
      textarea: getComputedStyle(document.querySelector('.hui-textarea')).backgroundColor };
  });
  assert.equal(isolation.before, isolation.after);
  assert.equal(isolation.count, 1); assert.equal(isolation.retained, 1);
  assert.equal(isolation.button, '14px'); assert.notEqual(isolation.textarea, 'rgb(255, 0, 0)');
  const pristine = await page.evaluate(() => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const doc = frame.contentDocument;
    doc.body.innerHTML = '<button>Outside</button><div class="hui-root"><button class="hui-button">Inside</button></div>';
    const outer = doc.querySelector('button');
    const before = { color: getComputedStyle(outer).color, font: getComputedStyle(outer).font, background: getComputedStyle(outer).backgroundColor };
    const lease = window.foundationTest.installStyles(doc);
    const after = { color: getComputedStyle(outer).color, font: getComputedStyle(outer).font, background: getComputedStyle(outer).backgroundColor };
    let mismatchedNonceRejected = false;
    try { window.foundationTest.installStyles(doc, { nonce: 'different-nonce' }); } catch { mismatchedNonceRejected = true; }
    lease.release(); frame.remove();
    return { before, after, mismatchedNonceRejected };
  });
  assert.deepEqual(pristine.before, pristine.after);
  assert.equal(pristine.mismatchedNonceRejected, true);
  record('generated-css-equality-style-leases-and-scoped-isolation', isolation);

  await page.setViewportSize({ width: 420, height: 1100 });
  await page.goto(`${url}/?scene=extension`);
  await page.getByLabel('反馈内容', { exact: true }).waitFor();
  assert.equal(await page.locator('.hui-root').evaluate(node => node.getBoundingClientRect().width), 384);
  await capture('extension-384', 'extension container exactly 384 CSS px');
  await page.setViewportSize({ width: 390, height: 1100 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await capture('extension-390', 'extension');
  await page.evaluate(() => { document.body.style.zoom = '2'; });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole('button', { name: '演示保存', exact: true }).scrollIntoViewIfNeeded();
  await capture('extension-200-percent', 'extension at CSS zoom 2; not OS/browser zoom');
  record('390-width-and-200-percent-reflow');

  await page.goto(url);
  await page.getByRole('button', { name: '返回反馈列表', exact: true }).click();
  assert.equal(await page.getByLabel('反馈内容', { exact: true }).isVisible(), false);
  await page.getByRole('button', { name: '结算按钮在窄屏被遮住', exact: true }).click();
  await page.getByLabel('反馈内容', { exact: true }).waitFor();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByLabel('主题', { exact: true }).selectOption('system');
  assert.equal(await page.locator('.hui-root').evaluate(node => getComputedStyle(node).colorScheme), 'dark');
  record('narrow-list-detail-navigation-and-system-theme');

  await page.goto(`${url}/?scene=shadow`);
  await page.waitForFunction(() => !!window.foundationTest.closedRoot?.querySelector('textarea'));
  assert.equal(await page.evaluate(() => document.querySelector('#closed-shadow-host').shadowRoot), null);
  const shadowBefore = await page.evaluate(() => {
    const root = window.foundationTest.closedRoot;
    const button = [...root.querySelectorAll('button')].find(node => node.textContent === '查看保存范围');
    button.click();
    return { width: root.querySelector('.hui-root').getBoundingClientRect().width, color: getComputedStyle(button).color };
  });
  await page.waitForFunction(() => window.foundationTest.closedRoot.querySelector('dialog').open);
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => !document.hasFocus() || !!window.foundationTest.closedRoot.activeElement?.closest('dialog')), true);
  }
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.foundationTest.closedRoot.querySelector('dialog').open);
  assert.equal(await page.evaluate(() => window.foundationTest.closedRoot.activeElement?.textContent), '查看保存范围');
  await capture('closed-shadow-runtime', 'closed ShadowRoot; test bridge retains original root');
  const cleanup = await page.evaluate(() => {
    const root = window.foundationTest.closedRoot;
    const extra = window.foundationTest.installStyles(root);
    extra.release(); extra.release();
    const retained = root.querySelectorAll('style[data-hui-styles]').length;
    window.foundationTest.cleanup();
    return { retained, after: root.querySelectorAll('style[data-hui-styles]').length, docAfter: document.querySelectorAll('style[data-hui-styles]').length };
  });
  assert.deepEqual(cleanup, { retained: 1, after: 0, docAfter: 0 });
  record('closed-shadow-dialog-focus-and-owned-cleanup', shadowBefore);
  assert.deepEqual(errors, []);
  record('no-browser-runtime-errors');
} catch (error) {
  await page.screenshot({ path: new URL('failure.png', output).pathname, fullPage: true });
  checks.push({ pass: false, error: String(error), stack: error.stack });
  throw error;
} finally {
  const source = await readFile(new URL('../dist/styles.css', import.meta.url));
  await writeFile(new URL('results.json', output), JSON.stringify({ run, checks, errors, cssSha256: createHash('sha256').update(source).digest('hex'), limits: 'Presentation fixtures only; no domain API, actual MV3, page runtime or storage effect acceptance.' }, null, 2));
  console.log(`Evidence: ${output.pathname}`);
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}

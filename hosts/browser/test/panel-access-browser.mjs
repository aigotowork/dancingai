/** Native Sidebar opening on an ordinary non-runtime website and actual floating-panel drags. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {chromium, expect} from '@playwright/test';
import {attachTarget} from './cdp-target.mjs';

const candidate = resolve(process.env.BROWSER_CONTEXT_ARTIFACT ?? '../../examples/extensions/browser/dist');
const evidence = resolve(process.env.BROWSER_PANEL_EVIDENCE ?? '.artifacts/panel-access-' + Date.now());
const runtimeUrl = process.env.BROWSER_CONTEXT_URL ?? 'http://127.0.0.1:5440/?dancingai=true&surface=sidebar';
const temporary = await mkdtemp(join(tmpdir(), 'panel-access-'));
const fixture = createServer((req, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end('<!doctype html><title>普通网页 Inspection</title><style>body{font:16px system-ui;margin:32px}main{margin-top:160px;margin-left:65%}button{padding:16px}</style><h1>普通网页</h1><main><button id="subject" onclick="this.dataset.clicks=String(+(this.dataset.clicks||0)+1)">普通网页目标</button></main>');
});
await new Promise(done => fixture.listen(0, '127.0.0.1', done));
const ordinaryUrl = `http://inspection.test:${fixture.address().port}/`;
await mkdir(evidence, {recursive: true});
const checks = [], errors = [];
let context, page, sidebar;
try {
  context = await chromium.launchPersistentContext(join(temporary, 'profile'), {
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: false, viewport: {width: 1440, height: 900},
    args: ['--enable-unsafe-extension-debugging', '--host-resolver-rules=MAP inspection.test 127.0.0.1', '--no-proxy-server'],
    ignoreDefaultArgs: ['--disable-extensions'],
  });
  const cdp = await context.browser().newBrowserCDPSession();
  const extension = await cdp.send('Extensions.loadUnpacked', {path: candidate});
  await expect.poll(async () => context.serviceWorkers()[0]?.evaluate(() => chrome.action.onClicked.hasListeners()).catch(() => false), {timeout: 15000}).toBe(true);
  const openNative = async url => {
    page = await context.newPage(); page.on('pageerror', error => errors.push(String(error))); await page.goto(url); await page.bringToFront();
    const {targetInfos} = await cdp.send('Target.getTargets', {filter: [{type: 'tab', exclude: false}, {exclude: true}]});
    await cdp.send('Extensions.triggerAction', {id: extension.id, targetId: targetInfos.find(t => t.url === page.url()).targetId});
    const launcher = page.locator('[data-harness-tool-launcher]');
    await expect(launcher).toBeVisible();
    await launcher.getByRole('button', {name: '连接与设置', exact: true}).click();
    let target;
    await expect.poll(async () => !!(target = (await cdp.send('Target.getTargets')).targetInfos.find(t => t.url === `chrome-extension://${extension.id}/sidepanel/index.html`))).toBe(true);
    await sidebar?.close(); sidebar = await attachTarget(cdp, target.targetId);
    await sidebar.wait(`document.querySelector('[aria-label="反馈与上下文"]')`, 'ordinary Sidebar');
    await nativeClick('上下文');
    await sidebar.wait(`[...document.querySelectorAll('button')].some(el=>el.textContent.trim()==='打开 Inspection')`, 'independent Inspection entry without service');
    await nativeClick('打开 Inspection');
    await expect(page.locator('[data-harness-inspection-panel="html"]')).toBeVisible();
    await page.bringToFront();
  };
  const nativeClick = async label => {
    const point = await sidebar.evaluate(`(()=>{const el=[...document.querySelectorAll('button')].find(el=>el.textContent.trim()===${JSON.stringify(label)});if(!el)throw Error('Missing action');const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await sidebar.send('Input.dispatchMouseEvent', {type: 'mousePressed', button: 'left', clickCount: 1, ...point});
    await sidebar.send('Input.dispatchMouseEvent', {type: 'mouseReleased', button: 'left', clickCount: 1, ...point});
  };
  const drag = async (panel, label) => {
    const handle = panel.locator('[data-harness-panel-drag-handle]').first();
    await expect(handle).toBeVisible();
    const before = await panel.boundingBox(), header = await handle.boundingBox();
    assert(before && header);
    const x = header.x + Math.min(45, header.width / 4), y = header.y + header.height / 2;
    const dx = before.x < 300 ? 190 : -150, dy = before.y < 160 ? 110 : -110;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, {steps: 8}); await page.mouse.up();
    const after = await panel.boundingBox(); assert(after);
    assert(Math.abs(after.x - before.x) > 50 && Math.abs(after.y - before.y) > 50, label + ' moved with pointer');
    assert(after.x >= 0 && after.y >= 0 && after.x < 1440 && after.y < 900, label + ' remains reachable');
    checks.push({label, before, after});
  };
  await openNative(ordinaryUrl);
  await expect(page.locator('[data-harness-tool-launcher]').getByRole('button', {name: 'Runtime Inspection', exact: true})).not.toBeVisible();
  const html = page.locator('[data-harness-inspection-panel="html"]');
  await html.getByRole('button', {name: '选择元素', exact: true}).click();
  await expect(html.getByRole('button', {name: '取消选择', exact: true})).toBeVisible();
  const ordinaryTarget = await page.locator('#subject').boundingBox(); assert(ordinaryTarget);
  await page.mouse.click(ordinaryTarget.x + ordinaryTarget.width / 2, ordinaryTarget.y + ordinaryTarget.height / 2);
  await expect(html.locator('[aria-label="节点详情"]')).toContainText('<button>');
  assert.equal(await page.locator('#subject').getAttribute('data-clicks'), null, 'inspection selection suppresses business click');
  await drag(html, 'ordinary HTML Inspection');
  await expect(html.locator('[aria-label="节点详情"]')).toContainText('<button>');
  await html.getByRole('button', {name: '关闭 Inspection', exact: true}).click();
  await nativeClick('打开 Inspection'); await page.bringToFront();
  await expect(html).toBeVisible();
  checks.push({label: 'native Sidebar opens usable HTML without Runtime or Feedback service'});
  await html.getByRole('button', {name: '关闭 Inspection', exact: true}).click();
  await page.locator('[data-harness-tool-launcher]').getByRole('button', {name: 'Feedback', exact: true}).click();
  const feedback = page.locator('html > [data-harness-page-context], body > [data-harness-page-context]');
  const body = feedback.getByRole('textbox', {name: '反馈正文', exact: true});
  await body.fill('拖动后保留原反馈正文。'); await drag(feedback, 'ordinary Feedback');
  await expect(body).toHaveValue('拖动后保留原反馈正文。');
  await page.screenshot({path: join(evidence, 'ordinary-feedback.png')});
  await feedback.getByRole('button', {name: '关闭', exact: true}).click();
  await page.close();
  await openNative(runtimeUrl);
  const launcher = page.locator('[data-harness-tool-launcher]');
  await expect(launcher.getByRole('button', {name: 'Runtime Inspection', exact: true})).toBeVisible();
  await page.locator('[data-harness-inspection-panel="html"]').getByRole('button', {name: '关闭 Inspection', exact: true}).click();
  await launcher.getByRole('button', {name: 'Runtime Inspection', exact: true}).click();
  const runtime = page.locator('[data-harness-inspection-panel="runtime"]');
  await expect(runtime.getByRole('button', {name: '选择组件', exact: true})).toBeEnabled({timeout: 30000});
  await runtime.getByRole('button', {name: '选择组件', exact: true}).click();
  await expect(runtime.getByRole('button', {name: '取消选择', exact: true})).toBeVisible();
  const sample = page.locator('#sample button'); await sample.scrollIntoViewIfNeeded();
  const runtimeTarget = await sample.boundingBox(); assert(runtimeTarget);
  await page.mouse.click(runtimeTarget.x + runtimeTarget.width / 2, runtimeTarget.y + runtimeTarget.height / 2);
  await expect(runtime.locator('[aria-label="节点详情"]')).toContainText('ExampleOrder');
  await drag(runtime, 'Runtime Inspection');
  await expect(runtime.locator('[aria-label="节点详情"]')).toContainText('ExampleOrder');
  await launcher.getByRole('button', {name: 'HTML Inspection', exact: true}).click();
  await expect(page.locator('[data-harness-inspection-panel="html"]')).toBeVisible();
  await expect(runtime).toBeVisible();
  await expect(page.locator('[data-harness-inspection-panel="html"] [data-dancingai-exploration-section]')).not.toContainText('正在读取页面节点');
  await page.screenshot({path: join(evidence, 'runtime-and-html.png')});
  await writeFile(join(evidence, 'result.json'), JSON.stringify({status: 'pass', candidate, extensionId: extension.id, ordinaryUrl, runtimeUrl, checks}, null, 2));
  console.log(JSON.stringify({evidence, checks}));
} catch (error) {
  await page?.screenshot({path: join(evidence, 'failure.png')}).catch(() => {});
  const workerDiagnostics = await context?.serviceWorkers()[0]?.evaluate(async () => {
    const tabs = await chrome.tabs.query({active: true});
    return {tabs: await Promise.all(tabs.map(async tab => ({id: tab.id, url: tab.url, title: await chrome.action.getTitle({tabId: tab.id}), badge: await chrome.action.getBadgeText({tabId: tab.id}), isolated: await chrome.scripting.executeScript({target: {tabId: tab.id}, func: () => ({secureContext: isSecureContext, randomUUID: typeof crypto.randomUUID, getRandomValues: typeof crypto.getRandomValues})}).catch(error => ({error: String(error)}))}))), permissions: await chrome.permissions.getAll(), pageIntent: await chrome.storage.session.get('harness.page-tool-intent.v1')};
  }).catch(() => null);
  await writeFile(join(evidence, 'failure.json'), JSON.stringify({error: String(error), errors, checks, workerDiagnostics, sidebar: await sidebar?.evaluate('document.body.innerText').catch(() => null)}, null, 2));
  throw error;
} finally {
  await sidebar?.close().catch(() => {}); await context?.close();
  await new Promise(done => fixture.close(done)); await rm(temporary, {recursive: true, force: true});
}

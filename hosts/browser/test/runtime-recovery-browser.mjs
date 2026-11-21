/** Actual page-toolbar intent recovers local service authority, including MV3 restart. */
import assert from 'node:assert/strict';
import {mkdir, mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {chromium, expect} from '@playwright/test';
import {attachTarget} from './cdp-target.mjs';

const candidate = resolve(process.env.BROWSER_CONTEXT_ARTIFACT ?? '../../examples/extensions/browser/dist');
const url = process.env.BROWSER_CONTEXT_URL ?? 'http://127.0.0.1:5440/?dancingai=true&surface=runtime';
const evidence = resolve('.artifacts/runtime-recovery-' + Date.now());
const temporary = await mkdtemp(join(tmpdir(), 'runtime-recovery-'));
await mkdir(evidence, {recursive: true});
let context, page;
const checks = [];
try {
  context = await chromium.launchPersistentContext(join(temporary, 'profile'), {
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: false, viewport: {width: 1440, height: 900},
    args: ['--enable-unsafe-extension-debugging'], ignoreDefaultArgs: ['--disable-extensions'],
  });
  const cdp = await context.browser().newBrowserCDPSession();
  const extension = await cdp.send('Extensions.loadUnpacked', {path: candidate});
  page = await context.newPage();
  await page.goto(url);
  const subject = page.locator('#sample button');
  await expect(subject).toBeVisible({timeout: 60000});
  await page.bringToFront();
  const targets = await cdp.send('Target.getTargets', {filter: [{type: 'tab', exclude: false}, {exclude: true}]});
  await cdp.send('Extensions.triggerAction', {id: extension.id, targetId: targets.targetInfos.find(t => t.url === page.url()).targetId});
  const launcher = page.locator('[data-harness-tool-launcher]');
  const runtime = page.locator('[data-harness-inspection-panel="runtime"]');
  const pick = async label => {
    await launcher.getByRole('button', {name: 'Runtime Inspection', exact: true}).click();
    await expect(runtime.getByRole('button', {name: '选择组件', exact: true})).toBeEnabled({timeout: 30000});
    await runtime.getByRole('button', {name: '选择组件', exact: true}).click();
    await expect(runtime.getByRole('button', {name: '取消选择', exact: true})).toBeVisible();
    await subject.scrollIntoViewIfNeeded();
    const rect = await subject.boundingBox();
    assert(rect);
    await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
    await expect(runtime.locator('[aria-label="节点详情"]')).toContainText('ExampleOrder');
    const details = await runtime.locator('[aria-label="节点详情"]').innerText();
    await page.screenshot({path: join(evidence, label + '.png')});
    checks.push({label, details});
  };
  await pick('cold-direct-runtime');
  await runtime.getByRole('button', {name: '关闭 Inspection', exact: true}).click();
  const before = (await cdp.send('Target.getTargets')).targetInfos.find(t => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${extension.id}/`))?.targetId;
  assert(before, 'native extension Worker exists before stop');
  await launcher.getByRole('button', {name: '连接与设置', exact: true}).click();
  let panelTarget;
  await expect.poll(async () => !!(panelTarget = (await cdp.send('Target.getTargets')).targetInfos.find(t => t.url === `chrome-extension://${extension.id}/sidepanel/index.html`))).toBe(true);
  const panel = await attachTarget(cdp, panelTarget.targetId);
  const snapshot = () => panel.evaluate(`chrome.runtime.sendMessage({type:'dancingai.sidepanel.targets.request',requestId:crypto.randomUUID(),action:'snapshot'})`);
  const beforePicker = await snapshot();
  await panel.send('ServiceWorker.enable');
  await panel.send('ServiceWorker.stopAllWorkers');
  await expect.poll(async () => (await cdp.send('Target.getTargets')).targetInfos.some(t => t.targetId === before), {timeout: 10000}).toBe(false);
  await page.bringToFront();
  await pick('worker-restart-direct-runtime');
  let after;
  await expect.poll(async () => !!(after = (await cdp.send('Target.getTargets')).targetInfos.find(t => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${extension.id}/`))?.targetId), {timeout: 10000}).toBe(true);
  const afterPicker = await snapshot();
  assert.notEqual(afterPicker.state.registry.workerInstanceId, beforePicker.state.registry.workerInstanceId, 'fresh Worker instance owns the second component proof');
  await writeFile(join(evidence, 'result.json'), JSON.stringify({status: 'pass', candidate, url, extensionId: extension.id, before, after, beforePicker, afterPicker, checks}, null, 2));
  console.log(JSON.stringify({evidence, checks}));
} catch (error) {
  await page?.screenshot({path: join(evidence, 'failure.png')}).catch(() => {});
  await writeFile(join(evidence, 'failure.json'), JSON.stringify({error: String(error), checks, toolbar: await page?.locator('[data-harness-tool-launcher]').innerText().catch(() => null), runtime: await page?.locator('[data-harness-inspection-panel="runtime"]').innerText().catch(() => null)}, null, 2));
  throw error;
} finally {
  await context?.close();
  await rm(temporary, {recursive: true, force: true});
}

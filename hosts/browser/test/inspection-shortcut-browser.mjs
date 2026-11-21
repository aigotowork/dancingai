/** Narrow actual MV3 keyboard journey. Uses only an explicitly selected built artifact and disposable profile. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
const require = createRequire(new URL('../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium, expect} = require('@playwright/test');
assert(process.env.BROWSER_CONTEXT_ARTIFACT, 'Choose the controller-approved extension artifact.');
const artifact = resolve(process.env.BROWSER_CONTEXT_ARTIFACT), evidence = resolve(process.env.BROWSER_SHORTCUT_EVIDENCE ?? `apps/browser/.local/inspection-shortcut-${Date.now()}`);
await mkdir(evidence, {recursive: true}); const temporary = await mkdtemp(join(tmpdir(), 'inspection-shortcut-'));
const checks = [], errors = []; let context;
try {
  context = await chromium.launchPersistentContext(temporary, {channel: 'chrome', headless: false, viewport: {width: 1600, height: 1100}, args: ['--enable-unsafe-extension-debugging', '--disable-background-networking', '--no-proxy-server'], ignoreDefaultArgs: ['--disable-extensions']});
  const cdp = await context.browser().newBrowserCDPSession(), extension = await cdp.send('Extensions.loadUnpacked', {path: artifact});
  await expect.poll(() => context.serviceWorkers().some(worker => worker.url().startsWith(`chrome-extension://${extension.id}/`))).toBe(true);
  const worker = context.serviceWorkers().find(worker => worker.url().startsWith(`chrome-extension://${extension.id}/`));
  await expect.poll(() => worker.evaluate(() => chrome.action.onClicked.hasListeners())).toBe(true);
  const page = await context.newPage(); page.setDefaultTimeout(12000); page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {window.__keyReceipts = []; window.__pointerMoves = 0; window.addEventListener('pointermove', () => window.__pointerMoves++, true); window.addEventListener('keydown', event => window.__keyReceipts.push({code: event.code, alt: event.altKey, shift: event.shiftKey, repeat: event.repeat, trusted: event.isTrusted}), true);});
  await page.goto('http://127.0.0.1:5440/?dancingai=true&surface=sidebar'); await page.bringToFront();
  const {targetInfos} = await cdp.send('Target.getTargets', {filter: [{type: 'tab', exclude: false}, {exclude: true}]});
  const target = targetInfos.find(item => item.url === page.url()); assert(target); await cdp.send('Extensions.triggerAction', {id: extension.id, targetId: target.targetId});
  const launcher = page.locator('[data-harness-tool-launcher]'), html = page.locator('[data-harness-inspection-panel="html"]'), runtime = page.locator('[data-harness-inspection-panel="runtime"]');
  await launcher.waitFor();
  await page.evaluate(() => {const fixture = document.createElement('section'); fixture.id = 'native-shortcut-subject'; fixture.style.cssText = 'position:fixed;left:60px;top:180px;width:260px;height:120px;z-index:100;background:white;padding:12px'; fixture.innerHTML = '<style>#native-shortcut-subject .shortcut-menu{display:none}#native-shortcut-subject:hover .shortcut-menu{display:block}</style><span>Hover-only subject</span><div class="shortcut-menu"><button>Original hover target</button></div><input aria-label="Native shortcut input">'; document.body.append(fixture); window.__businessClicks = 0; fixture.querySelector('button').onclick = () => window.__businessClicks++;});
  const hoverTarget = page.getByRole('button', {name: 'Original hover target', exact: true});
  const hover = async () => {await page.locator('#native-shortcut-subject').hover({position: {x: 20, y: 20}}); await hoverTarget.hover();};
  await launcher.getByRole('button', {name: 'HTML Inspection', exact: true}).click();
  const htmlPick = html.getByRole('button', {name: '选择元素', exact: true}); await htmlPick.waitFor();
  if (process.env.SHORTCUT_EXPECT_HINT === '1') await expect(html.locator('kbd')).toHaveText('Alt+Shift+C');
  await hover(); const before = await page.evaluate(() => window.__pointerMoves);
  await page.keyboard.press('Alt+Shift+C'); await expect(html.getByRole('button', {name: '取消选择', exact: true})).toBeVisible();
  assert.equal(await page.evaluate(() => window.__pointerMoves), before); await expect(hoverTarget).toBeVisible();
  await page.screenshot({path: join(evidence, 'html-stationary-key.png')});
  // A stationary click must select the exact original subject and consume its business activation.
  await page.mouse.down(); await page.mouse.up(); await expect(html.locator('[aria-label="节点详情"]')).toContainText('Original hover target');
  assert.equal(await page.evaluate(() => window.__businessClicks), 0); checks.push('trusted AltShiftC starts HTML without pointer movement; hover remains; exact original click selected and consumed');
  await page.getByRole('textbox', {name: 'Native shortcut input', exact: true}).focus(); await page.keyboard.press('Alt+Shift+C');
  await expect(html.getByRole('button', {name: '取消选择', exact: true})).toHaveCount(0); checks.push('editable target ignores native shortcut');
  await page.getByRole('textbox', {name: 'Native shortcut input', exact: true}).evaluate(input => input.blur()); await hover();
  await page.keyboard.down('Alt'); await page.keyboard.down('Shift'); await page.keyboard.down('KeyC'); await page.keyboard.down('KeyC');
  await expect(html.getByRole('button', {name: '取消选择', exact: true})).toBeVisible();
  await page.keyboard.up('KeyC'); await page.keyboard.up('Shift'); await page.keyboard.up('Alt'); await page.keyboard.press('Escape'); await expect(htmlPick).toBeVisible(); checks.push('native repeated keydown does not toggle picker; Escape cleans up');
  await launcher.getByRole('button', {name: 'Runtime Inspection', exact: true}).click(); const runtimePick = runtime.getByRole('button', {name: '选择组件', exact: true}); await runtimePick.waitFor();
  if (process.env.SHORTCUT_EXPECT_HINT === '1') await expect(runtime.locator('kbd')).toHaveText('Alt+Shift+C');
  await hover(); const runtimeBefore = await page.evaluate(() => window.__pointerMoves); await page.keyboard.press('Alt+Shift+C');
  await expect(runtime.getByRole('button', {name: '取消选择', exact: true})).toBeVisible(); await expect(html.getByRole('button', {name: '取消选择', exact: true, includeHidden: true})).toHaveCount(0);
  assert.equal(await page.evaluate(() => window.__pointerMoves), runtimeBefore); await page.keyboard.press('Escape'); await expect(runtimePick).toBeVisible(); checks.push('Runtime foreground starts only original Runtime picker without pointer movement');
  for (const panel of [runtime, html]) await panel.getByRole('button', {name: '关闭 Inspection', exact: true}).click();
  await hover(); await page.keyboard.press('Alt+Shift+C'); await expect(page.locator('[data-file-feedback-picker]')).toHaveCount(0); checks.push('closed inspections have no keyboard pick authority');
  await writeFile(join(evidence, 'result.json'), JSON.stringify({passed: true, artifact, checks, errors, keys: await page.evaluate(() => window.__keyReceipts)}, null, 2)); console.log('PASS native MV3 shortcut: ' + evidence);
} catch (error) {const page = context?.pages().at(-1); await page?.screenshot({path: join(evidence, 'failure.png')}).catch(() => {}); await writeFile(join(evidence, 'result.json'), JSON.stringify({passed: false, artifact, error: String(error), checks, errors}, null, 2)); console.error(evidence); throw error;}
finally {await context?.close(); await rm(temporary, {recursive: true, force: true});}

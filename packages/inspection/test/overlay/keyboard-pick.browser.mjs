/** Native physical-key events while a tool retains focus and the subject is hovered without movement. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, writeFile} from 'node:fs/promises';
const requireTool = createRequire(new URL('../../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium, expect} = requireTool('@playwright/test');
const requireUi = createRequire(new URL('../../../ui/package.json', import.meta.url)), {build} = requireUi('esbuild');
const bundle = await build({stdin: {contents: `import {createBrowserOverlayAgent} from './src/browser/browser-overlay-agent.js'; import {bindPanelShortcut} from '@dancingai/ui/dom'; window.keyboardFixture={createBrowserOverlayAgent,bindPanelShortcut};`, resolveDir: new URL('../../', import.meta.url).pathname, loader: 'ts'}, bundle: true, write: false, format: 'esm', platform: 'browser'});
const evidence = new URL(`../.local/keyboard-pick-${Date.now()}/`, import.meta.url); await mkdir(evidence, {recursive: true});
const browser = await chromium.launch({headless: true, channel: 'chrome'}), page = await browser.newPage({viewport: {width: 900, height: 700}});
const checks = [];
try {
  await page.setContent('<style>#subject{margin:100px;width:260px;height:100px}#subject button{display:none}#subject:hover button{display:block}</style><section id="tools" data-tool><button id="trigger">Pick original Runtime</button><input aria-label="Draft"></section><section id="subject">Hover subject<button>Hovered original</button></section>');
  await page.addScriptTag({type: 'module', content: bundle.outputFiles[0].text}); await page.waitForFunction(() => window.keyboardFixture);
  await page.evaluate(() => {
    window.transitions = []; window.triggers = 0; window.moves = 0; window.business = 0; window.keys = [];
    window.addEventListener('pointermove', () => window.moves++, true); window.addEventListener('keydown', event => window.keys.push({code: event.code, key: event.key, trusted: event.isTrusted, repeat: event.repeat}), true);
    document.querySelector('#subject button').onclick = () => window.business++;
    window.agent = window.keyboardFixture.createBrowserOverlayAgent({document, query: {async componentAtPoint() {return 'original';}, async componentHighlight() {return undefined;}},
      isToolUiTarget: target => target instanceof Element && !!target.closest('[data-tool]'), onReviewTransition: transition => window.transitions.push(transition.kind)});
    const trigger = document.querySelector('#trigger'); trigger.onclick = () => {window.triggers++; window.agent.enableReviewMode();};
    window.binding = window.keyboardFixture.bindPanelShortcut(document.querySelector('#tools'), {isActive: () => !document.querySelector('#tools').hidden, onTrigger: () => trigger.click()});
    trigger.focus();
  });
  await page.locator('#subject').hover({position: {x: 20, y: 10}}); await page.getByRole('button', {name: 'Hovered original', exact: true}).hover();
  const moves = await page.evaluate(() => window.moves); await page.keyboard.press('Alt+Shift+C');
  assert.equal(await page.evaluate(() => window.moves), moves); assert.equal(await page.evaluate(() => document.activeElement.id), 'trigger');
  assert.equal(await page.evaluate(() => window.agent.getState().mode.kind), 'review'); checks.push('native AltShiftC starts original review at stationary hover while tool trigger retains focus');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => window.agent.getState().mode.kind), 'idle', 'active Escape must reach the original mode even from excluded tool focus');
  assert.equal(await page.evaluate(() => window.transitions.filter(kind => kind === 'cancel').length), 1); checks.push('immediate trusted Escape cancels once despite original tool focus');
  // Tool pointer activations remain excluded while review is active.
  await page.keyboard.press('Alt+Shift+C'); await page.getByRole('textbox', {name: 'Draft', exact: true}).click(); await page.keyboard.press('A');
  assert.equal(await page.evaluate(() => window.agent.getState().mode.kind), 'review'); await expect(page.getByRole('textbox', {name: 'Draft', exact: true})).toHaveValue('A');
  await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => window.agent.getState().mode.kind), 'idle');
  checks.push('tool pointer activation and ordinary typing stay excluded; Escape still releases original review');
  await page.getByRole('textbox', {name: 'Draft', exact: true}).focus(); await page.keyboard.press('Alt+Shift+C'); assert.equal(await page.evaluate(() => window.triggers), 2);
  await page.evaluate(() => {document.querySelector('#trigger').focus(); for (const flags of [{repeat: true}, {isComposing: true}, {ctrlKey: true}, {metaKey: true}]) window.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyC', altKey: true, shiftKey: true, bubbles: true, cancelable: true, ...flags}));});
  assert.equal(await page.evaluate(() => window.triggers), 2); checks.push('native editable and explicit synthetic repeat/composition/modifier guards retain shortcut ownership');
  await page.evaluate(() => {window.agent.dispose(); window.binding.dispose();}); await page.keyboard.press('Alt+Shift+C'); assert.equal(await page.evaluate(() => window.triggers), 2);
  await page.screenshot({path: new URL('after-escape.png', evidence).pathname});
  await writeFile(new URL('result.json', evidence), JSON.stringify({passed: true, checks, keys: await page.evaluate(() => window.keys)}, null, 2)); console.log('PASS native keyboard pick: ' + evidence.pathname);
} catch (error) {await page.screenshot({path: new URL('failure.png', evidence).pathname}); await writeFile(new URL('result.json', evidence), JSON.stringify({passed: false, checks, error: String(error), state: await page.evaluate(() => window.agent?.getState())}, null, 2)); console.error(evidence.pathname); throw error;}
finally {await browser.close();}

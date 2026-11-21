/** @aiPurpose Check the live self-feedback subject's containment, draft interaction and source picking without saving feedback. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const require = createRequire(new URL('../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium, expect} = require('@playwright/test');
const evidence = resolve(process.env.EXPERIENCE_EVIDENCE_DIR ?? 'products/.controller/inspection-self-feedback/evidence/runtime-subject');
await mkdir(evidence, {recursive: true});
const browser = await chromium.launch({headless: true, executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const context = await browser.newContext({viewport: {width: 1440, height: 1100}});
const page = await context.newPage();
const errors = [];
let saves = 0;
page.on('pageerror', error => errors.push(error.message));
page.on('request', request => {
  if (request.url().endsWith('/api/v1/local-feedback/rpc') && request.postDataJSON()?.method === 'save') saves++;
});
const report = {url: process.env.EXPERIENCE_URL ?? 'http://127.0.0.1:5440/?dancingai=true', geometry: [], errors};
try {
  await page.goto(report.url);
  const subject = page.locator('[data-inspection-page-subject]');
  await subject.locator('.dv-expanded').waitFor();
  await page.waitForFunction(() => document.querySelector('#feedback')?.disabled === false);
  const editor = subject.getByRole('textbox', {name: '反馈正文', exact: true});
  await editor.fill('Runtime subject browser check — unsaved draft');
  await subject.getByRole('button', {name: '收起面板', exact: true}).click();
  await subject.getByRole('button', {name: '展开面板', exact: true}).click();
  assert.equal(await editor.inputValue(), 'Runtime subject browser check — unsaved draft');
  for (const [viewport, width, height] of [[1440, '480', '800'], [1440, '320', '600'], [390, '320', '1100']]) {
    await page.setViewportSize({width: viewport, height: 1100});
    await page.selectOption('#width', width);
    await page.selectOption('#height', height);
    const geometry = await subject.evaluate(element => {
      const rect = node => {const {x,y,width,height,left,right,top,bottom} = node.getBoundingClientRect(); return {x,y,width,height,left,right,top,bottom};};
      const shell = element.shadowRoot.querySelector('.dv-shell');
      return {container: rect(element.parentElement), host: rect(element), shell: rect(shell), mode: element.shadowRoot.mode,
        excluded: element.matches('[data-dancingai-page-tools],[data-dancingai-review-control-host],[data-dai-react-page-control-host]'),
        shellPosition: getComputedStyle(shell).position,
        toolbar: rect(shell.querySelector('.dv-toolbar')),
        statusDisplay: getComputedStyle(shell.querySelector('.dv-dot')).display,
        toolbarButtons: [...shell.querySelectorAll('.dv-toolbar button')].filter(button => getComputedStyle(button).display !== 'none').map(rect)};
    });
    assert.equal(geometry.mode, 'open'); assert.equal(geometry.excluded, false); assert.equal(geometry.shellPosition, 'relative');
    assert(geometry.shell.left >= geometry.container.left && geometry.shell.right <= geometry.container.right);
    assert(geometry.shell.top >= geometry.container.top && geometry.shell.bottom <= geometry.container.bottom);
    assert(Math.abs(geometry.shell.height - (geometry.host.height - 24)) < 1, 'Parent height controls subject panel height');
    assert(geometry.toolbarButtons.every(button => button.left >= geometry.toolbar.left && button.right <= geometry.toolbar.right), 'Visible toolbar controls stay inside the subject');
    assert.notEqual(geometry.statusDisplay, 'none');
    await editor.fill('Runtime subject browser check — unsaved draft');
    assert.equal(await editor.inputValue(), 'Runtime subject browser check — unsaved draft');
    report.geometry.push({viewport, width, height, ...geometry});
    await page.screenshot({path: `${evidence}/subject-${viewport}-${width}-${height}.png`, fullPage: true});
  }
  await page.setViewportSize({width: 1440, height: 1100});
  await page.selectOption('#width', '480');
  await page.selectOption('#height', '800');
  const observerSnapshot = () => page.evaluate(async () => {
    const {observerReady} = await import('/src/observer.ts');
    return (await observerReady).mount.controller.getSnapshot();
  });
  await page.locator('#feedback').click();
  // This isolated no-save probe has no receipt/locked submission. Full save/recovery
  // interactions are exercised through the original tool controls by host E2E.
  await page.evaluate(async () => {
    const {observerReady} = await import('/src/observer.ts');
    const {mount} = await observerReady;
    if (mount.controller.getSnapshot().task !== 'review-selecting') await mount.controller.startReview('component-or-region');
  });
  await expect.poll(observerSnapshot).toMatchObject({task: 'review-selecting'});
  await editor.click();
  await expect.poll(async () => !!(await observerSnapshot()).component).toBe(true);
  report.selection = await page.evaluate(async () => {
    const {observerReady} = await import('/src/observer.ts');
    const {mount} = await observerReady;
    const snapshot = mount.controller.getSnapshot();
    return {task: snapshot.task, component: snapshot.component, selection: snapshot.selection};
  });
  assert.match(JSON.stringify(report.selection.component), /apps\/inspection-page\/src\/.*\.tsx/);
  await page.screenshot({path: `${evidence}/subject-picked.png`, fullPage: true});
  assert.deepEqual(errors, []);
  assert.equal(saves, 0);
  report.status = 'passed';
} catch (error) {
  report.status = 'failed'; report.failure = String(error);
  await page.screenshot({path: `${evidence}/failure.png`, fullPage: true}).catch(() => {});
  throw error;
} finally {
  await writeFile(`${evidence}/result.json`, JSON.stringify(report, null, 2));
  await context.close(); await browser.close();
  console.log(JSON.stringify(report, null, 2));
}

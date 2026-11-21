/** The delivered MV3 toolbar must stay compact on pages with ordinary global button CSS. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, mkdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {chromium, expect} from '@playwright/test';

const artifact = resolve(process.env.BROWSER_TOOLBAR_ARTIFACT ?? 'dist/extensions/browser/unpacked');
const evidence = resolve(process.env.BROWSER_TOOLBAR_EVIDENCE ?? 'products/.controller/distribution/evidence/toolbar');
await mkdir(evidence, {recursive: true});
const profile = await mkdtemp(join(tmpdir(), 'harness-toolbar-'));
const server = createServer((_req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end('<!doctype html><meta charset="utf-8"><title>Toolbar host CSS</title><style>body{font:20px sans-serif;padding:60px;color:#25324b}</style><h1>Ordinary host page</h1><button id="host-button">Host button</button>');
});
await new Promise(accept => server.listen(0, '127.0.0.1', accept));
let context;
const report = {artifact, checks: [], status: 'running'};
try {
  context = await chromium.launchPersistentContext(profile, {
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: false, viewport: {width: 1280, height: 800},
    args: ['--enable-unsafe-extension-debugging', '--disable-background-networking'],
    ignoreDefaultArgs: ['--disable-extensions'],
  });
  const cdp = await context.browser().newBrowserCDPSession();
  const extension = await cdp.send('Extensions.loadUnpacked', {path: artifact});
  const origin = `chrome-extension://${extension.id}`;
  await expect.poll(() => context.serviceWorkers().some(worker => worker.url().startsWith(origin))).toBe(true);
  const worker = context.serviceWorkers().find(worker => worker.url().startsWith(origin));
  await expect.poll(() => worker.evaluate('chrome.action.onClicked.hasListeners()')).toBe(true);
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const target = (await cdp.send('Target.getTargets', {filter: [{type: 'tab', exclude: false}, {exclude: true}]})).targetInfos.find(target => target.url === page.url());
  assert(target);
  await cdp.send('Extensions.triggerAction', {id: extension.id, targetId: target.targetId});
  const toolbar = page.getByRole('toolbar', {name: '页面工具'});
  await expect(toolbar).toBeVisible();
  const measure = () => toolbar.evaluate(element => ({
    width: element.getBoundingClientRect().width,
    height: element.getBoundingClientRect().height,
    buttons: [...element.querySelectorAll('button')].filter(button => !button.hidden).map(button => ({
      label: button.getAttribute('aria-label'), margin: getComputedStyle(button).margin,
      width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height,
    })),
  }));
  report.plain = await measure();
  await page.screenshot({path: join(evidence, 'plain.png')});
  await page.addStyleTag({content: 'button{padding:16px;margin:20px}'});
  report.hostCss = await measure();
  await page.screenshot({path: join(evidence, 'host-css.png')});
  report.hostButtonMargin = await page.locator('#host-button').evaluate(element => getComputedStyle(element).margin);
  assert.equal(report.hostButtonMargin, '20px', 'Shared styles must preserve the host button');
  assert.equal(report.hostCss.height, report.plain.height, 'Host button margin must not enlarge the toolbar');
  assert.equal(report.hostCss.width, report.plain.width);
  assert(report.hostCss.height <= 44);
  await toolbar.getByRole('button', {name: 'HTML Inspection', exact: true}).click();
  await expect(page.locator('[data-harness-inspection-panel="html"]')).toBeVisible();
  await toolbar.getByRole('button', {name: '关闭页面工具', exact: true}).click();
  await expect(toolbar).toBeHidden();
  report.checks.push('Native action injects the final artifact; host button CSS remains effective; compact geometry is unchanged; HTML action and toolbar close work.');
  report.status = 'pass';
} catch (error) {
  report.status = 'fail'; report.error = error.stack; process.exitCode = 1;
} finally {
  await context?.close(); await new Promise(accept => server.close(accept));
  await rm(profile, {recursive: true, force: true});
  await writeFile(join(evidence, 'result.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
}

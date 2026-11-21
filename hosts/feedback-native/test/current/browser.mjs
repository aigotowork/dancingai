/** Real isolated MV3 view with a disclosed native-port adapter to production stdio; installed lookup is not invoked. */
import assert from 'node:assert/strict';
import {mkdir, writeFile, readFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {createRequire} from 'node:module';
import {fixture, configuration} from './fixture.mjs';
const require = createRequire(new URL('../../../browser/package.json', import.meta.url));
const {chromium, expect} = require('@playwright/test');
const candidate = resolve(process.argv[2]), evidence = resolve(process.argv[3]); await mkdir(evidence, {recursive: true});
const f = await fixture(); let context, page;
const report = {kind: 'isolated-Chrome-MV3-with-disclosed-stdio-adapter', installedLookup: 'not-tested', candidate, root: f.root, checkpoints: []};
try {
  context = await chromium.launchPersistentContext(join(f.root, 'chrome'), {executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: false, viewport: {width: 1100, height: 900}, args: ['--enable-unsafe-extension-debugging', '--disable-background-networking'], ignoreDefaultArgs: ['--disable-extensions']});
  const cdp = await context.browser().newBrowserCDPSession(); const extension = await cdp.send('Extensions.loadUnpacked', {path: candidate});
  assert.equal(extension.id, configuration.extensionId); report.extension = extension;
  page = await context.newPage(); const ports = new Map(); let next = 0, dropNext = false;
  await page.exposeBinding('__nativeTest', async (_, operation, argument) => {
    if (operation === 'connect') {
      const id = ++next, owned = f.start({drop: message => {if (dropNext && message.kind === 'files-result' && message.result?.ok && message.result.value?.ok && message.result.value.value?.address) {dropNext = false; return true;} return false;}}); ports.set(id, owned);
      owned.port.onMessage.addListener(packet => {void page.evaluate(({id, packet}) => globalThis.__nativeDeliver(id, packet), {id, packet}).catch(() => {});});
      owned.port.onDisconnect.addListener(() => {void page.evaluate(id => globalThis.__nativeDisconnected(id), id).catch(() => {});});
      return id;
    }
    if (operation === 'send') {ports.get(argument.id).port.postMessage(argument.packet); return;}
    if (operation === 'disconnect') ports.get(argument)?.port.disconnect();
  });
  await page.addInitScript(() => {
    const ports = new Map();
    const event = () => {const listeners = new Set(); return {addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn), emit: value => {for (const fn of listeners) fn(value);}};};
    globalThis.__nativeDeliver = (id, packet) => ports.get(id)?.onMessage.emit(packet);
    globalThis.__nativeDisconnected = id => ports.get(id)?.onDisconnect.emit();
    chrome.runtime.connectNative = () => {
      const onMessage = event(), onDisconnect = event();
      const ready = globalThis.__nativeTest('connect').then(id => {ports.set(id, {onMessage, onDisconnect}); return id;});
      return {onMessage, onDisconnect, postMessage: packet => {void ready.then(id => globalThis.__nativeTest('send', {id, packet}));}, disconnect: () => {void ready.then(id => globalThis.__nativeTest('disconnect', id));}};
    };
  });
  const checkpoint = async name => {await page.screenshot({path: join(evidence, name + '.png'), fullPage: true}); report.checkpoints.push({name, url: page.url(), dom: await page.locator('main').ariaSnapshot(), state: await page.locator('#result').innerText()});};
  await page.goto(`chrome-extension://${extension.id}/extension/current-view.html`);
  await page.getByRole('button', {name: '读取本机配置', exact: true}).click();
  await expect(page.locator('#profiles option')).toHaveCount(1);
  await page.getByRole('button', {name: '连接', exact: true}).click(); await expect(page.locator('#connection')).toHaveText(f.workspace);
  await page.locator('#content').fill('隔离 MV3 实际界面保存的原意见');
  await page.getByRole('button', {name: '保存意见', exact: true}).click(); await expect(page.locator('#address')).not.toHaveValue('');
  const address = await page.locator('#address').inputValue(); report.address = address;
  await page.locator('#read').click(); await expect(page.locator('#record')).toHaveText('隔离 MV3 实际界面保存的原意见');
  await page.locator('#reply-content').fill('来自同一 Native 目标的回复'); await page.locator('#reply').click();
  await expect(page.locator('#result')).toContainText('r1');
  await page.locator('#file').setInputFiles({name: 'native-original.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([0, 128, 255, 13, 10])});
  await page.locator('#import').click(); await expect(page.locator('#resource')).not.toHaveValue('');
  await page.locator('#attach').click(); await expect(page.locator('#attach')).toBeEnabled();
  await page.locator('#resource-read').click(); await expect(page.locator('#resource-result')).toContainText('5 bytes');
  const downloaded = page.waitForEvent('download'); await page.locator('#download').click();
  const download = await downloaded; await download.saveAs(join(evidence, 'material.bin'));
  assert.deepEqual(await readFile(join(evidence, 'material.bin')), Buffer.from([0,128,255,13,10]));
  await checkpoint('saved-original');
  await page.locator('#close').click(); await expect(page.locator('#connection')).toHaveText('连接已关闭');
  await page.reload(); await page.locator('#discover').click(); await expect(page.locator('#profiles option')).toHaveCount(1); await page.locator('#connect').click(); await expect(page.locator('#connection')).toHaveText(f.workspace);
  await page.locator('#address').fill(address); await page.locator('#read').click(); await expect(page.locator('#record')).toHaveText('隔离 MV3 实际界面保存的原意见');
  await checkpoint('reopened-original');
  dropNext = true;
  await page.locator('#content').fill('MV3 原结果未知，只保存一次'); await page.locator('#save').click();
  await expect(page.locator('#checked')).toBeVisible(); await expect(page.locator('#save')).toBeDisabled();
  await expect(page.locator('#status')).toContainText('原结果未知');
  await f.children.at(-1).exited;
  await checkpoint('unknown-original');
  await page.reload(); await expect(page.locator('#checked')).toBeVisible();
  await page.locator('#discover').click(); await expect(page.locator('#profiles option')).toHaveCount(1); await page.locator('#connect').click(); await expect(page.locator('#connection')).toHaveText(f.workspace);
  await expect(page.locator('#save')).toBeDisabled();
  await page.locator('#list').click(); await expect(page.locator('#result')).toContainText('c101');
  await page.locator('#address').fill(address.replace('/c100', '/c101')); await page.locator('#read').click(); await expect(page.locator('#record')).toHaveText('MV3 原结果未知，只保存一次');
  report.recovery = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('harness.native-current.original-attempt')).map(key => JSON.parse(localStorage.getItem(key))));
  await page.locator('#checked').click(); await expect(page.locator('#save')).toBeEnabled();
  await checkpoint('explicit-readback');
  await page.locator('#close').click(); await expect(page.locator('#connection')).toHaveText('连接已关闭');
  report.result = 'passed';
} catch (error) {report.result = 'failed'; report.error = String(error.stack ?? error); process.exitCode = 1; if (page) await page.screenshot({path: join(evidence, 'failed.png'), fullPage: true}).catch(() => {});}
finally {await context?.close(); await f.close(); report.cleanup = 'Chrome closed, every native process exit observed, isolated profile/root removed'; report.processes = f.observations; await writeFile(join(evidence, 'browser.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify({result: report.result, error: report.error, evidence}));}

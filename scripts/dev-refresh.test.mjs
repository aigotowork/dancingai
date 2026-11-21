import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'vite';
import {chromium, expect} from '@playwright/test';
import {manualRefresh} from './dev-refresh.mjs';

test('manual reload reads current modules without updating or navigating an open page', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dancingai-manual-refresh-'));
  const entry = join(root, 'entry.js');
  const source = version => `document.body.dataset.version=${JSON.stringify(version)};window.pageIdentity=crypto.randomUUID();`;
  let server, browser;
  try {
    await writeFile(join(root, 'index.html'), '<textarea aria-label="draft"></textarea><script type="module" src="/entry.js"></script>');
    await writeFile(entry, source('original'));
    server = await createServer({root, configFile: false, plugins: [manualRefresh()],
      server: {host: '127.0.0.1', port: 0, hmr: false, watch: {usePolling: true}}, optimizeDeps: {noDiscovery: true, include: []}});
    await server.listen();
    const origin = server.resolvedUrls.local[0];
    browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome'});
    const page = await browser.newPage();
    await page.goto(origin);
    await expect(page.locator('body')).toHaveAttribute('data-version', 'original');
    const identity = await page.evaluate(() => window.pageIdentity);
    await page.getByLabel('draft').fill('Keep writing');
    // Package rebuilds or missed watcher events must not make refresh serve cached bytes.
    await server.watcher.unwatch(entry);
    await rm(entry);
    await writeFile(entry, source('updated'));
    assert.match(await (await page.request.get(origin + 'entry.js')).text(), /original/);
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.pageIdentity), identity);
    await expect(page.getByLabel('draft')).toHaveValue('Keep writing');
    await expect(page.locator('body')).toHaveAttribute('data-version', 'original');
    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-version', 'updated');
    assert.notEqual(await page.evaluate(() => window.pageIdentity), identity);
  } finally {
    await browser?.close();
    await server?.close();
    await rm(root, {recursive: true, force: true});
  }
});

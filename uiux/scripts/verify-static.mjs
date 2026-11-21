/** Load every product scene from the built workbench, with a task-owned ephemeral HTTP server. */
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import assert from 'node:assert/strict';
const root = resolve('uiux/dist');
const server = createServer(async (request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const file = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + sep)) { response.writeHead(403).end(); return; }
  try { const contents = await readFile(file); response.setHeader('content-type', { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml' }[extname(file)] ?? 'application/octet-stream'); response.end(contents); }
  catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const errors = [], checks = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  page.on('pageerror', error => errors.push(error.message));
  for (const stem of ['workspace','controls','layout','theme']) {
    await page.goto(`${url}/?system=product#product/${stem}`);
    const tile = page.locator(`.wb-canvas-tile[data-resource="product/${stem}"]`);
    await tile.waitFor();
    await tile.locator(stem === 'workspace' ? '.hui-reply-composer' : stem === 'layout' ? '.hui-workspace' : '.product-controls').first().waitFor();
    if (stem === 'controls') { await tile.getByRole('textbox', { name:'组件草稿' }).fill('静态构建的可操作草稿'); await tile.getByRole('button', { name:'提交意图', exact:true }).click(); assert.equal(await tile.getByRole('textbox', { name:'组件草稿' }).inputValue(),'静态构建的可操作草稿'); }
    if (stem === 'layout') { await tile.getByRole('button', { name:'显示布局边界', exact:true }).click(); assert.equal(await tile.locator('.product-slot').count(),0); }
    checks.push(`static-${stem}-scene-loaded${stem === 'controls' || stem === 'layout' ? '-and-operated' : ''}`);
  }
  assert.deepEqual(errors, []);
  console.log(checks.join('\n'));
} finally {
  await writeFile('uiux/evidence/static-results.json', JSON.stringify({ checks, errors, browser: browser.version(), limits:'Static UIUX workbench and presentation scenes only; no production domain effects.' },null,2));
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}

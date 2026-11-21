/** @aiPurpose Verify the finite DEV entry and actual Storybook discovery/rendering with owned servers and a disposable Chrome context. */
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp, mkdir, readFile, writeFile, rm} from 'node:fs/promises';
import {createServer as createHttpServer} from 'node:http';
import {tmpdir} from 'node:os';
import {extname, join, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium, expect} from '@playwright/test';

const root = fileURLToPath(new URL('../../', import.meta.url));
const temporary = await mkdtemp(join(tmpdir(), 'focused-current-preview-'));
const output = process.env.PREVIEW_EVIDENCE ? resolve(process.env.PREVIEW_EVIDENCE) : join(temporary, 'evidence');
await mkdir(output, {recursive: true});
const storyDirectory = join(temporary, 'storybook');
const errors = [], serviceRequests = [];
let vite, server, browser;
try {
  const build = await promisify(execFile)('npm', ['run', 'build-storybook', '--', '--output-dir', storyDirectory], {
    cwd: resolve(root, '..'), env: {...process.env, STORYBOOK_DISABLE_TELEMETRY: '1'}, maxBuffer: 8 * 1024 * 1024,
  });
  await writeFile(join(output, 'storybook-build.log'), build.stdout + build.stderr);
  const index = JSON.parse(await readFile(join(storyDirectory, 'index.json'), 'utf8'));
  const stories = Object.values(index.entries).map(entry => ({id: entry.id, importPath: entry.importPath})).sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(stories.map(story => story.id), [
    'current-feedback-collection--empty', 'current-feedback-collection--error', 'current-feedback-collection--loaded',
    'current-feedback-collection--loading', 'current-feedback-collection--partial', 'shared-ui-controls--interactive',
  ]);
  assert.ok(stories.every(story => /^\.\/src\/current-preview\//.test(story.importPath)));
  vite = await createServer({root, configFile: join(root, 'vite.config.ts'), logLevel: 'error', server: {host: '127.0.0.1', port: 0, strictPort: false}});
  await vite.listen();
  const dev = `http://127.0.0.1:${vite.httpServer.address().port}`;
  server = createHttpServer(async (request, response) => {
    try {
      const path = resolve(storyDirectory, '.' + decodeURIComponent(new URL(request.url, 'http://localhost').pathname));
      assert.ok(path.startsWith(storyDirectory + sep));
      const bytes = await readFile(path);
      const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml'};
      response.writeHead(200, {'content-type': types[extname(path)] ?? 'application/octet-stream'}).end(bytes);
    } catch {response.writeHead(404).end();}
  });
  await new Promise((resolve, reject) => {server.once('error', reject); server.listen(0, '127.0.0.1', resolve);});
  const book = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({executablePath: process.env.CHROME_BIN ?? process.env.PLAYWRIGHT_CHROME_EXECUTABLE, headless: true});
  const context = await browser.newContext({viewport: {width: 1280, height: 1000}});
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(String(error)));
  await page.route(url => url.pathname.startsWith('/api/') || url.pathname === '/workbench/session', route => {serviceRequests.push(route.request().url()); return route.abort();});
  await page.goto(dev + '/?preview=controlled');
  await expect(page.getByRole('heading', {name: '当前反馈 · 交互预览'})).toBeVisible();
  const search = page.getByRole('searchbox', {name: '搜索已载入摘要'});
  await search.fill('返回列表');
  const row = page.getByRole('link', {name: /返回列表时保留筛选/});
  await row.focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('region', {name: '展示意见详情'})).toContainText('选择意见后再返回');
  await expect(page.getByRole('button', {name: '返回反馈列表'})).toBeFocused();
  await page.getByRole('button', {name: '返回反馈列表'}).click();
  await expect(search).toHaveValue('返回列表'); await expect(row).toBeFocused();
  await search.fill('没有匹配的文本');
  await expect(page.getByText('已载入反馈中没有匹配项，请调整筛选。')).toBeVisible();
  await search.fill('');
  await page.getByRole('button', {name: '下一页'}).click();
  await expect(page.getByRole('link', {name: /说明未完成的读取范围/})).toBeVisible();
  await page.getByRole('button', {name: /未分类/}).click();
  await expect(page.getByRole('link', {name: /说明未完成的读取范围/})).toBeVisible();
  await page.getByRole('button', {name: /全部/}).click();
  const scene = page.getByLabel('模拟读取状态');
  await scene.selectOption('empty'); await expect(page.getByText('本次读取范围内暂无反馈。')).toBeVisible();
  await scene.selectOption('loading'); await expect(page.getByText('正在读取反馈…', {exact: true})).toBeVisible();
  await scene.selectOption('error'); await expect(page.getByRole('alert')).toContainText('展示样例：目录暂时不可用');
  await scene.selectOption('partial'); await expect(page.getByText(/反馈范围：部分查询 · 已截断/)).toBeVisible();
  await page.getByText('读取缺口与诊断', {exact: true}).click(); await expect(page.getByText(/另外两条未读取/)).toBeVisible();
  await page.screenshot({path: join(output, 'current-partial.png'), fullPage: true});
  const opener = page.getByRole('button', {name: '打开输入示例'});
  await opener.click();
  const dialog = page.getByRole('dialog', {name: '本地输入示例'});
  await expect(dialog).toBeVisible(); await dialog.getByLabel('展示输入').fill('只保留在页面内存的展示输入');
  // Verify the actual native-dialog control order; Chromium may include browser chrome when wrapping Tab.
  await page.keyboard.press('Shift+Tab'); await expect(dialog.getByRole('button', {name: '关闭'})).toBeFocused();
  await page.keyboard.press('Tab'); await expect(dialog.getByLabel('展示输入')).toBeFocused();
  await page.keyboard.press('Escape'); await expect(dialog).not.toBeVisible(); await expect(opener).toBeFocused();
  await page.getByRole('button', {name: '深色外观'}).click(); await page.getByRole('button', {name: '紧凑间距'}).click();
  await opener.click(); await expect(dialog.getByLabel('展示输入')).toHaveValue('只保留在页面内存的展示输入');
  await page.screenshot({path: join(output, 'shared-dialog.png'), fullPage: true});
  await page.keyboard.press('Escape');
  await page.getByLabel('模拟结果状态').selectOption('unknown');
  await expect(page.locator('[data-phase="unknown"]')).toBeVisible();
  await scene.selectOption('loaded');
  await page.setViewportSize({width: 390, height: 844});
  await expect(page.getByRole('link', {name: /返回列表时保留筛选/})).toBeVisible();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({path: join(output, 'current-narrow.png'), fullPage: true});
  const modules = [...vite.environments.client.moduleGraph.idToModuleMap.keys()].filter(path => path.includes('/src/'));
  assert.equal(modules.some(path => /\/src\/(?:preview|pages)\/|\/src\/app\/(?:WorkbenchBootstrap|ConnectedWorkbench|WorkbenchApplication)/.test(path)), false);
  await page.setViewportSize({width: 1280, height: 1000});
  await page.goto(book + '/iframe.html?id=current-feedback-collection--partial&viewMode=story');
  await expect(page.getByRole('heading', {name: '当前反馈 · 交互预览'})).toBeVisible();
  await expect(page.getByText(/反馈范围：部分查询 · 已截断/)).toBeVisible();
  await page.getByLabel('模拟读取状态').selectOption('empty'); await expect(page.getByText('本次读取范围内暂无反馈。')).toBeVisible();
  await page.goto(book + '/iframe.html?id=shared-ui-controls--interactive&viewMode=story');
  await page.getByRole('button', {name: '打开输入示例'}).click();
  await expect(page.getByRole('dialog', {name: '本地输入示例'})).toBeVisible();
  await page.getByLabel('展示输入').fill('Storybook 内存输入'); await page.keyboard.press('Escape');
  await expect(page.getByRole('button', {name: '打开输入示例'})).toBeFocused();
  await page.screenshot({path: join(output, 'storybook-controls.png'), fullPage: true});
  assert.deepEqual(serviceRequests, []); assert.deepEqual(errors, []);
  await writeFile(join(output, 'result.json'), JSON.stringify({status: 'passed', scope: 'labelled finite preview; no provider/business acceptance', stories,
    checks: ['filter-pagination-selection-return', 'empty-loading-error-partial', 'dialog-keyboard-focus-draft', 'theme-density', '390px-no-overflow', 'storybook-render-interact', 'no-old-dev-modules'],
    serviceRequests, pageErrors: errors, sourceModules: modules.map(path => path.startsWith(root) ? path.slice(root.length) : path)}, null, 2) + '\n');
  console.log(`Finite current preview passed; 6 current Storybook stories; evidence: ${output}`);
} finally {
  await browser?.close();
  await vite?.close();
  if (server) await new Promise(resolve => {server.closeAllConnections(); server.close(resolve);});
  await rm(temporary, {recursive: true, force: true});
}

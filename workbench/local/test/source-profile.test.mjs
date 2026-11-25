/** The consolidated listener retains the old source identity and all file authority boundaries. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, mkdir, writeFile, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openLocalFeedbackClient, prepareLocalFeedbackResource} from '@dancingai/api/local-feedback';
import {readWorkbenchConfiguration} from '../dist/focused/configuration.js';
import {openFocusedFeedbackWorkbench} from '../dist/focused/index.js';
import {chromium, expect} from '@playwright/test';

test('configured source identities, default readonly, actual files and browser deep links share one listener', {timeout: 60000}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'workbench-sources-'));
  let host;
  t.after(async () => {try {await host?.close();} finally {await rm(root, {recursive:true, force:true});}});
  const a = join(root, 'a'), b = join(root, 'b'); await mkdir(a); await mkdir(b);
  const config = join(root, 'workbench.json');
  await writeFile(config, JSON.stringify({version: 1, port: 0, sources: [{id: 'original-a', label: 'A', directory: a, writable: true}, {id: 'original-b', label: 'B', directory: b}]}));
  const settings = await readWorkbenchConfiguration({configPath: config, overrides: {}});
  assert.equal(settings.roots[1].writable, false); assert.ok(settings.assets.has('/index.html'));
  host = await openFocusedFeedbackWorkbench(settings);
  const configuration = await fetch(host.address + '/api/governance/config').then(r => r.json());
  assert.deepEqual(configuration.sources.map(s => s.id), ['original-a', 'original-b']);
  const connection = await openLocalFeedbackClient({origin: host.address, clientOrigin: host.address});
  const client = await connection.bind({rootId: connection.session.roots[0].rootId, directory: '.'});
  const readonly = await connection.bind({rootId: connection.session.roots[1].rootId, directory: '.'});
  const imported = await client.importResource(await prepareLocalFeedbackResource({name: 'proof.txt', mediaType: 'text/plain', bytes: new TextEncoder().encode('original bytes')}));
  assert.equal(imported.result.ok, true);
  const resource = imported.result.value.address;
  const saved = await client.createAnnotation({requestId: crypto.randomUUID(), content: 'Consolidated file body', resources: [resource]}); assert.equal(saved.state, 'saved');
  assert.equal((await client.reply({requestId: crypto.randomUUID(), address: saved.address, content: 'Original reply'})).state, 'saved');
  assert.equal(Buffer.from((await client.readResource({address: saved.address, resource})).value.base64, 'base64').toString(), 'original bytes');
  assert.ok(!JSON.stringify(await readonly.list({scope: 'directory'})).includes('Consolidated file body'));
  assert.equal((await readonly.createAnnotation({requestId: crypto.randomUUID(), content: 'must refuse'})).state, 'refused');
  assert.equal((await fetch(host.address + '/api/governance/config', {headers: {origin: 'http://foreign.invalid'}})).status, 403);
  await assert.rejects(connection.bind({rootId: connection.session.roots[0].rootId, directory: '../b'}));
  await client.revoke({}); assert.equal((await client.reply({requestId: crypto.randomUUID(), address: saved.address, content: 'revoked'})).state, 'refused');
  if (process.env.FOCUSED_BROWSER_EVIDENCE) {
    const browser = await chromium.launch({executablePath: process.env.CHROME_BIN, headless: true});
    try {
      const page = await browser.newPage({viewport: {width: 1280, height: 900}}), errors = []; page.on('pageerror', error => errors.push(error.message));
      const locator = '#workbench/v1/' + ['feedback', 'original-a', JSON.stringify({version: 1, directory: '.', mode: 'direct', address: saved.address})].map(encodeURIComponent).join('/');
      await page.goto(host.address + '/current' + locator);
      assert.equal(new URL(page.url()).hash,locator);
      await expect(page.getByLabel('工作范围',{exact:true})).toBeVisible({timeout:15000});
      await expect(page.getByText('Consolidated file body', {exact: true}).filter({visible: true}).first()).toBeVisible();
      await page.getByLabel('工作范围', {exact: true}).selectOption('original-b');
      await expect(page.getByText('只读', {exact: true})).toBeVisible();
      await page.goBack(); assert.equal(new URL(page.url()).hash,locator); await expect(page.getByText('Consolidated file body', {exact: true}).filter({visible: true}).first()).toBeVisible();
      await page.reload(); await expect(page.getByText('Original reply', {exact: true})).toBeVisible({timeout:15000});
      await page.getByRole('link',{name:'操作回执',exact:true}).click();
      await expect(page.getByRole('heading',{name:'操作恢复',exact:true})).toBeVisible();
      await page.goBack();
      assert.equal(new URL(page.url()).hash,locator);
      await expect(page.getByText('Original reply',{exact:true})).toBeVisible({timeout:15000});
      await page.screenshot({path: join(process.env.FOCUSED_BROWSER_EVIDENCE, 'files-desktop.png')});
      await page.setViewportSize({width: 390, height: 844});
      await expect(page.getByText('Consolidated file body', {exact: true}).filter({visible: true}).first()).toBeVisible();
      await page.screenshot({path: join(process.env.FOCUSED_BROWSER_EVIDENCE, 'files-mobile.png')});
      assert.deepEqual(errors, []);
    } finally {await browser.close();}
  }
  const original = JSON.parse(await readFile(config, 'utf8')); original.sources.push({...original.sources[0], directory: b});
  await writeFile(config, JSON.stringify(original));
  await assert.rejects(readWorkbenchConfiguration({configPath: config, overrides: {}}), /distinct/);
});

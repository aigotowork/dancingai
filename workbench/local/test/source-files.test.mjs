/** Actual focused HTTP + native Source contract: original-version saves, refusals and lost receipts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rename, symlink, link, rm, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium, expect} from '@playwright/test';
import {createSourceFilesClient, sourceFilesContract, SOURCE_TEXT_MAX_BYTES} from '@dancingai/api/local-source';
import {describeContract} from '@dancingai/service-contract';
import {openFocusedFeedbackWorkbench} from '../dist/focused/index.js';
import {loadFocusedAssets} from '../dist/focused/assets.js';

async function fixture(t, assets) {
  const root = await mkdtemp(join(tmpdir(), 'workbench-source-text-')), writable = join(root, 'work'), readonly = join(root, 'reference');
  await mkdir(writable); await mkdir(readonly); await mkdir(join(writable, 'nested'));
  await writeFile(join(writable, 'notes.md'), '\ufeff# Original\r\n中文\r\n');
  await writeFile(join(readonly, 'notes.md'), 'Read-only source');
  const options = {roots: [], history: [], assets: assets ?? new Map([['/index.html', {contentType: 'text/html', body: Buffer.from('same focused shell')}]]), sources: [{id: 'work', label: 'Work', directory: writable, writable: true}, {id: 'reference', label: 'Reference', directory: readonly, writable: false}]};
  const hosts = [];
  t.after(async () => {for (const host of hosts.reverse()) await host.close(); await rm(root, {recursive: true, force: true});});
  async function start() {const host = await openFocusedFeedbackWorkbench(options); hosts.push(host); const session = await fetch(host.address + '/api/focused/session').then(response => response.json()); assert.equal(session.sourceFiles, true); return {host, client: createSourceFilesClient({origin: host.address, instanceId: session.instanceId})};}
  return {root, writable, readonly, start, ...await start()};
}

test('native Source discovery, exact UTF-8 roundtrip, conditional atomic replacement and competing saves', async t => {
  const f = await fixture(t), client = f.client;
  const config = await fetch(f.host.address + '/api/governance/config').then(response => response.json());
  assert.deepEqual(config.sources.map(source => source.id), ['work', 'reference']);
  for (const route of ['/overview', '/feedback', '/contexts', '/inspection', '/files', '/resources', '/connections', '/current', '/reviews', '/history', '/recovery', '/projects/original/review']) assert.equal(await fetch(f.host.address + route).then(response => response.text()), 'same focused shell');
  const listing = await client.list({sourceId: 'work', directory: '.'});
  assert.equal(listing.state, 'available'); assert.equal(listing.complete, true);
  assert.deepEqual(listing.entries.map(entry => [entry.path, entry.kind]), [['nested', 'directory'], ['notes.md', 'file']]);
  const before = await client.read({sourceId: 'work', path: 'notes.md'});
  assert.equal(before.content, '\ufeff# Original\r\n中文\r\n'); assert.equal(before.writable, true);
  const input = {sourceId: 'work', path: 'notes.md', requestId: 'first', expectedVersion: before.version, content: '# Saved\n新版本\n'};
  const saved = await client.save(input); assert.equal(saved.state, 'saved');
  assert.equal(await readFile(join(f.writable, 'notes.md'), 'utf8'), input.content);
  assert.notEqual(saved.version, before.version);
  assert.deepEqual(await client.save(input), saved);
  assert.equal((await client.save({...input, content: 'Changed immutable input'})).state, 'refused');
  const stale = await client.save({...input, requestId: 'stale'}); assert.equal(stale.state, 'conflict'); assert.equal(stale.effect, 'none');
  assert.equal(stale.currentVersion, saved.version);
  const competing = await Promise.all(['one', 'two'].map(requestId => client.save({...input, requestId, expectedVersion: saved.version, content: requestId})));
  assert.deepEqual(competing.map(result => result.state), ['saved', 'conflict']);
  assert.equal(await readFile(join(f.writable, 'notes.md'), 'utf8'), 'one');
  assert.deepEqual((await readdir(f.writable)).sort(), ['nested', 'notes.md']);
  const latest = await client.read({sourceId: 'work', path: 'notes.md'});
  await writeFile(join(f.writable, 'notes.md'), 'External editor');
  const external = await client.save({...input, requestId: 'external-change', expectedVersion: latest.version});
  assert.equal(external.state, 'conflict'); assert.equal(await readFile(join(f.writable, 'notes.md'), 'utf8'), 'External editor');
  const contract = describeContract(sourceFilesContract);
  assert.equal(contract.operations.length, 5); assert.ok(contract.operations.every(operation => operation.metadata.description));
  await Promise.all(Array.from({length: 501}, (_, index) => writeFile(join(f.writable, 'nested', index + '.md'), '')));
  const bounded = await client.list({sourceId: 'work', directory: 'nested'}); assert.equal(bounded.complete, false); assert.equal(bounded.entries.length, 500);
});

test('provider enforces readonly, original instance, canonical paths, symlinks, hardlinks and bounded UTF-8', async t => {
  const f = await fixture(t), client = f.client;
  const ref = await client.read({sourceId: 'reference', path: 'notes.md'}); assert.equal(ref.writable, false);
  const refusal = await client.save({sourceId: 'reference', path: 'notes.md', requestId: 'denied', expectedVersion: ref.version, content: 'Must never write'});
  assert.equal(refusal.state, 'refused'); assert.equal(refusal.effect, 'none'); assert.equal(await readFile(join(f.readonly, 'notes.md'), 'utf8'), 'Read-only source');
  await symlink(f.readonly, join(f.writable, 'linked-directory'));
  await symlink(join(f.readonly, 'notes.md'), join(f.writable, 'linked-file.md'));
  await link(join(f.readonly, 'notes.md'), join(f.writable, 'hardlink.md'));
  await mkdir(join(f.writable, '.local')); await writeFile(join(f.writable, '.local', 'private.md'), 'private');
  await writeFile(join(f.writable, 'binary.md'), Buffer.from([0xff, 0x00]));
  await writeFile(join(f.writable, 'nul.md'), Buffer.from('before\0after'));
  await writeFile(join(f.writable, 'large.md'), 'x'.repeat(SOURCE_TEXT_MAX_BYTES + 1));
  for (const path of ['linked-directory/notes.md', 'linked-file.md', 'hardlink.md', 'binary.md', 'nul.md', 'large.md']) assert.equal((await client.read({sourceId: 'work', path})).state, 'unavailable', path);
  for (const path of ['../reference/notes.md', '/etc/passwd', '.local/private.md', 'nested/../notes.md', 'nested//notes.md']) await assert.rejects(client.read({sourceId: 'work', path}));
  assert.ok(!(await client.list({sourceId: 'work', directory: '.'})).entries.some(entry => entry.name.startsWith('.') || entry.name.startsWith('linked-')));
  const before = await client.read({sourceId: 'work', path: 'notes.md'}), input = {sourceId: 'work', path: 'notes.md', requestId: 'invalid', expectedVersion: before.version};
  for (const content of ['\ud800', 'a\0b', '中'.repeat(SOURCE_TEXT_MAX_BYTES)]) await assert.rejects(client.save({...input, content}));
  const old = createSourceFilesClient({origin: f.host.address, instanceId: 'another-instance'});
  assert.equal((await old.read({sourceId: 'work', path: 'notes.md'})).state, 'unavailable');
  assert.equal((await old.save({...input, content: 'must refuse'})).state, 'refused');
  assert.equal((await old.lookupSave({sourceId: 'work', requestId: 'invalid'})).state, 'unavailable');
  assert.equal((await fetch(f.host.address + '/api/workbench/source-files/read', {method: 'POST', headers: {origin: 'https://foreign.invalid'}})).status, 403);
});

test('lost save response freezes the original request, observes its receipt once and never replays across restart', async t => {
  const f = await fixture(t), before = await f.client.read({sourceId: 'work', path: 'notes.md'});
  let writes = 0;
  const lossy = createSourceFilesClient({origin: f.host.address, instanceId: f.host.instanceId, fetch: async (request, init) => {
    const response = await fetch(request, init);
    if (request.url.endsWith('/save')) {writes++; await response.arrayBuffer(); throw new Error('Synthetic response loss after completed write');}
    return response;
  }});
  const input = {sourceId: 'work', path: 'notes.md', requestId: 'lost', expectedVersion: before.version, content: 'Committed before response loss'};
  const unknown = await lossy.save(input); assert.equal(unknown.state, 'unknown'); assert.equal(writes, 1);
  const receipt = await f.client.lookupSave({sourceId: 'work', requestId: 'lost'}); assert.equal(receipt.state, 'found'); assert.equal(receipt.result.state, 'saved'); assert.deepEqual(receipt.result.originalRequest, unknown.originalRequest);
  assert.equal(writes, 1); assert.equal(await readFile(join(f.writable, 'notes.md'), 'utf8'), input.content);
  assert.equal((await f.client.lookupSave({sourceId: 'work', requestId: 'not-issued'})).state, 'not-found');
  await f.host.close(); const next = await f.start();
  assert.equal((await next.client.lookupSave({sourceId: 'work', requestId: 'lost'})).state, 'not-found');
  assert.equal((await next.client.read({sourceId: 'work', path: 'notes.md'})).content, input.content);
  assert.notEqual(next.host.instanceId, f.host.instanceId);
});

test('actual local editor keeps the conflict draft through a failure and an abandoned reload, then recovers only the original save', {skip: !process.env.FOCUSED_BROWSER_EVIDENCE, timeout: 60000}, async t => {
  const f = await fixture(t, await loadFocusedAssets(fileURLToPath(new URL('../ui/dist', import.meta.url))));
  const file = join(f.writable, 'notes.md');
  await mkdir(process.env.FOCUSED_BROWSER_EVIDENCE, {recursive: true});
  const browser = await chromium.launch({executablePath: process.env.CHROME_BIN ?? process.env.PLAYWRIGHT_CHROME_EXECUTABLE, headless: true});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:1440,height:900}}), writes = [], lookups = [], errors = [];
  const sourceApi = '**/api/workbench/source-files/';
  const input = request => request.postDataJSON().json;
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/source-files/save')) writes.push(input(request));
    if (path.endsWith('/source-files/lookupSave')) lookups.push(input(request));
  });
  page.on('pageerror', error => errors.push(error.message));
  const save = page.getByRole('button',{name:'保存文件',exact:true});
  const probe = page.getByRole('button',{name:'核对文件版本',exact:true});
  const reload = page.getByRole('button',{name:'放弃草稿并读取最新版本'});
  const receipt = page.getByRole('button',{name:'核对原保存回执',exact:true});
  const editor = page.getByRole('textbox',{name:'文件文本',exact:true});
  const source = page.getByRole('combobox',{name:'文件来源',exact:true});
  const fileButton = page.getByRole('button',{name:/notes\.md/});
  const attemptDetails = page.getByText('原请求与回执',{exact:true});
  const attemptJson = page.getByRole('region',{name:'原保存资料'}).locator('code');
  const originalRead = await f.client.read({sourceId:'work',path:'notes.md'});

  await page.goto(f.host.address+'/files?source=work&path=notes.md');
  await expect(editor).toHaveValue('\ufeff# Original\n中文\n');
  await editor.fill('First saved draft');
  await save.click();
  await expect(page.getByText('文件已保存',{exact:true})).toBeVisible();
  assert.equal(writes[0].expectedVersion, originalRead.version);
  assert.equal(await readFile(file, 'utf8'), 'First saved draft');

  const draft = 'Retained draft 中文😀';
  await editor.fill(draft);
  await writeFile(file, 'Outside edit');
  await save.click();
  await expect(page.getByText('原保存发生版本冲突',{exact:true})).toBeVisible();
  await attemptDetails.click();
  const conflict = JSON.parse(await attemptJson.textContent());
  assert.deepEqual(conflict.input, writes[1]);
  assert.equal(conflict.result.effect, 'none');
  assert.equal(await readFile(file, 'utf8'), 'Outside edit');

  await rename(file, join(f.root, 'offline.md'));
  await reload.click();
  await expect(page.getByRole('alert')).toContainText('文件读取或保存不可用');
  await expect(editor).toHaveValue(draft);
  assert.deepEqual(JSON.parse(await attemptJson.textContent()), conflict);
  await expect(save).toBeDisabled();
  await attemptDetails.click();
  await expect(editor).toBeVisible();
  await page.screenshot({path:join(process.env.FOCUSED_BROWSER_EVIDENCE,'source-reload-failed-1440.png')});
  await rename(join(f.root,'offline.md'), file);

  const started=Promise.withResolvers(), release=Promise.withResolvers();
  await page.route(sourceApi+'read', async route => {
    const response = await route.fetch();
    started.resolve();
    await release.promise;
    await route.fulfill({response});
  }, {times:1});
  await reload.click();
  await started.promise;
  try {
    await source.selectOption('reference');
    await fileButton.click();
    await expect(editor).toHaveValue('Read-only source');
    await expect(editor).not.toBeEditable();
    await expect(save).toBeDisabled();
  } finally {
    release.resolve();
  }
  await source.selectOption('work');
  await fileButton.click();
  await expect(reload).toBeEnabled();
  await expect(editor).toHaveValue(draft);
  await attemptDetails.click();
  assert.deepEqual(JSON.parse(await attemptJson.textContent()), conflict);
  await probe.click();
  await expect(reload).toBeEnabled();
  await expect(editor).toHaveValue(draft);
  await reload.click();
  await expect(editor).toHaveValue('Outside edit');
  await expect(save).toBeEnabled();
  assert.deepEqual(JSON.parse(await attemptJson.textContent()), conflict);
  const reloaded = await f.client.read({sourceId:'work',path:'notes.md'});

  await page.route(sourceApi+'save', async route => {
    assert.equal((await route.fetch()).status(), 200);
    await route.abort();
  }, {times:1});
  const final = 'Saved once; response lost';
  await editor.fill(final);
  await save.click();
  await expect(page.getByText('保存效果未知',{exact:true})).toBeVisible();
  await expect(editor).toHaveValue(final);
  await expect(editor).not.toBeEditable();
  await expect(save).toBeDisabled();
  await expect(probe).toBeDisabled();
  assert.equal(await readFile(file, 'utf8'), final);
  assert.equal(writes[2].expectedVersion, reloaded.version);
  assert.equal(writes[2].sourceId, 'work');
  assert.equal(writes[2].content, final);

  await page.route(sourceApi+'lookupSave',route=>route.fulfill({json:{json:{state:'not-found'}}}),{times:1});
  await receipt.click();
  await expect(page.getByRole('alert')).toContainText('未找到原回执');
  await expect(save).toBeDisabled();
  await expect(editor).toHaveValue(final);
  await page.getByRole('link',{name:'操作回执',exact:true}).click();
  await page.getByRole('tab',{name:'本窗口源文件保存'}).click();
  await expect(page.getByText(writes[2].requestId,{exact:true})).toBeVisible();
  await receipt.click();
  await expect(page.getByRole('link',{name:'notes.md saved'})).toBeVisible();
  await page.getByRole('link',{name:'notes.md saved'}).click();
  await expect(editor).toHaveValue(final);
  await expect(page.getByText('文件已保存',{exact:true})).toBeVisible();
  assert.deepEqual(lookups, Array.from({length:2},()=>({instanceId:f.host.instanceId,sourceId:'work',requestId:writes[2].requestId})));
  assert.equal(writes.length, 3);
  assert.deepEqual(errors, []);
});

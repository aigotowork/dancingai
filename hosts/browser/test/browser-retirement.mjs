/** Actual isolated MV3 recovery from pinned original IDB/provider bytes. No legacy business producer is loaded. */
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, cp, readFile, writeFile, rm, realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {chromium, expect} from '@playwright/test';
import {build} from 'esbuild';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {createBrowserRecoveryBinding} from '@dancingai/api/page-review/current/node';
import {openFeedbackHistory} from '@dancingai/feedback/history-reading/node';
import {copyClosedFixture, fixtureInventory} from '../../../packages/feedback/test/history-reading/closed-fixture.mjs';

const app = resolve(import.meta.dirname, '..'), evidence = process.env.BROWSER_RETIREMENT_EVIDENCE;
if (!evidence) throw Error('Set BROWSER_RETIREMENT_EVIDENCE to a new directory.');
await mkdir(evidence, {recursive: false});
const stage = await realpath(await mkdtemp(join(tmpdir(), 'browser-retirement-'))), checks = [], errors = [];
const manifestSha256 = '35ad17ad62d49a9421e21850239f436d99633af4e37bcba3098eaee5f578d5a9';
let context, host, history;
try {
  const source = fileURLToPath(new URL('./fixtures/original-browser/', import.meta.url));
  const original = await copyClosedFixture(source, stage, manifestSha256), sourceBefore = await fixtureInventory(source), providerBefore = await fixtureInventory(join(stage, 'store'));
  const record = original.records[0], {target, profileId} = record.intent;
  const candidate = resolve(process.env.BROWSER_RETIREMENT_ARTIFACT ?? join(app, '.local/ifx-browser-retirement-labe'));
  await cp(candidate, join(stage, 'extension'), {recursive: true}); await cp(import.meta.filename, join(evidence, 'driver.mjs'));
  const hashes = {}; for (const file of ['manifest.json', 'service-worker.js', 'legacy-recovery.js']) hashes[file] = createHash('sha256').update(await readFile(join(candidate, file))).digest('hex');
  const fixture = await build({stdin: {contents: `
    import {openBrowserIntentHistory, retainBrowserCaptureIntent} from '@icomment/sources/browser/project';
    const workerId=crypto.randomUUID();chrome.runtime.onMessage.addListener((message,_sender,respond)=>{if(message?.channel!=='test:frozen-reader-worker')return false;respond(workerId);return false;});
    const openFixture = (name,version) => new Promise((resolve,reject) => {
      const request=indexedDB.open(name,version); request.onupgradeneeded=()=>{request.result.createObjectStore('intents',{keyPath:'intent.id'});request.result.createObjectStore('actions',{keyPath:'reference'});};
      request.onerror=()=>reject(request.error);request.onsuccess=()=>resolve(request.result);
    });
    globalThis.seedFrozenOriginal=async fixture=>{
      if(fixture.database.name!=='harness-browser-capture-v1'||fixture.database.version!==1||fixture.records.length!==1)throw Error('Unexpected frozen IDB fixture.');
      const records=fixture.records.map(record=>({...record,intent:{...record.intent,facts:{...record.intent.facts,attachments:record.intent.facts.attachments.map(a=>({...a,bytes:Uint8Array.from(a.bytes)}))}}}));
      for(const record of records){const checked=await retainBrowserCaptureIntent(record.intent);if(checked.retainedBytes!==record.retainedBytes||record.delivery.status!=='unknown')throw Error('Original bytes or delivery differ.');}
      const db=await openFixture(fixture.database.name,fixture.database.version);
      try{await new Promise((resolve,reject)=>{const tx=db.transaction(['intents','actions'],'readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);for(const record of records)tx.objectStore('intents').add(record);for(const action of fixture.actions)tx.objectStore('actions').add(action);});}finally{db.close();}
    };
    globalThis.readFrozenOriginal=async()=>{const reader=await openBrowserIntentHistory({name:'harness-browser-capture-v1'});try{return {records:await reader.list(),actions:await reader.actionReferences()};}finally{reader.close();}};
    globalThis.checkExistingOnly=async()=>{
      const missingName='test-missing-original',raceName='test-deleted-original';
      const missing=await openBrowserIntentHistory({name:missingName});
      if(missing||(await indexedDB.databases()).some(db=>db.name===missingName))throw Error('Missing original was created.');
      (await openFixture(raceName,1)).close();
      const deleted=new Promise((resolve,reject)=>{const request=indexedDB.deleteDatabase(raceName);request.onsuccess=resolve;request.onerror=()=>reject(request.error);});
      const raced=await openBrowserIntentHistory({name:raceName});await deleted;
      if(raced||(await indexedDB.databases()).some(db=>db.name===raceName))throw Error('Deleted original was recreated.');
      return true;
    };
  `, resolveDir: app}, bundle: true, platform: 'browser', format: 'esm', write: false});
  assert(!fixture.outputFiles[0].text.includes('Another extension context blocks the intent database upgrade.'));
  await writeFile(join(stage, 'extension/test-fixture.js'), fixture.outputFiles[0].contents);
  await writeFile(join(stage, 'extension/service-worker.js'), "import './test-fixture.js';\n" + await readFile(join(stage, 'extension/service-worker.js'), 'utf8'));
  context = await chromium.launchPersistentContext(join(stage, 'chrome'), {executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: false, viewport: {width: 1100, height: 900}, args: ['--enable-unsafe-extension-debugging', '--disable-background-networking'], ignoreDefaultArgs: ['--disable-extensions']});
  const cdp = await context.browser().newBrowserCDPSession(), extension = await cdp.send('Extensions.loadUnpacked', {path: join(stage, 'extension')}), extensionOrigin = `chrome-extension://${extension.id}`;
  await expect.poll(() => context.serviceWorkers().some(worker => worker.url().startsWith(extensionOrigin))).toBe(true);
  const worker = context.serviceWorkers().find(worker => worker.url().startsWith(extensionOrigin));
  assert.equal(await worker.evaluate(() => globalThis.checkExistingOnly()), true);
  checks.push('Missing IDB and queued deletion/open race remain unavailable; no database is created by the public reader.');
  await worker.evaluate(value => globalThis.seedFrozenOriginal(value), original);
  assert.deepEqual(await worker.evaluate(() => globalThis.readFrozenOriginal()), {records: original.records, actions: original.actions});
  checks.push('Pinned real original IDB records pass canonical byte validation before exact insertion into this disposable profile; no business writer runs.');
  const opened = await openFeedbackHistory({sourceId: 'original-copy', backend: target.backend, dataDirectory: join(stage, 'store'), projectId: target.projectId}); assert.equal(opened.status, 'available'); history = opened.value;
  const workspace = join(stage, 'current'); await mkdir(workspace);
  host = await createLocalFeedbackApplication({roots: [{directory: workspace}], extensionOrigins: [extensionOrigin], browserRecovery: scope => createBrowserRecoveryBinding({...scope, extensionOrigins: [extensionOrigin], sources: [{reader: history, source: {sourceId: 'original-copy', label: 'Original source', profileId, target}}]})});
  const origin = await host.start(), recovery = await context.newPage(); recovery.on('pageerror', error => errors.push(error.message));
  await recovery.goto(`${extensionOrigin}/file-feedback/legacy-recovery/index.html`);
  await expect(recovery.getByText('旧反馈原正文', {exact: true})).toBeVisible();
  await recovery.getByRole('button', {name: '按原身份核对回执'}).click(); await expect(recovery.getByText(/没有原权限时结果保持未知/)).toBeVisible();
  await recovery.locator('#origin').fill(origin); await recovery.locator('#connect').click(); await expect(recovery.locator('#connection')).toContainText('已连接 1');
  await recovery.getByRole('button', {name: '按原身份核对回执'}).click(); await expect(recovery.getByText('已读取原回执记录；原本地记录保持不变。')).toBeVisible();
  await recovery.getByRole('button', {name: '阅读原已保存意见与材料'}).click(); await expect(recovery.getByText('原版本内容', {exact: true})).toBeVisible();
  await recovery.getByText('原版本内容', {exact: true}).click(); await expect(recovery.locator('article')).toContainText('旧反馈原正文');
  await recovery.getByRole('button', {name: /阅读原证据/}).first().click(); await expect(recovery.getByText('原证据或明确缺口', {exact: true})).toBeVisible();
  await recovery.getByText('原身份与原请求', {exact: true}).click(); await expect(recovery.locator('article')).toContainText('需要保留的原文字');
  await recovery.screenshot({path: join(evidence, 'original-receipt-and-text.png'), fullPage: true});
  checks.push('Explicit full original target/profile reads the real frozen provider receipt, exact saved Annotation and original text; local unknown remains separate.');
  const before = await recovery.evaluate(async () => ({inventory: await chrome.runtime.sendMessage({channel: 'harness:browser-legacy-reading/1', operation: 'list'}), workerId: await chrome.runtime.sendMessage({channel: 'test:frozen-reader-worker'})}));
  const swCdp = await context.newCDPSession(recovery); await swCdp.send('ServiceWorker.enable'); await swCdp.send('ServiceWorker.stopAllWorkers');
  await recovery.reload(); await expect(recovery.getByText('旧反馈原正文', {exact: true})).toBeVisible();
  const after = await recovery.evaluate(async () => ({inventory: await chrome.runtime.sendMessage({channel: 'harness:browser-legacy-reading/1', operation: 'list'}), workerId: await chrome.runtime.sendMessage({channel: 'test:frozen-reader-worker'})}));
  assert.deepEqual(after.inventory, before.inventory); assert.equal(after.inventory.result.records[0].delivery.status, 'unknown');
  assert.equal(typeof before.workerId, 'string'); assert.equal(typeof after.workerId, 'string'); assert.notEqual(after.workerId, before.workerId);
  assert.deepEqual(await fixtureInventory(join(stage, 'store')), providerBefore); assert.deepEqual(await fixtureInventory(source), sourceBefore);
  await recovery.screenshot({path: join(evidence, 'after-worker-restart.png'), fullPage: true});
  checks.push('Actual Worker restart preserves original unknown IDB values; original fixture and copied provider file inventories/SHA256 remain unchanged.');
  assert.deepEqual(errors, []);
  await writeFile(join(evidence, 'result.json'), JSON.stringify({passed: true, hashes, manifestSha256, checks, errors, identity: {extensionId: extension.id, origin, originalProducerExtensionId: original.extensionId, target, profileId, reference: record.intent.id}, limitation: 'Only frozen original recovery was rerun. Native/current cross-host acceptance remains chrome-9. The frozen capture has original text and no bitmap.'}, null, 2));
  console.log(JSON.stringify({passed: true, checks}, null, 2));
} catch (error) {await writeFile(join(evidence, 'failure.txt'), error.stack ?? String(error)); throw error;}
finally {await context?.close(); await host?.close(); await history?.close(); await rm(stage, {recursive: true, force: true});}

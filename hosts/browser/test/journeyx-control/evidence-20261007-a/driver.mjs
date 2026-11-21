/** Actual MV3 consumer of the original Pane/account Story. No replacement runner or injected facade. */
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, cp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {createServer} from 'node:net';
import {chromium, expect} from '@playwright/test';
import {startPreview} from '../../../../tools/ui-preview/server/start.mjs';
import {attachTarget} from '../cdp-target.mjs';

const evidence = process.env.JOURNEYX_CONTROL_EVIDENCE;
if (!evidence) throw new Error('Set JOURNEYX_CONTROL_EVIDENCE to a new evidence directory');
await mkdir(evidence, {recursive: false});
const stage = await mkdtemp(join(tmpdir(), 'journeyx-control-dona-')), tool = resolve(import.meta.dirname, '../../../../tools/ui-preview');
let context, panel, server, port, result;
const checks = [], states = {}, errors = [];
try {
  await cp(import.meta.filename, join(evidence, 'driver.mjs'));
  await cp(process.env.JOURNEYX_CONTROL_CANDIDATE ?? '/tmp/journeyx-control-dona-candidate', join(stage, 'extension'), {recursive: true});
  const reservation = createServer(); await new Promise(done => reservation.listen(0, '127.0.0.1', done)); port = reservation.address().port; await new Promise(done => reservation.close(done));
  server = await startPreview({roots: [join(tool, 'projects/registry-demo')], port});
  context = await chromium.launchPersistentContext(join(stage, 'chrome'), {executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: false, viewport: null, args: ['--enable-unsafe-extension-debugging', '--disable-background-networking'], ignoreDefaultArgs: ['--disable-extensions']});
  const cdp = await context.browser().newBrowserCDPSession(), extension = await cdp.send('Extensions.loadUnpacked', {path: join(stage, 'extension')}), origin = `chrome-extension://${extension.id}`;
  const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${port}/test/browser-relay/parent.html`);
  await expect.poll(() => page.evaluate(() => !!globalThis.__UI_PREVIEW_STORY_RELAY_V1__), {timeout: 20000}).toBe(true);
  await expect.poll(() => page.evaluate(async () => (await globalThis.__UI_PREVIEW_STORY_RELAY_V1__.call({method: 'list'})).value.filter(item => item.available).length)).toBe(1);
  await expect.poll(() => context.serviceWorkers().some(item => item.url().startsWith(origin))).toBe(true);
  const worker = context.serviceWorkers().find(item => item.url().startsWith(origin));
  const native = async () => {await page.bringToFront(); const target = (await cdp.send('Target.getTargets', {filter: [{type: 'tab', exclude: false}, {exclude: true}]})).targetInfos.find(item => item.url === page.url()); await cdp.send('Extensions.triggerAction', {id: extension.id, targetId: target.targetId});};
  await expect.poll(() => worker.evaluate('chrome.action.onClicked.hasListeners()')).toBe(true); await native();
  let target; await expect.poll(async () => !!(target = (await cdp.send('Target.getTargets')).targetInfos.find(item => item.url === `${origin}/sidepanel/index.html`))).toBe(true);
  panel = await attachTarget(cdp, target.targetId); await panel.wait('document.querySelector(".jx-control")', 'control');
  await panel.send('Emulation.setDeviceMetricsOverride', {width: 320, height: 950, deviceScaleFactor: 1, mobile: false});
  const click = async label => {const query = `[...document.querySelectorAll('.jx-control button')].find(e=>e.checkVisibility()&&e.textContent.trim()===${JSON.stringify(label)}&&!e.disabled)`; await panel.wait(query, label); await panel.evaluate(query + '.click()');};
  const text = value => panel.wait(`document.querySelector('.jx-control').innerText.includes(${JSON.stringify(value)})`, value);
  const send = request => panel.evaluate(`chrome.runtime.sendMessage(${JSON.stringify({channel: 'harness:journeyx-story-control/1', ...request})})`);
  const state = async () => (await send({operation: 'state'})).state;
  const current = async () => {const host = await state(); return (await send({operation: 'read', scope: host.scope, connectionId: host.connection.id})).state;};
  const attempts = () => panel.evaluate(`chrome.storage.session.get('harness.story-control-attempts').then(v=>v['harness.story-control-attempts'])`);
  const checkpoint = async name => {await panel.screenshot(join(evidence, name + '.png')); await writeFile(join(evidence, name + '.json'), JSON.stringify({host: await state(), attempts: await attempts(), ax: await panel.send('Accessibility.getFullAXTree'), text: await panel.evaluate('document.body.innerText'), viewport: await panel.evaluate('({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})')}, null, 2));};
  const fillDelay = async value => {await panel.evaluate(`(()=>{const e=document.querySelector('[aria-label="动作前等待（毫秒）"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(String(value))});e.dispatchEvent(new Event('input',{bubbles:true}));})()`); await click('应用等待'); await expect.poll(async () => (await current()).story.snapshot.delayMs).toBe(value);};
  const lookupLast = async () => {await panel.evaluate(`(()=>{const d=document.querySelector('.jx-control-receipts');d.open=true;d.querySelector('article button').click();})()`); await expect.poll(async () => (await attempts()).at(-1).lookup?.kind).toBe('found');};
  await click('场景控制'); await click('读取当前 Story'); await click('连接 工作空间入口 · 登录后进入账户并离开');
  await expect.poll(async () => !!(await state()).story).toBe(true);
  const initial = await current(), run = initial.story.session.nativeRunId;
  assert.equal(initial.story.snapshot.records.length, 0); states.initial = initial;
  await page.evaluate(() => {globalThis.originalStoryDocument = document.querySelector('iframe').contentDocument;});
  await checkpoint('connected-320');
  assert.equal(await panel.evaluate('document.documentElement.scrollWidth<=innerWidth'), true);
  checks.push('Actual extension action admits exact parent Document; original installed facade lists and explicitly borrows the existing untouched Story.');

  // Original toolbar wins the exact position copied before its effect. The real plugin channel submits that stale request once.
  const stale = {version: 1, requestId: crypto.randomUUID(), session: initial.story.session, expected: initial.story.scopes.find(scope => scope.scopeId === initial.story.snapshot.nextId).position, command: {type: 'next'}};
  await page.getByRole('button', {name: 'Native next', exact: true}).click();
  await expect.poll(async () => (await current()).story.snapshot.records.length).toBe(1);
  const race = await send({operation: 'submit', scope: initial.scope, connectionId: initial.connection.id, request: stale});
  assert.equal(race.result.kind, 'rejected'); assert.equal(race.result.reason, 'position_changed'); states.race = race;
  assert.equal((await current()).story.snapshot.records.length, 1);
  await page.getByRole('button', {name: 'Toggle active', exact: true}).click(); await page.getByRole('button', {name: 'Toggle active', exact: true}).click();
  await panel.click('#v2-tab-opinions'); await panel.click('#v2-tab-feedback'); await native();
  assert.equal((await current()).connection.id, initial.connection.id); assert.equal((await current()).story.session.nativeRunId, run);
  assert(await page.evaluate(() => document.querySelector('iframe').contentDocument === globalThis.originalStoryDocument));
  checks.push('Native next and extension request compete for one original position: one record, stale plugin request refused; tab/active changes and repeated native action retain original Document/run/borrow.');

  await click('下一步'); await expect.poll(async () => (await current()).story.snapshot.phase).toBe('choosing');
  await text('正常登录'); await checkpoint('choice-320'); await click('正常登录');
  await fillDelay(10000); await click('下一步'); await expect.poll(async () => !!(await current()).story.snapshot.waiting).toBe(true);
  const waiting = await current(); states.waiting = waiting;
  assert.equal(waiting.story.snapshot.records.length, 2);
  await lookupLast(); await click('暂停'); await expect.poll(async () => (await current()).story.snapshot.phase).toBe('paused');
  assert.equal((await current()).story.snapshot.records.length, 2);
  checks.push('Plugin chooses the actual login route and configures a 10s original pre-action delay; query and pause complete while the advance operation is waiting, without executing the delayed callback.');
  await click('下一步'); await expect.poll(async () => !!(await current()).story.snapshot.waiting).toBe(true);
  await click('释放当前等待'); await expect.poll(async () => (await current()).story.snapshot.records.length).toBe(3);
  const frame = page.frameLocator('iframe');
  assert.equal(await frame.locator('input[type=email]').inputValue(), 'account.story@example.com');
  await fillDelay(0);
  // Drop a real admission reply after the original form submit actually executes.
  await panel.evaluate(`(()=>{const send=chrome.runtime.sendMessage.bind(chrome.runtime);globalThis.actualSubmits=0;globalThis.dropNext=true;chrome.runtime.sendMessage=async request=>{const result=await send(request);if(request.channel==='harness:journeyx-story-control/1'&&request.operation==='submit'){actualSubmits++;if(dropNext){dropNext=false;throw Error('Dropped actual Story admission reply');}}return result;};})()`);
  await click('下一步'); await text('结果未知 · 仅核对');
  assert.equal(await panel.evaluate('globalThis.actualSubmits'), 1);
  assert.equal(await panel.evaluate(`[...document.querySelectorAll('.jx-control button')].find(e=>e.textContent==='下一步').disabled`), true);
  await expect.poll(() => frame.locator('[data-auth-event=requested]').count()).toBe(1);
  await checkpoint('unknown-submit-320'); await lookupLast();
  assert.equal(await panel.evaluate('globalThis.actualSubmits'), 1);
  await expect.poll(() => frame.locator('[aria-label="当前账户"]').count()).toBe(1);
  states.afterLogin = await current();
  await click('采集当前现场'); await text('当前现场 · 未留存');
  await checkpoint('capture-320');
  assert.match(await panel.evaluate('document.querySelector(".jx-control-capture").innerText'), /account.story@example.com/);
  await page.screenshot({path: join(evidence, 'original-account.png')});
  checks.push('Release runs the real form fill; lost real submit reply is retained as unknown, blocks advance, recovers via original lookup with one requested event and one send. Actual original account DOM changes; current capture is labelled unretained.');

  await click('连续执行'); await expect.poll(async () => (await current()).story.snapshot.phase).toBe('completed');
  await lookupLast(); states.completed = await current();
  assert.equal(await frame.locator('[aria-label="当前账户"]').count(), 0);
  assert.equal(await frame.locator('[data-auth-event=requested]').count(), 1);
  assert.equal(await frame.locator('[data-auth-event=accepted]').count(), 1);
  await checkpoint('completed-320');
  const beforeClose = await current(); await click('关闭控制'); await expect.poll(async () => !(await state()).connection).toBe(true); await click('读取当前 Story'); await expect.poll(async () => (await state()).targets.length).toBe(1); await click('连接 工作空间入口 · 登录后进入账户并离开'); await expect.poll(async () => !!(await state()).connection && !!(await state()).story).toBe(true);
  assert.equal((await current()).story.session.nativeRunId, beforeClose.story.session.nativeRunId);
  assert(await page.evaluate(() => document.querySelector('iframe').contentDocument === globalThis.originalStoryDocument));
  checks.push('Continuous execution finishes original checks and leaves account; requested/accepted counts are each one. Explicit close/reborrow preserves original run and iframe Document.');

  await page.getByRole('button', {name: 'Native reset', exact: true}).click(); await expect.poll(async () => !(await state()).story).toBe(true);
  await checkpoint('reset-revoked');
  await click('关闭控制'); await expect.poll(async () => !(await state()).connection).toBe(true); await click('读取当前 Story'); await expect.poll(async () => (await state()).targets.length).toBe(1); await click('连接 工作空间入口 · 登录后进入账户并离开');
  await expect.poll(async () => !!(await state()).story && !!(await state()).connection).toBe(true); assert.notEqual((await current()).story.session.nativeRunId, run); assert.equal((await current()).story.snapshot.records.length, 0);
  const foreign = await worker.evaluate(async () => {const tabs = await chrome.tabs.query({active: true, currentWindow: true}); return chrome.scripting.executeScript({target: {tabId: tabs[0].id}, func: async () => {try {return await chrome.runtime.sendMessage({channel: 'harness:journeyx-story-control/1', operation: 'state'});} catch {return 'rejected';}}});});
  assert(!foreign[0].result || foreign[0].result === 'rejected');
  await page.reload(); await expect.poll(async () => !(await state()).connection).toBe(true);
  await checkpoint('navigation-revoked');
  assert.equal(await panel.evaluate('!!document.querySelector(".jx-control-capture")'), false);
  checks.push('Original reset withdraws current controls/capture and requires explicit reborrow; new generation has zero records. Actual content-script sender is denied. Parent navigation clears the exact Document grant without reconnecting old requests.');
  assert.equal(errors.length, 0, errors.join('\n'));
  result = {status: 'pass', checks, states, errors, limitation: 'Original project-owned account Story uses its existing local 900ms authentication fixture; no production auth, Feedback mutation or JourneyX run/recording is claimed.'};
} catch (error) {
  result = {status: 'fail', error: error.stack, checks, states, errors, panel: await panel?.evaluate('document.body.innerText').catch(() => null)};
  await panel?.screenshot(join(evidence, 'failure.png')).catch(() => {}); console.error(error); process.exitCode = 1;
} finally {
  await panel?.close().catch(() => {}); await context?.close(); await server?.close();
  if (port) await rm(join(tool, 'node_modules/.vite', String(port)), {recursive: true, force: true});
  await rm(stage, {recursive: true, force: true});
  await writeFile(join(evidence, 'result.json'), JSON.stringify({...result, cleanup: {temporaryChromeClosed: true, previewClosed: true, profileAndCandidateCopyRemoved: true, ownViteCacheRemoved: true}}, null, 2));
  console.log(JSON.stringify({status: result?.status, evidence, checks}));
}

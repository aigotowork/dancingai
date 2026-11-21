/** Actual examples adoption: isolated writes by default; explicit live mode only reads the running sites. */
import assert from 'node:assert/strict';
import {cp, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {createRequire} from 'node:module';
import {attachTarget} from '../../../apps/browser/test/cdp-target.mjs';
import {createExampleFixture, chromium, expect, repository, readJson, writeJson, settleExamplePage} from './product-usability-fixture.mjs';

const live = process.env.EXAMPLES_V2_LIVE === '1';
const {selectors} = createRequire(join(repository, 'apps/browser/package.json'))('@playwright/test');
await selectors.register('pagev2', () => ({
  query(_root, selector) {return globalThis.exampleClosedRoots?.find(root => root.host.isConnected && root.querySelector('.dv-shell'))?.querySelector(selector) ?? null;},
  queryAll(_root, selector) {return [...(globalThis.exampleClosedRoots?.find(root => root.host.isConnected && root.querySelector('.dv-shell'))?.querySelectorAll(selector) ?? [])];},
}));
const fixture = live ? undefined : await createExampleFixture('v2-adoption');
const evidence = fixture?.evidence ?? resolve(process.env.EXAMPLES_EVIDENCE);
if (live) await mkdir(evidence);
await cp(import.meta.filename, join(evidence, 'driver.mjs'));
const report = fixture?.report ?? {mode: 'live-read-only', checks: [], errors: [], userProfilesModified: false};
let chrome, panel, cdp, profile, failure;
const v = (page, selector) => page.locator('pagev2=' + selector);
const button = (page, text) => v(page, 'button').filter({visible: true}).filter({hasText: new RegExp('^' + text + '$')});
const panelClick = async text => {
  const found = `[...document.querySelectorAll('button')].find(el=>el.checkVisibility()&&!el.disabled&&el.textContent.trim()===${JSON.stringify(text)})`;
  await panel.wait(found, text); await panel.evaluate(found + '.click()');
};
const panelInput = (selector, value) => panel.evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
async function shot(page, name) {
  await page.screenshot({path: join(evidence, name + '.png')});
  await writeJson(join(evidence, name + '.json'), {url: page.url(), page: await page.locator('body').innerText(),
    tools: await v(page, '.dv-shell').innerText(), object: await v(page, '.dv-object-title').allTextContents()});
}
async function panelShot(name) {
  await panel.screenshot(join(evidence, name + '.png'));
  await writeFile(join(evidence, name + '.txt'), await panel.evaluate('document.body.innerText'));
}
async function retained(api, origin, projectId, texts) {
  const directory = api.createProjectDirectoryClient({origin}), admitted = await directory.get(projectId);
  const transport = api.projectTransport(admitted, origin, (input, init) => {const request = new Request(input, init); request.headers.set('Origin', origin); return fetch(request);});
  const reader = await api.openPageReviewClient(transport);
  let records;
  await expect.poll(async () => {
    records = [];
    const sessions = await reader.listRetainedSessions({limit: 20});
    for (const session of sessions.sessions) {
      const listed = await reader.listRetainedIssues({retainedSessionId: session.sessionId, limit: 20});
      for (const issue of listed.issues.filter(item => texts.includes(item.content))) {
        const result = await reader.readRetainedTrace({retainedSessionId: session.sessionId, issueId: issue.id, expectedRevision: issue.revision});
        records.push(result.trace.issue);
      }
    }
    return texts.every(text => records.filter(issue => issue.annotation.content === text).length === 1);
  }, {timeout: 15000}).toBe(true);
  return records;
}

try {
  let deployment, origin;
  if (live) {
    deployment = await readJson(join(repository, 'examples/harness/.local/deployment.json')); origin = deployment.serverOrigin;
    profile = await mkdtemp(join(repository, 'examples/harness/.local/v2-live-chrome-'));
    chrome = await chromium.launchPersistentContext(profile, {headless: false, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', viewport: null,
      args: ['--enable-unsafe-extension-debugging', '--disable-background-networking', '--window-size=1440,1000'], ignoreDefaultArgs: ['--disable-extensions']});
    await chrome.addInitScript(() => {
      const original = Element.prototype.attachShadow; globalThis.exampleClosedRoots = [];
      Element.prototype.attachShadow = function(options) {const root = original.call(this, options); if (options.mode === 'closed') exampleClosedRoots.push(root); return root;};
    });
    chrome.on('page', page => page.on('pageerror', error => report.errors.push({url: page.url(), message: error.message})));
  } else ({deployment, origin, chrome} = await fixture.start({extension: true}));
  chrome.setDefaultTimeout(20000);
  cdp = await chrome.browser().newBrowserCDPSession();
  const artifact = join(repository, 'examples/extensions/browser/dist');
  assert.equal((await readJson(join(artifact, 'manifest.json'))).name, 'DancingAI v2');
  const extension = await cdp.send('Extensions.loadUnpacked', {path: artifact});
  report.extension = {id: extension.id, artifact, provenance: await readJson(join(artifact, 'example-provenance.json'))};
  report.adoption = [];
  for (const project of deployment.projects) {
    const page = await chrome.newPage(), component = project.key === 'admin' ? 'Orders' : 'ArticleReader';
    await page.goto(project.website + (project.key === 'admin' ? '/orders' : '/') + '?dai-p=review');
    await settleExamplePage(page, project.key);
    await v(page, 'textarea[aria-label="反馈正文"]').waitFor();
    await expect(v(page, 'textarea[aria-label="反馈正文"]')).toBeEnabled();
    await v(page, '[aria-label="搜索组件"]').click();
    await v(page, 'input[aria-label="组件名称"]').fill(component);
    await v(page, '.dv-object-list button').filter({hasText: component}).first().click();
    await expect(v(page, '.dv-object-title')).toHaveText(component);
    await shot(page, project.key + '-runtime-v2');
    const texts = [`${project.key} Runtime v2 examples 接入验证`, `${project.key} Extension v2 examples 接入验证`];
    if (!live) {
      await v(page, 'textarea[aria-label="反馈正文"]').fill(texts[0]);
      await button(page, '对象详情').click(); await button(page, '反馈').click();
      assert.equal(await v(page, 'textarea[aria-label="反馈正文"]').inputValue(), texts[0]);
      await v(page, 'textarea[aria-label="反馈正文"]').focus(); await page.keyboard.press('Control+Enter');
      await v(page, '.dv-result h2').filter({hasText: '反馈已保存'}).waitFor({timeout: 30000});
      await shot(page, project.key + '-runtime-saved');
    }
    await v(page, '[aria-label="收起面板"]').click();
    await page.bringToFront();
    const tab = (await cdp.send('Target.getTargets', {filter: [{type: 'tab', exclude: false}, {exclude: true}]})).targetInfos.find(target => target.url === page.url());
    assert(tab); await cdp.send('Extensions.triggerAction', {id: extension.id, targetId: tab.targetId});
    let target;
    await expect.poll(async () => !!(target = (await cdp.send('Target.getTargets')).targetInfos.find(item => item.url === `chrome-extension://${extension.id}/sidepanel/index.html`))).toBe(true);
    await panel?.close(); panel = await attachTarget(cdp, target.targetId);
    await panel.wait('document.querySelector(".v2")', 'v2 panel');
    const current = await panel.evaluate(`chrome.runtime.sendMessage({channel:'harness:local-server/1',operation:'state'})`);
    if (current.state?.status !== 'ready' || current.state?.preferences.origin !== origin) {
      await panel.click('[aria-label="连接与设置"]');
      await panelInput('.v2-settings input[type="url"]', origin);
      await panel.evaluate('document.querySelector(".v2-settings form").requestSubmit()');
      await panelClick('返回工作区');
    }
    await expect.poll(async () => (await panel.evaluate(`chrome.runtime.sendMessage({channel:'harness:local-server/1',operation:'state'})`)).state.page?.binding.projectId, {timeout: 30000}).toBe(project.projectId);
    await panel.wait('document.querySelector(".v2-context").textContent.includes("Runtime 在线")', 'admitted Runtime');
    await panel.click('#v2-tab-inspect');
    await panel.wait('document.querySelectorAll(".inspect-tree-name").length>0', 'actual component tree');
    await panelShot(project.key + '-extension-v2');
    if (live && process.env.EXAMPLES_V2_ORIGINAL === '1' && project.key === 'admin') {
      await panel.click('#v2-tab-opinions');
      const originalRow = '[...document.querySelectorAll(".op-row")].find(row=>row.textContent.includes("SidebarGroupLabel")&&row.textContent.includes("你好啊"))';
      await panel.wait(originalRow, 'original SidebarGroupLabel feedback'); await panel.evaluate(originalRow + '.click()');
      await panel.wait('document.querySelectorAll(".op-detail .v2-image-thumbnail").length===3', 'original screenshot and two reference images automatically loaded');
      await panel.wait('[...document.querySelectorAll(".op-detail .v2-image-thumbnail img")].every(image=>image.complete&&image.naturalWidth>0)', 'all original bitmaps decoded');
      const dimensions = await panel.evaluate('[...document.querySelectorAll(".op-detail .v2-image-thumbnail img")].map(image=>({alt:image.alt,width:image.naturalWidth,height:image.naturalHeight,displayHeight:image.getBoundingClientRect().height}))');
      assert.equal(dimensions[0].width,224); assert.equal(dimensions[0].height,32);
      assert(dimensions.every(image=>image.displayHeight<=180));
      await writeJson(join(evidence,'original-sidebar-images.json'),dimensions);
      await panelShot('original-sidebar-opinion');
      report.checks.push('Original user SidebarGroupLabel screenshot224x32 and two reference images decode automatically, bounded thumbnails; no original record writes.');
      await panel.click('#v2-tab-inspect');
    }

    if (!live) {
      await panel.click('#v2-tab-feedback'); await panelClick('整页'); await panelClick('使用当前页面');
      await panel.wait('document.querySelector(".inspect-label textarea")&&!document.querySelector(".inspect-label textarea").disabled', 'runtime feedback ready');
      await panelInput('.inspect-label textarea', texts[1]);
      await panelClick('保存意见');
      await panel.wait('document.querySelector(".inspect-success")?.textContent.includes("检查意见已保存")', 'saved original issue');
      await panelShot(project.key + '-extension-saved');
      const records = await retained(fixture.api, origin, project.projectId, texts);
      assert.equal(records.find(issue => issue.annotation.content === texts[0]).component.displayName, component);
      assert.equal(records.find(issue => issue.annotation.content === texts[1]).target.type, 'page');
      await writeJson(join(evidence, project.key + '-retained.json'), records);
      await panelClick('写下一条');
    }
    report.adoption.push({project: project.key, projectId: project.projectId, page: page.url(), runtime: 'v2', extension: 'v2', component, writes: live ? 0 : 2});
    report.checks.push(`${project.key}: real Runtime v2 component selection and final-path extension v2 original project/tree${live ? ' (read only)' : '; each UI saved exactly one independently read-back Issue'}`);
    await page.close();
  }
  if (live && deployment.scenario) {
    const page = await chrome.newPage(); await page.goto(deployment.scenario.targetUrl + '?dai-p=review');
    await v(page, 'textarea[aria-label="反馈正文"]').waitFor();
    await expect(v(page, 'textarea[aria-label="反馈正文"]')).toBeEnabled();
    await shot(page, 'managed-runtime-v2');
    report.checks.push('Managed independent Admin also mounts Runtime v2; no scenario execution or write initiated.');
  }
  assert.deepEqual(report.errors, []);
} catch (error) {
  failure = error;
  if (panel) await panelShot('failure-panel').catch(() => {});
  if (chrome) for (const [index, page] of chrome.pages().entries()) await shot(page, 'failure-page-' + index).catch(() => {});
} finally {
  await panel?.close().catch(() => {});
  if (fixture) await fixture.finish(failure);
  else {
    await chrome?.close(); if (profile) await rm(profile, {recursive: true, force: true});
    report.status = failure ? 'failed' : 'passed'; if (failure) report.error = failure.stack;
    report.cleanup = {chromeClosed: true, disposableProfileRemoved: true, managedServicesRetained: true};
    await writeJson(join(evidence, 'result.json'), report);
    console.log(JSON.stringify({status: report.status, evidence, error: report.error}));
    if (failure) process.exitCode = 1;
  }
}

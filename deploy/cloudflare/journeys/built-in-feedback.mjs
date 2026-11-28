/** Hosted Workbench submission, original material readback, and uncertain-response recovery. */
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {expect as playwrightExpect} from '@playwright/test';
import {chromium, selectors} from 'playwright';
import {originalWorkbenchLocation, retainWorkbenchFeedback} from '../workbench-source-acceptance.mjs';
import {withLocalFixture} from './local-fixture.mjs';
import {verifyWorkbenchModalSelection} from './workbench-modal-selection.mjs';

const expect = playwrightExpect.configure({timeout: 12_000});
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const api = (endpoint, operation) => new URL('api/v1/feedback-service/' + operation, endpoint).href;
const projectUI = project => new URL('ui/', project.endpoint).href;
const detailsURL = (project, id) => projectUI(project) + '#/feedback?' +
  new URLSearchParams({space: project.id, collection: 'annotations', feedback: id});
// The public client can omit spaceId on project-scoped HTTP requests.
const projectRequest = (project, wire) => ({spaceId: project.id, ...wire});
const isPost = (request, url) => request.url() === url && request.method() === 'POST';
const overlay = (page, selector) => page.locator('built-in-feedback-ui=' + selector).filter({visible: true});
const button = (page, label) => overlay(page, 'button[aria-label=' + JSON.stringify(label) + ']');
const field = page => overlay(page, 'textarea.feedback-body');
const ready = page => page.getByRole('button', {name: '独立评论', exact: true});
const materialName = ({id, name}) => '[#' + id + '] ' + name;
const writeOperations = new Set(['submit', 'create', 'reply']);

function observeWrites(page) {
  const seen = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    const operation = path.split('/').at(-1);
    if (request.method() === 'POST' && path.includes('/api/v1/feedback-service/') && writeOperations.has(operation))
      seen.push({url: request.url(), operation, requestId: request.postDataJSON().requestId});
  });
  return seen;
}

async function observeTools(context) {
  await context.addInitScript(() => {
    const roots = [];
    const attachShadow = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function(options) {
      const root = attachShadow.call(this, options);
      roots.push(root);
      return root;
    };
    window.__feedbackJourneyShadowRoots = roots;
  });
}

async function signIn(page, account) {
  await page.getByRole('textbox', {name: '用户名', exact: true}).fill(account.username);
  await page.getByLabel('密码', {exact: true}).fill(account.password);
  await page.getByRole('button', {name: '登录', exact: true}).click();
  await expect(page.getByRole('button', {name: '退出登录', exact: true})).toBeVisible();
}

async function login(context, fixture) {
  await observeTools(context);
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  await page.goto(new URL('ui/', fixture.baseURL).href);
  await signIn(page, fixture.admin);
  await expect(page.getByRole('link', {name: '进入工作台'}).first()).toBeVisible();
  return page;
}

async function prepareProject(context, fixture, id) {
  let endpoint, submit, manage;
  if (id === fixture.defaultProjectId) {
    endpoint = fixture.defaultEndpoint;
    [submit, manage] = await Promise.all(['submit', 'manage'].map(role => fixture.syntheticToken(id, role)));
  } else {
    endpoint = new URL('projects/' + id + '/', fixture.baseURL).href;
    const response = await context.request.post(new URL('account/projects', fixture.baseURL).href, {
      data: {id, name: 'Built-in Feedback ' + id}, headers: {origin: fixture.origin},
    });
    assert.equal(response.status(), 201, 'Create the isolated comparison project');
    ({tokens: {submit, manage}} = await response.json());
  }
  const [sender, reader] = await Promise.all([submit, manage].map(token =>
    openFeedbackClient({endpoint, headers: {authorization: 'Bearer ' + token}})));
  assert.equal(sender.discovery.project.capabilities.read, false);
  assert.equal(reader.discovery.project.capabilities.read, true);
  return {id, endpoint, submit, sender, reader};
}

async function stagedEntry(candidate) {
  const ui = join(candidate.assetsDir, 'ui');
  const index = await readFile(join(ui, 'index.html'), 'utf8');
  const relative = index.match(/<script\b[^>]*\btype="module"[^>]*\bsrc="(?:\.\/|\/ui\/)?(assets\/[^"]+)"/)?.[1];
  assert.ok(relative, 'Find the official Workbench entry in the staged assets');
  const bytes = await readFile(join(ui, relative));
  assert.ok(bytes.includes(candidate.buildId), 'Workbench build stamp missing from entry');
  return {relative, digest: sha256(bytes)};
}

async function enterWorkbench(page, project, fallback, entry) {
  const response = page.waitForResponse(res => {
    const url = new URL(res.url());
    return url.origin === new URL(project.endpoint).origin && url.pathname.endsWith('/' + entry.relative);
  });
  await page.getByRole('link', {name: '进入工作台', exact: true}).and(
    page.locator('a[href=' + JSON.stringify(new URL(projectUI(project)).pathname) + ']')
  ).click();
  const asset = await response;
  assert.equal(asset.status(), 200);
  assert.equal(sha256(await asset.body()), entry.digest, 'Chrome loaded different Workbench bytes');
  assert.equal(new URL(page.url()).pathname, new URL(projectUI(project)).pathname);
  const bootstrap = JSON.parse(await page.locator('#inspection-service-bootstrap').textContent());
  assert.equal(bootstrap.access.mode, 'session');
  assert.equal(bootstrap.selfFeedbackEndpoint, fallback.endpoint);
  await expect(ready(page)).toBeVisible();
}

async function revealFeedback(page) {
  if (!await field(page).isVisible()) {
    await expect(button(page, '展开 Inspection').or(button(page, '反馈')).first()).toBeVisible();
    if (await button(page, '展开 Inspection').isVisible()) await button(page, '展开 Inspection').click();
    await button(page, '反馈').click();
    await expect(field(page)).toBeVisible();
  }
}

async function connect(page, project, useDefault = false) {
  await revealFeedback(page);
  await button(page, '反馈连接').click();
  const address = overlay(page, '#page-feedback-endpoint');
  if (useDefault) await expect(address).toHaveValue(project.endpoint);
  else await address.fill(project.endpoint);
  await overlay(page, '#page-feedback-project-token').fill(project.submit);
  const [discovery] = await Promise.all([
    page.waitForResponse(res => res.url() === api(project.endpoint, 'discovery') && res.ok()),
    overlay(page, '#page-feedback-connect').click(),
  ]);
  const admitted = await discovery.json();
  assert.equal(admitted.project.id, project.id);
  assert.equal(admitted.actor.id, project.sender.discovery.actor.id);
  const headers = await discovery.request().allHeaders();
  assert.ok(!headers.cookie && !!headers.authorization, 'Feedback discovery must use project authorization without the Workbench cookie');
  await expect(overlay(page, '#page-feedback-connection button').filter({hasText: '断开连接'})).toBeVisible();
  await page.keyboard.press('Escape');
}

async function selectHTML(page, target) {
  const panel = overlay(page, '[data-surface="html"]');
  if (!await panel.isVisible()) await button(page, 'HTML Inspection').click();
  await overlay(page, '[data-surface="html"] button[aria-label="选择 HTML 元素"]').click();
  await target.click();
  await expect(overlay(page, '[data-surface="html"] [data-ui-block="selected-subject"] strong')).not.toHaveText(/读取中|选择检查对象/);
}

const addHTML = page => overlay(page, '[data-surface="html"] button[aria-label="加入当前面板上下文"]').click();

async function addText(page, text) {
  await revealFeedback(page);
  const body = field(page), materials = await body.inputValue();
  await body.fill(materials ? text + '\n' + materials : text);
  return body.inputValue();
}

async function send(page, project, text) {
  await addText(page, text);
  const [response] = await Promise.all([
    page.waitForResponse(res => isPost(res.request(), api(project.endpoint, 'submit'))),
    button(page, '发送反馈').click(),
  ]);
  assert.equal((await response.request().allHeaders()).authorization !== undefined, true);
  const settled = await retainWorkbenchFeedback(response, project.sender, project.id);
  assert.deepEqual(settled.receipt.result.originalRequest, projectRequest(project, response.request().postDataJSON()));
  const wireReceipt = await response.json();
  assert.equal(wireReceipt.projectId, project.id);
  assert.equal(wireReceipt.serverId, settled.receipt.result.serverId);
  assert.deepEqual(wireReceipt.originalRequest, response.request().postDataJSON());
  assert.deepEqual(wireReceipt.result, settled.receipt.result.result, 'Original lookup must preserve the received result');
  assert.ok(settled.comment.body.includes(text));
  await expect(field(page)).toHaveValue('');
  await expect(field(page)).toBeVisible();
  return settled;
}

async function openDetail(page, project, receipt, text) {
  await page.goto(detailsURL(project, receipt.feedbackId));
  const detail = page.getByRole('article', {name: '当前反馈'});
  await expect(detail.getByText(text, {exact: false}).first()).toBeVisible();
  assert.equal(new URL(page.url()).pathname, new URL(projectUI(project)).pathname);
  assert.equal(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('feedback'), receipt.feedbackId);
  return detail;
}

async function checkAccountFeedback(browser, candidate, entry, tag, diagnose) {
  await withLocalFixture(candidate, async fixture => {
    const admin = await browser.newContext(), owner = await browser.newContext(), outsider = await browser.newContext();
    const session = (context, path, data) => context.request.post(new URL('account/' + path, fixture.baseURL).href, {data, headers: {origin: fixture.origin}});
    const accounts = ['feedback-owner', 'feedback-outsider'].map(username => ({username, password: 'fixture-' + randomUUID()}));
    const project = {id: fixture.defaultProjectId, endpoint: fixture.defaultEndpoint, name: 'Account session feedback destination'};
    try {
      assert.equal((await session(admin, 'login', fixture.admin)).status(), 200);
      for (const account of accounts) assert.equal((await session(admin, 'users', account)).status(), 201);
      const loginResponse = await session(owner, 'login', accounts[0]);
      assert.equal((await loginResponse.json()).user.role, 'user');
      assert.equal((await session(owner, 'projects', {id: project.id, name: project.name})).status(), 201);
      await owner.clearCookies(); // The actual scenario signs in through the UI; no token is read or filled.
      await Promise.all([observeTools(owner), observeTools(outsider)]);
      const page = await owner.newPage();
      const descriptorURL = new URL('service.json', project.endpoint).href;
      const descriptor = response => response.url() === descriptorURL;
      const writes = observeWrites(page);
      await page.goto(new URL('ui/', fixture.baseURL).href);
      const rootDiscovery = page.waitForResponse(response => descriptor(response) && response.status() === 200, {timeout: 5000}).catch(() => undefined);
      await signIn(page, accounts[0]);
      const rootResult = await rootDiscovery;
      const projectDescriptor = page.waitForResponse(descriptor);
      await enterWorkbench(page, project, project, entry);
      const located = await projectDescriptor;
      const locationHeaders = await located.request().allHeaders();
      assert.equal((await owner.request.get(descriptorURL)).status(), 200, 'Ordinary owner is already authorized by the Worker');

      await button(page, '展开 Inspection').click();
      await button(page, 'React / Runtime Inspection').click();
      await overlay(page, '[data-surface="runtime"] button[aria-label="选择 Runtime 组件"]').click();
      await page.locator('article[aria-label="当前反馈"] .feedback-empty-state').filter({hasText: '选择一条反馈'}).click({position: {x: 12, y: 12}});
      const reactTab = name => overlay(page, '[data-surface="runtime"] [role="tab"]').filter({hasText: name});
      await expect(reactTab(/^属性与状态$/)).toHaveAttribute('aria-selected', 'true');
      await expect(overlay(page, '[data-surface="runtime"] .dv-studio-reader h3').filter({hasText: /^Props$/})).toBeVisible();
      await reactTab(/^概览$/).click();
      await overlay(page, '[data-surface="runtime"] button[aria-label="加入当前面板上下文"]').click();
      await expect(field(page)).toBeVisible();
      await expect(overlay(page, '[aria-label="查看资源 #1"]')).toContainText('react-overview.json');
      const text = tag + ' normal account React';
      await field(page).fill(text);
      if (await button(page, '保存到本地').isVisible()) {
        await button(page, '保存到本地').click();
        await expect(field(page)).toBeHidden();
        diagnose('F1 account baseline', {descriptor: located.status(), cookie: Boolean(locationHeaders.cookie), writes: writes.length, visibleAfterClick: await field(page).isVisible()});
        assert.fail('Ordinary owner fell back to local save instead of sending through the admitted account');
      }
      assert.ok(rootResult, 'Signing in without a reload must restore the Workbench default connection');
      assert.equal(located.status(), 200);
      assert.ok(locationHeaders.cookie && !locationHeaders.authorization, 'Default discovery must use only the normal Worker session');

      const submitURL = api(project.endpoint, 'submit');
      const savedAtWorker = Promise.withResolvers(), finishResponse = Promise.withResolvers();
      await page.route(submitURL, async route => {
        try {
          const result = await route.fetch({maxRetries: 0, maxRedirects: 0, timeout: 12_000});
          savedAtWorker.resolve({status: result.status(), receipt: await result.json()});
          await finishResponse.promise;
          await route.fulfill({response: result});
        } catch {
          savedAtWorker.resolve(undefined);
          await route.abort().catch(() => {});
        }
      });
      const attempted = page.waitForRequest(request => isPost(request, submitURL), {timeout: 12_000});
      const succeeding = page.waitForResponse(response => isPost(response.request(), submitURL), {timeout: 20_000});
      void succeeding.catch(() => {});
      const newer = tag + ' newer edit while awaiting receipt';
      try {
        await Promise.all([attempted, button(page, '发送反馈').click()]);
        assert.equal((await savedAtWorker.promise)?.status, 200);
        await expect(field(page)).toBeVisible();
        await field(page).fill(newer);
      } finally {finishResponse.resolve();}
      const response = await succeeding;
      assert.equal(response.status(), 200);
      const headers = await response.request().allHeaders();
      assert.ok(headers.cookie && !headers.authorization, 'Default submission must use only the normal Worker session');
      // Read the original Worker response before releasing it to the browser; CDP does not always retain fulfilled response bodies.
      const wire = (await savedAtWorker.promise).receipt;
      const originalRequest = response.request().postDataJSON();
      const {requestId} = originalRequest;
      const [annotation] = wire.result.value.steps.filter(step => step.kind === 'annotation' && step.effect === 'saved');
      const confirmation = overlay(page, '[aria-label="提交结果"]').filter({hasText: /^已提交$/});
      const link = overlay(page, 'a.composer-saved-link').filter({hasText: /^打开已保存反馈$/});
      await Promise.all([expect(confirmation).toBeVisible({timeout: 2000}), expect(link).toBeVisible({timeout: 2000})]);
      const shownAt = performance.now();
      const expired = expect.poll(async () => Promise.all([confirmation.isVisible(), link.isVisible()]), {
        message: 'The success notice and saved feedback link should both expire', intervals: [100], timeout: 4500,
      }).toEqual([false, false]).then(() => Math.round(performance.now() - shownAt));
      void expired.catch(() => {});
      const [detail] = await Promise.all([page.waitForEvent('popup'), link.click({timeout: 2000})]);
      await expect(detail.getByRole('article', {name: '当前反馈'}).getByText(text, {exact: false}).first()).toBeVisible();
      assert.equal(new URLSearchParams(new URL(detail.url()).hash.split('?')[1]).get('feedback'), annotation.address);
      await detail.close();
      const expiryMs = await expired;
      assert.ok(expiryMs >= 2300, `The notice disappeared too early: ${expiryMs} ms`);
      await expect(field(page)).toBeEditable();
      await expect(field(page)).toHaveValue(newer);

      await button(page, '反馈记录').click();
      await overlay(page, '#feedback-sent-tab').click();
      await overlay(page, '.composer-history-row').filter({hasText: text}).click();
      const history = overlay(page, 'textarea[aria-label="已发送反馈正文"]');
      await expect(history).toHaveValue(new RegExp(text));
      const historyLink = await overlay(page, '.composer-history-actions a').getAttribute('href');
      assert.equal(new URLSearchParams(new URL(historyLink, page.url()).hash.split('?')[1]).get('feedback'), annotation.address);
      await button(page, '关闭反馈记录').click();
      await expect(field(page)).toHaveValue(newer);

      assert.equal(wire.result.value.state, 'complete');
      assert.deepEqual(wire.originalRequest, originalRequest);
      const original = await owner.request.post(api(project.endpoint, 'request'), {headers: {
        origin: fixture.origin, 'x-feedback-server-id': headers['x-feedback-server-id'], 'x-feedback-actor-id': headers['x-feedback-actor-id'],
      }, data: {requestId}});
      assert.equal(original.status(), 200);
      assert.deepEqual(await original.json(), {state: 'found', projectId: wire.projectId, serverId: wire.serverId, result: wire});
      assert.ok(originalRequest.conversations[0].comments[0].body.includes(text));
      assert.ok(!originalRequest.conversations[0].comments[0].body.includes(newer));
      assert.deepEqual(writes, [{url: submitURL, operation: 'submit', requestId}]);

      const [afterNavigation] = await Promise.all([
        page.waitForResponse(response => descriptor(response) && response.ok(), {timeout: 12_000}),
        page.getByRole('link', {name: '现场材料', exact: true}).click(),
      ]);
      assert.ok((await afterNavigation.request().allHeaders()).cookie);
      await revealFeedback(page);
      await expect(field(page)).toHaveValue(newer);
      await button(page, '反馈连接').click();
      await overlay(page, '#page-feedback-connection button').filter({hasText: '断开连接'}).click();
      await page.keyboard.press('Escape');
      await button(page, '发送反馈').click();
      await expect(overlay(page, '[aria-label="提交结果"]')).toContainText('未发送');
      await expect(field(page)).toHaveValue(newer);
      await expect(field(page)).toBeEditable();
      assert.equal(writes.length, 1, 'Disconnect must neither close nor send the new draft');

      const guest = await outsider.newPage(), guestWrites = observeWrites(guest);
      await guest.goto(new URL('ui/', fixture.baseURL).href);
      const denied = guest.waitForResponse(result => descriptor(result) && result.status() === 404);
      await signIn(guest, accounts[1]);
      const refusal = await denied;
      assert.ok((await refusal.request().allHeaders()).cookie, 'Worker must enforce the ordinary non-owner boundary');
      await addText(guest, tag + ' non-owner');
      await button(guest, '发送反馈').click();
      await expect(overlay(guest, '[aria-label="提交结果"]')).toContainText('未发送');
      await expect(field(guest)).toHaveValue(tag + ' non-owner');
      await expect(field(guest)).toBeEditable();
      assert.deepEqual(guestWrites, []);
      diagnose('F1 account', {requestId, feedbackId: annotation.address, expiryMs, writes: writes.length, owner: located.status(), nonOwner: refusal.status()});
    } finally {await Promise.all([admin.close(), owner.close(), outsider.close()]);}
  }, {seedDefault: false});
}

async function downloadBytes(page, click) {
  const [download] = await Promise.all([page.waitForEvent('download'), click()]);
  return {name: download.suggestedFilename(), bytes: await readFile(await download.path())};
}

const selectorsForCss = /\.product-presentation\s+\.queue-tabs\s*>\s*button(?:\.active)?/;
async function addCSS(page) {
  await button(page, 'CSS').click();
  await overlay(page, '[data-surface="css"] button[aria-label="选择 HTML 元素"]').click();
  const target = ready(page);
  const color = await target.evaluate(node => getComputedStyle(node).color);
  await target.click();
  await overlay(page, '[data-surface="css"] input[aria-label="搜索 CSS"]').fill('color');
  await overlay(page, '[data-surface="css"] button[aria-label^="声明详情 color ·"]').click();
  const declaration = overlay(page, '[data-surface="css"] [aria-label="color 声明详情"] pre');
  await expect(declaration).toContainText(color);
  await expect(declaration).toHaveText(selectorsForCss);
  await page.keyboard.press('Escape');
  await overlay(page, '[data-surface="css"] button[aria-label="将当前 CSS 加入上下文"]').click();
  await expect(overlay(page, '[data-surface="css"] .css-status')).toHaveText('已加入上下文');
  return color;
}

async function addStructureAndPNG(page, target) {
  await selectHTML(page, target);
  await overlay(page, '[data-surface="html"] [role="tab"]').filter({hasText: /^结构$/}).click();
  await overlay(page, '[data-surface="html"] button[aria-label="聚焦所选组件"]').click();
  await addHTML(page);
  await overlay(page, '[data-surface="html"] button[aria-label="截图并预览"]').click();
  const image = overlay(page, 'img[alt="当前对象截图"]');
  await expect(image).toBeVisible();
  const {src, width, height} = await image.evaluate(async node => {
    await node.decode();
    return {src: node.src, width: node.naturalWidth, height: node.naturalHeight};
  });
  assert.match(src, /^data:image\/png;base64,/);
  const bytes = Buffer.from(src.split(',')[1], 'base64');
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.ok(width > 0 && height > 0);
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [width, height]);
  await button(page, '加入反馈').click();
  await expect(image).toBeHidden();
  return {bytes, width, height};
}

async function readSavedMaterial(page, project, receipt, name) {
  // Workbench restores tool layout across tabs; clear it through the normal toolbar.
  const collapse = button(page, '收起 Inspection');
  const expand = button(page, '展开 Inspection');
  await expect(collapse.or(expand).first()).toBeVisible();
  if (await collapse.isVisible()) {
    await collapse.click();
    await expect(expand).toBeVisible();
  }
  const feedback = await project.reader.readFeedback({spaceId: project.id, feedbackId: receipt.feedbackId});
  const items = feedback.attachments.items;
  const matches = items.filter(item => item.name === name);
  assert.equal(matches.length, 1, 'One retained attachment named ' + name);
  const {resourceId} = matches[0];
  assert.ok(resourceId, 'Attachment must have a persistent resource ID');
  const attachments = page.getByRole('button', {name: '附件 · ' + items.length, exact: true});
  if (!await attachments.isVisible()) await page.getByRole('button', {name: '现场与关联', exact: true}).click();
  await expect(attachments).toBeVisible();
  if (await attachments.getAttribute('aria-pressed') !== 'true') await attachments.click();
  const select = page.getByLabel('选择附件');
  if (items.length > 1) await select.selectOption({label: name});
  const section = page.locator('.evidence-section').filter({has: page.getByRole('heading', {name, exact: true})});
  const download = section.getByRole('link', {name: '下载原材料', exact: true});
  await expect(download).toBeVisible();
  const input = {spaceId: project.id, feedbackId: receipt.feedbackId, resourceId};
  const read = await project.reader.readAttachment(input);
  assert.equal(read.feedbackId, receipt.feedbackId);
  assert.equal(read.resourceId, resourceId);
  assert.equal(read.spaceId, project.id);
  const file = await downloadBytes(page, () => download.click());
  assert.equal(file.name, name);
  assert.deepEqual(file.bytes, Buffer.from(read.bytesBase64, 'base64'));
  return {bytes: file.bytes, input, section, mediaType: read.mediaType};
}

async function checkRecovery(context, fixture, project, entry, tag, diagnose) {
  const page = await login(context, fixture);
  await enterWorkbench(page, project, project, entry);
  await connect(page, project, true);
  const originalText = tag + ' lost reply', writes = observeWrites(page);
  const readLists = () => Promise.all([
    project.reader.listFeedback({spaceId: project.id}),
    project.reader.listConversations({spaceId: project.id}),
  ]);
  const before = await readLists();
  const submitURL = api(project.endpoint, 'submit');
  const lost = Promise.withResolvers();
  let upstream = 0;
  await page.route(submitURL, async route => {
    if (!isPost(route.request(), submitURL)) return route.continue();
    try {
      ++upstream;
      const request = projectRequest(project, route.request().postDataJSON());
      const response = await route.fetch({maxRetries: 0, maxRedirects: 0});
      assert.equal(response.status(), 200);
      const receipt = await response.json();
      assert.equal(receipt.result.value.state, 'complete', 'Commit in the Worker before dropping the browser response');
      assert.equal(receipt.projectId, project.id);
      assert.deepEqual(projectRequest(project, receipt.originalRequest), request);
      await route.abort('failed');
      lost.resolve({request, receipt});
    } catch (error) {
      lost.reject(error);
      await route.abort('failed').catch(() => {});
    }
  });
  await addText(page, originalText);
  const [ , {request, receipt}] = await Promise.all([
    page.waitForEvent('requestfailed', failed => isPost(failed, submitURL)),
    lost.promise,
    button(page, '发送反馈').click(),
  ]);
  const feedbackId = receipt.result.value.steps.find(step => step.kind === 'annotation')?.address;
  const conversationId = receipt.result.value.steps.find(step => step.kind === 'conversation')?.address;
  assert.ok(feedbackId && conversationId, 'Lost reply must contain actual saved identities');
  await expect(overlay(page, '[aria-label="提交结果"]')).toContainText('提交结果未确认');
  await expect(field(page)).toBeVisible();
  await expect(field(page)).toHaveValue(originalText);
  await expect(button(page, '发送反馈')).toBeDisabled();

  await page.reload();
  await connect(page, project, true);
  await expect(field(page)).toHaveValue(originalText);
  await expect(button(page, '发送反馈')).toBeDisabled();
  // After remount the retained request is shown in Feedback records, not the editor.
  await button(page, '反馈记录').click();
  const original = overlay(page, '.ideas-batch-feedback');
  const checkOriginal = overlay(page, '.ideas-batch-feedback button').filter({hasText: /^核对提交$/});
  await expect(checkOriginal).toBeEnabled();
  const [recovered] = await Promise.all([
    page.waitForResponse(res => isPost(res.request(), api(project.endpoint, 'request'))),
    checkOriginal.click(),
  ]);
  assert.deepEqual(projectRequest(project, recovered.request().postDataJSON()), {spaceId: project.id, requestId: request.requestId});
  const result = await recovered.json();
  assert.equal(result.state, 'found');
  assert.deepEqual(result.result, receipt);
  await expect(original).toContainText('原会话已保存。');
  await expect(checkOriginal).toBeHidden();
  await expect(button(page, '反馈记录')).toBeVisible();
  const persisted = await project.sender.lookupRequest({spaceId: project.id, requestId: request.requestId});
  assert.equal(persisted.state, 'found');
  assert.equal(persisted.result.spaceId, project.id);
  assert.deepEqual(persisted.result.originalRequest, request);
  assert.deepEqual(persisted.result.result, receipt.result);
  await openDetail(page, project, {feedbackId}, originalText);
  const after = await readLists();
  for (const [index, id] of [feedbackId, conversationId].entries()) {
    assert.equal(before[index].complete ?? before[index].coverage?.complete, true);
    assert.equal(after[index].complete ?? after[index].coverage?.complete, true);
    const old = new Set(before[index].items.map(item => item.address));
    assert.deepEqual(after[index].items.filter(item => !old.has(item.address)).map(item => item.address), [id]);
  }
  const conversation = await project.reader.readConversation({spaceId: project.id, conversationId});
  assert.ok(conversation.ok, 'Original conversation still resolves');
  assert.ok(conversation.value.members.items.some(item => item.read.state === 'valid' && item.read.record.address === feedbackId),
    'The original conversation must contain the same feedback');
  assert.equal(upstream, 1, 'The original submit must be forwarded exactly once even if the server deduplicates');
  assert.deepEqual(writes, [{url: submitURL, operation: 'submit', requestId: request.requestId}],
    'The browser must only dispatch the original submit');
  diagnose('F6', {requestId: request.requestId, feedbackId, conversationId, upstream, writes: writes.length});
}

export default async function run({t, check, fixture, candidate}) {
  assert.ok(['127.0.0.1', '[::1]'].includes(new URL(fixture.origin).hostname), 'This journey can only write to a loopback fixture');
  assert.equal(new URL(fixture.baseURL).origin, fixture.origin);
  assert.equal(new URL(fixture.defaultEndpoint).origin, fixture.origin);
  assert.ok(process.env.CHROME_EXECUTABLE);
  const entry = await stagedEntry(candidate);
  const tag = 'Built-in feedback ' + randomUUID().slice(0, 8);
  const diagnose = (id, details) => t.diagnostic(id + ' ' + JSON.stringify(details));
  await selectors.register('built-in-feedback-ui', () => ({
    query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
    queryAll(_, selector) {
      return (window.__feedbackJourneyShadowRoots ?? []).filter(root => root.host.isConnected)
        .flatMap(root => Array.from(root.querySelectorAll(selector)));
    },
  }));
  const browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE, args: ['--no-sandbox']});
  try {
    const context = await browser.newContext({viewport: {width: 1440, height: 1000}, acceptDownloads: true});
    const page = await login(context, fixture);
    const [fallback, alternate] = await Promise.all([
      prepareProject(context, fixture, fixture.defaultProjectId),
      prepareProject(context, fixture, 'built-in-' + tag.split(' ').at(-1)),
    ]);
    const detail = await context.newPage();
    detail.setDefaultTimeout(12_000);
    const defaultText = tag + ' default HTML', explicitText = tag + ' explicit HTML', compositeText = tag + ' composite';
    let initial, compound, draft, png, cssColor, detailHeading;

    await check('F1', async () => {
      await checkAccountFeedback(browser, candidate, entry, tag, diagnose);
      await page.reload(); // The comparison project was created through the account API.
      await enterWorkbench(page, alternate, fallback, entry);
      await connect(page, fallback, true);
      await selectHTML(page, ready(page));
      await addHTML(page);
      initial = await send(page, fallback, defaultText);
      assert.deepEqual(initial.comment.sourceBuild, {projectId: fallback.id, buildId: candidate.buildId});
      await openDetail(detail, fallback, initial, defaultText);
      await connect(page, alternate);
      await selectHTML(page, ready(page));
      await addHTML(page);
      const explicit = await send(page, alternate, explicitText);
      assert.equal(explicit.comment.sourceBuild, undefined, 'The explicit destination must not inherit the default build');
      await openDetail(detail, alternate, explicit, explicitText);
      for (const [reader, foreign] of [[alternate, initial], [fallback, explicit]]) {
        await assert.rejects(() => reader.reader.readFeedback({spaceId: reader.id, feedbackId: foreign.feedbackId}), {status: 404});
        assert.deepEqual(await reader.sender.lookupRequest({spaceId: reader.id, requestId: foreign.requestId}), {state: 'not-found'});
      }
      diagnose('F1', {default: [fallback.id, initial.requestId, initial.feedbackId],
        explicit: [alternate.id, explicit.requestId, explicit.feedbackId], entry: entry.digest});
    });

    await check('F2', async () => {
      const location = await originalWorkbenchLocation();
      const [{markerId, evidence}] = initial.comment.sourceCapture.positions;
      assert.deepEqual(evidence, {kind: 'original', basis: 'application', location});
      assert.ok(initial.comment.body.includes('[#' + markerId + ']'));
      const read = await fallback.reader.readFeedbackSourcePositions({feedbackId: initial.feedbackId});
      assert.equal(read.feedbackId, initial.feedbackId);
      assert.deepEqual(read.positions, [{markerId, outcome: {state: 'located', basis: 'application', location}}]);
      const article = await openDetail(detail, fallback, initial, defaultText);
      const display = '[#' + markerId + '] ' + location.file + ':' + location.line + ':' + (location.column + 1);
      await expect(article.getByLabel('源码定位').getByText(display, {exact: true})).toBeVisible();
      diagnose('F2', {feedbackId: initial.feedbackId, markerId, location});
    });

    await check('F4', async () => {
      await openDetail(page, fallback, initial, defaultText);
      await connect(page, fallback, true);
      cssColor = await addCSS(page);
      const heading = page.getByRole('article', {name: '当前反馈'}).getByRole('heading').first();
      detailHeading = await heading.innerText();
      assert.ok(detailHeading, 'Use a visible heading in the original feedback detail');
      png = await addStructureAndPNG(page, heading);
      await revealFeedback(page);
      const bundle = await downloadBytes(page, () => button(page, '下载上下文 JSON').click());
      draft = JSON.parse(bundle.bytes.toString('utf8'));
      const writes = observeWrites(page);
      compound = await send(page, fallback, compositeText);
      assert.deepEqual(writes, [{url: api(fallback.endpoint, 'submit'), operation: 'submit', requestId: compound.requestId}]);
      await openDetail(detail, fallback, compound, compositeText);
      assert.match(compound.comment.body, /CSS styles/);
      assert.doesNotMatch(compound.comment.body, /CSS 样式|读取限制：/);
      const original = draft.resources.find(resource => resource.name === 'inspection-css.txt');
      assert.ok(original);
      const css = await readSavedMaterial(detail, fallback, compound, materialName(original));
      assert.equal(css.mediaType, 'text/plain');
      assert.deepEqual(css.bytes, Buffer.from(original.base64, 'base64'));
      const text = css.bytes.toString('utf8');
      assert.match(text, selectorsForCss);
      assert.ok(text.includes('color: ' + cssColor + ';'), 'Persist the computed color of the selected Workbench button');
      diagnose('F4', {requestId: compound.requestId, feedbackId: compound.feedbackId, color: cssColor, css: sha256(css.bytes)});
    });

    await check('F5', async () => {
      assert.equal(draft.resources.length, 3);
      assert.match(compound.comment.body, /Element structure:/);
      assert.match(compound.comment.body, /Image file: inspection-selected\.png/);
      const markers = draft.resources.map(resource => resource.id);
      assert.equal(new Set(markers).size, 3);
      for (const id of markers) assert.ok(compound.comment.body.includes('[#' + id + ']'));
      const links = compound.comment.attachmentRefs;
      assert.equal(links.length, 3);
      assert.equal(new Set(links.map(link => link.resourceId)).size, 3);
      const original = draft.resources.find(resource => resource.name === 'inspection-html-structure.json');
      assert.ok(original);
      const structure = await readSavedMaterial(detail, fallback, compound, materialName(original));
      assert.deepEqual(structure.bytes, Buffer.from(original.base64, 'base64'));
      const saved = JSON.parse(structure.bytes.toString('utf8'));
      assert.equal(saved.origin.kind, 'html');
      assert.equal(saved.origin.view, 'structure');
      assert.equal(saved.origin.nodeId, saved.origin.rootId);
      assert.ok(saved.capture.structure.nodes.some(node => node.id === saved.origin.nodeId && node.label.includes(detailHeading)),
        'The retained structure must contain the selected feedback heading');
      const originalPicture = draft.resources.find(resource => resource.name === 'inspection-selected.png');
      assert.ok(originalPicture);
      assert.deepEqual(Buffer.from(originalPicture.base64, 'base64'), png.bytes);
      const pictureName = materialName(originalPicture);
      const picture = await readSavedMaterial(detail, fallback, compound, pictureName);
      assert.equal(picture.mediaType, 'image/png');
      assert.deepEqual(picture.bytes, png.bytes);
      const image = picture.section.getByRole('img', {name: pictureName, exact: true});
      await expect(image).toBeVisible();
      const rendered = await image.evaluate(async node => {
        await node.decode();
        return {src: node.src, width: node.naturalWidth, height: node.naturalHeight};
      });
      assert.deepEqual([rendered.width, rendered.height], [png.width, png.height]);
      assert.equal(sha256(Buffer.from(rendered.src.split(',')[1], 'base64')), sha256(png.bytes));
      await assert.rejects(() => fallback.sender.readAttachment(picture.input), {status: 403});
      await assert.rejects(() => alternate.reader.readAttachment({...picture.input, spaceId: alternate.id}), {status: 404});
      diagnose('F5', {feedbackId: compound.feedbackId, resourceId: picture.input.resourceId,
        png: sha256(picture.bytes), size: [png.width, png.height], bytes: picture.bytes.length});
    });

    await check('F6', async () => {
      const recovery = await browser.newContext({viewport: {width: 1440, height: 1000}});
      await checkRecovery(recovery, fixture, fallback, entry, tag, diagnose);
    });
    await check('F7', async () => {
      diagnose('F7', await verifyWorkbenchModalSelection(browser, fixture.baseURL));
    });
  } finally {
    await browser.close();
  }
}

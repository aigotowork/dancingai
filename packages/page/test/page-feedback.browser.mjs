/** Real Page mount + DOM picking + native submit + exact page markers. Use an isolated Playground service. */
import assert from 'node:assert/strict';
import {mkdir, mkdtemp, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium, expect, selectors} from '@playwright/test';
import {openFeedbackClient} from '@dancingai/api/feedback';
const origin = process.env.PAGE_FEEDBACK_ORIGIN;
if (!origin) throw Error('Set PAGE_FEEDBACK_ORIGIN to an isolated Playground with temporary data.');
const evidence = process.env.PAGE_FEEDBACK_EVIDENCE ?? await mkdtemp(join(tmpdir(), 'dancingai-page-feedback-evidence-'));
await mkdir(evidence, {recursive: true});
const endpoint = new URL('/dancingai/', origin).href;
const client = await openFeedbackClient({endpoint});
assert.equal(client.discovery.spaces.length, 1, 'Fixture uses one space');
const spaceId = client.discovery.spaces[0].id;
const run = Date.now();
const route = (order = 42, hash = 'details') => `?order=${order}&run=${run}#${hash}`;
const url = new URL('/feedback-anchors.html' + route(), origin).href;
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome'});
const checks = [], errors = [];
function check(message) {checks.push(message); console.log(message);}
await selectors.register('page-feedback', () => ({
  query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
  queryAll(root, selector) {
    return window.testRoots.filter(root => {
      let host = root.host;
      while (host) {if (host.matches('[data-dancingai-page-tools]')) return host.isConnected; host = host.getRootNode().host;}
      return false;
    }).flatMap(root => [...root.querySelectorAll(selector)]);
  },
}));
try {
  const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.testRoots = [];
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function(options) {const root = attach.call(this, options); window.testRoots.push(root); return root;};
    document.addEventListener('dancingai:pick-state', event => {window.picking = event.detail.active;});
  });
  const ui = selector => page.locator('page-feedback=' + selector);
  const dots = ui('.dv-page-feedback-dot');
  const launcher = ui('.dv-tool-launcher');
  const locate = ui('.composer-actions [aria-label="定位本页反馈"]');
  const closeFeedback = ui('[data-surface="feedback"] .dv-tool-heading button[aria-label="关闭反馈"]');
  async function reveal() {
    const ring = ui('[aria-label="展开 Inspection"]');
    if (await ring.isVisible()) await ring.click();
    await expect(ui('.dv-tool-launcher [aria-label="反馈"]')).toBeVisible();
  }
  function pageFeedbackResponse(pageUrl = page.url()) {
    return page.waitForResponse(response => response.url().endsWith('/page-feedback') &&
      response.request().postDataJSON()?.pageUrl === pageUrl, {timeout: 25000});
  }
  async function refreshMarkers() {
    const response = pageFeedbackResponse();
    await page.evaluate(() => dispatchEvent(new Event('dancingai:page-feedback-changed')));
    assert.ok((await response).ok());
  }
  await page.goto(url, {waitUntil: 'domcontentloaded', timeout: 45000});
  await page.waitForFunction(() => !!window.dancingai?.notes, undefined, {timeout: 45000});
  await reveal();
  await page.evaluate(() => window.feedbackDemo.open());
  await expect(locate).toBeVisible();
  await expect(ui('.dv-tool-launcher [aria-label*="本页反馈"]')).toHaveCount(0);
  await expect(ui('button[aria-label="反馈记录"]')).toBeVisible();
  await expect(ui('.dv-tool-heading [aria-label="新建草稿"]')).toBeVisible();
  const editor = ui('textarea.feedback-body');
  await editor.fill('连接和历史切换后保留的草稿');
  const originalEditor = await editor.elementHandle();
  await ui('[aria-label="反馈连接"]').click();
  await expect(ui('dialog .dv-feedback-connection')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ui('dialog .dv-feedback-connection')).toHaveCount(0);
  await expect(ui('[aria-label="反馈连接"]')).toBeFocused();
  await ui('button[aria-label="反馈记录"]').click();
  await expect(ui('[role="tab"][id="feedback-drafts-tab"]')).toBeVisible();
  await ui('[role="tab"][id="feedback-sent-tab"]').click();
  await expect(ui('[role="tab"][id="feedback-sent-tab"]')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await expect(editor).toHaveValue('连接和历史切换后保留的草稿');
  assert.ok(await originalEditor.evaluate(element => element.isConnected));
  assert.equal(await ui('.dv-feedback-connection-disclosure,.dv-feedback-connection-status').count(), 0);
  await page.screenshot({path: join(evidence, 'feedback-editor.png')});
  await page.setViewportSize({width: 390, height: 844});
  await expect(editor).toBeVisible();
  await ui('button[aria-label="反馈记录"]').click();
  await expect(ui('#feedback-drafts-tab')).toBeVisible();
  await page.screenshot({path: join(evidence, 'feedback-history-390.png')});
  await page.keyboard.press('Escape');
  await expect(editor).toHaveValue('连接和历史切换后保留的草稿');
  await page.screenshot({path: join(evidence, 'feedback-editor-390.png')});
  await page.setViewportSize({width: 1440, height: 1000});
  check('PF-UI: one native header retains new/history; connection opens from an icon; history tabs and draft survive disclosure');
  await page.evaluate(() => window.feedbackDemo.pick());
  await page.waitForFunction(() => window.picking === true);
  await page.locator('[id="refund:42"]').click();
  await page.waitForFunction(async () => !!(await window.dancingai.notes.read({})).content.references.length);
  const anchor = await page.evaluate(async () => (await window.dancingai.notes.read({})).content.references.at(-1).context.feedbackAnchor);
  assert.deepEqual(anchor, {pageUrl: url, domId: 'refund:42'});
  await ui('textarea.feedback-body').fill('接入验证：退款按钮需要展示处理进度。');
  const send = ui('button[aria-label="发送反馈"]');
  await expect(send).toBeEnabled();
  const [receipt] = await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/feedback-service/submit')).then(response => response.json()),
    send.click(),
  ]);
  assert.equal(receipt.state, 'returned', JSON.stringify(receipt));
  assert.equal(receipt.result.value.state, 'complete', JSON.stringify(receipt));
  const feedbackId = receipt.result.value.steps.find(step => step.kind === 'annotation').address;
  let stored = await client.readFeedback({spaceId, feedbackId});
  assert.deepEqual(stored.record.record.metadata.feedbackService.pageAnchors, [anchor]);
  check('PF1: real DOM pick → editor → explicit submit → canonical persisted anchor');

  await page.reload({waitUntil: 'domcontentloaded', timeout: 45000});
  await page.waitForFunction(() => !!window.dancingai?.notes, undefined, {timeout: 45000});
  await reveal();
  await page.evaluate(() => window.feedbackDemo.open());
  await expect(ui('[aria-label="反馈连接"]')).toHaveAttribute('data-attention', 'false');
  await ui('[aria-label="反馈连接"]').click();
  await expect(ui('dialog .dv-feedback-connection')).not.toContainText('核对');
  await page.keyboard.press('Escape');
  check('PF-UI: reloading a successful saved journal does not report an unknown result');
  const toolbarWidth = (await launcher.boundingBox()).width;
  await locate.click();
  await expect(locate).toHaveAttribute('aria-pressed', 'true');
  await expect(ui('.dv-page-feedback-tools')).toHaveCount(0);
  await closeFeedback.click();
  await expect(dots).toHaveCount(1);
  assert.equal((await launcher.boundingBox()).width, toolbarWidth);
  await expect(dots).toHaveAttribute('aria-label', /1 条待处理/);
  await dots.click();
  await expect(ui('.dv-page-feedback-detail')).toContainText('退款按钮需要展示处理进度');
  const management = ui('.dv-page-feedback-dialog footer a');
  await expect(management).toHaveAttribute('href', new RegExp('feedback='));
  await page.keyboard.press('Escape');
  await expect(ui('.dv-page-feedback-detail')).toHaveCount(0);
  await expect(dots).toBeFocused();
  check('PF1: reload → marker → original body/deep link → Escape returns focus');

  // Moving the toolbar must not translate page-anchored fixed markers.
  const before = await dots.boundingBox();
  await ui('.dv-launcher-drag').evaluate(element => {element.closest('nav').style.translate = '-80px 70px';});
  const after = await dots.boundingBox();
  assert.ok(Math.abs(before.x - after.x) < 1 && Math.abs(before.y - after.y) < 1);
  await page.screenshot({path: join(evidence, 'desktop.png')});
  check('PF4: marker stays with the page when toolbar is moved');

  await page.evaluate(() => {const copy = document.getElementById('refund:42').cloneNode(true); copy.dataset.duplicate = 'true'; document.querySelector('article').append(copy);});
  await expect(dots).toHaveCount(0);
  await page.evaluate(() => document.querySelector('[data-duplicate]').remove());
  await expect(dots).toHaveCount(1);
  await page.evaluate(() => {document.getElementById('refund:42').id = 'changed';});
  await expect(dots).toHaveCount(0);
  await page.evaluate(() => {document.getElementById('changed').id = 'refund:42';});
  await expect(dots).toHaveCount(1);
  await page.evaluate(() => {document.getElementById('refund:42').style.display = 'none';});
  await expect(dots).toHaveCount(0);
  await page.evaluate(() => {document.getElementById('refund:42').style.display = '';});
  await expect(dots).toHaveCount(1);
  await page.evaluate(() => {window.removedFeedbackTarget = document.getElementById('refund:42'); window.removedFeedbackTarget.remove();});
  await expect(dots).toHaveCount(0);
  await page.evaluate(() => document.querySelector('article').append(window.removedFeedbackTarget));
  await expect(dots).toHaveCount(1);
  check('PF2: duplicate/missing IDs, hidden and removed elements lose markers; restoring the target restores its marker');

  for (const next of [route(43), route(42, 'different'), route()]) {
    await page.evaluate(next => history.pushState({}, '', next), next);
    // The local shell revokes admission and suspends on an exact-URL change.
    await expect(dots).toHaveCount(0);
    const [response] = await Promise.all([
      pageFeedbackResponse(new URL(next, url).href),
      (async () => {
        await page.evaluate(() => window.feedbackDemoConnect());
        await reveal();
        await page.evaluate(() => window.feedbackDemo.open());
        await expect(locate).toBeVisible();
        await locate.click();
        await closeFeedback.click();
      })(),
    ]);
    assert.ok(response.ok(), `Feedback lookup returned ${response.status()} for ${next}`);
    const result = await client.listPageFeedback({spaceId, pageUrl: new URL(next, url).href});
    assert.equal(result.pageUrl, new URL(next, url).href);
    assert.equal(result.items.length, next === route() ? 1 : 0);
    await expect(dots).toHaveCount(next === route() ? 1 : 0);
  }
  check('PF2/PF4: query/hash changes revoke old markers; explicit reconnection queries only the new exact URL');

  assert.equal((await client.setStatus({spaceId, feedbackId, requestId: 'marker-addressed-' + Date.now(), status: 'addressed'})).state, 'saved');
  await refreshMarkers();
  await expect(dots).toHaveCount(0);
  assert.equal((await client.setStatus({spaceId, feedbackId, requestId: 'marker-resolved-' + Date.now(), status: 'resolved'})).state, 'saved');
  await refreshMarkers();
  await expect(dots).toHaveCount(0);
  assert.equal((await client.setStatus({spaceId, feedbackId, requestId: 'marker-reopened-' + Date.now(), status: 'open'})).state, 'saved');
  await refreshMarkers();
  await expect(dots).toHaveCount(1);
  check('PF3: only pending feedback appears; addressed and resolved disappear and reopen restores the dot');

  await page.setViewportSize({width: 390, height: 844});
  await expect(dots).toBeVisible();
  const small = await dots.boundingBox();
  assert.ok(small.x >= 0 && small.x + small.width <= 390);
  await dots.click();
  await expect(ui('.dv-page-feedback-detail')).toContainText('退款按钮需要展示处理进度');
  await page.screenshot({path: join(evidence, 'mobile.png')});
  await page.keyboard.press('Escape');
  const additional = await client.submitFeedback({spaceId, requestId: 'marker-multiple-' + run, conversations: [{comments: [{
    title: '关联两处元素', body: '第二条独立意见', contextRefs: [], attachments: [],
    pageAnchors: [anchor, {...anchor, domId: 'refund-help'}],
  }]}]});
  assert.equal(additional.state, 'returned', JSON.stringify(additional));
  assert.equal(additional.result.value.state, 'complete', JSON.stringify(additional));
  await refreshMarkers();
  await expect(dots).toHaveCount(2);
  const refundDot = ui('.dv-page-feedback-dot[aria-label^="本页反馈：refund:42，"]');
  await expect(refundDot).toContainText('2');
  await refundDot.click();
  await expect(ui('.dv-page-feedback-items li')).toHaveCount(2);
  const row = ui('.dv-page-feedback-items button').filter({hasText: '关联两处元素'});
  await row.click();
  await expect(ui('.dv-page-feedback-dialog h2')).toContainText('关联两处元素');
  await expect(ui('.dv-page-feedback-detail')).toContainText('第二条独立意见');
  await ui('[aria-label="返回本元素的反馈"]').click();
  await expect(row).toBeFocused();
  await page.keyboard.press('Escape');
  assert.equal((await client.setStatus({spaceId, feedbackId, requestId: 'marker-addressed-after-grouping-' + Date.now(), status: 'addressed'})).state, 'saved');
  await refreshMarkers();
  await expect(refundDot).toHaveAttribute('aria-label', /1 条/);
  check('PF3: aggregate only pending comments, including a single comment linked to two explicit IDs');
  await page.evaluate(() => window.feedbackDemo.open());
  await expect(locate).toHaveAttribute('aria-pressed', 'true');
  await locate.click();
  await expect(dots).toHaveCount(0);
  await expect(locate).toHaveAttribute('aria-pressed', 'false');
  assert.deepEqual(errors, []);
  check('PF4: narrow viewport detail and disabling marker cleanup');
  console.log(JSON.stringify({checks, feedbackId, evidence}, null, 2));
  await writeFile(join(evidence, 'result.json'), JSON.stringify({checks, feedbackId, errors}, null, 2));
} catch (error) {
  const page = browser.contexts()[0]?.pages()[0];
  if (page) await page.screenshot({path: join(evidence, 'failure.png')}).catch(() => {});
  throw error;
} finally {await browser.close();}

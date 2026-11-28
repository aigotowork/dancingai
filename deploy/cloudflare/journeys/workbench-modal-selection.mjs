import assert from 'node:assert/strict';
import {expect as baseExpect} from '@playwright/test';

const expect = baseExpect.configure({timeout: 15_000});
const fixtureProject = {
  id: 'overlay-probe',
  name: 'Overlay selection fixture',
  status: 'active',
  allowedOrigins: ['*'],
  ownerUserId: 'synthetic-owner',
  inspection: true,
  publish: false,
};

export async function verifyWorkbenchModalSelection(browser, baseURL) {
  const origin = new URL(baseURL).origin;
  const context = await browser.newContext({viewport: {width: 1280, height: 900}, hasTouch: true, serviceWorkers: 'block'});
  const blockedWrites = [];
  try {
    await context.addInitScript(() => {
      window.__dancingAiShadowRoots = new WeakMap();
      window.__dancingAiPickStates = [];
      const attachShadow = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function (options) {
        const root = attachShadow.call(this, options);
        window.__dancingAiShadowRoots.set(this, root);
        return root;
      };
      document.addEventListener('dancingai:pick-state', event => {
        window.__dancingAiPickStates.push(event.detail.active);
      });
    });
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (request.method() === 'GET' && (url.pathname === '/ui/' || url.pathname.startsWith('/ui/assets/')))
        return route.continue();
      if (request.method() === 'GET' && url.pathname === '/account/me')
        return route.fulfill({json: {user: {username: 'synthetic-workbench', role: 'admin'}}});
      if (request.method() === 'GET' && url.pathname === '/account/projects')
        return route.fulfill({json: {projects: [fixtureProject]}});
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) blockedWrites.push({method: request.method(), path: url.pathname});
      return route.fulfill({status: 404, json: {code: 'isolated-modal-selection-fixture'}});
    });

    const page = await context.newPage();
    assert.equal((await page.goto(new URL('ui/', baseURL).href, {waitUntil: 'domcontentloaded'})).status(), 200);
    const opener = page.getByRole('button', {name: fixtureProject.name + ' 设置', exact: true});
    await opener.waitFor();
    const toolHost = '[data-dancingai-page-tools="local"]';
    await page.waitForSelector(toolHost, {state: 'attached'});
    await opener.click();
    const dialog = page.getByRole('dialog', {name: '项目设置 · ' + fixtureProject.name});
    await dialog.waitFor();
    await page.waitForFunction(() => {
      const modal = document.querySelector('dialog.account-dialog');
      const host = document.querySelector('[data-dancingai-page-tools="local"]');
      const layer = document.querySelector('[data-hui-modal-tools]');
      const nested = [...document.querySelectorAll('dialog:modal')].find(item => item !== modal);
      return modal?.matches(':modal') && modal.contains(layer) && layer?.matches(':popover-open') && layer.contains(host) &&
        (!nested || modal.contains(nested) && nested.contains(layer));
    });

    const toolButton = async label => {
      const point = await page.evaluate(label => {
        const host = document.querySelector('[data-dancingai-page-tools="local"]');
        const root = window.__dancingAiShadowRoots.get(host);
        const button = [...root.querySelectorAll('button')].find(candidate =>
          candidate.getAttribute('aria-label') === label || candidate.title === label);
        if (!button) return undefined;
        const rect = button.getBoundingClientRect();
        const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return {x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, hit: target?.tagName};
      }, label);
      assert.ok(point, 'Missing DancingAI tool control ' + label);
      assert.equal(point.hit, 'DIV', 'The tool button must hit its modal-hosted surface');
      await page.mouse.click(point.x, point.y);
    };

    await toolButton('展开 Inspection');
    await page.waitForFunction(() => {
      const host = document.querySelector('[data-dancingai-page-tools="local"]');
      const root = window.__dancingAiShadowRoots.get(host);
      return [...root.querySelectorAll('button')].some(button => button.getAttribute('aria-label') === '选择 HTML 元素');
    });
    await toolButton('选择 HTML 元素');
    await page.waitForFunction(() => window.__dancingAiPickStates.at(-1) === true);
    await page.evaluate(() => {
      const dialog = document.createElement('dialog');
      dialog.id = 'nested-modal-fixture';
      dialog.innerHTML = '<button type="button">Close nested fixture</button>';
      document.querySelector('dialog.account-dialog').append(dialog);
      dialog.showModal();
    });
    await page.waitForFunction(() => {
      const dialog = document.querySelector('#nested-modal-fixture');
      const layer = document.querySelector('[data-hui-modal-tools]');
      return dialog?.matches(':modal') && layer?.parentElement === dialog && layer.matches(':popover-open');
    });
    await page.keyboard.press('Escape');
    await expect(page.locator('#nested-modal-fixture')).toBeVisible();
    await page.waitForFunction(() => window.__dancingAiPickStates.at(-1) === false);
    await page.evaluate(() => document.querySelector('#nested-modal-fixture').close());
    await page.waitForFunction(() => {
      const dialog = document.querySelector('dialog.account-dialog');
      const layer = document.querySelector('[data-hui-modal-tools]');
      return dialog?.matches(':modal') && layer?.parentElement === dialog && layer.matches(':popover-open');
    });
    await toolButton('选择 HTML 元素');
    await page.waitForFunction(() => window.__dancingAiPickStates.at(-1) === true);

    await page.evaluate(() => {
      const modal = document.querySelector('dialog.account-dialog');
      const host = document.createElement('div');
      host.id = 'unpickable-shadow-fixture';
      const shadow = host.attachShadow({mode: 'open'});
      const button = document.createElement('button');
      button.textContent = 'Synthetic shadow target';
      button.style.cssText = 'width:220px;height:56px';
      button.addEventListener('click', () => {window.__dancingAiShadowActivation = (window.__dancingAiShadowActivation ?? 0) + 1;});
      shadow.append(button);
      host.style.cssText = 'position:fixed;left:24px;top:24px;z-index:10';
      modal.append(host);
    });
    const shadowTarget = page.locator('#unpickable-shadow-fixture').getByRole('button', {name: 'Synthetic shadow target'});
    await shadowTarget.tap();
    expect(await page.evaluate(() => window.__dancingAiShadowActivation ?? 0)).toBe(0);
    await expect(dialog).toBeVisible();
    await page.waitForFunction(() => window.__dancingAiPickStates.at(-1) === true);

    const businessAction = dialog.getByRole('button', {name: '停用项目', exact: true});
    await businessAction.evaluate(button => {
      window.__dancingAiProjectActionClicks = 0;
      button.addEventListener('click', () => {window.__dancingAiProjectActionClicks++;});
    });
    await businessAction.dblclick();
    await expect(dialog).toBeVisible();
    expect(await page.evaluate(() => window.__dancingAiProjectActionClicks)).toBe(0);
    await expect(dialog.getByRole('button', {name: '确认停用项目', exact: true})).toHaveCount(0);
    await page.waitForFunction(() => window.__dancingAiPickStates.at(-1) === false);
    await page.waitForFunction(() => {
      const button = [...document.querySelector('dialog.account-dialog').querySelectorAll('button')]
        .find(candidate => candidate.textContent?.trim() === '停用项目');
      const overlay = document.querySelector('[data-dancingai-overlay-root="html-selection"]');
      if (!button || !overlay || overlay.style.display !== 'block') return false;
      const target = button.getBoundingClientRect(), highlight = overlay.getBoundingClientRect();
      return Math.abs(target.x - highlight.x) < 2 && Math.abs(target.y - highlight.y) < 2 &&
        Math.abs(target.width - highlight.width) < 2 && Math.abs(target.height - highlight.height) < 2;
    });
    await businessAction.click();
    await expect(dialog.getByRole('button', {name: '确认停用项目', exact: true})).toBeVisible();
    expect(await page.evaluate(() => window.__dancingAiProjectActionClicks)).toBe(1);
    await dialog.getByRole('button', {name: '取消', exact: true}).click();
    await expect(dialog.getByRole('button', {name: '停用项目', exact: true})).toBeVisible();
    expect(blockedWrites).toEqual([]);

    await toolButton('选择 HTML 元素');
    await page.waitForFunction(() => window.__dancingAiPickStates.at(-1) === true);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__dancingAiPickStates.at(-1) === false);
    await expect(dialog).toBeVisible();
    // Renew native dialog input after the picker consumed Escape at the window.
    // Check ordinary dismissal with the dialog focused, without triggering an action.
    await dialog.getByRole('heading', {name: '项目设置 · ' + fixtureProject.name, exact: true}).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    return {modal: 'native top layer', tool: 'interactive inside modal', selectedTarget: 'project status button',
      unpickableTarget: 'shadow DOM business click blocked', doubleClickActionCount: 0, ordinaryActionCount: 1, nestedModal: 'layer returned to project settings', writes: blockedWrites.length,
      escape: 'picker cancelled before dialog close', focusReturned: true};
  } finally {
    await context.close();
  }
}

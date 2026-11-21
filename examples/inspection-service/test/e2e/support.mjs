/** Observe original closed roots without changing their mode or injecting product state. */
import {selectors} from 'playwright';
import {expect, test} from 'playwright/test';
import {writeFile} from 'node:fs/promises';
import {relative} from 'node:path';
import {scenarios} from './scenarios.mjs';
let registered = false;
export async function prepare(page) {
  if (!registered) {
    await selectors.register('tools', () => ({query(root, selector) {return this.queryAll(root, selector)[0] ?? null;}, queryAll(root, selector) {
      const scopes = (globalThis.__inspectionTestRoots ?? []).filter(r => r.host.isConnected);
      const owner = document.querySelector('[data-dancingai-page-tools="local"]');
      const boundary = root === document ? scopes.find(r => r.host === owner) : root;
      if (!boundary) return [];
      const within = node => {while (node) {if (node === boundary || boundary.contains(node)) return true; const s = node.getRootNode(); node = s instanceof ShadowRoot ? s.host : null;} return false;};
      return [...new Set([boundary, ...scopes.filter(s => s !== boundary && within(s.host))].flatMap(s => [...s.querySelectorAll(selector)]))];
    }}));
    registered = true;
  }
  await page.addInitScript(() => {
    globalThis.__inspectionTestRoots = [];
    const original = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function(options) {const root = original.call(this, options); globalThis.__inspectionTestRoots.push(root); return root;};
  });
}
export const ui = page => ({
  tools: page.locator('tools=.dv-tools'), body: page.locator('tools=textarea[aria-label="想法正文"]'),
  comment: page.locator('tools=[data-surface="feedback"]'), html: page.locator('tools=[data-surface="html"]')
});
export async function open(page) {
  await page.goto('/lab.html?tool=inspection&scenario=default&dancingai=true');
  await expect(ui(page).body).toBeVisible();
}
export async function pick(page, target) {
  const tools = ui(page).tools;
  await tools.getByRole('button', {name: '选择 HTML 元素', exact: true}).click();
  await expect(tools).toHaveAttribute('data-picking', 'true');
  await target.click();
  await expect(tools).toHaveAttribute('data-picking', 'false');
}
export function journey(page, info, id) {
  const specification = scenarios.find(s => s.id === id);
  const value = {id, checkpoints: [], errors: [], effects: [], facts: {}};
  const observed = new WeakSet();
  function observe(page) {if(observed.has(page))return;observed.add(page);
  page.on('pageerror', e => value.errors.push(String(e)));
  page.on('response', response => {
    if (response.status() >= 400) value.errors.push(`${response.status()} ${response.url()}`);
    if (response.request().method() === 'POST') value.effects.push({url: response.url(), status: response.status(), request: response.request().postData()});
  });
  }
  observe(page);
  return {
    value, observe,
    async step(stepId, operation, targetPage = page) {
      const spec = specification.steps.find(s => s.id === stepId);
      await test.step(spec.title, async () => {
        const checkpoint = {...spec, startedAt: new Date().toISOString(), status: 'running'};
        value.checkpoints.push(checkpoint);
        try {await operation(); checkpoint.status = 'passed';}
        catch (error) {checkpoint.status = 'failed'; checkpoint.error = String(error); throw error;}
        finally {
          const path = info.outputPath(stepId + '.png');
          try {
            await targetPage.screenshot({path,fullPage:true});
            checkpoint.screenshot = relative(process.env.E2E_RUN_DIRECTORY, path).split('\\').join('/');
            checkpoint.observation = await targetPage.evaluate(() => {
              const roots = (globalThis.__inspectionTestRoots ?? []).filter(r => r.host.isConnected);
              const tools = roots.flatMap(r => [...r.querySelectorAll('.dv-tools')])[0];
              const regions = [document, ...roots].flatMap(r => [...r.querySelectorAll('button,textarea,[role="region"],[role="status"],header')]);
              return {url: location.href, mode: tools?.dataset.mode, picking: tools?.dataset.picking,
                elements: regions.map(n => {const b = n.getBoundingClientRect(); return {role: n.getAttribute('role') ?? n.localName, name: n.getAttribute('aria-label') ?? n.textContent.trim().slice(0,100), value: n.value, pressed: n.getAttribute('aria-pressed'), bounds: {x:b.x,y:b.y,width:b.width,height:b.height}};}).filter(n => n.bounds.width && n.bounds.height)};
            });
          } catch (error) {checkpoint.captureError = String(error);if(checkpoint.status==='passed'){checkpoint.status='failed';checkpoint.error='Evidence capture failed: '+String(error);}}
          checkpoint.finishedAt = new Date().toISOString();
          await writeFile(info.outputPath('journey.json'), JSON.stringify(value, null, 2));
        }
        if(checkpoint.captureError)throw new Error(checkpoint.error);
      });
    },
    async finish() {
      await writeFile(info.outputPath('journey.json'), JSON.stringify(value, null, 2));
      await info.attach('journey', {path: info.outputPath('journey.json'), contentType: 'application/json'});
    }
  };
}

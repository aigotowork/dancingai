/** Verify a real enhanced Runtime capture on the local Playground. */
import assert from 'node:assert/strict';
import {chromium, expect, selectors} from '@playwright/test';

const origin = new URL(process.env.STUDIO_ORIGIN ?? 'http://127.0.0.1:5432');
assert.equal(origin.hostname, '127.0.0.1', 'Use a loopback Playground');
await selectors.register('prompt-studio', () => ({
  query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
  queryAll(_root, selector) {
    return window.promptRoots.filter(root => root.host.isConnected).flatMap(root => [...root.querySelectorAll(selector)]);
  },
}));
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome'});
try {
  const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
  await page.addInitScript(() => {
    window.promptRoots = [];
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function(options) {const root = attach.call(this, options); window.promptRoots.push(root); return root;};
  });
  await page.goto(new URL('/?scene=runtime', origin).href);
  await expect(page.locator('.playground-scene-status')).toHaveText('就绪', {timeout: 45_000});
  assert.equal(await page.evaluate(() => window.dancingai.page.getStatus().runtime), 'available');

  const ui = selector => page.locator('prompt-studio=' + selector).filter({visible: true});
  const action = label => ui('button[aria-label=' + JSON.stringify(label) + ']');
  if (await action('展开 Inspection').isVisible()) await action('展开 Inspection').click();
  await action('React / Runtime Inspection').click();
  const panel = selector => ui('[data-surface="runtime"] ' + selector);
  await panel('button[aria-label="选择 Runtime 组件"]').click();
  await page.locator('.sample-component h2').click();
  await panel('button[role="tab"]').filter({hasText: /^结构$/}).click();
  await panel('button[aria-label="聚焦所选组件"]').click();
  await panel('button[aria-label="加入当前面板上下文"]').click();

  const editor = ui('textarea.feedback-body');
  await expect(editor).toHaveValue(/\[#1\]/);
  const comment = '保持原文 · Keep my note [#1]';
  await editor.fill(comment);
  await action('预览复制内容').click();
  const prompt = await ui('textarea[aria-label="可复制的页面上下文"]').inputValue();
  assert.ok(prompt.includes(comment));
  assert.match(prompt, /React component ComponentSample/);
  assert.match(prompt, /Original source: .*playground\/src\/app\.tsx:\d+:\d+/);
  assert.match(prompt, /Props: longContent=false/);
  assert.match(prompt, /Hooks: .*count=0/);
  assert.match(prompt, /Component structure:\n/);
  console.log('Enhanced Runtime: component preview retained the original note, JSX location, props, named hooks and structure.');
} finally {
  await browser.close();
}

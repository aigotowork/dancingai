/** Verify authored JSX and React definition positions in the opt-in React browser example. */
import assert from 'node:assert/strict';
import {chromium, selectors} from 'playwright';
import {preflightBrowserExecutable} from '../../scripts/browser-executable.mjs';

await selectors.register('inspection', () => ({
  query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
  queryAll(_root, selector) {return (window.__inspectionRoots ?? []).filter(root => root.host.isConnected).flatMap(root => [...root.querySelectorAll(selector)]);},
}));
export async function verifyReactSources(origin, executablePath) {
  const browser = await chromium.launch({executablePath, args:['--no-proxy-server']});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const consoleErrors = [];
    page.on('console', event => {if (event.type() === 'error') consoleErrors.push(event.text());});
    await page.addInitScript(() => {
      window.__inspectionRoots = [];
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function(options) {
        const root = attach.call(this, options); window.__inspectionRoots.push(root); return root;
      };
    });
    await page.goto(origin);
    const jsx = JSON.parse(await page.locator('#root > section').getAttribute('data-dancingai-source').catch(error => {
      throw new Error([...errors, ...consoleErrors].join('\n') || 'React did not render', {cause:error});
    }));
    assert.deepEqual(jsx, {file:'src/main.tsx',line:7,column:9});
    for (const label of ['展开 Inspection','React / Runtime Inspection','选择 Runtime 组件'])
      await page.locator(`inspection=button[aria-label="${label}"]`).click();
    await page.getByRole('button',{name:'Count 0',exact:true}).click();
    const panel = page.locator('inspection=[aria-label="React 组件检查"]');
    await panel.getByRole('heading',{name:'Props',exact:true}).waitFor();
    assert.equal(await panel.getByRole('tab',{name:'属性与状态',exact:true}).getAttribute('aria-selected'), 'true');
    await panel.getByRole('tab',{name:'概览',exact:true}).click();
    await panel.getByText('加入完整组件信息',{exact:true}).waitFor();
    const lines = (await panel.innerText()).split('\n');
    assert.ok(lines.includes('source'));
    assert.deepEqual(JSON.parse(lines[lines.indexOf('source')+1]),{file:'src/main.tsx',line:4,column:0,kind:'definition',name:'Counter'});
    assert.deepEqual(errors, []);
    console.log('React definition at src/main.tsx:4 and HTML JSX at src/main.tsx:7 verified.');
  } finally {await browser.close();}
}
if (import.meta.main) {
  const origin = process.env.REACT_BROWSER_ORIGIN;
  if (!origin) throw Error('Start the example with EXAMPLE_OBJECT_SOURCES=1 and set REACT_BROWSER_ORIGIN.');
  await verifyReactSources(origin, process.env.CHROME_EXECUTABLE ?? await preflightBrowserExecutable());
}

/** The two native hosts share criteria and a temporary subject, never host/domain implementation. */
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export async function verifyCss({page, expect, host, launcher, html, css, runtime, evidence, result, json}) {
  const record = (name, facts = {}) => result.checks.push({name, ...facts});
  const block = css.locator('[data-css-workspace]');
  const row = name => block.locator('.css-row').filter({has: page.locator('code').filter({hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)})});
  const receipts = () => block.evaluate(node => ({reads: node.getAttribute('data-css-read-count'), revision: node.getAttribute('data-css-observation-revision')}));
  const ready = async () => {await expect(block.getByRole('button', {name: '复制当前 CSS', exact: true})).toBeEnabled();};
  const sample = async () => {if (!await page.locator('#css-verification-subject').count()) return null; return page.locator('#css-verification-subject').evaluate(element => {
    const computed = getComputedStyle(element);
    return {color: computed.color, radius: computed.borderTopLeftRadius, font: computed.fontFamily, size: computed.fontSize, padding: computed.paddingTop,
      inline: element.getAttribute('style'), businessClicks: element.dataset.clicks ?? '0', rootValue: document.documentElement.style.getPropertyValue('--CSSVerifyAccent'), rootPriority: document.documentElement.style.getPropertyPriority('--CSSVerifyAccent')};
  });};
  async function checkpoint(name, state = {}) {
    await writeFile(join(evidence, `${name}.aria.yml`), await css.ariaSnapshot());
    await json(name, {at: new Date().toISOString(), url: page.url(), viewport: page.viewportSize(), state, receipts: await receipts(), subject: await sample(),
      panels: {html: await html.isVisible(), runtime: await runtime.isVisible(), css: await css.isVisible()},
      groups: await block.locator('[data-css-group]').evaluateAll(nodes => nodes.map(node => ({id: node.dataset.cssGroup, label: node.querySelector('h4').textContent, rows: [...node.querySelectorAll('.css-row')].map(line => ({name: line.children[0].textContent, value: line.children[1].textContent, details: line.querySelector('pre')?.textContent}))})))});
    await page.screenshot({path: join(evidence, `${name}.png`)});
  }
  async function apply(property, value) {
    const disclosure = block.locator('details').filter({has: page.locator('summary').filter({hasText: /^本地预览(?: · :root)?$/})});
    if (await disclosure.getAttribute('open') === null) await disclosure.locator('summary').click();
    await block.getByRole('textbox', {name: '预览属性', exact: true}).fill(property);
    await block.getByRole('textbox', {name: '预览值', exact: true}).fill(value);
    await block.getByRole('button', {name: '应用', exact: true}).click(); await ready();
  }
  async function selectHtml() {
    await launcher.getByRole('button', {name: 'HTML Inspection', exact: true}).click();
    await html.getByRole('button', {name: host === 'page' ? '选择 HTML 元素' : '选择元素', exact: true}).click();
    const box = await page.locator('#css-verification-subject').boundingBox(); assert(box);
    assert.equal(await page.evaluate(box => document.elementFromPoint(box.x + 6, box.y + 6)?.id, box), 'css-verification-subject');
    await page.mouse.click(box.x + 6, box.y + 6);
    await expect(html).toContainText('CSS verification subject');
  }
  if (process.env.CSS_SCENE === 'runtime') {await verifyRuntime(); return;}
  await installFixture();
  if (process.env.CSS_SCENE === 'runtime-preview') {await previewContext(); await verifyRuntime(); return;}
  if (process.env.CSS_SCENE === 'editing') {await verifyEditing(); return;}
  async function verifyEditing() {
    const before = await page.evaluate(() => {
      const root = document.documentElement, subject = document.querySelector('#css-verification-subject');
      const before = {theme: root.getAttribute('data-theme'), classes: root.getAttribute('class')};
      document.querySelector('#css-verification-style').textContent += ':root{--CSSVerifyTheme:rgb(245,245,245)}html[data-theme="css-day"]{--CSSVerifyTheme:rgb(250,244,220)}html[data-theme="css-night"]{--CSSVerifyTheme:rgb(24,30,44)}html.theme-css-day{--CSSVerifyClass:day}html.theme-css-night{--CSSVerifyClass:night}';
      subject.style.backgroundColor = 'var(--CSSVerifyTheme)'; subject.style.flexShrink = '0';
      return before;
    });
    await launcher.getByRole('button', {name: 'CSS', exact: true}).click(); await ready();
    await block.getByRole('button', {name: '编辑 --CSSVerifyAccent', exact: true}).click();
    await expect(block.getByRole('textbox', {name: '预览属性', exact: true})).toHaveValue('--CSSVerifyAccent');
    await expect(block.getByRole('textbox', {name: '预览值', exact: true})).toHaveValue('rgb(31, 87, 141)');
    await block.getByRole('textbox', {name: '预览值', exact: true}).fill('rgb(170, 44, 77)');
    await block.getByRole('button', {name: '应用', exact: true}).click(); await ready();
    assert.equal((await sample()).color, 'rgb(170, 44, 77)');
    await block.getByRole('button', {name: '还原', exact: true}).click(); await ready();
    assert.equal((await sample()).color, 'rgb(31, 87, 141)');
    assert.equal(await row('--CSSVerifyLocal').getByRole('button', {name: '编辑 --CSSVerifyLocal', exact: true}).count(), 0);
    record('variable edit prefills exact name/value, applies on original root and restores; unresolved local variables are not offered as root edits');
    await selectHtml();
    await launcher.getByRole('button', {name: 'CSS', exact: true}).click();
    await block.getByRole('tab', {name: '选中样式', exact: true}).click(); await ready();
    await expect(row('opacity')).toHaveCount(0); await expect(row('transform')).toHaveCount(0); await expect(row('flex-shrink')).toContainText('0');
    const conciseBefore = await receipts(), conciseRows = await copyShown();
    const conciseCopy = await page.evaluate(() => navigator.clipboard.readText());
    assert(!conciseCopy.includes('opacity: 1;') && !conciseCopy.includes('transform: none;') && conciseCopy.includes('flex-shrink: 0;'));
    await checkpoint('01-concise-selected', {conciseRows});
    await block.getByRole('button', {name: '显示默认值', exact: true}).click();
    await expect(row('opacity')).toContainText('1'); await expect(row('transform')).toContainText('none');
    const completeRows = await copyShown(); assert(completeRows > conciseRows);
    assert.deepEqual(await receipts(), conciseBefore, 'Display mode and copies never read CSS again.');
    await writeFile(join(evidence, 'complete-native-clipboard.txt'), await page.evaluate(() => navigator.clipboard.readText()));
    await block.getByRole('button', {name: '隐藏默认值', exact: true}).click();
    await expect(row('opacity')).toHaveCount(0);
    record('compact/all modes and exact actual clipboard share one unchanged observation', {conciseRows, completeRows, receipts: conciseBefore});
    await row('font-size').getByRole('button', {name: '编辑 font-size', exact: true}).click();
    await expect(block.getByRole('textbox', {name: '预览值', exact: true})).toHaveValue('19px');
    await block.getByRole('textbox', {name: '预览值', exact: true}).fill('23px'); await block.getByRole('button', {name: '应用', exact: true}).click(); await ready();
    assert.equal((await sample()).size, '23px');
    await block.getByRole('button', {name: '还原', exact: true}).click(); await ready(); assert.equal((await sample()).size, '19px');
    record('selected longhand row edits the exact Element and restores its computed size');
    await block.getByRole('tab', {name: '页面变量', exact: true}).click(); await ready();
    const theme = () => block.getByRole('combobox', {name: '主题 html · data-theme', exact: true});
    await theme().selectOption('css-night'); await ready();
    assert.equal(await page.locator('#css-verification-subject').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(24, 30, 44)');
    await checkpoint('02-page-theme-preview');
    await block.getByRole('button', {name: '还原主题', exact: true}).click(); await ready();
    assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), before.theme);
    const classes = () => block.getByRole('combobox', {name: '主题 html · class', exact: true});
    await classes().selectOption('theme-css-night'); await ready();
    await page.evaluate(() => document.documentElement.classList.add('css-business-marker'));
    await block.getByRole('button', {name: '还原主题', exact: true}).click(); await ready();
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('css-business-marker') && !document.documentElement.classList.contains('theme-css-night')), true);
    await theme().selectOption('css-night'); await ready();
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'css-day'));
    await block.getByRole('button', {name: '还原主题', exact: true}).click(); await ready();
    assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'css-day');
    await theme().selectOption('css-night'); await ready();
    await css.getByRole('button', {name: '关闭CSS', exact: true}).click();
    await expect(css).toBeHidden(); assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'css-day');
    record('actual attribute/class theme selection changes rendering, resets and close preserve concurrent theme and unrelated class edits');
    await page.evaluate(before => {const root = document.documentElement; if (before.theme === null) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', before.theme); root.classList.remove('css-business-marker'); if (before.classes === null && root.classList.length === 0) root.removeAttribute('class');}, before);

    async function copyShown() {
      const groups = await block.locator('[data-css-group]').evaluateAll(nodes => nodes.map(node => ({id: node.dataset.cssGroup, lines: [...node.querySelectorAll('.css-row')].map(line => `${line.children[0].textContent}: ${line.children[1].textContent};`)})));
      const before = await receipts(); await block.getByRole('button', {name: '复制当前 CSS', exact: true}).click();
      await expect.poll(async () => {
        const copied = await page.evaluate(() => navigator.clipboard.readText()), [header, observed] = copied.split('\n');
        const expected = [header, observed, ...groups.flatMap(group => ['', `[${group.id === 'custom-properties' ? 'custom properties resolved on selected Element' : group.id}]`, ...group.lines])].join('\n');
        return copied === expected;
      }).toBe(true);
      const copied = await page.evaluate(() => navigator.clipboard.readText()), [header, observed] = copied.split('\n');
      const expected = [header, observed, ...groups.flatMap(group => ['', `[${group.id === 'custom-properties' ? 'custom properties resolved on selected Element' : group.id}]`, ...group.lines])].join('\n');
      assert.equal(copied, expected); assert.deepEqual(await receipts(), before);
      if (!copied.includes('opacity: 1;')) await writeFile(join(evidence, 'concise-native-clipboard.txt'), copied);
      return groups.reduce((count, group) => count + group.lines.length, 0);
    }
  }
  async function installFixture() {await page.evaluate(() => {
    assertFresh();
    function assertFresh() {if (document.querySelector('#css-verification-subject') || document.documentElement.style.getPropertyValue('--CSSVerifyAccent')) throw new Error('Fixture must start clean.');}
    const style = document.createElement('style'); style.id = 'css-verification-style';
    style.textContent = ':root{--CSSVerifyAccent:rgb(31, 87, 141);--cssverifyaccent:rgb(77, 55, 119)}@media(min-width:0px){:root{--CSSVerifyRadius:11px}}#css-verification-subject{position:fixed;left:740px;top:810px;z-index:100;width:310px;min-height:135px;box-sizing:border-box;display:flex;align-items:center;padding:17px;background:rgb(244,248,252);color:var(--CSSVerifyAccent);border:3px solid var(--cssverifyaccent);border-radius:var(--CSSVerifyRadius);box-shadow:0 4px 12px rgb(20 30 40 / 20%);font-family:Georgia,serif;font-size:19px;line-height:1.4;--CSSVerifyLocal:local-only}';
    document.head.append(style);
    const subject = document.createElement('section'); subject.id = 'css-verification-subject'; subject.setAttribute('aria-label', 'CSS verification subject');
    subject.textContent = 'Temporary CSS subject · colors, radius and Georgia font';
    subject.addEventListener('click', () => {subject.dataset.clicks = String(+(subject.dataset.clicks ?? 0) + 1);}); document.body.append(subject);
  });}
  const baseline = await sample();
  await selectHtml(); assert.equal((await sample()).businessClicks, '0');
  await launcher.getByRole('button', {name: 'CSS', exact: true}).click(); await ready();
  assert(Number((await receipts()).reads) >= 1, 'Opening must automatically dispatch a real page read.');
  await expect(row('--CSSVerifyAccent').locator(':scope > code').nth(1)).toHaveText('rgb(31, 87, 141)');
  await expect(row('--cssverifyaccent').locator(':scope > code').nth(1)).toHaveText('rgb(77, 55, 119)');
  await expect(row('--CSSVerifyLocal').locator(':scope > code').nth(1)).toHaveText('未在 :root 解析');
  await row('--CSSVerifyAccent').locator('summary').click();
  await expect(row('--CSSVerifyAccent').locator('pre')).toContainText('stylesheet · :root');
  await row('--CSSVerifyRadius').locator('summary').click();
  await expect(row('--CSSVerifyRadius').locator('pre')).toContainText('条件：');
  record('native HTML selection and CSS open auto-read case-sensitive page vars with declaration/conditional provenance', {baseline, receipts: await receipts()});
  await checkpoint('01-page-vars-provenance');
  const searchBefore = await receipts(); await block.getByRole('searchbox', {name: '搜索 CSS'}).fill('CSSVerifyAccent');
  assert.deepEqual(await receipts(), searchBefore); await block.getByRole('searchbox', {name: '搜索 CSS'}).fill('');
  await row('--CSSVerifyAccent').getByRole('button', {name: '复制 --CSSVerifyAccent', exact: true}).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('--CSSVerifyAccent: rgb(31, 87, 141);');
  assert.deepEqual(await receipts(), searchBefore); record('search and exact native row copy reuse original observation', {receipts: searchBefore});
  await apply('--CSSVerifyAccent', 'rgb(170, 44, 77)');
  await expect.poll(async () => (await sample()).color).toBe('rgb(170, 44, 77)');
  assert.equal((await sample()).rootValue, 'rgb(170, 44, 77)'); await checkpoint('02-root-preview');
  await block.getByRole('button', {name: '还原', exact: true}).click(); await ready();
  assert.equal((await sample()).color, baseline.color); assert.equal((await sample()).rootValue, '');
  await apply('--CSSVerifyAccent', 'rgb(33, 144, 88)');
  await css.getByRole('button', {name: '关闭CSS', exact: true}).click();
  await expect(css).toBeHidden(); assert.equal((await sample()).color, baseline.color); assert.equal((await sample()).rootValue, '');
  record('explicit root-variable preview changes actual computed subject; Reset and close restore owned root value');
  await launcher.getByRole('button', {name: 'CSS', exact: true}).click(); await ready();
  const beforeSelected = await receipts(); await block.getByRole('tab', {name: '选中样式', exact: true}).click(); await ready();
  assert(Number((await receipts()).reads) > Number(beforeSelected.reads));
  await expect(block.locator('h3')).toHaveText('HTML · <section> · computed');
  const groups = await block.locator('[data-css-group]').evaluateAll(nodes => nodes.map(node => node.dataset.cssGroup));
  assert.deepEqual(groups, ['layout', 'spacing', 'typography', 'colors', 'borders', 'radius', 'shadow', 'custom-properties']);
  await expect(row('color').locator(':scope > code').nth(1)).toHaveText(baseline.color);
  await expect(row('border-top-left-radius').locator(':scope > code').nth(1)).toHaveText('11px');
  await expect(row('font-family').locator(':scope > code').nth(1)).toHaveText(baseline.font);
  const shown = await block.locator('[data-css-group]').evaluateAll(nodes => nodes.map(node => ({id: node.dataset.cssGroup, rows: [...node.querySelectorAll('.css-row')].map(line => `${line.children[0].textContent}: ${line.children[1].textContent};`)})));
  const beforeCopy = await receipts(); await block.getByRole('button', {name: '复制当前 CSS', exact: true}).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/^Computed CSS for <section>\nObserved: /);
  const copied = await page.evaluate(() => navigator.clipboard.readText()), [header, observed] = copied.split('\n');
  assert(!Number.isNaN(Date.parse(observed.slice('Observed: '.length))));
  const expected = [header, observed, ...shown.flatMap(group => ['', `[${group.id === 'custom-properties' ? 'custom properties resolved on selected Element' : group.id}]`, ...group.rows])].join('\n');
  assert.equal(copied, expected, 'Every copied property and value must equal the displayed observation.');
  assert.deepEqual(await receipts(), beforeCopy, 'Copy dispatches no additional read or observation revision.');
  await writeFile(join(evidence, 'selected-exact-native-clipboard.txt'), copied);
  record('selected tab auto-read all groups and exact whole native copy without new observation', {beforeCopy, groups});
  await checkpoint('03-selected-groups-copy');
  await launcher.getByRole('button', {name: 'HTML Inspection', exact: true}).click();
  await html.getByRole('button', {name: host === 'page' ? '关闭HTML Inspection' : '关闭 Inspection', exact: true}).click();
  await launcher.getByRole('button', {name: 'CSS', exact: true}).click(); await ready();
  assert.deepEqual(await receipts(), beforeCopy); await expect(row('color').locator(':scope > code').nth(1)).toHaveText(baseline.color);
  record('closing original HTML Inspector retains independent CSS target and displayed observation');
  await apply('border-top-left-radius', '31px'); assert.equal((await sample()).radius, '31px');
  await block.getByRole('button', {name: '还原', exact: true}).click(); await ready(); assert.equal((await sample()).radius, baseline.radius);
  await apply('border-top-left-radius', '29px'); await apply('color', 'rgb(162, 45, 90)');
  await page.locator('#css-verification-subject').evaluate(element => element.style.setProperty('color', 'rgb(7, 117, 91)', 'important'));
  await block.getByRole('button', {name: '还原', exact: true}).click(); await ready();
  await expect(block.locator('.css-status')).toContainText('保留页面修改：color');
  assert.equal((await sample()).radius, baseline.radius); assert.equal((await sample()).color, 'rgb(7, 117, 91)');
  await apply('border-top-left-radius', '37px'); await apply('color', 'rgb(162, 45, 90)');
  await page.locator('#css-verification-subject').evaluate(element => element.style.setProperty('color', 'rgb(7, 117, 91)', 'important'));
  await checkpoint('04-selected-preview-business-edit');
  await css.getByRole('button', {name: '关闭CSS', exact: true}).click(); await expect(css).toBeHidden();
  assert.equal((await sample()).radius, baseline.radius); assert.equal((await sample()).color, 'rgb(7, 117, 91)');
  assert.equal(await page.locator('#css-verification-subject').evaluate(element => element.style.getPropertyPriority('color')), 'important');
  record('selected longhand changes actual computed result; Reset and close restore owned radius and preserve concurrent business color/priority');

  await verifyRuntime();
  async function previewContext() {
    await selectHtml(); await launcher.getByRole('button', {name: 'CSS', exact: true}).click(); await ready();
    await apply('--CSSVerifyAccent', 'rgb(170, 44, 77)');
    await block.getByRole('button', {name: '还原', exact: true}).click(); await ready();
    await apply('--CSSVerifyAccent', 'rgb(33, 144, 88)');
    await css.getByRole('button', {name: '关闭CSS', exact: true}).click();
    await launcher.getByRole('button', {name: 'CSS', exact: true}).click(); await ready();
    await block.getByRole('tab', {name: '选中样式', exact: true}).click(); await ready();
    await launcher.getByRole('button', {name: 'HTML Inspection', exact: true}).click();
    await html.getByRole('button', {name: host === 'page' ? '关闭HTML Inspection' : '关闭 Inspection', exact: true}).click();
    await launcher.getByRole('button', {name: 'CSS', exact: true}).click(); await ready();
    await apply('border-top-left-radius', '31px');
    await block.getByRole('button', {name: '还原', exact: true}).click(); await ready();
    await apply('border-top-left-radius', '29px'); await apply('color', 'rgb(162, 45, 90)');
    await page.locator('#css-verification-subject').evaluate(element => element.style.setProperty('color', 'rgb(7, 117, 91)', 'important'));
    await block.getByRole('button', {name: '还原', exact: true}).click(); await ready();
    await apply('border-top-left-radius', '37px'); await apply('color', 'rgb(162, 45, 90)');
    await page.locator('#css-verification-subject').evaluate(element => element.style.setProperty('color', 'rgb(7, 117, 91)', 'important'));
    await checkpoint('runtime-prior-preview-context');
    await css.getByRole('button', {name: '关闭CSS', exact: true}).click();
    const actual = await sample(); assert.equal(actual.radius, '11px'); assert.equal(actual.color, 'rgb(7, 117, 91)'); assert.equal(actual.rootValue, '');
    record('bounded Runtime precondition uses real HTML root/selected Apply/Reset/close and retains concurrent business edit', {actual});
  }
  async function verifyRuntime() {
  // Pick the actual Runtime-owned sample; fixture DOM never supplies a guessed component identity.
  await launcher.getByRole('button', {name: 'Runtime Inspection', exact: true}).click();
  const pick = runtime.getByRole('button', {name: /^(选择组件|重新选择组件)$/});
  await expect(pick).toBeVisible();
  const business = page.getByRole('button', {name: /^处理示例订单 /});
  if (await business.count()) {
    const businessText = await business.textContent(); await pick.click(); await business.scrollIntoViewIfNeeded();
    const box = await business.boundingBox(); assert(box);
    assert.equal(await business.evaluate(element => {const box = element.getBoundingClientRect(); return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === element;}), true, 'Native Runtime pick must hit the original visible business button.');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(runtime.getByRole('button', {name: '取消选择', exact: true})).toHaveCount(0);
    await expect(runtime).toContainText('ExampleOrder');
    await launcher.getByRole('button', {name: 'CSS', exact: true}).click(); await ready();
    await block.getByRole('tab', {name: '选中样式', exact: true}).click(); await ready();
    await expect(block.locator('h3')).toHaveText(/Runtime · ExampleOrder · computed/);
    assert.deepEqual(await block.locator('[data-css-group]').evaluateAll(nodes => nodes.map(node => node.dataset.cssGroup)), ['layout', 'spacing', 'typography', 'colors', 'borders', 'radius', 'shadow'], 'Runtime acceptance requires all seven available groups, even when adapters isolate a failed group.');
    await expect(block.locator('details').filter({has: page.locator('summary').filter({hasText: /^本地预览$/})})).toBeHidden();
    const supplied = await block.evaluate(node => ({label: node.querySelector('h3').textContent, groups: [...node.querySelectorAll('[data-css-group]')].map(group => ({label: group.querySelector('h4').textContent, rows: [...group.querySelectorAll('.css-row')].map(line => ({name: line.children[0].textContent, value: line.children[1].textContent, details: line.querySelector('pre')?.textContent}))})), gaps: [...node.querySelectorAll('.css-gaps p')].map(line => line.textContent)}));
    const expectedRuntime = [supplied.label, ...supplied.groups.flatMap(group => [`[${group.label}]`, ...group.rows.map(row => `${row.name}: ${row.value};${row.details ? `\n  ${row.details.split('\n\n').join('\n  ')}` : ''}`)]), ...supplied.gaps.map(gap => `! ${gap}`)].join('\n');
    const runtimeBeforeCopy = await receipts(); await block.getByRole('button', {name: '复制当前 CSS', exact: true}).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(expectedRuntime);
    assert.deepEqual(await receipts(), runtimeBeforeCopy); assert.equal(await business.textContent(), businessText);
    await writeFile(join(evidence, 'runtime-exact-native-clipboard.txt'), expectedRuntime);
    record('native Runtime association reads and copies exact supplied style RPC result in same CSS panel; preview absent', {receipts: runtimeBeforeCopy, groups: supplied.groups.map(group => group.label), gaps: supplied.gaps});
    await checkpoint('05-runtime-readonly-copy');
    await css.getByRole('button', {name: '关闭CSS', exact: true}).click();
  } else result.gaps.push('Daily fixture has no original ExampleOrder button; Runtime native CSS path not executed.');
  }
}

/** @aiPurpose Verify new public catalogue/reader guarantees on actual UIUX consumers, without domain services. */
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const output = 'uiux/evidence/catalogue';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1660, height: 1240 }, reducedMotion: 'reduce' });
const errors = [], checks = [], geometry = [];
const finishOnly = process.argv.includes('--finish-only');
const check = (name, ok) => { assert(ok, name); checks.push(name); console.log('PASS', name); };
page.on('pageerror', error => errors.push(error.message));
const base = process.env.UIUX_CATALOGUE_URL || 'http://127.0.0.1:6195';
const board = page.locator('.product-catalogue');
const capabilities = page.locator('.product-capabilities');
const size = async (width, height) => {
  await board.evaluate((node, {width,height}) => { node.style.inlineSize=`${width}px`; node.style.blockSize=`${height}px`; }, {width,height});
  await page.waitForFunction(() => { const node=document.querySelector('.product-catalogue .hui-list-detail'); return node.dataset.compact===String(node.getBoundingClientRect().width<760); });
};
const capture = async name => {
  await board.screenshot({ path:`${output}/${name}.png` });
  geometry.push({ name, data: await board.evaluate(node => {
    const rect = selector => node.querySelector(selector)?.getBoundingClientRect().toJSON();
    return { board:node.getBoundingClientRect().toJSON(),scrollWidth:node.scrollWidth,list:rect('.hui-list-pane'),detail:rect('.hui-detail-pane'),body:rect('.hui-reader-body'),footer:rect('.hui-reader-footer') };
  }) });
};
try {
  await page.goto(`${base}/?system=product#product/catalogue`);
  await board.waitFor();
  await size(1440,1000);
  if (!finishOnly) {
  const listNode=await board.locator('.hui-list-pane').elementHandle();
  const detailNode=await board.locator('.hui-detail-pane').elementHandle();
  const imgNode=await board.locator('.hui-media-frame img').elementHandle();
  check('wide-separate-290px-directory-and-reader',await board.locator('.hui-list-pane').evaluate(n=>Math.round(n.getBoundingClientRect().width)===290) && await board.locator('.hui-list-pane').isVisible());
  check('all-six-icon-tabs-visible',await board.getByRole('tab').count()===6 && await board.locator('.hui-tabs-trigger svg').count()===6);
  check('actual-supplied-image-loaded',await imgNode.evaluate(n=>n.complete&&n.naturalWidth>0));
  const visual=board.getByRole('tab',{name:'视觉',exact:true});
  await visual.focus();await page.keyboard.press('ArrowRight');
  check('tabs-arrow-focus-does-not-activate-manual-mode',await board.getByRole('tab',{name:'结构',exact:true}).evaluate(n=>n===document.activeElement) && await visual.getAttribute('aria-selected')==='true');
  await page.keyboard.press('Enter');
  check('missing-lane-retains-tab-with-explicit-empty-state',await board.getByRole('tabpanel').filter({visible:true}).getByText('该侧面未提供',{exact:true}).isVisible());
  await board.getByRole('tab',{name:'状态',exact:true}).click();
  check('code-is-readonly-selectable-escaped-text',await board.locator('.hui-code-block pre').textContent().then(t=>t.includes('presentation fixture')));
  await board.getByRole('tab',{name:'摘要',exact:true}).click();
  const note=board.getByRole('textbox',{name:'本地观察备注',exact:true});await note.fill('切换侧面与窄屏后保留');
  const noteNode=await note.elementHandle();
  await board.getByRole('tab',{name:'视觉',exact:true}).click();
  check('inactive-tabs-retain-actual-nodes',await noteNode.evaluate(n=>n.isConnected) && !await note.isVisible() && await imgNode.evaluate(n=>n.isConnected));
  await capture('materials-wide');
  for(const [width,height] of [[390,844],[320,844],[390,600]]) {
    await size(width,height);
    check(`${width}x${height}-own-container-narrow-with-directory-entry`,!await board.locator('.hui-list-pane').isVisible() && await board.getByRole('button',{name:'材料目录',exact:true}).isVisible());
    check(`${width}x${height}-footer-stays-in-container`,await board.evaluate(n=>n.querySelector('.hui-reader-footer').getBoundingClientRect().bottom<=n.getBoundingClientRect().bottom+1));
    check(`${width}x${height}-no-board-horizontal-overflow`,await board.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    await board.getByRole('button',{name:'返回目录',exact:true}).click();
    const selected=board.locator('.hui-collection-row[aria-current="true"]');
    check(`${width}x${height}-return-focus-to-selected-native-link`,await selected.evaluate(n=>document.activeElement===n));
    await selected.click();
    check(`${width}x${height}-selection-focuses-real-object-title`,await board.locator('.hui-detail-pane .hui-object-title h2').evaluate(n=>document.activeElement===n));
    await capture(`materials-${width}-${height}`);
  }
  check('pane-and-image-dom-identity-survive-disclosure',await listNode.evaluate(n=>n.isConnected)&&await detailNode.evaluate(n=>n.isConnected)&&await imgNode.evaluate(n=>n.isConnected));
  await board.getByRole('tab',{name:'摘要',exact:true}).click();
  check('same-note-node-and-value-retained',await noteNode.evaluate(n=>n.isConnected)&&await note.inputValue()==='切换侧面与窄屏后保留');
  await board.getByRole('button',{name:'材料目录',exact:true}).click();
  await board.getByRole('searchbox',{name:'搜索材料目录',exact:true}).fill('不存在');
  check('empty-directory-has-local-return',await board.getByRole('button',{name:'清除筛选',exact:true}).isVisible());
  await board.getByRole('button',{name:'清除筛选',exact:true}).click();
  }
  if (finishOnly) await size(320,844);
  await board.getByRole('button',{name:'材料目录',exact:true}).click();
  await board.getByRole('link',{name:/缺失侧面材料/}).click();
  check('selected-missing-object-is-not-replaced-by-first',await board.locator('.hui-detail-pane .hui-object-title').textContent().then(t=>t.includes('缺失侧面材料'))&&await board.getByRole('tabpanel').filter({visible:true}).getByText('该材料尚未提供',{exact:true}).isVisible());
  await size(1440,1000);
  await page.getByLabel('产品主题',{exact:true}).selectOption('dark');
  check('dark-reader-consumes-canonical-colors',await board.locator('.hui-panel').first().evaluate(n=>getComputedStyle(n).backgroundColor==='rgb(36, 36, 46)'));
  await capture('materials-dark-missing');
  await page.getByLabel('产品主题',{exact:true}).selectOption('light');
  await page.keyboard.press('Escape');
  await capabilities.waitFor();
  check('panel-body-explicit-padding-table-remains-flush',await capabilities.locator('.hui-panel').first().evaluate(n=>{const body=n.querySelector('.hui-panel-body'),table=n.querySelector('table');return getComputedStyle(n).paddingLeft==='0px'&&getComputedStyle(body).paddingLeft==='16px'&&Math.abs(table.getBoundingClientRect().left-n.getBoundingClientRect().left-1)<1;}));
  const capabilityTile=page.locator('.wb-canvas-tile').filter({has:capabilities});
  await capabilityTile.getByRole('button',{name:'聚焦 目录、阅读器与能力事实',exact:true}).click();
  await page.setViewportSize({width:1660,height:2300});
  await capabilities.screenshot({path:`${output}/capabilities-wide.png`});
  await capabilities.evaluate(n=>n.style.inlineSize='320px');
  check('capability-panel-grid-stacks-in-320px-container',await capabilities.locator('.hui-panel-grid').evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length===1)&&await capabilities.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
  await capabilities.screenshot({path:`${output}/capabilities-320.png`});
  check('no-runtime-errors',errors.length===0);
} catch(error) { await board.screenshot({path:`${output}/failure.png`}).catch(()=>{});throw error; }
finally { await writeFile(`${output}/${finishOnly ? 'remaining-results' : 'results'}.json`,JSON.stringify({checks,errors,geometry,browser:browser.version(),limits:'UIUX shared compositions/fixtures only; formal nine-page integration and product acceptance remain separate.'},null,2));await browser.close(); }

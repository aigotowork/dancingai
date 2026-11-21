/** Select actual iframe containers without relocating the workspace or losing Notes. */
import assert from 'node:assert/strict';
import {chromium, selectors} from 'playwright';
await selectors.register('container-shadow', () => ({query(root, selector) {return this.queryAll(root, selector)[0] ?? null;}, queryAll(_root, selector) {return (window.__frameRoots ?? []).filter(root => root.host.isConnected).flatMap(root => [...root.querySelectorAll(selector)]);}}));
const origin = process.env.IFRAME_ORIGIN ?? 'http://127.0.0.1:5446';
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome'});
async function until(page, predicate, arg) {const end=Date.now()+30000;while(Date.now()<end){if(await page.evaluate(predicate,arg))return;await page.waitForTimeout(100);}throw Error('Condition did not become true: '+String(predicate));}
try {
 for (const scenario of process.env.IFRAME_SCENARIOS?.split(',') ?? ['same','cross','nested','nested-cross','cross-empty','denied','sandbox-denied']) {
  const context=await browser.newContext({viewport:{width:1440,height:1100}}), page=await context.newPage(), errors=[];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {window.__frameRoots=[];const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=attach.call(this,options);__frameRoots.push(root);return root;};});
  const sh=selector=>page.locator('container-shadow='+selector);
  try {
   await page.goto(`${origin}/?scenario=${scenario==='nested-cross'?'cross':scenario}`);
   await sh('select[aria-label="检查页面"]').waitFor();
   await page.evaluate(()=>window.dancingai.page.panels.open({panel:'notes'}));
   await sh('textarea[aria-label="反馈正文"]').fill(`container draft ${scenario}`);
   const editor=await sh('textarea[aria-label="反馈正文"]').elementHandle();
   let originalDraft=await sh('textarea[aria-label="反馈正文"]').inputValue();
   let child=page.frames().find(frame=>frame.parentFrame()===page.mainFrame()), parent=page.mainFrame();
   const unavailable=['cross-empty','denied','sandbox-denied'].includes(scenario);
   if (scenario==='nested-cross') await child.evaluate(()=>{const frame=document.createElement('iframe');frame.src='/child.html?leaf=true';frame.title='跨域第三层页面';document.body.append(frame);});
   const label=scenario.startsWith('nested')?'第三层页面':scenario==='cross'?'跨域业务':'同源';
   if (!unavailable) {
    await page.waitForFunction(label=>__frameRoots.some(root=>[...root.querySelectorAll('select option')].some(option=>!option.disabled&&option.textContent.includes(label))),label);
    const option=sh('select option:not(:disabled)').filter({hasText:label}).last();
    await sh('select[aria-label="检查页面"]').selectOption(await option.getAttribute('value'));
    if(scenario.startsWith('nested')){child=page.frames().find(frame=>frame.url().includes('leaf=true'));parent=child.parentFrame();}
    // Establish an inner selection before explicitly selecting its iframe shell.
    await sh('.dv-tool-launcher button[aria-label="HTML Inspection"]').click();
    await sh('[data-surface="html"] button[aria-label="选择 HTML 元素"]').click();await child.locator('#target').click();
    await sh('[aria-label="HTML 元素详情"] h3').waitFor();
    await sh('[data-surface="html"] button').filter({hasText:/^添加到反馈$/}).click();
    await until(page,async()=> (await dancingai.page.notes.read({})).content.references.length===1);
    originalDraft=await sh('textarea[aria-label="反馈正文"]').inputValue();
    await sh('button').filter({hasText:/^选中 iframe 容器$/}).click();
   } else {
    await sh('select option:disabled').waitFor({state:'attached'});
    await sh('summary[aria-label="选择 iframe 容器"]').click();
    await sh('.frame-container-option').first().click();
   }
   await sh('[aria-label="HTML 元素详情"] h3').filter({hasText:/iframe/i}).waitFor();
   assert.equal(await editor.evaluate(element=>element.isConnected),true,'original editor survives container selection');
   assert.equal(await sh('textarea[aria-label="反馈正文"]').inputValue(),originalDraft);
   // A confirmed container stays painted when the cursor enters its content.
   await child.locator('#target').hover();
   await parent.waitForFunction(()=>[...document.querySelectorAll('[data-dancingai-overlay-root="html-selection"]')].some(element=>getComputedStyle(element).display!=='none'));
   await sh('[data-surface="html"] button').filter({hasText:/^添加到反馈$/}).click();
   await until(page,async()=> (await dancingai.page.notes.read({})).content.references.some(item=>item.context.element.tag==='iframe'));
   const notes=await page.evaluate(()=>dancingai.page.notes.read({})), container=notes.content.references.find(item=>item.context.element.tag==='iframe');
   assert.equal(container.context.page.url,new URL(parent.url()).origin+new URL(parent.url()).pathname,'container belongs to parent document');
   if(scenario.startsWith('nested'))assert.equal(container.context.page.frame.path.length,2,'nested shell is in intermediate document');
   assert.equal(notes.content.references.length,unavailable?1:2,'existing inner material is retained');
   if (!unavailable)assert.equal(await child.locator('[data-dancingai-page-tools]').isVisible(),false,'child tools stay hidden');
   // The local disclosure remains usable on a narrow viewport, including long frame names.
   await sh('select[aria-label="检查页面"]').selectOption('local');await page.setViewportSize({width:390,height:844});
   await page.locator('iframe').first().evaluate(frame=>{frame.title='非常长的业务 iframe 容器标题 '.repeat(8);});
   await page.waitForFunction(()=>__frameRoots.some(root=>root.querySelector('.frame-container-option')?.textContent.includes('非常长')));
   await sh('summary[aria-label="选择 iframe 容器"]').click();
   const menu=await sh('.frame-container-options').boundingBox();assert.ok(menu.x>=0&&menu.x+menu.width<=391,JSON.stringify(menu));
   if(process.env.IFRAME_SCREENSHOT_DIR)await page.screenshot({path:`${process.env.IFRAME_SCREENSHOT_DIR}/${scenario}-container-menu.png`});
   assert.deepEqual(errors,[],`${scenario} page errors`);
   console.log(JSON.stringify({scenario,container:true,parent:parent.url(),draft:true,narrow:true}));
  } catch(error) {
   console.error('CONTAINER SCENARIO',scenario,errors);
   console.error(await page.evaluate(()=>__frameRoots.filter(root=>root.host.isConnected).map(root=>({navigation:root.querySelector('nav[aria-label="iframe 页面导航"]')?.textContent,details:root.querySelector('[aria-label="HTML 元素详情"]')?.textContent,status:[...root.querySelectorAll('[role=status],[role=alert]')].map(element=>element.textContent)}))).catch(observation=>({observationUnavailable:observation.message})));throw error;
  } finally {await context.close();}
 }
} finally {await browser.close();}

/** One outer workspace over real same/cross-origin Documents, with shared Notes and revocable targets. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium,selectors} from 'playwright';
await selectors.register('frame-shadow',()=>({query(root,selector){return this.queryAll(root,selector)[0]??null;},queryAll(_root,selector){return(window.__frameRoots??[]).filter(root=>root.host.isConnected).flatMap(root=>[...root.querySelectorAll(selector)]);}}));
const origin=process.env.IFRAME_ORIGIN??'http://127.0.0.1:5446';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome'});
async function until(page,predicate,arg,timeout=30000){const end=Date.now()+timeout;while(Date.now()<end){if(await page.evaluate(predicate,arg))return;await page.waitForTimeout(100);}throw Error('Condition did not become true: '+String(predicate));}
const results=[];
try{
 for(const scenario of(process.env.IFRAME_SCENARIOS?.split(',')??['same','both','cross','nested','nested-cross','shadow','srcdoc','blank','blob','child-only','denied','cross-empty','sandbox','sandbox-denied','opaque','disabled','dynamic','auto-pick'])){
  const context=await browser.newContext({viewport:{width:1440,height:1100},permissions:['clipboard-read','clipboard-write']}),page=await context.newPage(),errors=[],traffic=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(/\/dancingai\/(?:api\/|service\.json|runtime|client)/.test(request.url()))traffic.push(request.url());});
  await page.addInitScript(()=>{window.__frameRoots=[];const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=attach.call(this,options);__frameRoots.push(root);return root;};});
  const sh=(selector,frame=page)=>frame.locator('frame-shadow='+selector);
  const query=scenario==='child-only'?'scenario=both&outer=false':scenario==='disabled'?'scenario=same&frames=false':`scenario=${scenario==='nested-cross'?'cross':['dynamic','auto-pick'].includes(scenario)?'same':scenario}`;
  try{
   await page.goto(`${origin}/?${query}`);let child=page.frames().find(frame=>frame.parentFrame()===page.mainFrame());assert.ok(child);
   if(scenario==='opaque'){
    await child.waitForFunction(()=>!!window.dancingai?.page);await child.evaluate(()=>window.dancingai.page.panels.open({panel:'notes'}));await sh('textarea[aria-label="反馈正文"]',child).fill('opaque local draft');
    await sh('p',child).filter({hasText:'刷新前请复制或导出'}).waitFor();
   }else if(['denied','cross-empty','sandbox-denied','disabled'].includes(scenario)){
    await page.waitForFunction(()=>!!window.dancingai?.page);
    if(scenario==='disabled')assert.equal(await page.locator('[data-dancingai-overlay-root="frame-navigation"]').count(),0);
    else await page.waitForFunction(()=>__frameRoots.some(root=>root.querySelector('select[aria-label="检查页面"] option:disabled')));
    if(['sandbox-denied','disabled','cross-empty'].includes(scenario))assert.equal(await child.locator('[data-dancingai-page-tools]').count(),0);
   }else{
    await child.waitForFunction(()=>!!window.dancingai?.page);await page.waitForFunction(()=>!!window.dancingai?.page);
    await page.evaluate(()=>window.dancingai.page.panels.open({panel:'notes'}));await sh('textarea[aria-label="反馈正文"]').fill(`outer draft ${scenario}`);
    const editor=await sh('textarea[aria-label="反馈正文"]').elementHandle();
    const choose=async(label)=>{await page.waitForFunction(label=>__frameRoots.some(root=>[...root.querySelectorAll('select[aria-label="检查页面"] option')].some(option=>!option.disabled&&option.textContent.includes(label))),label);const option=sh('select[aria-label="检查页面"] option:not(:disabled)').filter({hasText:label}).last();await sh('select[aria-label="检查页面"]').selectOption(await option.getAttribute('value'));};
    if(scenario==='dynamic'){await page.locator('#add').click();await page.waitForFunction(()=>document.querySelectorAll('iframe').length===2);child=page.frames().find(frame=>frame.url().includes('dynamic=true'));await child.waitForFunction(()=>!!window.dancingai?.page);await choose('动态业务');}
    else if(scenario==='nested'||scenario==='nested-cross'){if(scenario==='nested-cross')await child.evaluate(()=>{const frame=document.createElement('iframe');frame.src='/child.html?leaf=true';frame.title='跨域第三层页面';document.body.append(frame);});await page.waitForFunction(()=>__frameRoots.some(root=>[...root.querySelectorAll('select option')].some(option=>option.textContent.includes('第三层页面')&&!option.disabled)));child=page.frames().find(frame=>frame.url().includes('leaf=true'));assert.ok(child);await child.waitForFunction(()=>!!window.dancingai?.page);await choose('第三层页面');}
    else if(scenario!=='auto-pick')await choose(scenario==='child-only'?'同源双方接入':scenario==='cross'?'跨域业务':scenario==='shadow'?'Shadow 内业务':scenario==='srcdoc'?'srcdoc 内容':scenario==='blank'?'空白文档业务':scenario==='blob'?'blob 文档业务':scenario==='sandbox'?'无脚本 sandbox':'同源');
    assert.equal(await editor.evaluate(node=>node.isConnected),true,'target switch retains the actual editor');
    assert.equal(await sh('textarea[aria-label="反馈正文"]').inputValue(),`outer draft ${scenario}`);
    if(scenario==='auto-pick'){
     await sh('.dv-tool-launcher button[aria-label="选择 HTML 元素"]').click();await child.locator('#target').click();
     await until(page,async()=> (await window.dancingai.page.notes.read({})).content.references.some(ref=>ref.context.page.frame));
    }else{
     await sh('.dv-tool-launcher button[aria-label="HTML Inspection"]').click();
     if(scenario==='same')await page.locator('iframe').evaluate(frame=>{frame.style.width='200px';frame.style.height='100px';});
     await sh('[data-surface="html"] button[aria-label="选择 HTML 元素"]').click();
     if(['same','cross'].includes(scenario)){
      await page.locator('#add').hover();await page.waitForFunction(()=>[...document.querySelectorAll('[data-dancingai-overlay-root="html-selection"]')].some(element=>getComputedStyle(element).display!=='none'));
      await child.locator('#target').hover();await page.waitForFunction(()=>[...document.querySelectorAll('[data-dancingai-overlay-root="html-selection"]')].every(element=>getComputedStyle(element).display==='none'));
      await child.waitForFunction(()=>[...document.querySelectorAll('[data-dancingai-overlay-root="html-selection"]')].some(element=>getComputedStyle(element).display!=='none'));
     }
     await child.locator('#target').click();
     await sh('[aria-label="HTML 元素详情"] h3').waitFor();
     await sh('[data-surface="html"] button').filter({hasText:/^添加到反馈$/}).click();
     await until(page,async()=> (await window.dancingai.page.notes.read({})).content.references.some(ref=>ref.context.page.frame));
     if(['same','cross'].includes(scenario)){
      await sh('[data-surface="html"] button').filter({hasText:/^截图到反馈$/}).click();
      await until(page,async()=> (await window.dancingai.page.notes.read({})).content.references.some(ref=>ref.visual?.some(image=>image.base64?.length>100)));
     }
    }
    assert.notEqual(await child.locator('#target').textContent(),'business clicked','selection suppresses application events');
    assert.equal(await child.locator('[data-dancingai-page-tools]').evaluate(element=>element.hidden),true,'inner presentation stays hidden');
    const notes=await page.evaluate(()=>window.dancingai.page.notes.read({}));assert.ok(notes.content.body.includes(`outer draft ${scenario}`));assert.ok(notes.content.references.some(ref=>ref.context.page.frame?.path.length>=(scenario.startsWith('nested')?3:2)),JSON.stringify(notes.content.references.map(ref=>ref.context.page)));
    const local=await child.evaluate(()=>window.dancingai.page.notes.read({}));assert.equal(local.content.references.length,0,'materials belong to the outer Notes');
    // The public API continues to describe its original Document even while UI targets a frame.
    assert.equal((await page.evaluate(()=>window.dancingai.page.html.query({selector:'#target'}))).items.length,0);
    if(scenario==='same'){
     const shell=await sh('[data-surface="html"]').boundingBox();assert.ok(shell.width>200&&shell.height>100,'outer inspector is unconstrained by iframe size');
     await sh('.dv-tool-launcher button[aria-label="CSS"]').click();await sh('button').filter({hasText:/^选中样式$/}).click();await sh('input[aria-label="搜索 CSS"]').fill('color');
     await sh('button[aria-label="编辑 color"]').waitFor();
     await sh('details').filter({hasText:'本地预览'}).locator('summary').click();await sh('input[aria-label="预览属性"]').fill('color');await sh('input[aria-label="预览值"]').fill('rgb(12, 34, 56)');await sh('.css-preview-actions button').filter({hasText:/^应用$/}).click();
     await child.waitForFunction(()=>getComputedStyle(document.querySelector('#target')).color==='rgb(12, 34, 56)');
     await sh('.css-preview-actions button').filter({hasText:/^还原$/}).click();await child.waitForFunction(()=>document.querySelector('#target').style.color==='');
    }
    if(['both','cross'].includes(scenario)){
     await sh('.dv-tool-launcher button[aria-label="React / Runtime Inspection"]').click();await sh('[data-surface="runtime"] .exploration-name').filter({hasText:'FrameCounter'}).click();
     await sh('[aria-label="选中组件详情"] h3').filter({hasText:'FrameCounter'}).waitFor();
     await sh('[data-surface="runtime"] button').filter({hasText:/^添加到反馈$/}).click();await until(page,async()=> (await window.dancingai.page.notes.read({})).content.resources?.some(ref=>ref.mediaType==='application/json'));
     await sh('[data-surface="runtime"] button').filter({hasText:/^截图到反馈$/}).click();await until(page,async()=> (await window.dancingai.page.notes.read({})).content.resources?.some(ref=>ref.mediaType.startsWith('image/')));
    }
    if(scenario==='cross'){
     await page.evaluate(()=>{const frame=document.createElement('iframe');frame.src='/child.html?sibling=true';frame.title='横向第二业务';document.querySelector('#frames').append(frame);});
     await page.waitForFunction(()=>__frameRoots.some(root=>[...root.querySelectorAll('select option')].some(option=>option.textContent==='横向第二业务'&&!option.disabled)));
     const sibling=page.frames().find(frame=>frame.url().includes('sibling=true'));
     await sh('[data-surface="runtime"] button[aria-label="选择 Runtime 组件"]').click();await sibling.locator('#root button').click();await page.waitForFunction(()=>__frameRoots.some(root=>root.querySelector('select[aria-label="检查页面"] option:checked')?.textContent==='横向第二业务'));
     await sh('[aria-label="选中组件详情"] h3').filter({hasText:'FrameCounter'}).waitFor();
     assert.equal(await sh('select[aria-label="检查页面"] option:checked').textContent(),'横向第二业务');
     assert.equal(await sibling.locator('[data-dancingai-page-tools]').isVisible(),false);
     await page.evaluate(()=>window.dancingai.page.panels.open({panel:'html'}));await sh('[data-surface="html"] button[aria-label="选择 HTML 元素"]').click();await page.locator('#add').click();
     await page.waitForFunction(()=>__frameRoots.some(root=>root.querySelector('select[aria-label="检查页面"]')?.value==='local'));
     await sh('[aria-label="HTML 元素详情"] h3').waitFor();assert.equal(await page.locator('iframe').count(),2,'returning to outer picking suppresses the application action');
    }
    await page.evaluate(()=>window.dancingai.page.panels.open({panel:'notes'}));
    const [download]=await Promise.all([page.waitForEvent('download'),sh('button[aria-label="下载上下文 JSON"]').click()]);const exported=JSON.parse(await readFile(await download.path(),'utf8'));assert.ok(exported.references.some(ref=>ref.context.page.frame));
    if(scenario==='same')assert.ok(exported.references.some(ref=>ref.visual?.some(image=>image.base64?.length>100)));
    await sh('select[aria-label="检查页面"]').selectOption('local');assert.ok((await sh('textarea[aria-label="反馈正文"]').inputValue()).includes(`outer draft ${scenario}`));
    if(scenario==='same'){
     await choose('同源');const old=await sh('select[aria-label="检查页面"]').inputValue();await page.locator('#navigate').evaluate(button=>button.click());await page.waitForFunction(old=>__frameRoots.some(root=>[...root.querySelectorAll('select option')].some(option=>option.value===old&&option.disabled)),old);await choose('同源');
     assert.ok((await sh('textarea[aria-label="反馈正文"]').inputValue()).includes(`outer draft ${scenario}`));
    }
    if(scenario==='dynamic'){await choose('动态业务');await page.locator('#remove').evaluate(button=>button.click());await page.waitForFunction(()=>document.querySelectorAll('iframe').length===1);}
   }
   assert.deepEqual(errors,[],`${scenario} uncaught errors`);assert.deepEqual(traffic,[],`${scenario} local-only traffic`);results.push({scenario,passed:true});console.log(JSON.stringify(results.at(-1)));
  }catch(error){console.error('SCENARIO',scenario,'ERRORS',errors);console.error(await page.evaluate(()=>__frameRoots.filter(r=>r.host.isConnected&&r.host.hasAttribute('data-dancingai-page-tools')).map(r=>({buttons:[...r.querySelectorAll('button')].filter(e=>e.getBoundingClientRect().width).map(e=>e.getAttribute('aria-label')||e.textContent),status:[...r.querySelectorAll('[role=status],[role=alert]')].map(e=>e.textContent)}))));throw error;}finally{await context.close();}
 }
}finally{await browser.close();}

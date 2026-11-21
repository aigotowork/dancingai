/** Verify real React child picking and readable panel copy without publishing user feedback. */
import assert from 'node:assert/strict';
import {chromium,selectors,expect} from '@playwright/test';
const url=process.argv[2];if(!url)throw Error('Supply the running development Workbench URL.');
await selectors.register('prompttools',()=>({query(root,selector){return this.queryAll(root,selector)[0]??null;},queryAll(root,selector){return window.__promptRoots.filter(root=>root.host.isConnected).flatMap(root=>[...root.querySelectorAll(selector)]);}}));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome',args:['--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{window.__promptRoots=[];const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=attach.call(this,options);window.__promptRoots.push(root);return root;};Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.__promptCopy=text;}}});});
 await page.goto(url);await page.locator('aside.sidebar').waitFor();await page.waitForFunction(()=>!!window.dancingai?.page);
 const launcher=page.locator('prompttools=[aria-label="展开 Inspection"]').filter({visible:true}).first();if(await launcher.count())await launcher.click();
 for(const [selector,name] of [['.nav-item','WorkbenchNavigationItem'],['.service-pill','WorkbenchConnectionMenu']]){
  await page.evaluate(()=>window.dancingai.page.panels.collapse({panel:'runtime'}));
  await expect.poll(async()=>{try{const info=await page.evaluate(()=>window.dancingai.page.runtime.getInfo({}));return !!info.sessionId;}catch{return false;}}).toBe(true);
  const box=await page.locator(selector).first().boundingBox();assert.ok(box);
  assert.equal((await page.evaluate(()=>window.dancingai.page.panels.startPicking({panel:'runtime'}))).accepted,true);
  await page.locator('prompttools=.dv-inspection-picking').first().waitFor({state:'attached'});
  await page.mouse.move(box.x+8,box.y+box.height/2);await page.mouse.click(box.x+8,box.y+box.height/2);
  await expect(page.locator('prompttools=[data-ui-block="selected-subject"] strong').filter({hasText:name}).first()).toHaveText(name);
  await page.evaluate(()=>window.dancingai.page.panels.open({panel:'runtime'}));
  const copy=page.locator('prompttools=[aria-label="复制当前面板内容"]:enabled').filter({visible:true}).first();await expect(copy).toBeEnabled();await copy.click();
  await page.waitForFunction(name=>window.__promptCopy?.includes(name),name);
  const text=await page.evaluate(()=>window.__promptCopy);
  assert.match(text,/源码：workbench\/src\/product\/presentation\/frame-regions\.tsx:/);assert.match(text,/Props：/);assert.ok(text.includes(`<${name} selected="true">`), text);assert.match(text,/状态：|Hooks：/);
  assert.doesNotMatch(text,/"capture"|"scopeId"|"capturedAt"|分别采样|"gaps"/);
  console.log(JSON.stringify({component:name,copy:text}));
 }
 assert.deepEqual(errors,[]);console.log('Passed: child picker and readable source/props/state/structure copies.');
}finally{await browser.close();}

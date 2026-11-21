/** Verify real shell React association, point picking, and retained navigation on an explicitly supplied development Workbench. */
import assert from 'node:assert/strict';
import {chromium,selectors,expect} from '@playwright/test';
const url=process.argv[2];
if(!url)throw Error('Supply the running development Workbench feedback URL.');
await selectors.register('shelltools',()=>({query(root,selector){return this.queryAll(root,selector)[0]??null;},queryAll(root,selector){return window.__shellInspectionRoots.filter(root=>root.host.isConnected).flatMap(root=>[...root.querySelectorAll(selector)]);}}));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome',args:['--no-sandbox']}),errors=[],failedModules=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 await page.addInitScript(()=>{window.__shellInspectionRoots=[];const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=attach.call(this,options);window.__shellInspectionRoots.push(root);return root;};});
 page.on('pageerror',error=>errors.push(error.message));page.on('response',response=>{if(response.status()>=400&&/\.(tsx?|jsx?)(\?|$)/.test(response.url()))failedModules.push({url:response.url(),status:response.status()});});
 await page.goto(url);await page.locator('aside.sidebar').waitFor();await page.waitForFunction(()=>!!window.dancingai?.page);
 await expect.poll(async()=>{try{const info=await page.evaluate(()=>window.dancingai.page.runtime.getInfo({}));return !!info.sessionId;}catch{return false;}}).toBe(true);
 const observations=await page.evaluate(async()=>{
  const api=window.dancingai.page,{sessionId}=await api.runtime.getInfo({});
  const checks=[];
  for(const [selector,name] of [['aside.sidebar','WorkbenchSidebar'],['.sidebar .brand strong','WorkbenchBrand'],['header.topbar','WorkbenchHeader'],['.breadcrumbs strong','WorkbenchBreadcrumbs'],['.nav-item','WorkbenchNavigationItem'],['.workspace-identity','WorkspaceIdentity'],['.command-trigger','WorkbenchSearchTrigger'],['.user-profile','WorkbenchUser'],['.service-pill','WorkbenchConnectionMenu']]){
   const element=document.querySelector(selector),rect=element.getBoundingClientRect(),point={x:rect.x+rect.width/2,y:rect.y+rect.height/2};
   const hit=await api.runtime.rpc.get_component_at_point({sessionId,params:point});
   const lease=window.dancingai.runtime.acquireLocalComponents(document);
   try{
    const result=lease.resolveComponentFromElement(element),roots=[];
    if(result.status==='ok')lease.withComponentDomRoots(result.value.id,element=>{const r=element.getBoundingClientRect();roots.push({tag:element.tagName,x:r.x,y:r.y,width:r.width,height:r.height});});
    checks.push({selector,name,status:result.status,actual:result.value?.displayName,id:result.value?.id,hit:hit.componentId,roots});
   }finally{lease.dispose();}
  }
  return checks;
 });
 for(const item of observations){assert.equal(item.status,'ok');assert.equal(item.actual,item.name);assert.ok(item.hit);assert.equal(item.roots.length,1);if(item.name==='WorkbenchSidebar'||item.name==='WorkbenchHeader')assert.equal(item.roots[0].tag,item.name==='WorkbenchSidebar'?'ASIDE':'HEADER');assert(item.roots[0].width<1440);}
 console.log('Shell point association',JSON.stringify(observations.map(({selector,actual,roots})=>({selector,actual,roots}))));
 for(const [name,point]of [['WorkbenchSidebar',{x:210,y:500}],['WorkbenchHeader',{x:700,y:28}]]){
  assert.equal((await page.evaluate(()=>window.dancingai.page.panels.startPicking({panel:'runtime'}))).accepted,true);
  await page.locator('shelltools=.dv-inspection-picking').first().waitFor({state:'attached'});
  await page.mouse.move(point.x,point.y);await page.mouse.click(point.x,point.y);
  await expect(page.locator('shelltools=[data-ui-block="selected-subject"] strong').filter({hasText:name}).first()).toHaveText(name);
 }
 await page.evaluate(()=>window.dancingai.page.panels.collapse({panel:'runtime'}));
 await page.locator('.command-trigger').click();await expect(page.getByRole('dialog',{name:'搜索与快捷导航'})).toBeVisible();await page.keyboard.press('Escape');
 await page.setViewportSize({width:390,height:844});await page.locator('.topbar [aria-label="搜索与快捷导航"]').click();await expect(page.getByRole('dialog',{name:'搜索与快捷导航'})).toBeVisible();await page.keyboard.press('Escape');
 const trigger=page.getByRole('button',{name:'打开主导航',exact:true}),drawer=page.getByRole('dialog',{name:'主导航',exact:true});
 await trigger.click();await expect(drawer).toBeVisible();await drawer.getByRole('button',{name:'关闭导航',exact:true}).click();await expect(drawer).toBeHidden();await expect(trigger).toBeFocused();
 assert.deepEqual(errors,[]);assert.deepEqual(failedModules,[]);
 console.log('Passed: sidebar/header direct and descendant hit tests, real picker selection, search from both regions, mobile navigation and no failed modules or browser errors.');
}finally{await browser.close();}

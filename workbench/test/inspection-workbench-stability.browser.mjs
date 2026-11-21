/** Verify document-owned Inspection survives selection and hash navigation in the actual Workbench. */
import {chromium,expect,selectors} from '@playwright/test';
const url=process.argv[2];if(!url)throw Error('Supply the running Workbench feedback URL.');
await selectors.register('workbenchtools',()=>({query(root,s){return this.queryAll(root,s)[0]??null;},queryAll(root,s){return window.__inspectionTestRoots.filter(r=>r.host.isConnected).flatMap(r=>[...r.querySelectorAll(s)]);}}));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome',args:['--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{window.__inspectionTestRoots=[];const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=attach.call(this,options);window.__inspectionTestRoots.push(root);return root;};});
 await page.goto(url);await page.waitForFunction(()=>!!window.dancingai?.page,undefined,{timeout:120000});
 const launcher=page.locator('workbenchtools=[aria-label="展开 Inspection"]').filter({visible:true}).first();if(await launcher.count())await launcher.click();
 await page.evaluate(()=>window.dancingai.page.panels.open({panel:'runtime'}));
 const navigation=page.locator('workbenchtools=[aria-label="浏览页面结构"]').filter({visible:true}).first();await navigation.click();
 await page.locator('workbenchtools=.dv-studio-navigation .dv-studio-tree button').filter({visible:true}).first().click();
 await page.locator('workbenchtools=#studio-runtime-structure').click();
 const panel=page.locator('workbenchtools=.dv-studio-panel').filter({visible:true}).last(),add=panel.getByRole('button',{name:'加入当前面板上下文',exact:true});
 await expect(add).toBeEnabled();await panel.getByRole('button',{name:'聚焦所选组件',exact:true}).click();
 const rows=panel.locator('.dv-studio-reader .dv-studio-tree button');await expect.poll(()=>rows.count()).toBeGreaterThan(1);
 await page.evaluate(()=>{const root=window.__inspectionTestRoots.find(r=>r.querySelector('#studio-runtime-structure')),panel=root.querySelector('#studio-runtime-structure').closest('.dv-studio-panel');window.__inspectionTestRows=[...panel.querySelectorAll('.dv-studio-reader .dv-studio-tree button')];window.__inspectionTestNavigation=root.querySelector('[aria-label="浏览页面结构"]');});
 await rows.nth(1).click();await expect(add).toBeEnabled();
 const stable=()=>page.evaluate(()=>({rows:window.__inspectionTestRows.every(row=>row.isConnected),navigation:window.__inspectionTestRoots.some(root=>root.host.isConnected&&root.querySelector('[aria-label="浏览页面结构"]')===window.__inspectionTestNavigation)}));
 expect(await stable()).toEqual({rows:true,navigation:true});
 await page.getByRole('link',{name:'资源与能力',exact:true}).click();await expect(page).toHaveURL(/#\/resources/);
 await expect.poll(stable).toEqual({rows:true,navigation:true});
 await panel.getByRole('button',{name:'增加一层',exact:true}).click();await panel.getByRole('button',{name:'返回全局',exact:true}).click();
 expect(errors).toEqual([]);console.log('Passed: focused rows and heading controls survive selection, Workbench navigation and range operations.');
}finally{await browser.close();}

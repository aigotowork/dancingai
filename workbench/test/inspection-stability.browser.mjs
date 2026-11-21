// Preserve focused exploration while selecting details and operating the actual page.
import {chromium,expect} from '@playwright/test';
const url=process.argv[2];if(!url)throw Error('Supply the running Playground URL.');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome',args:['--no-sandbox']});
try {
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(url);
 await page.getByRole('button',{name:'浏览页面结构',exact:true}).click();
 await page.locator('.dv-studio-navigation .dv-studio-tree button').filter({visible:true}).first().click();
 await page.locator('#studio-runtime-structure').click();
 const panel=page.locator('.dv-studio-panel').filter({has:page.locator('#studio-runtime-structure')});
 await expect(panel.getByRole('button',{name:'加入当前面板上下文',exact:true})).toBeEnabled();
 await panel.getByRole('button',{name:'聚焦所选组件',exact:true}).click();
 const rows=panel.locator('.dv-studio-reader .dv-studio-tree button');await expect.poll(()=>rows.count()).toBeGreaterThan(1);
 await page.evaluate(()=>{
  const panel=document.querySelector('#studio-runtime-structure').closest('.dv-studio-panel');
  window.__stableRows=[...panel.querySelectorAll('.dv-studio-reader .dv-studio-tree button')];
  window.__stableNavigation=document.querySelector('[aria-label="浏览页面结构"]');
  window.__treeRemovals=0;window.__subjectLoading=0;
  new MutationObserver(records=>{window.__treeRemovals+=records.reduce((sum,r)=>sum+r.removedNodes.length,0);}).observe(panel.querySelector('.dv-studio-reader .dv-studio-tree'),{childList:true});
  new MutationObserver(()=>{if(panel.querySelector('.subject-heading strong').textContent.includes('读取中'))window.__subjectLoading++;}).observe(panel.querySelector('.subject-heading'),{subtree:true,childList:true,characterData:true});
 });
 await rows.nth(1).click();await expect(panel.getByRole('button',{name:'加入当前面板上下文',exact:true})).toBeEnabled();
 await page.getByRole('button',{name:'计数 0',exact:true}).click();
 await page.getByRole('button',{name:'计数 1',exact:true}).click();
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const result=await page.evaluate(()=>({rowsRetained:window.__stableRows.every(n=>n.isConnected),navigationRetained:window.__stableNavigation===document.querySelector('[aria-label="浏览页面结构"]'),removedTreeRows:window.__treeRemovals,subjectLoadingFlashes:window.__subjectLoading}));
 expect(result).toEqual({rowsRetained:true,navigationRetained:true,removedTreeRows:0,subjectLoadingFlashes:0});
 await panel.getByRole('button',{name:'增加一层',exact:true}).click();await panel.getByRole('button',{name:'返回全局',exact:true}).click();
 expect(errors).toEqual([]);console.log(JSON.stringify(result));
}finally{await browser.close();}

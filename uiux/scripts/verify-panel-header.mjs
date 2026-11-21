/** @aiPurpose Verify Panel identity alignment/typography on the actual catalogue consumer after the shared variant correction. */
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1660,height:1240}}),checks=[],observations=[],errors=[];
page.on('pageerror',error=>errors.push(error.message));
const board=page.locator('.product-catalogue');
try{
  await page.goto('http://127.0.0.1:6195/?system=product#product/catalogue');await board.waitFor();
  for(const [width,height] of [[1440,1000],[320,600]]){
    await board.evaluate((n,{width,height})=>{n.style.inlineSize=`${width}px`;n.style.blockSize=`${height}px`;},{width,height});
    await page.waitForFunction(()=>{const n=document.querySelector('.product-catalogue .hui-list-detail');return n.dataset.compact===String(n.getBoundingClientRect().width<760);});
    const state=await board.evaluate(n=>{
      const header=n.querySelector('.hui-detail-pane .hui-object-header'),body=n.querySelector('.hui-reader-body'),title=header.querySelector('h2'),footer=n.querySelector('.hui-reader-footer');
      return {padding:getComputedStyle(header).paddingLeft,title:getComputedStyle(title).fontSize,headerLeft:header.getBoundingClientRect().left+parseFloat(getComputedStyle(header).paddingLeft),bodyLeft:body.getBoundingClientRect().left+parseFloat(getComputedStyle(body).paddingLeft),pageTitle:getComputedStyle(n.querySelector('.hui-task-heading h1')).fontSize,footerBottom:footer.getBoundingClientRect().bottom,boardBottom:n.getBoundingClientRect().bottom};
    });
    const verify=(name,ok)=>{assert(ok,name);checks.push(name);console.log('PASS',name);};
    verify(`${width}-panel-title-is-subject-16`,state.title==='16px');
    verify(`${width}-panel-identity-aligns-with-reader-body-at-16px`,state.padding==='16px'&&Math.abs(state.headerLeft-state.bodyLeft)<1);
    verify(`${width}-page-title-keeps-24`,state.pageTitle==='24px');
    verify(`${width}-footer-remains-in-bounded-workspace`,state.footerBottom<=state.boardBottom+1);
    observations.push({width,height,...state});
    await board.screenshot({path:`uiux/evidence/catalogue/panel-header-${width}.png`});
  }
  assert.deepEqual(errors,[]);checks.push('no-runtime-errors');
}finally{await writeFile('uiux/evidence/catalogue/panel-header-results.json',JSON.stringify({checks,observations,errors,limits:'Shared Panel ObjectHeader variant only; application consumers and image actions remain integration-owned.'},null,2));await browser.close();}

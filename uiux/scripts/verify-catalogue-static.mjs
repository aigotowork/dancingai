/** @aiPurpose Load newly delivered catalogue scenes/assets from actual static output and operate a real narrow viewport. */
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('uiux/dist');
const server=createServer(async(request,response)=>{
  const pathname=decodeURIComponent(new URL(request.url,'http://localhost').pathname);
  const file=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
  if(!file.startsWith(root+sep)){response.writeHead(403).end();return;}
  try{response.setHeader('content-type',{'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png'}[extname(file)]??'application/octet-stream');response.end(await readFile(file));}catch{response.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const errors=[],checks=[];
const check=(name,ok)=>{assert(ok,name);checks.push(name);console.log('PASS',name);};
try{
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?system=product#product/catalogue`);
  const board=page.locator('.product-catalogue');await board.waitFor();
  await board.evaluate(n=>{n.style.inlineSize='390px';n.style.blockSize='700px';});
  await page.waitForFunction(()=>document.querySelector('.product-catalogue .hui-list-detail')?.dataset.compact==='true');
  check('static-scene-and-packaged-image-loaded',await board.locator('img').evaluate(n=>n.complete&&n.naturalWidth>0));
  await board.getByRole('tab',{name:'摘要',exact:true}).click();
  await board.getByRole('textbox',{name:'本地观察备注',exact:true}).fill('静态390视口保留');
  await board.getByRole('button',{name:'返回目录',exact:true}).click();
  check('true-390-viewport-return-focus',await board.locator('[aria-current="true"]').evaluate(n=>n===document.activeElement));
  await board.locator('[aria-current="true"]').click();
  check('true-390-viewport-reader-note-retained',await board.getByRole('textbox',{name:'本地观察备注',exact:true}).inputValue()==='静态390视口保留');
  await page.keyboard.press('Escape');
  const cap=page.locator('.product-capabilities');await cap.waitFor();
  const capTile=page.locator('.wb-canvas-tile').filter({has:cap});await capTile.getByRole('button',{name:'聚焦 目录、阅读器与能力事实',exact:true}).click();
  check('static-capability-block-and-methods-loaded',await cap.locator('.hui-panel').count()===3&&await cap.locator('table tbody tr').count()===2);
  await cap.getByRole('button',{name:'查询原回执',exact:true}).click();
  check('receipt-intent-leaves-unknown-presentation',await cap.getByText('结果未知（展示）',{exact:true}).isVisible());
  check('static-no-runtime-errors',errors.length===0);
}finally{
  await writeFile('uiux/evidence/catalogue/static-results.json',JSON.stringify({checks,errors,browser:browser.version(),limits:'New static catalogue/asset delivery and 390px UIUX viewport only; no domain writes.'},null,2));
  await browser.close();await new Promise(done=>server.close(done));
}

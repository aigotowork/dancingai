/** Real HTML tools on HTTP: readable shadow styles must not escape into screenshot clones. No remote writes. */
import {chromium,selectors} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const output=resolve(process.env.EXPERIENCE_EVIDENCE_DIR??'.local/lan-http/html-screenshot-final');await mkdir(output,{recursive:true});
await selectors.register('capture-shadow',()=>({query(root,s){return this.queryAll(root,s)[0]??null},queryAll(root,s){return (window.__shadows??[]).filter(r=>r.host.isConnected).flatMap(r=>[...r.querySelectorAll(s)])}}));
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE??'/usr/bin/google-chrome',ignoreDefaultArgs:['--hide-scrollbars']});
const result={status:'failed',checks:[],errors:[],writes:[]};let page;
try{
 for(const width of [1908,390]){
  const context=await browser.newContext({viewport:{width,height:962}});await context.addInitScript(()=>{window.__shadows=[];const a=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const s=a.call(this,o);__shadows.push(s);return s}});
  page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>result.errors.push(e.message));page.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname.endsWith('/feedback-service/create'))result.writes.push(r.postDataJSON())});
  const ui=s=>page.locator('capture-shadow='+s).filter({visible:true}), action=s=>ui('button[aria-label="'+s+'"]');
  await page.goto(process.env.EXPERIENCE_URL??'http://192.168.2.178:5432/?dancingai=true');await action('React / Runtime Inspection').waitFor();
  // A real browser/extension shadow boundary, not a changed business heading.
  // Both normal and adopted styles are local to it; the old clone leaked h1 globally.
  const before=await page.locator('#library-title').evaluate(e=>({font:getComputedStyle(e).font,rect:e.getBoundingClientRect().toJSON()}));
  await page.evaluate(()=>{
   const custom=document.createElement('screenshot-neighbor');custom.style.display='none';custom.attachShadow({mode:'open'}).innerHTML='<style>h1{font-size:9px}</style>';document.body.append(custom);
   const host=document.createElement('div');host.id='screenshot-shadow-witness';host.style.cssText='position:fixed;left:0;bottom:0;width:40px;height:24px';document.body.append(host);
   const shadow=host.attachShadow({mode:'open'});shadow.innerHTML='<style>h1{font-size:14px;line-height:14px;margin:0}span{color:rgb(34,55,89)}</style><span>local</span><div id="nested-shadow"></div>';
   const sheet=new CSSStyleSheet();sheet.replaceSync('span{background:rgb(218,237,251)}');shadow.adoptedStyleSheets=[sheet];shadow.querySelector('#nested-shadow').attachShadow({mode:'open'}).innerHTML='<style>h1{font-size:11px}</style><span>nested</span>';
  });
  const after=await page.locator('#library-title').evaluate(e=>({font:getComputedStyle(e).font,rect:e.getBoundingClientRect().toJSON()}));assert.deepEqual(after,before,'external shadow does not change live heading');
  const native=await page.locator('#library-title').screenshot({path:resolve(output,width+'-native-heading.png')});await page.screenshot({path:resolve(output,width+'-native-page.png')});
  if(await action('展开 Inspection').count())await action('展开 Inspection').click();await action('切换标准模式').click();await action('HTML Inspection').click();await action('选择 HTML 元素').click();await page.locator('#library-title').click();
  await ui('button').filter({hasText:/^读取截图$/}).click();await ui('img[alt="选中对象截图缩略图"]').waitFor();
  const images=await ui('[aria-label="已采集截图"] img').evaluateAll(es=>es.map(e=>({alt:e.alt,src:e.src})));
  assert.equal(images.length,3);for(let i=0;i<images.length;i++)await writeFile(resolve(output,width+'-'+i+'.'+(images[i].src.includes('image/webp')?'webp':'png')),Buffer.from(images[i].src.split(',')[1],'base64'));
  const comparison=await page.evaluate(async ({native,actual})=>{
   async function ink(src){const img=new Image();img.src=src;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const data=ctx.getImageData(0,0,c.width,c.height).data;let count=0,left=c.width,right=0,top=c.height,bottom=0;for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const i=(y*c.width+x)*4;if(data[i]<100&&data[i+1]<115&&data[i+2]<105){count++;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)}}return {width:c.width,height:c.height,count,left,right,top,bottom}}
   return {native:await ink(native),captured:await ink(actual)};
  },{native:'data:image/png;base64,'+native.toString('base64'),actual:images[0].src});
  assert(Math.abs(comparison.native.right-comparison.captured.right)<8,'heading width retained');assert(Math.abs(comparison.native.bottom-comparison.captured.bottom)<8,'both heading lines retained');assert(comparison.captured.count/comparison.native.count>.75,'full size heading ink retained');
  await ui('button').filter({hasText:/^添加到反馈$/}).click();
  const editor=ui('textarea[placeholder*="记下想法"]');await editor.waitFor();assert.match(await editor.inputValue(),/\[#1\]/);
  await page.screenshot({path:resolve(output,width+'-local-feedback-with-capture.png')});
  const finalFont=await page.locator('#library-title').evaluate(e=>getComputedStyle(e).font);assert.equal(finalFont,before.font);
  result.checks.push({width,before,comparison,images:images.map(({alt})=>alt),localReference:true});await context.close();
 }
 assert.deepEqual(result.errors,[]);assert.deepEqual(result.writes,[]);result.status='passed';
}catch(error){result.failure=error.stack;process.exitCode=1;if(page&&!page.isClosed())await page.screenshot({path:resolve(output,'failure.png')}).catch(()=>{});}
finally{await writeFile(resolve(output,'result.json'),JSON.stringify(result,null,2));await browser.close();console.log(JSON.stringify(result,null,2))}

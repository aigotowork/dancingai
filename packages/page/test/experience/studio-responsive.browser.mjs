/** Production Studio + nested DOM composer: selection, constrained widths, value disclosure and theme continuity. No service or feedback writes. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium} from 'playwright';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
const output=new URL('../../../../.local/studio-responsive/',import.meta.url);
const bundle=await build({entryPoints:[root+'packages/page/test/fixtures/studio-responsive.tsx'],bundle:true,write:false,format:'esm',platform:'browser',jsx:'automatic',target:'chrome120'});
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':'text/html');res.end(req.url==='/app.js'?bundle.outputFiles[0].text:'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Studio · 响应式实际组件</title><body><script type="module" src="/app.js"></script></body></html>');});
await new Promise(resolve=>server.listen(process.argv.includes('--preview')?6248:0,'0.0.0.0',resolve));
const url='http://127.0.0.1:'+server.address().port;
if(process.argv.includes('--preview'))console.log('Studio preview: http://192.168.2.178:'+server.address().port);
else {
 let browser;
 try {
  await mkdir(output,{recursive:true});
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome'});
  const page=await browser.newPage({viewport:{width:1000,height:900}}),errors=[],checks=[];
  page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
  await page.goto(url);await page.getByRole('button',{name:'选择长状态组件',exact:true}).waitFor();
  await page.getByLabel('反馈正文',{exact:true}).waitFor();
  const feedback=page.getByRole('region',{name:'反馈',exact:true});
  const header=feedback.locator('.dv-tool-heading');
  assert.equal(await feedback.locator('header').filter({visible:true}).count(),1);
  for(const name of ['新建草稿','反馈记录','专注写反馈','关闭反馈'])assert.equal(await header.getByRole('button',{name,exact:true}).count(),1);
  await page.getByLabel('反馈正文',{exact:true}).fill('主题和宽度变化后仍保留的草稿');
  const editor=await page.getByLabel('反馈正文',{exact:true}).elementHandle();
  const geometry=()=>page.evaluate(()=>{
   const root=window.studioFixture.shadow,shell=root.querySelector('.dv-tool-panels'),rect=shell.getBoundingClientRect();
   const nodes=[...root.querySelectorAll('[data-surface="runtime"] .hui-tool-mount,[data-surface="runtime"] .dv-studio-panel,[data-surface="runtime"] button')].filter(node=>node.getBoundingClientRect().width&&node.getBoundingClientRect().height&&!node.closest('dialog'));
   return {width:rect.width,overflow:nodes.filter(node=>{const r=node.getBoundingClientRect();return r.left<rect.left-1||r.right>rect.right+1;}).map(node=>({class:node.className,label:node.getAttribute('aria-label'),width:node.getBoundingClientRect().width})),readerScrollWidth:root.querySelector('.dv-studio-reader').scrollWidth,readerWidth:root.querySelector('.dv-studio-reader').clientWidth};
  });
  for(const width of [320,380,446]) {
   await page.evaluate(width=>window.studioFixture.shadow.querySelector('.dv-tool-panels').style.width=width+'px',width);
   await page.getByRole('button',{name:'取消选择',exact:true}).click();assert.deepEqual((await geometry()).overflow,[]);
   await page.getByRole('button',{name:'选择长状态组件',exact:true}).click();await page.getByRole('button',{name:'查看 槽位 2 详情',exact:true}).waitFor();
   const result=await geometry();assert.deepEqual(result.overflow,[],JSON.stringify(result));assert(result.readerScrollWidth<=result.readerWidth+1,JSON.stringify(result));
   await page.getByRole('button',{name:'查看 槽位 2 详情',exact:true}).click();
   const dialog=page.getByRole('dialog',{name:'槽位 2',exact:true});await dialog.waitFor();assert.match(await dialog.textContent(),/长状态数据/);await page.keyboard.press('Escape');
   await page.getByRole('tab',{name:'属性与状态',exact:true}).click();assert.deepEqual((await geometry()).overflow,[]);await page.getByRole('tab',{name:'概览',exact:true}).click();
   checks.push({width,...result});await page.screenshot({path:new URL('selected-'+width+'.png',output).pathname});
  }
  const before=await page.evaluate(()=>getComputedStyle(window.studioFixture.shadow.querySelector('.hui-root')).backgroundColor);
  await page.getByRole('button',{name:'切换主题',exact:true}).click();
  const after=await page.evaluate(()=>getComputedStyle(window.studioFixture.shadow.querySelector('.hui-root')).backgroundColor);assert.notEqual(after,before);
  const nestedThemes=await page.evaluate(()=>{const themes=[];function visit(root){for(const surface of root.querySelectorAll('.hui-root'))themes.push(surface.dataset.huiTheme);for(const node of root.querySelectorAll('*'))if(node.shadowRoot)visit(node.shadowRoot);}visit(window.studioFixture.shadow);return themes;});assert(nestedThemes.length>=3);assert(nestedThemes.every(theme=>theme==='dark'),JSON.stringify(nestedThemes));
  assert.equal(await page.getByLabel('反馈正文',{exact:true}).inputValue(),'主题和宽度变化后仍保留的草稿');assert(await editor.evaluate(node=>node.isConnected));
  await page.screenshot({path:new URL('dark.png',output).pathname});
  await page.getByRole('button',{name:'切换主题',exact:true}).click();
  await page.setViewportSize({width:320,height:760});assert.deepEqual((await geometry()).overflow,[]);
  await page.screenshot({path:new URL('viewport-320.png',output).pathname});
  await page.getByRole('button',{name:'反馈记录',exact:true}).click();
  const records=page.getByRole('region',{name:'反馈记录',exact:true});
  await records.getByRole('tab',{name:'草稿',exact:true}).waitFor();
  assert.match(await records.textContent(),/主题和宽度变化后仍保留的草稿/);
  await page.screenshot({path:new URL('records-drafts-320.png',output).pathname});
  await records.getByRole('tab',{name:'已发送',exact:true}).click();
  await records.getByRole('button',{name:/示例：按钮在窄面板中被裁切/}).click();
  const sent=records.getByLabel('已发送反馈正文',{exact:true});assert.match(await sent.inputValue(),/示例反馈/);
  await page.screenshot({path:new URL('records-sent-320.png',output).pathname});
  const bounded=await records.evaluate(node=>{const r=node.getBoundingClientRect();return [...node.querySelectorAll('button,textarea')].filter(item=>item.getBoundingClientRect().height).every(item=>{const b=item.getBoundingClientRect();return b.left>=r.left-1&&b.right<=r.right+1;});});assert(bounded);
  await page.keyboard.press('Escape');
  assert.equal(await page.getByLabel('反馈正文',{exact:true}).inputValue(),'主题和宽度变化后仍保留的草稿');assert(await editor.evaluate(node=>node.isConnected));
  assert.deepEqual(errors,[]);await writeFile(new URL('report.json',output),JSON.stringify({checks,theme:{before,after},draftRetained:true,errors},null,2));console.log(JSON.stringify({checks,theme:{before,after},errors,evidence:fileURLToPath(output)},null,2));
 } finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
}

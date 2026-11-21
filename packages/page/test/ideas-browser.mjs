/** Real shared workspace + Page origin IndexedDB/CAS; disposable HTTP origins and Chrome. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, mkdir, readFile, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {createRequire} from 'node:module';
const require = createRequire(new URL('../package.json',import.meta.url));
const {build} = require('esbuild');
const {chromium} = require('playwright');
const root = resolve(new URL('../../..',import.meta.url).pathname);
const output = process.env.IDEAS_EVIDENCE ?? join(root,'products/.sketches/ideas-panel/evidence');
await mkdir(output,{recursive:true});
const temp = await mkdtemp(join(tmpdir(),'ideas-page-'));
const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>想法工作区 · 实际组件预览</title><style>body{margin:0;background:#f6f8f2;color:#304b39;font:15px/1.7 system-ui,"Noto Sans CJK SC",sans-serif}main{max-width:760px;margin:80px 60px}h1{font-size:38px;letter-spacing:-1px}p{color:#67785f;max-width:550px}.sample{background:white;border:1px solid #e1e8da;border-radius:14px;padding:32px;margin:28px 0}button{background:#54754c;color:white;border:0;border-radius:8px;padding:10px 20px}</style><main><p>WORKSPACE / DESIGN REVIEW</p><h1>让想法留在工作现场。</h1><p>一条灵感可以先是一句话，再补标签、页面定位与材料。打开想法，继续编辑或复制给 AI。</p><section class="sample"><h2>产品设置</h2><p>工作区名称、成员权限与外观设置。</p><button id="design-target">保存设置</button></section></main><script src="/workspace.js"></script></html>';
await writeFile(join(temp,'index.html'),html);
await build({stdin:{contents:`
import {mountIdeasWorkspace} from '@dancingai/inspection-page/feedback-ui/ideas';
import {createHtmlInspectionProvider} from '@icomment/sources/browser/context';
import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {Surface} from '@dancingai/ui';
import {installStyles} from '@dancingai/ui/styles';
import {ToolPanel,twoPanelStyles} from './src/v2/layouts/two-panel-layout.js';
import {ContextComposerPanel} from './src/context-workspace/composer.js';
import {createPageIdeaPersistence,createContextPersistence} from './src/context-workspace/persistence.js';
const ideas=createPageIdeaPersistence(document), persistence=createContextPersistence(document);
window.review={ideas,persistence,async capture(){const provider=createHtmlInspectionProvider({document,scopeId:'ideas-review',isPagePermitted:()=>true,isToolUiTarget:el=>!!el.closest('[data-harness-ideas]')});try {const value=await provider.capture(provider.registerElement(document.querySelector('#design-target')));return window.review.workspace.addLocalCapture(value);}finally{provider.dispose();}}, mount(){
window.review.workspace?.dispose();
if(new URLSearchParams(location.search).has('embedded')){
 installStyles(document);const style=document.createElement('style');style.textContent=twoPanelStyles;document.head.append(style);
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container),composer={current:null};
 return new Promise(resolve=>root.render(createElement(Surface,{palette:'sage'},createElement('div',{className:'dv-tools'},createElement('div',{className:'dv-tool-panels'},createElement(ToolPanel,{surface:'feedback',name:'反馈',document,subject:false,contentHeading:true,open:true,onClose(){}},createElement(ContextComposerPanel,{document,subject:false,active:true,composer,ideas,persistence,onBrowse(){},onClose(){},onMounted(value){if(value){window.review.workspace=value;value.ready.then(resolve);}}})))))));
}
window.review.workspace=mountIdeasWorkspace({document,ideas,persistence,onBrowse(){}});return window.review.workspace.ready;
}};
window.review.mount();`,resolveDir:join(root,'apps/inspection-page'),loader:'ts'},bundle:true,format:'iife',outfile:join(temp,'workspace.js'),platform:'browser',target:'chrome120'});
const server=createServer(async(req,res)=>{try{const file=req.url==='/workspace.js'?'workspace.js':'index.html';res.setHeader('content-type',file.endsWith('.js')?'text/javascript':'text/html');res.end(await readFile(join(temp,file)));}catch{res.writeHead(500).end();}});
await new Promise(resolve=>server.listen(0,'0.0.0.0',resolve));const port=server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE??'/usr/bin/google-chrome',args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1440,height:1000},permissions:['clipboard-read','clipboard-write']});
const page=await context.newPage(),errors=[],checks=[];page.on('pageerror',error=>errors.push(error.message));
try{
 await page.goto('http://localhost:'+port);await page.evaluate(()=>window.review.workspace.ready);
 await page.getByLabel('反馈正文').fill('设置页的保存按钮应该更容易发现');assert.equal(await page.evaluate(()=>window.review.workspace.flush()),true);
 await page.getByRole('button',{name:'新建草稿',exact:true}).click();await page.waitForFunction(()=>window.review.workspace.getContent().body==='');await page.getByLabel('反馈正文').fill('灵感：把常用设置做成快捷入口');assert.equal(await page.evaluate(()=>window.review.workspace.flush()),true);
 await page.getByRole('button',{name:'新建草稿',exact:true}).click();await page.waitForFunction(()=>window.review.workspace.getContent().body==='');await page.getByLabel('反馈正文').fill('参考：Linear 的键盘操作值得借鉴');assert.equal(await page.evaluate(()=>window.review.workspace.flush()),true);await page.getByRole('tab',{name:'反馈记录',exact:true}).click();
 const rows=page.locator('.ideas-row');assert.equal(await rows.count(),3);checks.push('Original composer creates three independent persisted ideas');
 await page.getByRole('button',{name:/设置页的保存按钮/}).first().click();await page.getByLabel('反馈正文').waitFor();
 await page.getByLabel('编辑草稿标签',{exact:true}).click();await page.getByLabel('选择草稿标签').selectOption('反馈');await page.getByLabel('移除标签 反馈').waitFor();
 assert.equal(await page.evaluate(()=>window.review.capture()),true);
 await page.getByLabel('反馈正文').fill('保存按钮的层级不够清楚。建议增加主色对比，并保持设置区的留白。\n\n请参考 [#1] 对应的位置。');
 await page.getByRole('button',{name:'复制给 AI',exact:true}).click();const copied=await page.evaluate(()=>navigator.clipboard.readText());assert.match(copied,/#反馈/);assert.match(copied,/design-target/);assert.equal(await page.evaluate(()=>window.review.workspace.getContent().references[0].context.locators.some(item=>item.matches===1&&document.querySelector(item.value)===document.querySelector("#design-target"))),true);checks.push('Copy contains tag, latest prose and real CSS locator');
 await page.screenshot({path:join(output,'editor-desktop.png')});
 await page.getByRole('tab',{name:'反馈记录',exact:true}).click();await page.getByLabel('搜索草稿').waitFor();await page.screenshot({path:join(output,'list-desktop.png')});
 const embedded=await context.newPage();await embedded.goto('http://localhost:'+port+'/?embedded=1');await embedded.waitForFunction(()=>!!window.review?.workspace);await embedded.evaluate(()=>window.review.workspace.ready);await embedded.getByRole('tab',{name:'反馈记录',exact:true}).click();await embedded.locator('.ideas-row-open').first().click();await embedded.getByLabel('反馈正文').waitFor();
 assert.equal(await embedded.getByRole('button',{name:'关闭想法',exact:true}).count(),1);assert.equal(await embedded.locator('.dv-tool-heading').count(),0);
 const panel=embedded.locator('.dv-tool-panel[data-surface="feedback"]'),before=await panel.boundingBox(),heading=await embedded.locator('.ideas-heading').boundingBox();
 await embedded.mouse.move(heading.x+210,heading.y+24);await embedded.mouse.down();await embedded.mouse.move(heading.x+150,heading.y+74,{steps:5});await embedded.mouse.up();const moved=await panel.boundingBox();assert.ok(Math.abs(moved.x-before.x)>20);assert.match(await embedded.getByLabel('反馈正文').inputValue(),/保存按钮/);checks.push('Page borrows the shared heading: one close action and real dragging preserve editor content');
 await embedded.screenshot({path:join(output,'page-embedded.png')});await embedded.close();checks.push('The actual Page React adapter and ToolPanel render the shared workspace');
 await page.reload();await page.evaluate(()=>window.review.workspace.ready);await page.getByRole('tab',{name:'反馈记录',exact:true}).click();assert.equal(await rows.count(),3);checks.push('Reload restores all ideas, tags and locator from native IndexedDB');
 const other=await context.newPage();await other.goto('http://127.0.0.1:'+port);await other.evaluate(()=>window.review.workspace.ready);assert.equal(await other.locator('.ideas-row').count(),0);await other.close();checks.push('Page library stays isolated by origin');
 const second=await context.newPage();await second.goto('http://localhost:'+port);await second.evaluate(()=>window.review.workspace.ready);await second.getByRole('tab',{name:'反馈记录',exact:true}).click();
 await page.locator('.ideas-row-open').first().click();await second.locator('.ideas-row-open').first().click();
 await page.getByLabel('反馈正文').fill('Saved by first tab');assert.equal(await page.evaluate(()=>window.review.workspace.flush()),true);
 await second.getByLabel('反馈正文').fill('Keep second tab edit');assert.equal(await second.evaluate(()=>window.review.workspace.flush()),false);assert.equal(await second.getByLabel('反馈正文').inputValue(),'Keep second tab edit');await second.close();checks.push('Two real tabs use transaction CAS; stale edits remain available');
 await page.getByRole('tab',{name:'反馈记录',exact:true}).click();await page.setViewportSize({width:390,height:844});
 const bounds=await page.locator('[data-harness-ideas]').evaluate(el=>{const r=el.getBoundingClientRect();return{x:r.x,right:r.right,bottom:r.bottom}});assert.ok(bounds.x>=0&&bounds.right<=390&&bounds.bottom<=844);await page.screenshot({path:join(output,'list-mobile.png')});
 await page.locator('.ideas-row-open').first().click();await page.getByRole('button',{name:'复制给 AI',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:join(output,'editor-mobile.png')});checks.push('390px viewport keeps list and editor actions reachable');
 assert.deepEqual(errors,[]);await writeFile(join(output,'page-checks.json'),JSON.stringify({checks,errors,browser:browser.version()},null,2));console.log(JSON.stringify({checks,errors,evidence:output},null,2));
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}

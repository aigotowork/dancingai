/** Finite production self-use proof: canonical UI captures this Workbench Document. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,access} from 'node:fs/promises';
import {chromium,selectors} from '@playwright/test';
const out='workbench/feedback-preview/evidence/self';await mkdir(out,{recursive:true});
try {await access(out+'/original-receipt.json');throw new Error('Original self-feedback receipt already exists; use read-self.mjs and verify-self-lifecycle.mjs without replaying writes.');} catch(error) {if(error.code!=='ENOENT')throw error;}
const state=JSON.parse(await readFile('/tmp/workbench-feedback-real-state.json','utf8'));
await selectors.register('self',()=>({query(root,s){return this.queryAll(root,s)[0]??null;},queryAll(root,s){return window.__selfRoots.filter(root=>{let host=root.host;while(host){if(host.matches('[data-dancingai-page-tools]'))return host.isConnected;host=host.getRootNode().host;}return false;}).flatMap(root=>[...root.querySelectorAll(s)]);}}));
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1440,height:1000}});
// Observe closed roots without changing their mode or installing any renderer hook.
await context.addInitScript(()=>{window.__selfRoots=[];const original=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=original.call(this,options);window.__selfRoots.push(root);return root;};});
const page=await context.newPage(),requests=[],responses=[],errors=[];
page.on('pageerror',e=>errors.push(String(e)));page.on('request',r=>{if(r.method()==='POST')requests.push({url:r.url(),body:r.postDataJSON()});});page.on('response',async r=>{if(r.request().method()==='POST')try{responses.push({url:r.url(),body:await r.json()});await writeFile(out+'/write-replies.json',JSON.stringify({requests,responses},null,2));}catch{}});
const visible=s=>page.locator('self='+s).filter({visible:true});
const click=label=>visible(`[aria-label="${label}"]`).first().click();
const textButton=text=>visible('button').filter({hasText:new RegExp('^'+text+'$')}).first();
async function dump(){await writeFile(out+'/visible.txt',(await visible('button,input,textarea,p,h2,h3,[role=status]').evaluateAll(ns=>ns.map(n=>n.tagName+' '+(n.getAttribute('aria-label')??'')+' '+n.textContent).join('\n'))));}
try{
 await page.goto(state.service);await page.locator('[data-ui-block="feedback-subject"] h2').waitFor();await visible('nav [aria-label="展开 Inspection"]').first().waitFor();
 await page.getByRole('textbox',{name:'回复原意见'}).fill('Self-use preservation check: unsent original reply draft.');
 await click('展开 Inspection');await click('React / Runtime Inspection');await click('浏览页面结构');await textButton('FeedbackSubject').click();
 await visible('.dv-studio-source, .dv-studio-reader').first().waitFor();await dump();await page.screenshot({path:out+'/component-wide.png'});
 await click('保存与引用');await textButton('保存上下文').click();await visible('[aria-label="上下文读取地址"]').waitFor({timeout:30000});await textButton('添加已保存引用到反馈').click();await dump();
 const contextLocation=await visible('[aria-label="上下文读取地址"]').inputValue();await writeFile(out+'/context-location.txt',contextLocation);
 await page.keyboard.press('Escape');await click('截图并预览');await visible('img[alt="当前对象截图"]').waitFor({timeout:30000});await click('页面');await visible('img[alt="页面截图"]').waitFor({timeout:30000});const image=await visible('img[alt="页面截图"]').getAttribute('src');await writeFile(out+(image.startsWith('data:image/webp;')?'/workbench-page.webp':'/workbench-page.png'),Buffer.from(image.split(',')[1],'base64'));await click('加入反馈');
 await dump();
 if(process.env.SELF_PREPARE_ONLY){console.log('Prepared real Context and PNG; see visible.txt.');}else{
 const body=visible('textarea[aria-label="想法正文"]');await body.fill('Workbench self-use: canonical inspection toolbar overlaps the connection controls when expanded at 1440px. Captured the real FeedbackSubject component and current Workbench page; preserve discoverable connection actions while inspecting.');await dump();
 const returned=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/feedback-service/submit'));await visible('button[aria-label="提交反馈"]').click();const receipt=await(await returned).json();await writeFile(out+'/original-receipt.json',JSON.stringify(receipt,null,2));console.log('Submitted; original receipt frozen.');
 }
 await writeFile(out+'/ui-capture.json',JSON.stringify({state:{pid:state.pid,root:state.root,candidate:state.candidate,service:state.service},contextLocation,errors,requests,responses},null,2));
}catch(error){await dump().catch(()=>{});await page.screenshot({path:out+'/failure.png'}).catch(()=>{});await writeFile(out+'/failure.json',JSON.stringify({error:String(error),stack:error.stack,requests,responses,errors},null,2));throw error;}finally{await browser.close();}

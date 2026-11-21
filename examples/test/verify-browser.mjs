import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium, selectors} from 'playwright';
import {openFeedbackClient} from '@dancingai/api/feedback';
await selectors.register('shadow', () => ({query(r,s) {return this.queryAll(r,s)[0]??null;}, queryAll(r,s) {return (window.__roots??[]).filter(r=>r.host.isConnected).flatMap(r=>[...r.querySelectorAll(s)]);}}));
const endpoint = 'http://127.0.0.1:8834/dancingai/';
const descriptor = await fetch(endpoint+'service.json', {headers:{origin:'http://127.0.0.1:5436'}});
assert.equal(descriptor.headers.get('access-control-allow-origin'),'http://127.0.0.1:5436');
assert.equal((await fetch(endpoint+'service.json',{headers:{origin:'http://127.0.0.1:5999'}})).status,403);
const artifact = await fetch(endpoint+'dancingai.js');
assert.equal(artifact.status,200);assert.match(artifact.headers.get('content-type'),/javascript/);
assert.equal((await fetch(endpoint+'missing.js')).status,404);
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome'});
try {
  for (const [mode,port] of [['script',5436],['injected',5437]]) {
    const page = await browser.newPage(); const errors=[];
    page.on('pageerror', error=>errors.push(error.message));
    await page.addInitScript(()=>{window.__roots=[];const original=Element.prototype.attachShadow;Element.prototype.attachShadow=function(options){const root=original.call(this,options);window.__roots.push(root);return root;};});
    const pageUrl=`http://127.0.0.1:${port}/`; await page.goto(pageUrl);
    if (mode==='injected') {
      // Execute the exact userscript with its platform API mapped to page-world DOM insertion.
      await page.evaluate(source=>{window.GM_addElement=(parent,tag,attrs)=>{const element=document.createElement(tag);for(const [key,value] of Object.entries(attrs))element.setAttribute(key,value);parent.append(element);return element;};(0,eval)(source);},await readFile(new URL('../userscript/dancingai.user.js',import.meta.url),'utf8'));
    }
    await page.locator('shadow=button[aria-label="展开 Inspection"]').click();
    await page.locator('shadow=button[aria-label="反馈"]').click();
    await page.locator('shadow=button[aria-label="新建草稿"]').click();
    const marker=`[Browser verification ${mode} ${Date.now()}]`;
    await page.locator('shadow=textarea[aria-label="反馈正文"]').fill(marker);
    const response=page.waitForResponse(r=>r.url().endsWith('/feedback-service/create')&&r.request().method()==='POST');
    await page.locator('shadow=button').filter({hasText:/^发送反馈$/}).click();
    const result=await (await response).json(); assert.equal(result.state,'saved');
    const client=await openFeedbackClient({endpoint});const record=await client.readFeedback({spaceId:result.spaceId,feedbackId:result.feedbackId});
    assert.ok(JSON.stringify(record).includes(marker));assert.ok(JSON.stringify(record).includes(pageUrl));assert.deepEqual(errors,[]);
    assert.equal(await page.evaluate(()=>document.querySelector('script[data-endpoint]').dancingai.mode),'local');
    if (mode==='script') {
      const lifecycle=await page.evaluate(async endpoint=>{
        const original=document.querySelector('script[data-endpoint]').dancingai;
        const second=window.DancingAI.mount({endpoint});await second.ready;
        let conflict=false, runtimeRejected=false;
        try {window.DancingAI.mount({endpoint:endpoint+'other/'});} catch {conflict=true;}
        try {window.DancingAI.mount({endpoint,mode:'runtime'});} catch {runtimeRejected=true;}
        original.dispose();original.dispose();second.open();
        const retained=window.__roots.some(root=>root.host.isConnected);
        second.dispose();await Promise.resolve();
        const released=window.__roots.every(root=>!root.host.isConnected);
        const replacement=window.DancingAI.mount({endpoint});await replacement.ready;replacement.dispose();
        return {conflict,runtimeRejected,retained,released};
      },endpoint);
      assert.deepEqual(lifecycle,{conflict:true,runtimeRejected:true,retained:true,released:true});
    }
    console.log(JSON.stringify({mode,saved:true,pageUrlRetained:true,readBack:true}));await page.close();
  }
} finally {await browser.close();}

/** Read-only live coverage audit. Preserve running product/data while diagnosing composition. */
import {readFile,writeFile} from 'node:fs/promises';import {chromium,expect} from '@playwright/test';
const state=JSON.parse(await readFile(process.env.PREVIEW_STATE??'/tmp/workbench-redesign-nime-preview.json','utf8')),base=process.env.EVIDENCE_DIR??'workbench/evidence/assembly/coverage-repair';
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--no-proxy-server']});
const pages=['overview','feedback','contexts','inspection','files','history','recovery','resources','connections'],audit=[];
try{for(const profile of ['service','local']){const page=await browser.newPage({viewport:{width:Number(process.env.VIEWPORT_WIDTH??1440),height:Number(process.env.VIEWPORT_HEIGHT??1000)}}),errors=[],failed=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)failed.push({url:r.url(),status:r.status()});});
for(const area of pages){await page.goto(profile==='service'?state.service+'#/'+(area==='inspection'?'service-inspection':area)+'?space=assembly':state.local+'/'+area);await expect(page.locator('.hui-shell-main')).toBeVisible();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
if(profile==='service'){
 if(area==='overview')await expect(page.locator('.product-stat-value').first()).toHaveText(/\d/);
 if(area==='feedback')await expect(page.locator('.hui-queue-item').first()).toBeVisible();
 if(area==='contexts')await expect(page.locator(Number(process.env.VIEWPORT_WIDTH??1440)<900?'.hui-collection-row':'.hui-media-frame img').first()).toBeVisible();
 if(area==='inspection')await expect(page.locator('.product-native-task .hui-status-indicator').first()).toContainText('已连接');
}else{
 if(area==='feedback'||area==='history'||area==='recovery')await expect(page.locator('.hui-collection-row').first()).toBeVisible();
 if(area==='files')await expect(page.getByText('review.md',{exact:true}).first()).toBeVisible();
}

await page.screenshot({path:`${base}/${process.env.AUDIT_PREFIX??'before'}-${profile}-${area}.png`});const value=await page.evaluate(()=>({url:location.href,sheets:[...document.styleSheets].map(s=>s.href??'inline'),heading:[...document.querySelectorAll('h1,h2,h3')].map(n=>({text:n.textContent,font:getComputedStyle(n).fontSize,margin:getComputedStyle(n).margin})),canonical:['hui-task-page','hui-workspace','hui-subject-layout','hui-queue-item','hui-panel','hui-object-header','hui-relation-link'].map(c=>[c,document.querySelectorAll('.'+c).length]),legacyTokens:['--wb-panel','--wb-section','--wb-gap','--wb-title','--hui-space-section'].map(k=>[k,getComputedStyle(document.querySelector('.hui-root')).getPropertyValue(k)]),unbounded:document.documentElement.scrollWidth>innerWidth}));audit.push({profile,area,...value});await writeFile(`${base}/${process.env.AUDIT_PREFIX??'before'}-${profile}-${area}.json`,JSON.stringify({value,aria:await page.locator('body').ariaSnapshot()},null,2));}
await writeFile(`${base}/${profile}-errors.json`,JSON.stringify({errors,failed},null,2));await page.close();}await writeFile(`${base}/${process.env.AUDIT_PREFIX??'before'}-audit.json`,JSON.stringify(audit,null,2));console.log(JSON.stringify(audit.map(({profile,area,canonical,legacyTokens})=>({profile,area,canonical,legacyTokens})),null,2));}finally{await browser.close();}

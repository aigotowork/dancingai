import {chromium,selectors} from 'playwright';
import {openFeedbackClient} from '@dancingai/api/feedback';
await selectors.register('shadow',()=>({query(r,s){return this.queryAll(r,s)[0]??null},queryAll(r,s){return (window.__roots??[]).filter(r=>r.host.isConnected).flatMap(r=>[...r.querySelectorAll(s)])}}));
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome'});
try {for(const mode of process.argv.slice(2)){
 const readingOrigin=process.env.READING_ROOM_ORIGIN??'http://127.0.0.1:5432';
 const configs={
  vite:{pageUrl:readingOrigin+'/',endpoint:readingOrigin+'/dancingai/',title:'ReadingRoom'},
  node:{pageUrl:'http://127.0.0.1:5433/',endpoint:'http://127.0.0.1:5433/dancingai/',title:'Counter'},
  next:{pageUrl:'http://127.0.0.1:5435/',endpoint:'http://127.0.0.1:5435/dancingai/',title:'Counter'},
  standalone:{pageUrl:'http://127.0.0.1:5434/',endpoint:'http://127.0.0.1:8834/dancingai/',title:'Counter'},
 };
 if(!configs[mode])throw Error('Select vite, node, next or standalone');
 const {pageUrl,endpoint,title}=configs[mode];
 const p=await b.newPage({viewport:{width:1440,height:1000}});const errors=[];p.on('pageerror',e=>errors.push(e.stack));p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))errors.push(m.text())});
 await p.addInitScript(()=>{window.__roots=[];const orig=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const r=orig.call(this,o);window.__roots.push(r);return r}});
 await p.goto(pageUrl,{timeout:180000});if(mode!=='vite')await p.getByRole('button',{name:'Count 0',exact:true}).click();
 await p.locator('shadow=button[aria-label="展开 Inspection"]').waitFor({timeout:60000});await p.locator('shadow=button[aria-label="展开 Inspection"]').click();
 await p.locator('shadow=button[aria-label="React / Runtime Inspection"]').filter({visible:true}).click();
 await p.locator('shadow=button[aria-label="全部深度"]').click();
 for(let i=0;i<15&&!await p.locator(`shadow=button[title="${title}"]`).count();i++) {const e=p.locator('shadow=button[aria-label="展开"]').filter({visible:true});if(!await e.count())break;await e.first().click();}
 await p.locator(`shadow=button[title="${title}"]`).click();
 await p.locator('shadow=[aria-label="Hook 状态"]').waitFor();
 const hooks=await p.locator('shadow=[aria-label="Hook 状态"]').innerText();if(mode!=='vite'&&(!hooks.includes('count')||!hooks.includes('1')))throw Error('Hook/source instrumentation missing: '+hooks);
 await p.locator('shadow=button').filter({hasText:/^添加到反馈$/}).filter({visible:true}).click();await p.waitForTimeout(5000);
 const editor=p.locator('shadow=textarea[aria-label="反馈正文"]');const marker=`[Four modes verification ${mode} ${Date.now()}]`;await editor.fill(marker+' '+await editor.inputValue());
 const saved=p.waitForResponse(r=>r.url().endsWith('/feedback-service/create')&&r.request().method()==='POST');
 await p.locator('shadow=button').filter({hasText:/^提交反馈$/}).filter({visible:true}).click();const result=await(await saved).json();if(result.state!=='saved')throw Error(JSON.stringify(result));
 const client=await openFeedbackClient({endpoint});const record=await client.readFeedback({spaceId:result.spaceId,feedbackId:result.feedbackId});const text=JSON.stringify(record);if(!text.includes(marker)||!text.includes(pageUrl)||!text.includes(title))throw Error('Record incomplete');
 const admin=await b.newPage();await admin.goto(endpoint+'ui/#/feedback?'+new URLSearchParams({space:result.spaceId,feedback:result.feedbackId}));await admin.getByText(marker,{exact:false}).first().waitFor({timeout:30000});
 console.log(JSON.stringify({mode,result,hookCount:true,readBack:true,admin:true,errors}));await p.close();await admin.close();
}}finally{await b.close()}

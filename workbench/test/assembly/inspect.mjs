import {readFile,writeFile}from'node:fs/promises';
import {chromium}from'@playwright/test';
const state=JSON.parse(await readFile('/tmp/workbench-redesign-nime-preview.json','utf8'));
const b=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
try{for(const [name,url]of [['service',state.service+'#/feedback?'+new URLSearchParams({space:'assembly',feedback:state.feedbackIds[0]})],['local',state.local+'/files?source=review&path=review.md']]){
const p=await b.newPage({viewport:{width:1440,height:1000}});const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(url);await p.waitForTimeout(1800);await p.screenshot({path:`workbench/evidence/assembly/${name}-initial.png`});await writeFile(`workbench/evidence/assembly/${name}-initial.txt`,await p.locator('body').ariaSnapshot());console.log(JSON.stringify({name,errors,url:p.url(),text:(await p.locator('body').innerText()).slice(0,2000)}));await p.close();}}finally{await b.close();}

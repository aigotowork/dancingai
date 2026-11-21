/** Verify the public Page button presentation slot reaches the original local effects. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {chromium,expect} from '@playwright/test';
import {openLocalFeedbackClient} from '@dancingai/api/local-feedback';
const state=JSON.parse(await readFile('/tmp/workbench-redesign-nime-preview.json','utf8'));
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--no-proxy-server']}),page=await browser.newPage({viewport:{width:390,height:600}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(30000);
let client;
try{
 await page.goto(state.local+'/reviews?'+new URLSearchParams({workspace:state.sourceRoot,directory:'.',address:state.localFeedback,target:'review.md',source:'review'}));
 await expect(page.locator('.local-subject-heading h2')).toContainText('请核对 review.md');const body='canonical按钮的真实本地回复 · '+Date.now();await page.getByRole('textbox',{name:'回复原意见',exact:true}).fill(body);await page.getByRole('button',{name:'保存回复',exact:true}).click();await expect(page.getByRole('heading',{name:'回复已保存',exact:true})).toBeVisible();
 const connection=await openLocalFeedbackClient({origin:state.local,clientOrigin:state.local});client=await connection.bind({rootId:connection.session.roots.find(r=>r.workspace===state.sourceRoot).rootId,directory:'.'});
 const replies=(await client.discussion({address:state.localFeedback})).responses.items.filter(r=>r.read.state==='valid'&&r.read.record.content===body);assert.equal(replies.length,1);
 await page.getByRole('button',{name:'处理与人工核对',exact:true}).click();const handling=page.getByRole('dialog',{name:'处理声明与独立人工复核',exact:true});await handling.getByRole('button',{name:'读取核对依据',exact:true}).click();await handling.getByLabel('记录人',{exact:true}).fill('隔离产品验收');await handling.getByLabel('处理或核对说明',{exact:true}).fill('通过原Page处理调用保留依据，复核仍需独立执行。');await handling.getByRole('button',{name:'报告已处理',exact:true}).click();await expect(handling).toContainText('处理记录与状态均已保存');
 await page.screenshot({path:'workbench/evidence/assembly/local-canonical-handling.png'});await writeFile('workbench/evidence/assembly/local-canonical-buttons.json',JSON.stringify({status:'pass',checks:['390×600 canonical Button forwarded one real reply; independent original client reread found exactly one record','canonical Button forwarded the existing Page report-handling operation; separate human verification remains independent'],reply:{body,count:replies.length},errors,preview:state},null,2));assert.deepEqual(errors,[]);console.log('PASS canonical local reply and report through original Page caller; no page errors');
}finally{await client?.revoke({});await browser.close();}

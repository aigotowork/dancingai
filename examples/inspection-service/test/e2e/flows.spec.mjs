import {test, expect} from 'playwright/test';
import {readFile} from 'node:fs/promises';
import {prepare, open, pick, ui, journey} from './support.mjs';
import {discoverFeedbackService, openFeedbackClient} from '@dancingai/api/feedback';
test.beforeEach(async ({page}) => prepare(page));
const button = (page, name) => ui(page).tools.getByRole('button', {name, exact:true});
async function standard(page) {await button(page,'切换标准模式').click();}
async function noPick(page) {await expect(ui(page).tools).toHaveAttribute('data-picking','false');}
async function reopen(page) {await button(page,'收起 Inspection').click(); await button(page,'展开 Inspection').click(); await noPick(page);}
async function compact(page) {
 await standard(page); await button(page,'HTML Inspection').click(); const panel=ui(page).html;
 await panel.getByRole('button',{name:'收起HTML Inspection',exact:true}).click();
 await expect(panel).toHaveAttribute('data-compact','true');
 await expect(panel.getByRole('button',{name:'显示结构轮廓',exact:true})).toHaveAttribute('aria-pressed','false');
 await panel.getByRole('button',{name:'选择 HTML 元素',exact:true}).click(); await page.keyboard.press('Escape'); await noPick(page);
 await panel.getByRole('button',{name:'展开HTML Inspection',exact:true}).click();
}
test('comment-roundtrip 完整评论与后台闭环', async ({page, context, baseURL}, info) => {
 const j=journey(page,info,'comment-roundtrip');
 const marker='E2E '+process.env.E2E_RUN_ID, comment=marker+'：请核对这两个页面元素的展示与交互。';
 const reply=marker+'：后台已核实并回复。', filename='e2e-original.txt', material='Original material '+marker+'\n原始材料字节必须一致。\n';
 let admin, feedbackId, management;
 try {
 await open(page);
 await j.step('select',async()=>{
  await pick(page,page.getByRole('heading',{name:'团队项目',exact:true})); await expect(ui(page).body).toHaveValue(/\[#1\]/);
  await pick(page,page.getByRole('heading',{name:'创建项目',exact:true})); await expect(ui(page).body).toHaveValue(/\[#2\]/);
 });
 await j.step('compose',async()=>{
  await standard(page); const body=ui(page).body; await body.fill((await body.inputValue())+'\n'+comment);
  await page.locator('tools=button[aria-label="编辑想法标题"]').click(); await page.locator('tools=input[aria-label="想法标题"]').fill(marker); await page.keyboard.press('Enter');
  const chooser=page.waitForEvent('filechooser'); await page.locator('tools=button[aria-label="上传文件"]').click(); await (await chooser).setFiles({name:filename,mimeType:'text/plain',buffer:Buffer.from(material)});
  await expect(page.locator('tools=summary').filter({hasText:filename})).toBeVisible();
 });
 await button(page,'切换精简模式').click();
 await j.step('save',async()=>{
  await expect(ui(page).tools.getByText('反馈服务已连接',{exact:true})).toBeVisible();
  await expect(ui(page).tools.getByRole('link',{name:'打开反馈管理页',exact:true})).toBeVisible();
  await button(page,'发送反馈').click();
  await expect(ui(page).tools.getByText('反馈已保存；本地想法仍保留。',{exact:true})).toBeVisible();
  management=await ui(page).tools.getByRole('link',{name:'在管理页打开反馈',exact:true}).getAttribute('href');
  feedbackId=new URLSearchParams(new URL(management,baseURL).hash.split('?')[1]).get('feedback'); expect(feedbackId).toBeTruthy();
  j.value.facts={marker,feedbackId,management:new URL(management,baseURL).href,spaceId:'review',filename};
 });
 admin=await context.newPage(); j.observe(admin);
 await j.step('manage',async()=>{
  await admin.goto(management); await expect(admin.getByRole('region',{name:'原反馈要求'})).toContainText(comment);
  await expect(admin.getByRole('region',{name:'原反馈要求'})).toContainText('[#1]');
  await expect(admin.getByRole('region',{name:'原反馈要求'})).toContainText('[#2]');
  await expect(admin.getByRole('heading',{name:marker,exact:true})).toBeVisible();
 },admin);
 await j.step('reply',async()=>{
  await admin.getByRole('textbox',{name:'回复原意见',exact:true}).fill(reply); await admin.getByRole('button',{name:'保存回复',exact:true}).click();
  await expect(admin.getByLabel('原操作结果',{exact:true}).getByText('回复已保存',{exact:true})).toBeVisible();
  await admin.reload(); await expect(admin.getByText(reply,{exact:true})).toBeVisible(); await admin.getByText(reply,{exact:true}).scrollIntoViewIfNeeded();
 },admin);
 await j.step('material',async()=>{
  await admin.getByRole('button',{name:/^附件 · /}).click();
  const attachment=admin.locator('.service-attachment').filter({hasText:filename}); await expect(attachment).toBeVisible();
  await attachment.getByRole('button',{name:'读取材料',exact:true}).click();
  const download=admin.waitForEvent('download'); await attachment.getByRole('link',{name:'下载原材料',exact:true}).click();
  expect((await readFile(await (await download).path())).toString('utf8')).toBe(material);
  const endpoint=baseURL+'/team/tools/inspect/'; const discovery=await discoverFeedbackService({endpoint});
  const client=await openFeedbackClient({endpoint,serverId:discovery.server.id,expectedActorId:discovery.actor.id});
  const read=await client.readFeedback({spaceId:'review',feedbackId});
  expect(JSON.stringify(read.record)).toContain(comment);
  const replies=read.discussion.responses.items.filter(item=>item.read.state==='valid'&&JSON.stringify(item.read.record).includes(reply));
  expect(replies).toHaveLength(1); j.value.facts.sdkReplyCount=replies.length; j.value.facts.downloadBytes=Buffer.byteLength(material);
 },admin);
 expect(j.value.errors).toEqual([]);
 } finally {await j.finish();}
});
test('desktop-state 桌面退出与模式切换', async ({page},info)=>{
 const j=journey(page,info,'desktop-state'); const draft='E2E 切换保留草稿';
 try {await open(page);
 await j.step('cancel',async()=>{await ui(page).body.fill(draft); await button(page,'选择 HTML 元素').click(); await page.keyboard.press('Escape'); await noPick(page); await expect(ui(page).body).toHaveValue(draft);});
 await j.step('reopen',async()=>{await ui(page).comment.locator(':scope > header').getByRole('button',{name:'关闭想法',exact:true}).click(); await expect(ui(page).body).toBeHidden(); await reopen(page); await expect(ui(page).body).toHaveValue(draft);});
 await j.step('compact',async()=>compact(page));
 await j.step('lightweight',async()=>{
  await button(page,'切换精简模式').click(); await expect(ui(page).html).toBeHidden(); await expect(ui(page).body).toHaveValue(draft); await noPick(page);
  await expect(page.locator('[data-dancingai-overlay-root="html-selection"]')).toHaveCount(0);
  const header=ui(page).comment.locator(':scope > header'); const before=await header.boundingBox(); await header.focus(); const dx=before.x>=20?-20:20; await page.keyboard.press(dx<0?'ArrowLeft':'ArrowRight'); await expect.poll(async()=>(await header.boundingBox()).x).toBe(before.x+dx);
  await expect(header.getByRole('button',{name:'关闭想法',exact:true})).toBeVisible();
 });
 await j.step('local-save',async()=>{
  await ui(page).tools.locator('summary').filter({hasText:'连接与保存设置'}).click();await button(page,'断开反馈服务').click();
  await expect(button(page,'保存到本地')).toBeVisible();const writes=j.value.effects.length;
  await button(page,'保存到本地').click();await expect(ui(page).body).toBeHidden();
  await button(page,'评论与已有想法').click();await expect(page.locator('tools=button').filter({hasText:draft})).toBeVisible();
  expect(j.value.effects.length).toBe(writes);
 }); expect(j.value.errors).toEqual([]);
 }finally{await j.finish();}
});
test('mobile-state 窄屏选择与恢复',async({page},info)=>{
 await page.setViewportSize({width:390,height:844}); const j=journey(page,info,'mobile-state'); let draft;
 try{await open(page);
 await j.step('select',async()=>{await pick(page,page.getByRole('heading',{name:'创建项目',exact:true})); await expect(ui(page).body).toHaveValue(/\[#1\]/); draft=(await ui(page).body.inputValue())+'\n窄屏意见'; await ui(page).body.fill(draft); const b=await ui(page).comment.locator(':scope > header').boundingBox(); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x+b.width).toBeLessThanOrEqual(390); expect(b.y+b.height).toBeLessThanOrEqual(844);});
 await j.step('details',async()=>compact(page));
 await j.step('restore',async()=>{await button(page,'切换精简模式').click(); await ui(page).comment.locator(':scope > header').getByRole('button',{name:'关闭想法',exact:true}).click(); await reopen(page); await expect(ui(page).body).toHaveValue(draft);}); expect(j.value.errors).toEqual([]);
 }finally{await j.finish();}
});

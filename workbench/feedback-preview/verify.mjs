/** Browser checks for current Feedback composition. All effects stay in the typed fixture. */
import assert from 'node:assert/strict';
import {mkdir, mkdtemp, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium, expect} from '@playwright/test';

const base = process.env.CONTROLLED_ORIGIN ?? 'http://127.0.0.1:6267';
const out = process.env.EVIDENCE_DIR ?? await mkdtemp(join(tmpdir(),'workbench-feedback-check-'));
await mkdir(out,{recursive:true});
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome',args:['--no-sandbox']});
const results = [];
const snapshot = page => page.evaluate(()=>window.__feedbackPreview.snapshot());
const reply = page => page.getByRole('textbox',{name:'回复内容'});
const calls = (state,method) => state.calls.filter(call=>call.method===method).map(call=>call.input);
async function run(name, width, scenario, check) {
  const page = await browser.newPage({viewport:{width,height:width<600?844:1000}});
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.goto(base+'/candidate?scenario='+scenario);
    await page.locator('[data-ui-block="feedback-subject"] h2').waitFor();
    await check(page);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    assert.deepEqual(errors,[]);
    results.push({name,width,pass:true});
  } catch (error) {
    results.push({name,width,pass:false,message:String(error),errors});
  } finally {await page.close();}
}

try {
  for (const width of [1440,390]) await run('ordered members, feedback/Context return and original draft',width,'default',async page=>{
    await page.locator('.discussion .comment').first().waitFor();
    const first = await snapshot(page);
    const select = page.getByRole('combobox',{name:'会话内评论'});
    const members = await select.locator('option').evaluateAll(options=>options.map(option=>option.value));
    assert.equal(members.length,3);
    await reply(page).fill('Original draft at the selected member');
    await select.selectOption(members[1]);
    await expect(reply(page)).toHaveValue('');
    await select.selectOption(first.fixture.initialFeedbackId);
    await expect(reply(page)).toHaveValue('Original draft at the selected member');
    const record = first.fixture.records.find(item=>item.address===first.fixture.initialFeedbackId);
    const resource = record.metadata.feedbackService.contextRefs[0].reference.resourceAddress;
    await page.evaluate(({id,conversationId,spaceId,resource})=>{location.hash='#/contexts?'+new URLSearchParams({space:spaceId,conversation:conversationId,fromFeedback:id,resource});},
      {id:first.fixture.initialFeedbackId,conversationId:first.fixture.initialConversationId,spaceId:first.fixture.spaceId,resource});
    const evidence = page.getByRole('complementary',{name:'关联证据'});
    await expect(evidence).toBeVisible();
    await evidence.getByRole('button',{name:'返回原反馈',exact:true}).click();
    await expect(page).toHaveURL(url=>url.hash.startsWith('#/feedback?'));
    const trigger = page.getByRole('button',{name:'现场与关联',exact:true});
    await trigger.click();
    await expect(evidence).toBeVisible();
    if (width===390) await page.keyboard.press('Escape'); else await trigger.click();
    await expect(trigger).toBeFocused();
    await expect(reply(page)).toHaveValue('Original draft at the selected member');
    const last = await snapshot(page);
    assert.equal(calls(first,'readConversationMembers').length,1);
    assert.equal(calls(first,'readFeedbackSubject').length,1);
    assert.equal(calls(first,'readFeedbackDiscussion').length,1);
    assert.ok(calls(last,'readContext').some(input=>input.resourceAddress===resource));
    for (const method of ['readFeedback','readConversation','reply']) assert.equal(calls(last,method).length,0,method);
  });
  await run('readonly keeps the reader without write affordances',1440,'readonly',async page=>{
    await expect(page.getByRole('button',{name:'新建反馈'})).toBeDisabled();
    await expect(page.getByRole('combobox',{name:'反馈状态',exact:true})).toBeDisabled();
    await expect(page.getByRole('button',{name:'发送回复'})).toHaveCount(0);
    assert.equal(calls(await snapshot(page),'reply').length,0);
  });
  await run('unknown reply checks one original receipt and returns to the original conversation',1440,'unknown',async page=>{
    await reply(page).fill('Original reply pending receipt');
    await page.getByRole('button',{name:'发送回复'}).click();
    await expect(page.getByRole('region',{name:'原请求待核对'})).toBeVisible();
    await page.getByRole('link',{name:'操作恢复'}).click();
    await page.getByRole('button',{name:'核对原请求回执'}).click();
    await expect(page.locator('.history-row .tag')).toHaveText('saved');
    await expect(page.getByLabel('冻结原输入完整原文')).toHaveValue(/Original reply pending receipt/);
    const state = await snapshot(page), [original] = calls(state,'reply');
    assert.deepEqual(calls(state,'lookupRequest'),[{spaceId:original.spaceId,requestId:original.requestId}]);
    const link = page.getByRole('link',{name:'返回原反馈'});
    const target = new URL(await link.getAttribute('href'),base).hash;
    const selectors = new URLSearchParams(target.split('?')[1]);
    assert.equal(selectors.get('conversation'),state.fixture.initialConversationId);
    assert.equal(selectors.get('feedback'),state.fixture.initialFeedbackId);
    await link.click();
    await expect(reply(page)).toHaveValue('');
    assert.equal(calls(await snapshot(page),'reply').length,1);
  });
  await run('partial effects retain the frozen input and look up without resubmission',1440,'partial',async page=>{
    await page.getByRole('button',{name:'新建反馈'}).click();
    const dialog = page.getByRole('dialog').filter({has:page.getByRole('textbox',{name:'评论正文'})});
    await dialog.getByRole('textbox',{name:'评论正文'}).fill('First original comment');
    await dialog.getByRole('button',{name:'添加评论'}).click();
    await dialog.getByRole('textbox',{name:'评论正文'}).fill('Second original comment');
    await dialog.getByRole('button',{name:'提交全部会话',exact:true}).click();
    await expect(dialog.getByRole('status').filter({hasText:'部分反馈已保存，请核对结果'})).toBeVisible();
    await dialog.getByRole('button',{name:'核对原提交回执'}).click();
    const state = await snapshot(page), [original] = calls(state,'submitFeedback');
    assert.equal(original.conversations[0].comments.length,2);
    assert.deepEqual(calls(state,'lookupRequest'),[{spaceId:original.spaceId,requestId:original.requestId}]);
    assert.equal(calls(state,'submitFeedback').length,1);
  });
} finally {
  await browser.close();
  await writeFile(join(out,'runtime.json'),JSON.stringify({source:'typed controlled fixture',results},null,2)+'\n');
}
console.log(JSON.stringify({out,results},null,2));
if (results.some(result=>!result.pass)) process.exitCode=1;

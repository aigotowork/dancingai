/** @aiPurpose Exercise the new workspace with an already admitted real candidate and the fixture owner's public client. */
import assert from 'node:assert/strict';
import {expect} from '@playwright/test';

/** @aiPurpose Check actual reply/handling effects, persistent drawers and Context return. @aiUsage The integration owner supplies an isolated real writable subject with one Context and attachment; this module launches no browser/service. */
export async function exerciseWorkbenchExperience({page, client, spaceId, feedbackId, capture = async () => {}}) {
  const query = new URLSearchParams({space:spaceId,feedback:feedbackId,queue:'all',page:'1'});
  await page.evaluate(hash => {location.hash = hash;}, '#/feedback?' + query);
  const subject = page.locator('.feedback-subject-header h2');
  const reply = page.getByLabel('回复原意见', {exact:true});
  await expect(reply).toBeVisible();
  const draft = '真实 UI 连续草稿 ' + Date.now();
  await reply.fill(draft);
  const headingText = await subject.innerText();
  await page.setViewportSize({width:390,height:844});
  const queueTrigger = page.getByRole('button',{name:'反馈队列',exact:true});
  await queueTrigger.click();
  const queue = page.getByRole('dialog',{name:'反馈队列',exact:true});
  await expect(queue.getByLabel('搜索已载入摘要')).toBeFocused();
  await queue.getByLabel('搜索已载入摘要').fill('__no_subject_' + Date.now());
  await expect(queue).toContainText('本次读取中没有匹配的反馈');
  await expect(subject).toHaveText(headingText);
  await queue.getByRole('button',{name:'清除筛选',exact:true}).click();
  await queue.getByRole('button',{name:'关闭队列',exact:true}).focus();
  await page.keyboard.press('Shift+Tab');
  assert(await page.evaluate(() => document.activeElement?.closest('dialog')?.getAttribute('aria-labelledby') !== undefined));
  await page.keyboard.press('Escape');
  await expect(queueTrigger).toBeFocused();
  await expect(reply).toHaveValue(draft);

  const evidenceTrigger = page.getByRole('button',{name:'证据与材料',exact:true});
  await evidenceTrigger.click();
  const evidence = page.getByRole('dialog',{name:'原现场与材料',exact:true});
  await evidence.getByRole('button',{name:/^附件 ·/}).click();
  await evidence.getByRole('button',{name:'读取材料',exact:true}).first().click();
  const download = evidence.getByRole('link',{name:'下载原材料',exact:true}).first();
  await expect(download).toBeVisible();
  const bytesUrl = await download.getAttribute('href');
  await page.keyboard.press('Escape');
  await expect(evidenceTrigger).toBeFocused();
  await evidenceTrigger.click();
  await expect(download).toHaveAttribute('href',bytesUrl);
  await page.setViewportSize({width:1440,height:900});
  await expect(download).toBeVisible();
  await expect(reply).toHaveValue(draft);
  await evidence.getByRole('button',{name:/^Context ·/}).click();
  await evidence.getByLabel('原材料内容').selectOption('state');
  await expect(evidence.getByRole('region',{name:'保存的 Context 内容'})).not.toContainText('正在读取原内容');
  await evidence.getByRole('link',{name:'在材料页打开并保留返回',exact:true}).click();
  await expect(page.locator('.service-context-detail h2')).toBeFocused();
  await page.locator('.service-context-detail').getByRole('link',{name:'← 返回原反馈',exact:true}).click();
  await expect(subject).toBeFocused();
  await expect(reply).toHaveValue(draft);
  await page.getByRole('button',{name:'保存回复',exact:true}).click();
  await expect(page.getByRole('region',{name:'当前回复',exact:true})).toContainText(draft);
  const reread = await client.readFeedback({spaceId,feedbackId});
  assert(!('error' in reread.discussion.responses));
  assert.equal(reread.discussion.responses.items.filter(item => item.read.state === 'valid' && item.read.record.content.includes(draft)).length,1);
  await capture('experience-real-reply-wide');

  await page.getByRole('button',{name:'处理与人工核对',exact:true}).click();
  const dialog = page.getByRole('dialog',{name:'处理声明与人的核对',exact:true});
  const handling = dialog.getByRole('region',{name:'处理声明与人的核对',exact:true});
  await handling.getByRole('button',{name:'读取核对依据',exact:true}).click();
  await expect(handling.getByRole('region',{name:'本次核对依据'})).toBeVisible();
  const report = '真实处理说明 ' + Date.now();
  await handling.getByLabel('处理或核对说明').fill(report);
  await dialog.getByRole('button',{name:'关闭',exact:true}).click();
  await page.getByRole('button',{name:'处理与人工核对',exact:true}).click();
  await expect(handling.getByLabel('处理或核对说明')).toHaveValue(report);
  await handling.getByRole('button',{name:'报告已处理',exact:true}).click();
  await expect(handling).toContainText('处理记录与状态均已保存');
  assert.equal((await client.readFeedback({spaceId,feedbackId})).record.record.metadata.status,'addressed');
  await handling.getByRole('button',{name:'开始新的处理操作',exact:true}).click();
  await handling.getByLabel('处理说明依据').selectOption({label:report});
  await handling.getByRole('button',{name:'读取核对依据',exact:true}).click();
  await expect(handling.getByRole('region',{name:'本次核对依据'})).toContainText(report);
  await handling.getByLabel('处理或核对说明').fill('对照原要求及实际材料的独立人工决定');
  await expect(handling.getByRole('button',{name:'确认解决',exact:true})).toBeDisabled();
  await handling.getByRole('checkbox').check();
  await handling.getByRole('button',{name:'确认解决',exact:true}).click();
  await expect(handling).toContainText('处理记录与状态均已保存');
  assert.equal((await client.readFeedback({spaceId,feedbackId})).record.record.metadata.status,'resolved');
  await capture('experience-real-human-decision');
  await dialog.getByRole('button',{name:'关闭',exact:true}).click();
}

/** @aiPurpose Verify one actual saved reply with a lost response remains frozen until original lookup. @aiUsage replyUrl is the integration fixture's exact current public reply URL matcher, never an inferred path. */
export async function exerciseWorkspaceUnknownReply({page, client, spaceId, feedbackId, replyUrl}) {
  assert(replyUrl,'Supply the actual current reply request matcher');
  let writes = 0;
  const loseResponse = async route => {writes++; await route.fetch(); await route.abort();};
  await page.route(replyUrl,loseResponse);
  const body = '原回执丢失只查询一次 ' + Date.now();
  try {
    await page.getByLabel('回复原意见',{exact:true}).fill(body);
    await page.getByRole('button',{name:'保存回复',exact:true}).click();
    const results = page.getByRole('region',{name:'原操作结果',exact:true});
    await expect(results).toContainText('回复结果未知');
    await expect(page.getByLabel('回复原意见',{exact:true})).toBeDisabled();
    await page.getByRole('button',{name:'更多操作',exact:true}).click();
    const more = page.getByRole('dialog',{name:'当前反馈的更多操作',exact:true});
    await expect(more.getByRole('button',{name:'保存状态',exact:true})).toBeDisabled();
    await more.getByRole('button',{name:'关闭',exact:true}).click();
    await results.getByRole('button',{name:'核对原请求回执',exact:true}).click();
    await expect(results).toContainText('回复已保存');
    assert.equal(writes,1);
    const reread = await client.readFeedback({spaceId,feedbackId});
    assert(!('error' in reread.discussion.responses));
    assert.equal(reread.discussion.responses.items.filter(item => item.read.state === 'valid' && item.read.record.content.includes(body)).length,1);
  } finally {await page.unroute(replyUrl,loseResponse);}
}

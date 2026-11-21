/** @aiPurpose Cover remaining workspace boundaries through real providers and original public requests; no service/browser ownership. */
import assert from 'node:assert/strict';
import {expect} from '@playwright/test';

const feedbackHash = (spaceId, feedbackId, {queue = 'all', search = '', page = 1} = {}) => '#/feedback?' + new URLSearchParams({space:spaceId,feedback:feedbackId,queue,search,page:String(page)});
const readAttempt = async panel => JSON.parse(await panel.locator('details pre').last().textContent());
const countBody = (read, body) => {
  assert(!('error' in read.discussion.responses), 'Independent discussion read must be available');
  return read.discussion.responses.items.filter(item => item.read.state === 'valid' && item.read.record.content.includes(body)).length;
};
async function selectFeedback(page, spaceId, feedbackId, filter) {
  await page.evaluate(hash => {location.hash = hash;}, feedbackHash(spaceId,feedbackId,filter));
  await expect(page.locator('.feedback-identity dd').last()).toHaveText(feedbackId);
  await expect(page.getByLabel('回复原意见',{exact:true})).toBeVisible();
}
async function openHandling(page) {
  await page.getByRole('button',{name:'处理与人工核对',exact:true}).click();
  const dialog = page.getByRole('dialog',{name:'处理声明与人的核对',exact:true});
  return {dialog, panel:dialog.getByRole('region',{name:'处理声明与人的核对',exact:true})};
}

/** @aiPurpose Delay only a real saved reply response and prove it remains with the original attempt after selection changes. @aiUsage Supply two isolated writable subjects and the fixture's exact actual reply matcher. */
export async function exercisePendingSubjectReply({page, client, spaceId, feedbackId, otherFeedbackId, replyUrl, capture = async () => {}}) {
  assert(replyUrl && feedbackId !== otherFeedbackId);
  await page.setViewportSize({width:1440,height:900});
  await selectFeedback(page,spaceId,feedbackId);
  const body = '原主体延迟回执 ' + Date.now(), otherDraft = '另一主体保持焦点和草稿 ' + Date.now();
  let release, signalResponse, writes = 0;
  const gate = new Promise(resolve => {release = resolve;});
  const arrived = new Promise(resolve => {signalResponse = resolve;});
  const hold = async route => {
    writes++;
    try {
      const response = await route.fetch();
      assert(response.ok(),'The real provider must answer before the response is held');
      signalResponse({ok:true});
      await gate;
      await route.fulfill({response});
    } catch(error) {signalResponse({ok:false,error}); throw error;}
  };
  await page.route(replyUrl,hold);
  try {
    await page.getByLabel('回复原意见',{exact:true}).fill(body);
    await page.getByRole('button',{name:'保存回复',exact:true}).click();
    const results = page.getByRole('region',{name:'原操作结果',exact:true});
    await expect(results).toContainText('回复提交中');
    const original = await readAttempt(results);
    assert.equal(original.request.body,body);
    await capture('experience-pending-original-attempt',{request:original.request,feedbackId,otherFeedbackId});
    await expect.poll(async () => countBody(await client.readFeedback({spaceId,feedbackId}),body)).toBe(1);
    const responseState = await arrived;
    if (!responseState.ok) throw responseState.error;
    await expect(page.getByLabel('回复原意见',{exact:true})).toBeDisabled();
    await selectFeedback(page,spaceId,otherFeedbackId);
    const otherEditor = page.getByLabel('回复原意见',{exact:true});
    await otherEditor.fill(otherDraft); await otherEditor.focus();
    const otherHistory = page.locator('.feedback-identity + pre');
    const before = JSON.parse(await otherHistory.textContent());
    assert(!before.some(attempt => attempt.request.requestId === original.request.requestId));
    const returned = page.waitForResponse(response => response.request().method() === 'POST' && response.request().postData()?.includes(original.request.requestId));
    release(); await (await returned).finished();
    await expect(otherEditor).toHaveValue(otherDraft); await expect(otherEditor).toBeFocused();
    // A subject with no attempts correctly has no accessible results region. Its literal attempt history still exists in the local disclosure.
    await expect(page.locator('.feedback-operation-results')).toHaveCount(1);
    assert.deepEqual(JSON.parse(await otherHistory.textContent()),before);
    await expect(page.locator('.feedback-identity dd').last()).toHaveText(otherFeedbackId);
    assert.equal(countBody(await client.readFeedback({spaceId,feedbackId:otherFeedbackId}),body),0);
    await capture('experience-pending-other-subject');
    await selectFeedback(page,spaceId,feedbackId);
    await expect(results).toContainText('回复已保存');
    const recovered = await readAttempt(results);
    assert.deepEqual(recovered.request,original.request);
    assert.equal(recovered.state,'saved'); assert.equal(writes,1);
    await expect(page.getByLabel('回复原意见',{exact:true})).toHaveValue('');
    assert.equal(countBody(await client.readFeedback({spaceId,feedbackId}),body),1);
    await capture('experience-late-result-original-attempt');
    return await verifyOriginalReplyReceipt({client,spaceId,feedbackId,requestId:original.request.requestId,body});
  } finally {release(); await page.unroute(replyUrl,hold);}
}

/** @aiPurpose Finish an already saved original reply witness without issuing another write. @aiUsage For a closed browser context this proves journal/data effects only; it cannot recreate the original window's UI memory or temporal focus evidence. */
export async function verifyOriginalReplyReceipt({client, spaceId, feedbackId, requestId, body}) {
  const receipt = await client.lookupRequest({spaceId,requestId});
  assert.equal(receipt.state,'found');
  assert.equal(receipt.result.state,'saved');
  assert.equal(receipt.result.feedbackId,feedbackId); assert.equal(receipt.result.spaceId,spaceId);
  assert.equal(receipt.result.serverId,client.discovery.server.id);
  const independent = await client.readFeedback({spaceId,feedbackId});
  assert.equal(countBody(independent,body),1);
  const original = independent.discussion.responses.items.filter(item => item.read.state === 'valid' && item.read.record.metadata.feedbackService?.requestId === requestId);
  assert.equal(original.length,1);
  assert(original[0].read.record.content.includes(body));
  return {requestId,feedbackId,serverId:receipt.result.serverId,receipt:receipt.result.state,originalReplies:original.length};
}

/** @aiPurpose Add one bounded status refusal after the real API admission using the public Feedback composition seam. @aiUsage Put the returned facade in the isolated service space before startup; the real owner retains storage/lifetime. */
export function withOneHandlingStatusRefusal(owner, feedbackId) {
  let armed = false, failures = 0;
  const feedback = new Proxy(owner,{get(target,key) {
    if (key === 'decisionsWithAdmission') return admit => target.decisionsWithAdmission(async operation => {
      await admit(operation);
      if (armed && operation.kind === 'setStatus' && operation.address === feedbackId) {
        armed = false; failures++;
        throw Error('Finite test-only status admission refusal after the handling record save');
      }
    });
    const value = Reflect.get(target,key);
    return typeof value === 'function' ? value.bind(target) : value;
  }});
  return {feedback, arm() {assert.equal(failures,0); assert.equal(armed,false); armed = true;}, get failureCount() {return failures;}};
}

/** @aiPurpose Verify actual handling unknown/partial effects survive close/reopen and only query the original journal. @aiUsage Use a fresh open subject; partial requires the facade above in its actual File service space, unknown loses one real saved HTTP response. */
export async function exerciseHandlingResultBoundary({page, client, spaceId, feedbackId, reportUrl, mode, statusFault, capture = async () => {}}) {
  assert(reportUrl && ['partial','unknown'].includes(mode));
  assert(mode !== 'partial' || statusFault, 'Partial requires the real public admission fault seam');
  await selectFeedback(page,spaceId,feedbackId);
  const {dialog,panel} = await openHandling(page);
  await panel.getByRole('button',{name:'读取核对依据',exact:true}).click();
  await expect(panel.getByRole('region',{name:'本次核对依据'})).toBeVisible();
  const explanation = `真实 ${mode} 处理说明 ` + Date.now();
  await panel.getByLabel('处理或核对说明').fill(explanation);
  let writes = 0;
  const routeReport = async route => {
    writes++;
    const response = await route.fetch();
    assert(response.ok());
    if (mode === 'unknown') await route.abort();
    else await route.fulfill({response});
  };
  if (mode === 'partial') statusFault.arm();
  await page.route(reportUrl,routeReport);
  try {
    await panel.getByRole('button',{name:'报告已处理',exact:true}).click();
    await expect(panel).toContainText(mode === 'unknown' ? '原处理结果未知' : '处理操作部分完成或未完成');
    if (mode === 'partial') {
      await expect(panel).toContainText('说明记录：已保存');
      await expect(panel).toContainText('当前状态：没有写入');
      assert.equal(statusFault.failureCount,1);
    }
    const original = await readAttempt(panel);
    assert.equal(original.input.explanation,explanation);
    assert.equal(original.result.state,mode === 'unknown' ? 'unknown' : 'returned');
    await dialog.getByRole('button',{name:'关闭',exact:true}).click();
    const activity = page.locator('.feedback-handling-activity');
    await expect(activity).toContainText(mode === 'unknown' ? '原处理结果未知' : '处理操作部分完成或未完成');
    await activity.getByRole('button',{name:'查看处理依据与原结果',exact:true}).click();
    await expect(panel.getByRole('button',{name:'开始新的处理操作',exact:true})).toHaveCount(0);
    assert.deepEqual((await readAttempt(panel)).input,original.input);
    await panel.getByRole('button',{name:'核对原处理回执',exact:true}).click();
    await expect(panel).toContainText(mode === 'unknown' ? '处理记录与状态均已保存' : '处理操作部分完成或未完成');
    const recovered = await readAttempt(panel);
    assert.deepEqual(recovered.input,original.input);
    assert.equal(recovered.result.state,'returned');
    if (mode === 'partial') {
      assert.deepEqual(recovered.result.result.steps.map(step => step.effect),['saved','none']);
      await expect(panel.getByRole('button',{name:'开始新的处理操作',exact:true})).toHaveCount(0);
    }
    const independent = await client.readFeedback({spaceId,feedbackId});
    assert.equal(independent.record.state,'valid');
    assert.equal(independent.record.record.metadata.status,mode === 'partial' ? 'open' : 'addressed');
    assert.equal(countBody(independent,explanation),1); assert.equal(writes,1);
    const receipt = await client.lookupRequest({spaceId,requestId:original.input.requestId});
    assert.equal(receipt.state,'found'); assert.deepEqual(receipt.result.originalRequest,original.input);
    await capture('experience-handling-' + mode + '-reopened');
    await dialog.getByRole('button',{name:'关闭',exact:true}).click();
    return {requestId:original.input.requestId,steps:recovered.result.result.steps,writes};
  } finally {await page.unroute(reportUrl,routeReport);}
}

/** @aiPurpose Check a genuinely missing saved lane and literal feedback/Context return preferences, including a material-page refresh. @aiUsage Supply an actual referenced Context without source; special-address claims require an actual legal special address from the owner. */
export async function exerciseContextUnavailableReturn({page, client, spaceId, feedbackId, resourceAddress, filter = {queue:'all',search:'',page:1}, requireSpecialFeedbackAddress = false, requireSpecialResourceAddress = false, afterReload = async () => {}, capture = async () => {}}) {
  if (requireSpecialFeedbackAddress) assert(/[?#]/.test(feedbackId));
  if (requireSpecialResourceAddress) assert(/[?#]/.test(resourceAddress));
  filter = {queue:'all',search:'',page:1,...filter};
  const observation = await client.readContext({spaceId,resourceAddress,lane:'source'});
  assert.notEqual(observation.state,'available','The actual capture must lack source; do not forge an unavailable response');
  await page.setViewportSize({width:1440,height:900});
  await selectFeedback(page,spaceId,feedbackId,filter);
  const draft = '材料往返连续草稿 ' + Date.now();
  await page.getByLabel('回复原意见',{exact:true}).fill(draft);
  const evidence = page.getByRole('dialog',{name:'原现场与材料',exact:true});
  await evidence.getByRole('button',{name:/^Context ·/}).click();
  await evidence.getByLabel('反馈引用的 Context',{exact:true}).selectOption(resourceAddress);
  await evidence.getByLabel('原材料内容',{exact:true}).selectOption('source');
  await expect(evidence.getByRole('region',{name:'保存的 Context 内容',exact:true})).toContainText(observation.state);
  const link = evidence.getByRole('link',{name:'在材料页打开并保留返回',exact:true});
  const expectedReturn = {space:spaceId,feedback:feedbackId,queue:filter.queue,search:filter.search,page:String(filter.page)};
  const checkPreferences = async (area, additional) => {
    const hash = await page.evaluate(() => location.hash);
    assert.equal(hash.split('?')[0],'#/' + area);
    const values = new URLSearchParams(hash.slice(hash.indexOf('?') + 1));
    for (const [key,value] of Object.entries(additional)) {
      const actual = values.get(key) ?? ({queue:'all',search:'',page:'1'}[key]);
      assert.equal(actual,value,`Literal ${key} must survive navigation`);
    }
  };
  await link.click();
  await expect(page.locator('.service-context-detail h2')).toBeFocused();
  const contextPrefs = {space:spaceId,fromFeedback:feedbackId,resource:resourceAddress,queue:filter.queue,search:filter.search,page:String(filter.page)};
  await checkPreferences('contexts',contextPrefs);
  await page.locator('.service-context-detail').getByLabel('原材料内容',{exact:true}).selectOption('source');
  await expect(page.locator('.service-context-detail')).toContainText(observation.state);
  await page.locator('.service-context-detail').getByRole('link',{name:'← 返回原反馈',exact:true}).click();
  await checkPreferences('feedback',expectedReturn);
  await expect(page.locator('.feedback-subject-header h2')).toBeFocused();
  await expect(page.getByLabel('回复原意见',{exact:true})).toHaveValue(draft);
  await capture('experience-context-unavailable-return');
  await evidence.getByRole('button',{name:/^Context ·/}).click();
  await evidence.getByLabel('反馈引用的 Context',{exact:true}).selectOption(resourceAddress);
  await link.click();
  await page.reload(); await afterReload();
  await expect(page.locator('.service-context-detail h2')).toBeVisible();
  await checkPreferences('contexts',contextPrefs);
  await page.locator('.service-context-detail').getByRole('link',{name:'← 返回原反馈',exact:true}).click();
  await checkPreferences('feedback',expectedReturn);
  await expect(page.locator('.feedback-subject-header h2')).toBeFocused();
  // A document reload starts fresh UI memory; no claim of draft persistence across reload.
  await capture('experience-material-deeplink-refresh-return');
  return {laneState:observation.state,feedbackAddressSpecial:/[?#]/.test(feedbackId),resourceAddressSpecial:/[?#]/.test(resourceAddress)};
}

/** @aiPurpose Inspect the real 200-summary ceiling without suggesting search covers records that were not loaded. @aiUsage Use over200 actual Annotation records; navigation focus precedes the selected detail read and is not its completion signal. */
export async function exerciseLargeLoadedCollection({page, client, spaceId, capture = async () => {}}) {
  const loaded = await client.listFeedback({spaceId,filter:{limit:200}});
  assert.equal(loaded.complete,false); assert.equal(loaded.items.length,200);
  const subject = loaded.items.find(item => item.schema === 'feedback-annotation');
  assert(subject);
  await page.setViewportSize({width:1440,height:900});
  await selectFeedback(page,spaceId,subject.address);
  const queue = page.getByRole('dialog',{name:'反馈队列',exact:true});
  await expect(queue).toContainText('集合未完整载入');
  await expect(queue.getByRole('navigation',{name:'已载入反馈分页',exact:true})).toContainText('1 / 8');
  await expect(queue.locator('.service-feedback-rows > li')).toHaveCount(25);
  await queue.getByRole('button',{name:'下一页',exact:true}).click();
  await expect(queue.getByRole('navigation',{name:'已载入反馈分页',exact:true})).toContainText('2 / 8');
  const selectedLink = queue.locator('.service-feedback-rows a').first();
  const firstHref = await selectedLink.getAttribute('href'), expectedTitle = await selectedLink.locator('strong').innerText();
  const originalId = new URLSearchParams(firstHref.split('?')[1]).get('feedback');
  assert(originalId);
  await selectedLink.click();
  const heading = page.locator('.feedback-subject-header h2'), editor = page.getByLabel('回复原意见',{exact:true});
  await expect(heading).toBeFocused();
  await expect(page.locator('.feedback-identity dd').last()).toHaveText(originalId);
  // Focus acknowledges navigation. The scoped reader must settle with this actual record before a conservation baseline exists.
  const requirement = page.getByRole('region',{name:'原反馈要求',exact:true});
  const recordIdentity = requirement.locator('.current-record details > p'), body = requirement.locator('.current-record-body');
  await expect(recordIdentity).toHaveText(originalId);
  await expect(page.locator('.feedback-reading > [aria-busy]')).toHaveAttribute('aria-busy','false');
  await expect(editor).toBeVisible();
  await expect(heading).toHaveText(expectedTitle);
  const selectedTitle = await heading.innerText(), selectedBody = await body.textContent();
  assert(selectedBody, 'The real selected Annotation must have its original requirement body');
  const originalIdentity = await page.locator('.feedback-identity dd').allTextContents();
  const draft = '大队列保留草稿 ' + Date.now();
  await editor.fill(draft);
  const witness = {spaceId,feedbackId:originalId,title:selectedTitle,body:selectedBody,identity:originalIdentity,draft};
  await capture('experience-large-selected-detail',witness);
  await queue.getByLabel('搜索已载入摘要').fill('__not_loaded_match_' + Date.now());
  await expect(queue).toContainText('本次读取中没有匹配的反馈');
  await expect(queue.locator('.service-feedback-rows > li')).toHaveCount(0);
  const expectOriginalSubject = async () => {
    await expect(page.locator('.feedback-identity dd')).toHaveText(originalIdentity);
    await expect(recordIdentity).toHaveText(originalId);
    await expect(heading).toHaveText(selectedTitle);
    await expect(body).toHaveText(selectedBody);
    await expect(editor).toHaveValue(draft);
    const preferences = await page.evaluate(() => Object.fromEntries(new URLSearchParams(location.hash.split('?')[1])));
    assert.equal(preferences.space,spaceId); assert.equal(preferences.feedback,originalId);
  };
  await expectOriginalSubject();
  await capture('experience-large-empty-filter-preserved-subject',witness);
  await queue.getByRole('button',{name:'清除筛选',exact:true}).click();
  await expect(queue.locator('.service-feedback-rows > li')).toHaveCount(25);
  await expect(queue.getByRole('navigation',{name:'已载入反馈分页',exact:true})).toContainText('1 / 8');
  await expectOriginalSubject();
  await capture('experience-real-200-summary-ceiling',witness);
  return {loaded:loaded.items.length,complete:loaded.complete,visiblePageSize:25,pages:8,selected:witness,emptyFilterPreserved:true};
}

/** @aiPurpose Record actual rendered workspace regions for a representative long-content visual review and check editor continuity through reading scroll. @aiUsage Select the owner's real long-title/requirement/multiple-response subject first; captures support the named task review and are not an automatic visual verdict. */
export async function observeWorkspaceDensity({page, client, spaceId, feedbackId, capture}) {
  assert(capture, 'The execution owner records screenshots/DOM alongside these actual geometry observations');
  const read = await client.readFeedback({spaceId,feedbackId});
  assert.equal(read.record.state,'valid');
  assert(!('error' in read.discussion.responses));
  const title = String(read.record.record.metadata.title ?? read.record.record.metadata.description ?? '');
  assert([...title].length >= 40, 'Use an actually long authored title, at least40 code points');
  assert(read.record.record.content.length >= 300, 'Use an actual long requirement, at least300 characters');
  assert(read.discussion.responses.items.length >= 6, 'Use at least6 actual discussion records');
  await selectFeedback(page,spaceId,feedbackId);
  const editor = page.getByLabel('回复原意见',{exact:true});
  const draft = '视觉走查保留当前主体的草稿 ' + Date.now();
  await editor.fill(draft);
  const observations = [];
  for (const viewport of [{width:1440,height:900},{width:390,height:844},{width:320,height:844}]) {
    await page.setViewportSize(viewport);
    await expect(page.locator('.feedback-subject-header h2')).toBeVisible();
    await expect(page.getByRole('button',{name:'处理与人工核对',exact:true})).toBeVisible();
    await expect(editor).toBeVisible();
    await expect(page.getByRole('button',{name:'保存回复',exact:true})).toBeVisible();
    await expect(page.locator('.feedback-subject-header h2')).toBeInViewport();
    await expect(page.getByRole('button',{name:'处理与人工核对',exact:true})).toBeInViewport();
    await expect(editor).toBeInViewport();
    await expect(page.getByRole('button',{name:'保存回复',exact:true})).toBeInViewport();
    await page.locator('.feedback-reading').evaluate(node => {node.scrollTop = node.scrollHeight;});
    await editor.focus();
    await expect(editor).toHaveValue(draft); await expect(editor).toBeFocused();
    const measured = await page.evaluate(() => {
      const selectors = ['.workspace-pane-queue','.feedback-subject-header','.feedback-reading','.feedback-composer','.workspace-pane-evidence'];
      return {viewport:{width:innerWidth,height:innerHeight},documentWidth:document.documentElement.scrollWidth,
        regions:selectors.map(selector => {
          const node = document.querySelector(selector), bounds = node.getBoundingClientRect(), style = getComputedStyle(node);
          return {selector,visible:node.getClientRects().length > 0,bounds:bounds.toJSON(),scrollHeight:node.scrollHeight,clientHeight:node.clientHeight,font:style.fontSize};
        }),fonts:Object.fromEntries(['.current-record-body','.feedback-subject-header h2','.feedback-reply-input','.service-feedback-rows strong'].map(selector => [selector,document.querySelector(selector) ? getComputedStyle(document.querySelector(selector)).fontSize : null]))};
    });
    observations.push(measured);
    await capture(`experience-density-${viewport.width}-discussion-end`,measured);
    await page.locator('.feedback-reading').evaluate(node => {node.scrollTop = 0;});
    await capture(`experience-density-${viewport.width}-requirement`,measured);
    if (viewport.width < 760) {
      await page.getByRole('button',{name:'反馈队列',exact:true}).click();
      await expect(page.getByRole('dialog',{name:'反馈队列',exact:true}).getByLabel('搜索已载入摘要')).toBeFocused();
      await page.keyboard.press('Escape');
      await page.getByRole('button',{name:'证据与材料',exact:true}).click();
      await expect(page.getByRole('dialog',{name:'原现场与材料',exact:true})).toBeVisible();
      await capture(`experience-density-${viewport.width}-evidence`);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button',{name:'证据与材料',exact:true})).toBeFocused();
      await expect(editor).toHaveValue(draft);
    }
  }
  return {content:{title:String(read.record.record.metadata.title ?? ''),requirementLength:read.record.record.content.length,discussionLoaded:read.discussion.responses.items.length},observations};
}

/** @aiPurpose Attribute future read observations to request lifetimes and explicit consumer phases without replaying a mutation. @aiUsage Attach before the necessary read-only navigation; mark before/after reload or admission replacement. Old phase-less aborts remain unclassified. */
export function trackWorkbenchRequests({page, serviceEndpoint}) {
  const requests = [], events = [], active = new WeakMap();
  let phase = 'attached', sequence = 0;
  const mark = name => {phase = name; events.push({type:'phase',phase,time:Date.now(),pageUrl:page.url()});};
  const start = request => {
    if (!request.url().startsWith(serviceEndpoint)) return;
    const entry = {id:++sequence,url:request.url(),method:request.method(),resource:request.resourceType(),startedAt:Date.now(),startPhase:phase,pageUrl:page.url()};
    active.set(request,entry); requests.push(entry);
  };
  const response = value => {const entry = active.get(value.request()); if (entry) {entry.responseAt = Date.now(); entry.status = value.status(); entry.responsePhase = phase;}};
  const finished = request => {const entry = active.get(request); if (entry) {entry.finishedAt = Date.now(); entry.endPhase = phase; entry.timing = request.timing();}};
  const failed = request => {const entry = active.get(request); if (entry) {entry.failedAt = Date.now(); entry.endPhase = phase; entry.failure = request.failure(); entry.timing = request.timing();}};
  const navigated = frame => {if (frame === page.mainFrame()) events.push({type:'navigation',phase,time:Date.now(),pageUrl:frame.url()});};
  page.on('request',start); page.on('response',response); page.on('requestfinished',finished); page.on('requestfailed',failed); page.on('framenavigated',navigated);
  return {requests,events,mark,dispose() {page.off('request',start); page.off('response',response); page.off('requestfinished',finished); page.off('requestfailed',failed); page.off('framenavigated',navigated);}};
}

/** @aiPurpose Verify only the changed narrow disclosure/refresh geometry on the already accepted long-content subject. @aiUsage No domain writes; capture the same original1280 long sample at320/390 and compare its actual reading height with prior184/264px observations. */
export async function exerciseNarrowDisclosureRevision({page, spaceId, feedbackId, capture}) {
  assert(capture);
  await page.setViewportSize({width:320,height:844});
  await selectFeedback(page,spaceId,feedbackId);
  const editor = page.getByLabel('回复原意见',{exact:true}), draft = '窄屏披露修正的同主体草稿 ' + Date.now();
  await editor.fill(draft);
  const observations = [];
  for (const width of [320,390]) {
    await page.setViewportSize({width,height:844});
    const provenance = page.locator('.feedback-subject-provenance');
    await expect(provenance).not.toHaveAttribute('open');
    await expect(page.getByRole('button',{name:'处理与人工核对',exact:true})).toBeInViewport();
    await expect(page.getByRole('button',{name:'证据与材料',exact:true})).toBeInViewport();
    await expect(editor).toBeInViewport();
    await expect(page.getByRole('button',{name:'保存回复',exact:true})).toBeInViewport();
    await provenance.locator('summary').click();
    await expect(provenance.locator('.feedback-subject-target')).toBeVisible();
    await expect(provenance.locator('.feedback-subject-materials')).toBeVisible();
    await provenance.locator('summary').click();
    const moreTrigger = page.getByRole('button',{name:'更多操作',exact:true});
    await moreTrigger.click();
    const more = page.getByRole('dialog',{name:'当前反馈的更多操作',exact:true});
    await more.getByRole('button',{name:'刷新原反馈',exact:true}).click();
    await expect(more.getByRole('button',{name:'刷新原反馈',exact:true})).toBeVisible();
    await more.getByRole('button',{name:'关闭',exact:true}).click();
    await expect(moreTrigger).toBeFocused(); await expect(editor).toHaveValue(draft);
    const measured = await page.evaluate(() => {
      const read = document.querySelector('.feedback-reading'), heading = document.querySelector('.feedback-subject-header'), composer = document.querySelector('.feedback-composer');
      return {viewport:{width:innerWidth,height:innerHeight},reading:read.getBoundingClientRect().toJSON(),heading:heading.getBoundingClientRect().toJSON(),composer:composer.getBoundingClientRect().toJSON(),bodyFont:getComputedStyle(document.querySelector('.current-record-body')).fontSize,controlFont:getComputedStyle(document.querySelector('.feedback-reply-input')).fontSize};
    });
    assert.equal(measured.bodyFont,'14px'); assert.equal(measured.controlFont,'13px');
    observations.push(measured);
    await capture(`experience-narrow-disclosure-revision-${width}`,measured);
  }
  return {observations,scope:'Only changed narrow header/provenance/refresh; prior canonical effects and four accepted boundaries not repeated'};
}

import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {expect as baseExpect} from '@playwright/test';
import {chromium} from 'playwright';
import {createContextClient} from '@dancingai/api/context';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {createServiceLayout, projectEndpoint} from '@dancingai/api/service';
import {publishWorkbenchSource} from '../publish-workbench-source.mjs';
import {verifyAgentHandoff} from './project-agent-handoff.mjs';

const expect = baseExpect.configure({timeout: 12_000});
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMQjqr+DwADVAHou4r+HgAAAABJRU5ErkJggg==', 'base64');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const authorization = token => ({authorization: 'Bearer ' + token});
const button = (scope, name) => scope.getByRole('button', {name, exact: true});
const link = (scope, name) => scope.getByRole('link', {name, exact: true});
const heading = (scope, name) => scope.getByRole('heading', {name, exact: true});
const details = page => page.getByRole('article', {name: '当前反馈', exact: true});
const queue = page => page.getByRole('region', {name: '反馈队列', exact: true});
const queueItem = (page, title) => queue(page).getByRole('button').filter({has: page.getByText(title, {exact: true})});
const row = (page, label) => page.getByRole('row').filter({has: page.getByRole('rowheader').getByText(label, {exact: true})});
const dialog = page => page.getByRole('dialog');
const exact = (scope, label) => scope.getByLabel(label, {exact: true});
const uiURL = endpoint => new URL(createServiceLayout(endpoint).uiPath, endpoint).href;
const feedbackRoute = (url, area, params) => new URL('#/' + area + '?' + new URLSearchParams(params), url).href;
const hashParams = url => new URLSearchParams(new URL(url).hash.split('?')[1]);

async function signIn(page, username, password) {
  await heading(page, '登录').waitFor();
  await page.getByRole('textbox', {name: '用户名', exact: true}).fill(username);
  await exact(page, '密码').fill(password);
  await button(page, '登录').click();
}
async function createUser(page, username, password) {
  await button(page, '创建用户').click();
  await exact(dialog(page), '用户名').fill(username);
  await exact(dialog(page), '初始密码').fill(password);
  await button(dialog(page), '创建用户').click();
  await expect(row(page, username)).toContainText('普通用户');
}
async function closeDialog(page) {
  await button(dialog(page), '关闭').click();
  await expect(dialog(page)).toHaveCount(0);
}
async function createProject(page, baseURL, id, name) {
  await button(page, '创建项目').click();
  const form = dialog(page);
  await exact(form, '名称').fill(name);
  await exact(form, '项目 ID').fill(id);
  await button(form, '创建项目').click();
  await expect(form).toHaveAccessibleName('项目接入信息');
  const endpoint = projectEndpoint(baseURL, id);
  const tokens = {
    submit: await exact(form, '提交 · submit').inputValue(),
    manage: await exact(form, '管理 · manage').inputValue(),
  };
  assert.ok(tokens.submit && tokens.manage && tokens.submit !== tokens.manage, 'Project must issue distinct role credentials');
  await closeDialog(page);
  await expect(row(page, name)).toContainText(id);
  return {id, name, endpoint, ui: uiURL(endpoint), ...tokens};
}
async function enterProject(page, project) {
  await link(row(page, project.name), '进入工作台').click();
  await expect(page).toHaveURL(url => url.href.split('#')[0] === project.ui);
  await expect(heading(page, '反馈处理')).toBeVisible();
}

async function copyField(page, scope, label) {
  const value = await exact(scope, label).inputValue();
  await button(scope, '复制 ' + label).click();
  await expect.poll(async () => await page.evaluate(() => navigator.clipboard.readText()) === value).toBe(true);
  return value;
}

async function sessionCookie(page, url) {
  const cookies = await page.context().cookies(url);
  assert.ok(cookies.length, 'A signed-in browser must have a session cookie');
  return cookies.map(({name, value}) => name + '=' + value).join('; ');
}

function asSession(endpoint, origin, cookie) {
  return openFeedbackClient({endpoint, fetch: request => {
    const headers = new Headers(request.headers);
    headers.set('cookie', cookie);
    if (request.method !== 'GET') headers.set('origin', origin);
    return fetch(new Request(request, {headers}));
  }});
}
function asToken(endpoint, token) {
  return openFeedbackClient({endpoint, headers: authorization(token)});
}

async function seedContext({client, project, cookie, origin, prefix}) {
  const id = project.id, at = '2026-11-04T00:00:00.000Z';
  const image = await client.uploadAttachment({spaceId: id, requestId: prefix + '-image', name: prefix + '.png',
    mediaType: 'image/png', bytes: png, purpose: 'context-image'});
  assert.equal(image.state, 'saved', 'Worker must retain the synthetic original PNG');
  const context = createContextClient({endpoint: project.endpoint, headers: {cookie, origin}});
  const capture = {snapshot: {
    kind: 'component', basis: 'runtime', page: {url: project.ui, title: prefix},
    capturedAt: at, component: {id: prefix, displayName: prefix}, scope: {sessionId: prefix}, gaps: [],
  }, visual: [{basis: 'runtime', capturedAt: at, mediaType: 'image/png', resourceId: image.attachment.resourceId}]};
  const {result} = await context.importCapture({capture});
  assert.equal(result.state, 'saved', 'Worker must retain the synthetic Context');
  return result.reference;
}

async function seedInbox({project, candidate, ownerClient, cookie, origin}) {
  const prefix = project.id;
  const reference = await seedContext({client: ownerClient, project, cookie, origin, prefix});
  const attachment = await ownerClient.uploadAttachment({spaceId: prefix, requestId: prefix + '-attachment',
    name: 'original-proof.txt', mediaType: 'text/plain', bytes: Buffer.from('Original attachment for ' + prefix)});
  assert.equal(attachment.state, 'saved');
  const title = 'Inbox discussion ' + prefix, firstTitle = 'Original first ' + prefix, titleWithBuild = 'Original selected ' + prefix;
  const body = 'Original selected feedback [#1] for ' + prefix, originalReply = 'Original retained reply for ' + prefix;
  const input = {spaceId: prefix, requestId: prefix + '-submit', conversations: [{title, clientId: 'discussion', comments: [
    {clientId: 'control', title: firstTitle, body: 'Other comment without a source version', contextRefs: []},
    {clientId: 'selected', title: titleWithBuild, body, sourceBuild: {projectId: prefix, buildId: candidate.buildId},
      contextRefs: [{markerId: 1, reference}], attachmentRefs: [{resourceId: attachment.attachment.resourceId}]},
  ]}]};
  const submitted = await ownerClient.submitFeedback(input);
  assert.equal(submitted.state, 'returned');
  assert.equal(submitted.result.ok, true);
  assert.equal(submitted.result.value.state, 'complete');
  assert.deepEqual(submitted.originalRequest, input);
  const steps = submitted.result.value.steps;
  const annotations = steps.filter(step => step.kind === 'annotation').map(({address}) => address);
  assert.equal(annotations.length, 2);
  const feedbackId = annotations[1], conversationId = steps.find(step => step.kind === 'conversation')?.address;
  assert.ok(feedbackId && conversationId && feedbackId !== annotations[0]);
  const reply = await ownerClient.reply({spaceId: prefix, feedbackId, requestId: prefix + '-original-reply', body: originalReply});
  assert.equal(reply.state, 'saved');
  assert.ok(reply.responseId);
  return {title, firstTitle, titleWithBuild, body, originalReply, feedbackId, conversationId, replyId: reply.responseId,
    submitted, reference, attachmentId: attachment.attachment.resourceId,
    route: feedbackRoute(project.ui, 'feedback', {space: prefix, conversation: conversationId, feedback: feedbackId})};
}

async function readOriginal(client, project, inbox) {
  const input = {spaceId: project.id, feedbackId: inbox.feedbackId};
  const value = await client.readFeedbackSubject(input);
  assert.equal(value.spaceId, project.id);
  assert.equal(value.feedbackId, inbox.feedbackId);
  assert.equal(value.record.state, 'valid');
  assert.equal(value.record.record.content, inbox.body);
  assert.ok(value.attachments.items.some(item => item.resourceId === inbox.attachmentId));
  const {responses} = await client.readFeedbackDiscussion(input);
  const reply = responses.items?.find(response => response.address === inbox.replyId);
  assert.equal(reply?.read.state, 'valid');
  assert.equal(reply.read.record.content, inbox.originalReply);
  return {value, responses: responses.items};
}

async function selectOriginal(page, inbox) {
  await queueItem(page, inbox.title).click();
  await expect(heading(details(page), inbox.firstTitle)).toBeVisible();
  await exact(details(page), '会话内评论').selectOption(inbox.feedbackId);
  await expect(heading(details(page), inbox.titleWithBuild)).toBeVisible();
  await expect(details(page).getByText(inbox.body, {exact: true})).toBeVisible();
  await expect(details(page).getByText(inbox.originalReply, {exact: true})).toBeVisible();
}

function say(t, id, evidence) {
  t.diagnostic(JSON.stringify({journey: id, ...evidence}));
}

export default async function run({t, check, fixture, candidate}) {
  const {origin, baseURL, admin} = fixture;
  const base = new URL(baseURL);
  assert.equal(base.origin, origin);
  assert.ok(base.protocol === 'http:' && base.hostname === '127.0.0.1' && base.pathname.endsWith('/'),
    'Account journeys require the isolated loopback Worker');
  assert.ok(admin?.username && admin?.password && process.env.CHROME_EXECUTABLE);
  assert.match(candidate.sha, /^[a-f0-9]{40}$/);
  assert.match(candidate.tree, /^[a-f0-9]{40}$/);
  assert.ok(candidate.buildId.startsWith(candidate.sha + '-'));
  const stagedHTML = await readFile(join(candidate.assetsDir, 'ui/index.html'), 'utf8');
  const entry = stagedHTML.match(/<script\b[^>]*\btype="module"[^>]*\bsrc="(?:\.\/|\/ui\/)?(assets\/[^"]+)"/)?.[1];
  assert.ok(entry, 'Missing staged Workbench entry');
  const entryURL = new URL(entry, uiURL(baseURL)).href;
  const entrySha = digest(await readFile(join(candidate.assetsDir, 'ui', entry)));
  const consoleURL = uiURL(baseURL);
  const browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE, args: ['--no-sandbox']});
  t.after(() => browser.close());
  const clipboard = ['clipboard-read', 'clipboard-write'];
  const adminPage = await browser.newPage();
  const ownerContext = await browser.newContext({permissions: clipboard});
  const owner = await ownerContext.newPage();
  const outsider = await browser.newPage();
  const tag = 'awb-' + randomUUID().slice(0, 8);
  const ownerName = tag + '-owner', outsiderName = tag + '-other';
  const initialPassword = randomUUID(), newPassword = randomUUID();
  const me = baseURL + 'account/me';
  let primary, alternate, foreign, inbox, ownerClient;
  const errors = [];
  const watch = page => {page.on('pageerror', error => errors.push(error.name)); return page;};
  for (const page of [adminPage, owner, outsider]) watch(page);

  await check('A2', async () => {
    const entryResponse = adminPage.waitForResponse(response => response.url() === entryURL);
    assert.equal((await adminPage.goto(consoleURL)).status(), 200);
    const entryAsset = await entryResponse;
    assert.equal(entryAsset.status(), 200);
    assert.equal(digest(await entryAsset.body()), entrySha, 'Browser entry bytes must match staged candidate');
    say(t, 'candidate', {sha: candidate.sha, tree: candidate.tree, buildId: candidate.buildId,
      chrome: browser.version(), entry, entrySha});
    await expect(button(adminPage, '创建用户')).toHaveCount(0);
    await signIn(adminPage, admin.username, admin.password);
    await button(adminPage, '用户').click();
    await createUser(adminPage, ownerName, initialPassword);
    await createUser(adminPage, outsiderName, initialPassword);

    await outsider.goto(consoleURL);
    await signIn(outsider, outsiderName, initialPassword);
    await expect(outsider.getByText('暂无项目', {exact: true})).toBeVisible();
    const revoked = await sessionCookie(outsider, consoleURL);
    await button(row(adminPage, outsiderName), outsiderName + ' 重置密码').click();
    await exact(dialog(adminPage), '新密码').fill(newPassword);
    await button(dialog(adminPage), '重置密码').click();
    await expect(adminPage.getByRole('status')).toContainText('已重置 ' + outsiderName);
    assert.equal((await fetch(me, {headers: {cookie: revoked}})).status, 401);
    await outsider.reload();
    await signIn(outsider, outsiderName, initialPassword);
    await expect(outsider.getByRole('alert')).toContainText('用户名或密码不正确');
    await signIn(outsider, outsiderName, newPassword);
    await expect(heading(outsider, '项目')).toBeVisible();
    assert.equal((await (await outsider.request.get(me)).json()).user.username, outsiderName);
    foreign = await createProject(outsider, baseURL, tag + '-beta', 'Beta ' + tag);

    await owner.goto(consoleURL);
    await signIn(owner, ownerName, initialPassword);
    await expect(owner.getByText('暂无项目', {exact: true})).toBeVisible();
    primary = await createProject(owner, baseURL, tag + '-alpha', "Alpha 项目 ' " + tag);
    alternate = await createProject(owner, baseURL, tag + '-alt', 'Alternate ' + tag);
    for (const [page, hidden, admitted] of [[owner, foreign, primary], [outsider, primary, foreign]]) {
      await expect(button(page, '用户')).toHaveCount(0);
      await expect(row(page, admitted.name)).toBeVisible();
      await expect(row(page, hidden.name)).toHaveCount(0);
      assert.equal((await page.request.get(hidden.ui)).status(), 404);
      assert.equal((await page.request.get(baseURL + 'account/projects/' + hidden.id)).status(), 404);
      assert.equal((await page.request.get(baseURL + 'account/users')).status(), 403);
    }
    say(t, 'A2', {createdRoles: ['user', 'user'], revokedSession: 401, foreignProject: 404, ordinaryUserManagement: 403});
  });

  await check('A1', async () => {
    const page = watch(await browser.newPage());
    try {
      await page.goto(consoleURL);
      await signIn(page, ownerName, randomUUID());
      await expect(page.getByRole('alert')).toContainText('用户名或密码不正确');
      await signIn(page, ownerName, initialPassword);
      await expect(row(page, primary.name)).toBeVisible();
      const discovery = page.waitForResponse(response => response.url() === primary.endpoint + 'api/v1/feedback-service/discovery' && response.ok());
      await enterProject(page, primary);
      const response = await discovery;
      const request = await response.request().allHeaders();
      assert.ok(request.cookie, 'Project discovery must use the real browser session');
      assert.equal(request.authorization, undefined);
      assert.equal((await response.json()).project.id, primary.id);
      await expect(exact(page, '管理令牌')).toHaveCount(0);
      await link(page, '返回项目').click();
      await expect(page).toHaveURL(consoleURL);
      await enterProject(page, primary);
      const revoked = await sessionCookie(page, consoleURL);
      await button(page, '退出登录').click();
      await expect(page).toHaveURL(consoleURL);
      await expect(heading(page, '登录')).toBeVisible();
      assert.equal((await fetch(me, {headers: {cookie: revoked}})).status, 401);
      assert.equal((await page.goto(primary.ui)).status(), 404);
      say(t, 'A1', {projectId: primary.id, mount: new URL(primary.ui).pathname, discovery: 'same-origin-cookie', logout: 401});
    } finally {await page.close();}
  });

  await check('A3', async () => {
    const cookie = await sessionCookie(owner, consoleURL);
    ownerClient = await asSession(primary.endpoint, origin, cookie);
    inbox = await seedInbox({project: primary, candidate, ownerClient, cookie, origin});
    await button(row(owner, primary.name), primary.name + ' 设置').click();
    const settings = dialog(owner);
    const onboarding = settings.getByRole('region', {name: '项目接入', exact: true});
    assert.equal(await copyField(owner, onboarding, '项目地址'), primary.endpoint);
    const target = exact(onboarding, '目标网页 URL');
    await expect(target).toHaveValue('');
    await onboarding.getByText('交给 Agent', {exact: true}).click();
    const role = exact(onboarding, '选择任务');
    await expect(role).toHaveValue('manage');
    const manage = await copyField(owner, onboarding, 'Agent 指令');
    await role.selectOption('submit');
    await expect(exact(onboarding, 'Agent 指令')).toHaveCount(0);
    const webpage = 'https://App.Example.com:443/test?mode=feedback&side=right#item';
    await target.fill(webpage);
    const submit = await copyField(owner, onboarding, 'Agent 指令');
    await onboarding.getByText('安装 dancingai 命令', {exact: true}).click();
    const install = await copyField(owner, onboarding, '安装命令');
    await expect(onboarding.getByRole('link', {name: '下载 CLI 文件'})).toHaveAttribute('href', primary.endpoint + 'tools/dancingai-v5.mjs');
    await verifyAgentHandoff({candidate, project: primary, alternate, inbox, install, manage, submit, webpage});
    await onboarding.getByText('网页脚本 · submit', {exact: true}).click();
    const script = await copyField(owner, onboarding, '网页脚本');
    assert.ok(script.includes('src="' + primary.endpoint + 'dancingai.js"'));
    assert.ok(script.includes('data-endpoint="' + primary.endpoint + '"'));
    assert.ok(![primary.submit, primary.manage].some(token => script.includes(token)), 'Onboarding script must not contain a token');
    await button(settings, '查看提交令牌').click();
    assert.ok(await copyField(owner, settings, '提交 · submit') === primary.submit, 'Revealed submit credential must be the original');
    await button(settings, '隐藏提交令牌').click();
    await expect(exact(settings, '提交 · submit')).toHaveCount(0);
    async function verifyRole(role, token) {
      const client = await asToken(primary.endpoint, token);
      assert.equal(client.discovery.project.id, primary.id);
      assert.equal(client.discovery.project.capabilities.read, role === 'manage');
      assert.equal(client.discovery.project.capabilities.create, true);
      if (role === 'manage') await readOriginal(client, primary, inbox);
      else await assert.rejects(() => client.listFeedback({spaceId: primary.id}), {status: 403});
    }
    for (const [role, other, label] of [['manage', 'submit', '管理 · manage'], ['submit', 'manage', '提交 · submit']]) {
      const old = primary[role];
      await button(settings, '轮换 ' + label).click();
      await expect(settings.getByText(/旧令牌立即失效/)).toBeVisible();
      await button(settings, '确认轮换').click();
      const rotated = await copyField(owner, settings, label);
      assert.ok(rotated && rotated !== old, 'Rotation must issue a new credential for that role');
      await expect(settings.getByText(/旧令牌已失效/)).toBeVisible();
      await assert.rejects(() => asToken(primary.endpoint, old), {status: 401});
      await verifyRole(role, rotated);
      await verifyRole(other, primary[other]);
      primary[role] = rotated;
      await closeDialog(owner);
      await button(row(owner, primary.name), primary.name + ' 设置').click();
    }
    await button(settings, '停用项目').click();
    await button(settings, '确认停用项目').click();
    await expect(settings.getByText('已停用', {exact: true})).toBeVisible();
    const disabledDetail = watch(await ownerContext.newPage());
    try {assert.equal((await disabledDetail.goto(inbox.route)).status(), 404);}
    finally {await disabledDetail.close();}
    for (const token of [primary.manage, primary.submit]) await assert.rejects(() => asToken(primary.endpoint, token), {status: 404});
    await button(settings, '恢复项目').click();
    await button(settings, '确认恢复项目').click();
    await expect(settings.getByText('启用', {exact: true})).toBeVisible();
    await closeDialog(owner);
    await enterProject(owner, primary);
    await expect(queueItem(owner, inbox.title)).toBeVisible();
    await readOriginal(ownerClient, primary, inbox);
    assert.deepEqual(await ownerClient.lookupRequest({spaceId: primary.id, requestId: inbox.submitted.originalRequest.requestId}),
      {state: 'found', result: inbox.submitted});
    say(t, 'A3', {projectId: primary.id, rotated: ['manage', 'submit'], stale: 401, disabled: 404, restoredFeedback: inbox.feedbackId});
  });

  await check('W1', async () => {
    await selectOriginal(owner, inbox);
    await button(details(owner), '复制反馈链接').click();
    await expect.poll(async () => (await owner.evaluate(() => navigator.clipboard.readText())) === inbox.route).toBe(true);
    const deepLink = await owner.evaluate(() => navigator.clipboard.readText());
    const reopened = watch(await ownerContext.newPage());
    try {
      assert.equal((await reopened.goto(deepLink)).status(), 200);
      await expect(reopened).toHaveURL(inbox.route);
      await expect(heading(details(reopened), inbox.titleWithBuild)).toBeVisible();
      await expect(details(reopened).getByText(inbox.body, {exact: true})).toBeVisible();
      await expect(details(reopened).getByText(inbox.originalReply, {exact: true})).toBeVisible();
      await readOriginal(ownerClient, primary, inbox);
    } finally {await reopened.close();}
    say(t, 'W1', {projectId: primary.id, conversationId: inbox.conversationId, feedbackId: inbox.feedbackId,
      originalReplyId: inbox.replyId, originalRequestId: inbox.submitted.originalRequest.requestId});
  });

  await check('W2', async () => {
    const body = 'Workbench response after a lost reply receipt ' + tag;
    const replyURL = primary.endpoint + 'api/v1/feedback-service/reply';
    const requestURL = primary.endpoint + 'api/v1/feedback-service/request';
    const statusURL = primary.endpoint + 'api/v1/feedback-service/status';
    const sends = [];
    const recordSend = request => {
      if (request.url() === replyURL && request.method() === 'POST') sends.push(request.postDataJSON());
    };
    owner.on('request', recordSend);
    let saved, upstreamStatus, upstreamError;
    // Let the Worker execute the real request. Lose only the response observed by Chrome.
    const loseReplyResponse = async route => {
      try {
        const upstream = await route.fetch();
        upstreamStatus = upstream.status();
        saved = await upstream.json();
      } catch (error) {
        upstreamError = error;
      } finally {
        await route.abort('failed');
      }
    };
    await owner.route(replyURL, loseReplyResponse);
    try {
      const editor = details(owner).getByRole('textbox', {name: '回复内容', exact: true});
      const send = button(details(owner), '发送回复');
      await editor.fill(body);
      await send.click();
      const recovery = details(owner).getByRole('region', {name: '原请求待核对', exact: true});
      await expect(recovery).toContainText('回复结果待核对');
      assert.ifError(upstreamError);
      assert.equal(upstreamStatus, 200, 'Only the browser response should fail');
      assert.equal(saved?.state, 'saved', 'Worker must acknowledge the real reply before simulating response loss');
      assert.equal(saved.feedbackId, inbox.feedbackId);
      assert.equal(saved.projectId, primary.id);
      assert.ok(saved.responseId);
      assert.equal(sends.length, 1);
      const requestId = sends[0].requestId;
      assert.ok(requestId);
      assert.equal(sends[0].feedbackId, inbox.feedbackId);
      assert.equal(sends[0].body, body);
      assert.equal(saved.originalRequest.requestId, requestId);
      await expect(send).toBeDisabled();
      await expect(editor).toBeDisabled();
      await expect(editor).toHaveValue(body);
      await recovery.getByText('查看原请求', {exact: true}).click();
      await expect(recovery.getByRole('region', {name: '原请求内容', exact: true})).toContainText(requestId);
      const [lookup] = await Promise.all([
        owner.waitForResponse(response => response.url() === requestURL && response.request().postDataJSON()?.requestId === requestId),
        button(recovery, '核对结果').click(),
      ]);
      assert.equal(lookup.status(), 200);
      const lookupReceipt = await lookup.json();
      assert.equal(lookupReceipt.state, 'found');
      assert.equal(lookupReceipt.projectId, primary.id);
      assert.deepEqual(lookupReceipt.result, saved);
      await expect(recovery).toHaveCount(0);
      await expect(details(owner).getByText(body, {exact: true})).toBeVisible();

      const state = exact(details(owner), '反馈状态');
      await expect(state).toHaveValue('open');
      const [status] = await Promise.all([
        owner.waitForResponse(response => response.url() === statusURL && response.request().method() === 'POST'),
        state.selectOption('addressed'),
      ]);
      assert.equal(status.status(), 200);
      const statusSaved = await status.json(), statusRequest = status.request().postDataJSON();
      assert.equal(statusSaved.state, 'saved');
      assert.equal(statusSaved.feedbackId, inbox.feedbackId);
      assert.equal(statusSaved.projectId, primary.id);
      assert.equal(statusRequest.feedbackId, inbox.feedbackId);
      assert.equal(statusRequest.status, 'addressed');
      assert.ok(statusRequest.requestId && statusRequest.requestId !== requestId);
      const statusReceipt = await ownerClient.lookupRequest({spaceId: primary.id, requestId: statusRequest.requestId});
      assert.equal(statusReceipt.state, 'found');
      assert.equal(statusReceipt.result.state, 'saved');
      assert.equal(statusReceipt.result.spaceId, primary.id);
      assert.equal(statusReceipt.result.feedbackId, inbox.feedbackId);
      assert.deepEqual(statusReceipt.result.originalRequest, {...statusRequest, spaceId: primary.id});
      await expect(state).toHaveValue('addressed');

      await owner.reload();
      await expect(owner).toHaveURL(inbox.route);
      await expect(state).toHaveValue('addressed');
      await expect(details(owner).getByText(body, {exact: true})).toHaveCount(1);
      await expect(details(owner).getByText(body, {exact: true})).toBeVisible();
      const {value, responses} = await readOriginal(ownerClient, primary, inbox);
      assert.equal(value.record.record.metadata.status, 'addressed');
      const replies = responses.filter(item => item.read.state === 'valid' && item.read.record.content === body);
      assert.deepEqual(replies.map(item => item.address), [saved.responseId]);
      assert.equal(sends.length, 1, 'Lost response must not dispatch another reply');
      say(t, 'W2', {projectId: primary.id, feedbackId: inbox.feedbackId, replyId: saved.responseId,
        replyRequestId: requestId, statusRequestId: statusRequest.requestId, status: 'addressed', totalReplyWrites: sends.length});
    } finally {
      owner.off('request', recordSend);
      await owner.unroute(replyURL, loseReplyResponse);
    }
  });

  await check('W3', async () => {
    const page = watch(await browser.newPage({viewport: {width: 390, height: 844}}));
    const fits = () => expect.poll(() => page.evaluate(() => innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    try {
      await page.goto(consoleURL);
      await expect(button(page, '登录')).toBeInViewport();
      await fits();
      await signIn(page, ownerName, initialPassword);
      await enterProject(page, primary);
      await queueItem(page, inbox.title).waitFor();
      await link(page, '返回项目').click();
      const [alternateInbox] = await Promise.all([
        page.waitForResponse(response => response.url() === alternate.endpoint + 'api/v1/feedback-service/conversations' && response.ok()),
        enterProject(page, alternate),
      ]);
      const alternateData = await alternateInbox.json();
      assert.equal(alternateData.projectId, alternate.id);
      assert.deepEqual(alternateData.items, []);
      await expect(queue(page).getByRole('status')).toHaveText('0 项');
      await expect(queueItem(page, inbox.title)).toHaveCount(0);
      await expect(heading(details(page), inbox.titleWithBuild)).toHaveCount(0);
      await fits();
      await link(page, '返回项目').click();
      await enterProject(page, primary);
      await selectOriginal(page, inbox);
      await fits();

      const evidence = button(details(page), '现场与关联');
      await evidence.click();
      const panel = page.getByRole('complementary', {name: '关联证据', exact: true});
      await button(panel, '检查现场 · 1').click();
      await expect(panel.getByRole('img', {name: '原现场图片 1'})).toBeInViewport();
      await fits();
      await button(page.getByRole('dialog', {name: '现场与关联', exact: true}), '关闭').click();
      await expect(panel).toBeHidden();
      await expect(evidence).toBeFocused();
      await button(details(page), '返回队列').click();
      const selected = queueItem(page, inbox.title);
      await expect(selected).toHaveAttribute('aria-current', 'true');
      assert.equal(hashParams(page.url()).get('feedback'), inbox.feedbackId);
      await expect(selected).toBeFocused();
      await expect(selected).toBeInViewport();
      await fits();
      say(t, 'W3', {viewport: [390, 844], projects: [primary.id, alternate.id, primary.id], feedbackId: inbox.feedbackId,
        returnedToSelectedQueue: true});
    } finally {await page.close();}
  });

  await check('O1', async () => {
    await publishWorkbenchSource({endpoint: baseURL, projectId: primary.id, buildId: candidate.buildId,
      commit: candidate.sha, output: candidate.privateWorkbenchDir, token: primary.manage});
    await link(owner, '源码版本').click();
    const catalog = owner.getByRole('region', {name: 'Source Map 发布记录', exact: true});
    const filter = exact(catalog, 'Source Map 版本 ID');
    const version = catalog.getByRole('row').filter({has: owner.getByRole('rowheader', {name: candidate.buildId, exact: true})});
    const missingBuild = 'absent-' + tag;
    await expect(catalog.getByText(primary.id, {exact: true})).toBeVisible();
    await filter.fill(missingBuild);
    await button(catalog, '筛选').click();
    await expect(catalog.getByText('版本 ' + missingBuild + ' 未上传', {exact: true})).toBeVisible();
    await expect(version).toHaveCount(0);
    await filter.fill(candidate.buildId);
    await button(catalog, '筛选').click();
    await expect(version).toContainText('已发布');
    await expect(version.getByText(candidate.sha.slice(0, 8), {exact: true})).toHaveAttribute('title', candidate.sha);
    await link(version, '查看版本 ' + candidate.buildId + ' 的反馈').click();
    const params = hashParams(owner.url());
    assert.equal(params.get('project'), primary.id);
    assert.equal(params.get('build'), candidate.buildId);
    await queueItem(owner, inbox.titleWithBuild).click();
    await expect(queueItem(owner, inbox.firstTitle)).toHaveCount(0);
    await expect(heading(details(owner), inbox.titleWithBuild)).toBeVisible();
    await expect(details(owner).getByText(inbox.body, {exact: true})).toBeVisible();
    assert.equal(hashParams(owner.url()).get('feedback'), inbox.feedbackId);
    await link(details(owner), '源码版本：' + candidate.buildId).click();
    await expect(version).toBeVisible();
    assert.equal(hashParams(owner.url()).get('project'), primary.id);
    assert.equal(hashParams(owner.url()).get('build'), candidate.buildId);
    await link(owner, '返回项目').click();
    await enterProject(owner, alternate);
    await link(owner, '源码版本').click();
    await filter.fill(candidate.buildId);
    await button(catalog, '筛选').click();
    await expect(catalog.getByText('版本 ' + candidate.buildId + ' 未上传', {exact: true})).toBeVisible();
    await expect(catalog.getByText(alternate.id, {exact: true})).toBeVisible();
    await expect(version).toHaveCount(0);
    say(t, 'O1', {projectId: primary.id, foreignBuildProject: alternate.id, buildId: candidate.buildId, feedbackId: inbox.feedbackId});
  });

  await check('O2', async () => {
    assert.equal((await owner.goto(inbox.route)).status(), 200);
    await expect(heading(details(owner), inbox.titleWithBuild)).toBeVisible();
    await button(details(owner), '现场与关联').click();
    const evidence = owner.getByRole('complementary', {name: '关联证据', exact: true});
    await expect(evidence.getByText('Original attachment for ' + primary.id, {exact: true})).toBeVisible();
    await button(evidence, '检查现场 · 1').click();
    await button(evidence, '在材料页打开').click();
    await expect.poll(() => hashParams(owner.url()).get('resource')).toBe(inbox.reference.resourceAddress);
    assert.equal(hashParams(owner.url()).get('fromFeedback'), inbox.feedbackId);
    const linkedMaterial = owner.url();
    const image = evidence.getByRole('img', {name: '原现场图片 1'});
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate(img => [img.naturalWidth, img.naturalHeight])).toEqual([1, 1]);
    const [download] = await Promise.all([owner.waitForEvent('download'), link(evidence, '下载原图片').click()]);
    assert.equal(download.suggestedFilename(), 'context-1.png');
    const imageSha = digest(await readFile(await download.path()));
    assert.equal(imageSha, digest(png));
    await button(evidence, '返回原反馈').click();
    await expect(owner).toHaveURL(inbox.route);
    await expect(heading(details(owner), inbox.titleWithBuild)).toBeVisible();
    await expect(details(owner).getByText(inbox.originalReply, {exact: true})).toBeVisible();

    await link(owner, '现场材料').click();
    await expect(heading(owner, '现场材料')).toBeVisible();
    await owner.getByRole('button').filter({hasText: inbox.reference.resourceAddress}).click();
    assert.equal(hashParams(owner.url()).get('resource'), inbox.reference.resourceAddress);
    await expect(owner.getByRole('img', {name: '原现场图片 1'})).toBeVisible();
    await owner.goto(linkedMaterial);
    await expect(button(evidence, '返回原反馈')).toBeVisible();
    await link(owner, '现场材料').click();
    await expect(heading(owner, '现场材料')).toBeVisible();
    assert.equal(hashParams(owner.url()).get('resource'), inbox.reference.resourceAddress);
    assert.equal(hashParams(owner.url()).has('fromFeedback'), false);

    // The foreign owner may read their own materials. A literal foreign address must not
    // silently resolve to a local item even when the local directory has a valid entry.
    const foreignCookie = await sessionCookie(outsider, consoleURL);
    const foreignClient = await asSession(foreign.endpoint, origin, foreignCookie);
    const decoy = await seedContext({client: foreignClient, project: foreign, cookie: foreignCookie, origin, prefix: foreign.id});
    const noAccess = await foreignClient.readContext({spaceId: foreign.id, resourceAddress: inbox.reference.resourceAddress, lane: 'visual'});
    assert.notEqual(noAccess.state, 'available');
    await enterProject(outsider, foreign);
    await link(outsider, '现场材料').click();
    await expect(outsider.getByRole('button').filter({hasText: decoy.resourceAddress})).toBeVisible();
    const foreignLink = feedbackRoute(foreign.ui, 'contexts', {space: foreign.id, resource: inbox.reference.resourceAddress});
    await outsider.goto(foreignLink);
    await expect(outsider.getByText('此侧面未保存或不可读取', {exact: true})).toBeVisible();
    await expect(outsider.getByRole('img', {name: '原现场图片 1'})).toHaveCount(0);
    assert.equal(hashParams(outsider.url()).get('resource'), inbox.reference.resourceAddress);
    assert.deepEqual(errors, [], 'Unexpected page errors during the account and Workbench journeys');
    say(t, 'O2', {projectId: primary.id, feedbackId: inbox.feedbackId, resourceAddress: inbox.reference.resourceAddress,
      imageSha, dimensions: [1, 1], deniedProject: foreign.id, deniedState: noAccess.state});
  });
}

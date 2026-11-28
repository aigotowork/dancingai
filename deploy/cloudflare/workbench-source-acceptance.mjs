/** Exercise the Workbench candidate inside the existing disposable Worker and Chrome journey. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {expect} from '@playwright/test';
import {readWorkbenchSourceCandidate, publishWorkbenchSource, verifyWorkbenchScripts} from './publish-workbench-source.mjs';

export function workbenchSourceIdentity(env = process.env) {
  const {DANCINGAI_WORKER_REQUIRE_SOURCE_MAPS: required, DANCINGAI_WORKBENCH_BUILD_ID: buildId,
    DANCINGAI_RELEASE_SHA: commit, DANCINGAI_WORKBENCH_OUTPUT: output} = env;
  if (required === '1') {
    assert.match(commit ?? '', /^[a-f0-9]{40}$/, 'Source Map acceptance requires DANCINGAI_RELEASE_SHA');
    assert.ok(buildId?.startsWith(commit + '-') && buildId.length > commit.length + 1,
      'Source Map acceptance requires DANCINGAI_WORKBENCH_BUILD_ID for DANCINGAI_RELEASE_SHA');
  }
  return buildId ? {buildId, commit, output} : undefined;
}

export async function prepareWorkbenchSourceAcceptance(options, stagedAssets) {
  const candidate = await readWorkbenchSourceCandidate(options);
  const staged = await readdir(join(stagedAssets, 'ui/assets'));
  assert.deepEqual(staged.filter(name => name.endsWith('.map')), [], 'Staged Workbench must contain no source maps');
  assert.deepEqual(staged.filter(name => name.endsWith('.js')).sort(),
    candidate.scripts.map(({url}) => decodeURIComponent(new URL(url).pathname.split('/').at(-1))).sort(),
    'Staged Workbench scripts must match the private candidate inventory');
  return candidate;
}

async function sourceLocation(file, selectLine, selectColumn) {
  const lines = (await readFile(new URL('../../' + file, import.meta.url), 'utf8')).split('\n');
  const line = lines.findIndex(selectLine);
  assert.ok(line >= 0, 'Missing source fixture in ' + file);
  const column = selectColumn(lines[line]);
  assert.ok(column >= 0, 'Missing source column in ' + file);
  return {file, line: line + 1, column};
}

export function originalWorkbenchLocation() {
  return sourceLocation('workbench/src/product/application/feedback.tsx',
    line => line.includes("'独立评论'"), line => line.indexOf('<button'));
}

function displayed({file, line, column}) {return `${file}:${line}:${column + 1}`;}

export async function retainWorkbenchFeedback(response, submitter, spaceId) {
  assert.equal(response.status(), 200, 'Chrome feedback submission must succeed');
  assert.equal((await response.request().allHeaders()).cookie, undefined, 'Feedback must not use the Workbench session');
  const {requestId, conversations} = response.request().postDataJSON();
  const comment = conversations[0].comments[0];
  assert.ok(requestId, 'Missing request identity in the browser submission');
  const lookup = () => submitter.lookupRequest({spaceId, requestId});
  const receipt = await lookup();
  assert.equal(receipt.state, 'found');
  assert.equal(receipt.result.originalRequest.requestId, requestId);
  const retained = receipt.result.originalRequest.conversations[0].comments[0];
  assert.deepEqual(retained.sourceCapture, comment.sourceCapture);
  assert.deepEqual(retained.sourceBuild, comment.sourceBuild);
  assert.equal(retained.body, comment.body);
  assert.equal(receipt.result.result.value.state, 'complete');
  const feedbackId = receipt.result.result.value.steps.find(step => step.kind === 'annotation').address;
  return {requestId, feedbackId, comment, receipt, lookup};
}

export async function verifyOriginalWorkbenchSource({target, original, manager, openDetail}) {
  const location = await originalWorkbenchLocation();
  assert.deepEqual(JSON.parse(await target.getAttribute('data-dancingai-source')), location);
  const [{markerId, evidence}] = original.comment.sourceCapture.positions;
  assert.deepEqual(evidence, {kind: 'original', basis: 'application', location});
  const readback = await manager.readFeedbackSourcePositions({feedbackId: original.feedbackId});
  assert.equal(readback.feedbackId, original.feedbackId);
  assert.deepEqual(readback.positions, [{markerId, outcome: {state: 'located', basis: 'application', location}}]);
  const detail = await openDetail(original.feedbackId);
  try {await detail.getByLabel('源码定位').getByText(`[#${markerId}] ${displayed(location)}`, {exact: true}).waitFor();}
  finally {await detail.close();}
  return {requestId: original.requestId, feedbackId: original.feedbackId, location};
}

async function verifyReactPrompt(page, ui, resources, location) {
  const editor = ui('textarea.feedback-body').filter({visible: true}).first();
  if (!await editor.isVisible()) await ui('button[aria-label="反馈"]').click();
  const title = '空态 · Empty pane';
  const body = '请检查空态。 Keep this line verbatim.\n' + await editor.inputValue();
  await ui('button[aria-label="编辑标题与标签"]').click();
  await ui('button[aria-label="编辑反馈标题"]').click();
  const titleInput = ui('input[aria-label="反馈标题"]');
  await titleInput.fill(title);
  await titleInput.press('Enter');
  await ui('button[aria-label="关闭反馈设置"]').click();
  await editor.fill(body);

  await ui('button[aria-label="预览复制内容"]').click();
  const preview = await ui('textarea[aria-label="可复制的页面上下文"]').filter({visible: true}).inputValue();
  assert.ok(preview.includes('Title: ' + title));
  assert.ok(preview.includes(body));
  assert.match(preview, /React component FeedbackEmptyState/);
  const source = 'Original source: ' + location.file + ':' + location.line + ':' + location.column;
  assert.ok(preview.includes(source));
  assert.match(preview, /Props: /);
  assert.match(preview, /Image file: /);
  assert.doesNotMatch(preview, /源码：|组件结构：|图片未随文字复制|状态槽位：/);
  await ui('button[aria-label="关闭复制预览"]').click();

  const [download] = await Promise.all([
    page.waitForEvent('download'), ui('button[aria-label="下载上下文 JSON"]').click(),
  ]);
  const bundle = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(bundle.title, title);
  assert.equal(bundle.body, body);
  assert.deepEqual(bundle.resources, resources);

  await page.bringToFront();
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], {origin: new URL(page.url()).origin});
  await ui('button[aria-label="复制给 AI"]').filter({visible: true}).click();
  let copied;
  await expect.poll(async () => {
    copied = await page.evaluate(() => navigator.clipboard.readText());
    return copied;
  }, {timeout: 12_000, message: 'The Agent handoff reached the real clipboard'}).toContain(title);
  assert.match(copied, /^I am reporting a page issue/);
  assert.match(copied, /Complete text materials \(no feedback service connection required\):/);
  assert.match(copied, /Attachments and full context \(GET;/);
  assert.ok(copied.includes(body) && copied.includes(source));
  for (const item of resources) {
    assert.ok(copied.includes(`[#${item.id}]`));
    if (item.mediaType === 'application/json') assert.ok(copied.includes(Buffer.from(item.base64, 'base64').toString('utf8')));
  }
  return {body, title, source};
}

export async function verifyWorkbenchReactFeedback({page, ui, capture, submit, openDetail, manager, submitter, spaceId, expectedBuild}) {
  const target = page.locator('article[aria-label="当前反馈"] .feedback-empty-state').filter({hasText: '选择一条反馈'});
  const pick = {position: {x: 12, y: 12}};
  const panel = selector => ui('[data-surface="runtime"] ' + selector).filter({visible: true});
  const button = label => panel(`button[aria-label="${label}"]`).first();
  const readDraft = () => page.evaluate(async () => (await window.dancingai.notes.read({})).content);
  const file = 'workbench/src/product/presentation/feedback.tsx';
  const location = await sourceLocation(file, line => line.startsWith('export function FeedbackEmptyState('), line => line.indexOf('function'));
  const jsxLocation = await sourceLocation(file, line => line.includes('<div className={`feedback-empty-state'), line => line.indexOf('<div'));
  const component = {kind: 'original', basis: 'component', location};
  const application = {kind: 'original', basis: 'application', location: jsxLocation};

  await ui('button[aria-label="React / Runtime Inspection"]').click();
  await button('选择 Runtime 组件').click();
  await target.click(pick);
  await expect(panel('[role="tab"]').filter({hasText: /^属性与状态$/})).toHaveAttribute('aria-selected', 'true');
  await expect(panel('.dv-studio-reader h3').filter({hasText: /^Props$/})).toBeVisible();
  await panel('[role="tab"]').filter({hasText: /^概览$/}).click();
  await button('加入当前面板上下文').click();
  await panel('button').filter({hasText: '加入完整组件信息'}).click();
  await page.waitForFunction(async () => (await window.dancingai.notes.read({})).content.resources?.filter(item => /^react-.*\.json$/.test(item.name)).length === 2);
  const captures = (await readDraft()).resources.filter(item => /^react-.*\.json$/.test(item.name));
  const details = captures.map(item => JSON.parse(Buffer.from(item.base64, 'base64').toString('utf8')));
  assert.equal(await page.evaluate(() => window.dancingai.page.getStatus().runtime), 'unavailable');
  assert.ok(details.every(detail => detail.component.id.startsWith('browser-react-')), 'Use the original local React observer');
  assert.equal(details[0].component.id, details[1].component.id);
  assert.deepEqual(captures.map(item => item.sourceEvidence), [component, component],
    'Both built-in React materials must retain the selected component definition');
  for (const detail of details) {
    assert.equal(detail.component.displayName, 'FeedbackEmptyState');
    assert.deepEqual(detail.component.source, {...location, kind: 'definition', name: 'FeedbackEmptyState'});
  }
  assert.ok(captures.some(item => item.name === 'react-FeedbackEmptyState.json'));
  assert.ok(details.some(detail => detail.kind === 'react-local-panel' && detail.view === 'overview'));

  await button('截图并预览').click();
  await ui('img[alt="当前对象截图"]').waitFor();
  await ui('button').filter({hasText: /^加入反馈$/, visible: true}).click();

  // This title is rendered by a shared UI package, outside Workbench's application root.
  const headingLocation = await sourceLocation('packages/ui/src/patterns/workspace.tsx',
    line => line.startsWith('export function PageHeading('), line => line.indexOf('function'));
  const heading = page.getByRole('heading', {level: 1, name: '反馈处理', exact: true});
  await button('选择 Runtime 组件').click();
  await heading.click();
  await expect(panel('.dv-studio-subject strong')).toHaveText('PageHeading');
  await panel('[role="tab"]').filter({hasText: /^概览$/}).click();
  await panel('button').filter({hasText: '加入完整组件信息'}).click();
  await page.waitForFunction(async () => (await window.dancingai.notes.read({})).content.resources?.some(item => item.name === 'react-PageHeading.json'));
  const headingMaterial = (await readDraft()).resources.find(item => item.name === 'react-PageHeading.json');
  const headingDetail = JSON.parse(Buffer.from(headingMaterial.base64, 'base64').toString('utf8'));
  assert.deepEqual(headingDetail.component.source, {...headingLocation, kind: 'definition', name: 'PageHeading'});
  assert.deepEqual(headingMaterial.sourceEvidence, {kind: 'original', basis: 'component', location: headingLocation});

  await capture(target, pick);
  await page.waitForFunction(async () => {
    const {resources} = (await window.dancingai.notes.read({})).content;
    return resources?.some(item => item.mediaType === 'image/png') && resources.some(item => item.name === 'inspection-html-overview.json');
  });
  const {resources} = await readDraft();
  const image = resources.find(item => item.mediaType === 'image/png');
  assert.equal(Buffer.from(image.base64, 'base64').subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const html = resources.find(item => item.name === 'inspection-html-overview.json');
  assert.deepEqual(html.sourceEvidence, application);
  const expected = [...captures.map(item => ({markerId: item.id, evidence: component})), {markerId: headingMaterial.id, evidence: headingMaterial.sourceEvidence}, {markerId: html.id, evidence: application}]
    .sort((a, b) => a.markerId - b.markerId);
  const prompt = await verifyReactPrompt(page, ui, resources, location);
  const {requestId, feedbackId, comment, receipt} = await retainWorkbenchFeedback(await submit(), submitter, spaceId);
  assert.ok(comment.body.startsWith(prompt.body));
  assert.ok(comment.body.includes(prompt.source));
  assert.doesNotMatch(comment.body, /源码：|组件结构：|图片未随文字复制|状态槽位：/);
  assert.equal(receipt.result.originalRequest.conversations[0].title, prompt.title);
  assert.deepEqual(comment.sourceBuild, expectedBuild);
  assert.deepEqual(comment.sourceCapture.positions, expected);
  assert.deepEqual(receipt.result.originalRequest.conversations[0].comments[0].attachmentRefs, comment.attachmentRefs);
  const retained = await Promise.all(comment.attachmentRefs.map(({resourceId}) => manager.readAttachment({spaceId, feedbackId, resourceId})));
  const digest = base64 => createHash('sha256').update(Buffer.from(base64, 'base64')).digest('hex');
  assert.deepEqual(retained.map(item => [item.name, item.mediaType, digest(item.bytesBase64)]).sort(),
    [...captures, image, headingMaterial, html].map(item => [`[#${item.id}] ${item.name}`, item.mediaType, digest(item.base64)]).sort());
  const {positions} = await manager.readFeedbackSourcePositions({feedbackId});
  assert.deepEqual(positions, expected.map(({markerId, evidence: {basis, location}}) => ({markerId, outcome: {state: 'located', basis, location}})));
  const detail = await openDetail(feedbackId);
  try {
    for (const {markerId, evidence} of expected) {
      await detail.getByLabel('源码定位').getByText(`[#${markerId}] ${displayed(evidence.location)}`, {exact: true}).waitFor();
    }
  } finally {await detail.close();}
  return {requestId, feedbackId, positions, englishPrompt: ['preview', 'clipboard', 'export', 'original submission']};
}

export async function markGeneratedWorkbenchSource(target) {
  const frame = await target.evaluate(element => {
    if (!window.workbenchEntryStack) throw Error('No generated Workbench entry stack in Chrome');
    window.DancingAI.markFeedbackSource(element, {stack: window.workbenchEntryStack});
    return window.workbenchEntryStack.split('\n')[0];
  });
  const generated = frame.match(/(https?:\/\/[^\s()]+):(\d+):(\d+)\)?$/);
  assert.ok(generated, 'Missing generated Workbench coordinates in ' + frame);
  return {kind: 'generated', script: generated[1], line: Number(generated[2]), column: Number(generated[3]) - 1};
}

async function publicationPhase(phase, body, action) {
  try {return await action();}
  catch (error) {
    throw new Error(`Workbench Source Map: ${phase} failed (${Buffer.byteLength(body)} request bytes)`, {cause: error});
  }
}

export async function verifyGeneratedWorkbenchSource({candidate, assets, generated, position, manager, submitter,
  otherManager, endpoint, token, submitToken, otherEndpoint, otherManageToken, openDetail}) {
  const {publication, scripts} = assets, {projectId, buildId, commit} = publication;
  const build = {projectId, buildId};
  const [{markerId, evidence}] = generated.comment.sourceCapture.positions;
  assert.deepEqual(generated.comment.sourceBuild, build);
  assert.deepEqual(evidence, {...position, build});
  const script = publication.scripts.find(({url}) => url === position.script);
  assert.ok(script, 'Chrome frame is missing from the private map manifest: ' + position.script);
  const {feedbackId, requestId} = generated;
  const readPositions = async () => {
    const readback = await manager.readFeedbackSourcePositions({feedbackId});
    assert.equal(readback.feedbackId, feedbackId);
    assert.equal(readback.spaceId, projectId);
    return readback.positions;
  };
  assert.deepEqual(await readPositions(), [{markerId, build, outcome: {state: 'missing-build'}}]);
  const detail = await openDetail(feedbackId);
  try {
    const details = detail.getByLabel('源码定位');
    await details.getByText(/等待上传此构建的映射/).waitFor();
    const originalLink = detail.url();

    const publish = (phase, target, credential, body, expected) => publicationPhase(phase, body, async () => {
      const response = await fetch(target + 'api/v1/source-builds', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(45_000),
        headers: {'content-type': 'application/json', authorization: 'Bearer ' + credential}, body,
      });
      assert.equal(response.status, expected);
      return response;
    });
    // Admission can refuse before reading the body; keep those checks independent of streamed uploads.
    const smallest = publication.scripts.map(script => ({script, size: Buffer.byteLength(JSON.stringify(script))}))
      .reduce((a, b) => a.size <= b.size ? a : b).script;
    const probe = JSON.stringify({...publication, scripts: [smallest]});
    assert.ok(Buffer.byteLength(probe) < 16 * 1024, 'Publication admission probe must fit in one small request');
    await publish('reject submit credential', endpoint, submitToken, probe, 401);
    await publish('reject other project credential', endpoint, otherManageToken, probe, 401);
    await publish('reject other project build identity', otherEndpoint, otherManageToken, probe, 403);
    const full = JSON.stringify(publication);
    const receipt = await publicationPhase('publish full candidate', full, () => publishWorkbenchSource({...candidate, token}));
    assert.deepEqual(receipt, {...build, state: 'published', scripts: publication.scripts.length});
    const repeated = await publish('retry full candidate', endpoint, token, full, 200);
    assert.deepEqual(await repeated.json(), {...receipt, state: 'unchanged'});
    const changed = structuredClone(publication);
    changed.scripts[0].map.names.push('different-map-bytes');
    await publish('reject changed full candidate', endpoint, token, JSON.stringify(changed), 409);

    await assert.rejects(() => otherManager.readFeedbackSourcePositions({feedbackId}), {status: 404});
    await assert.rejects(() => submitter.readFeedbackSourcePositions({feedbackId}), {status: 403});
    await assert.rejects(() => submitter.readSourceBuilds({buildId}), {status: 403});
    const foreignCatalogue = await otherManager.readSourceBuilds({buildId});
    assert.equal(foreignCatalogue.state, 'available');
    assert.deepEqual(foreignCatalogue.items, []);
    assert.deepEqual(await otherManager.lookupRequest({requestId}), {state: 'not-found'});

    const location = await sourceLocation('workbench/src/main-product.tsx',
      line => line.includes("document.getElementById('root')"), line => line.indexOf('getElementById'));
    assert.deepEqual(await readPositions(), [{markerId, build, outcome: {state: 'located', basis: 'source-map', location}}]);
    await detail.reload();
    assert.equal(detail.url(), originalLink, 'Reopened a different feedback link');
    await details.getByText(`[#${markerId}] ${displayed(location)} (${projectId} / ${buildId})`, {exact: true}).waitFor();
    assert.deepEqual(await generated.lookup(), generated.receipt, 'Map publication must not change the original request or receipt');
    await verifyWorkbenchScripts(scripts);
    return {buildId, commit, scripts: scripts.length, privateMaps: receipt.scripts, requestId, feedbackId,
      publicationBytes: {admissionProbe: Buffer.byteLength(probe), full: Buffer.byteLength(full)},
      generated: {script: new URL(position.script).pathname, line: position.line, column: position.column, sha256: script.sha256},
      location, observed: ['missing-build', 'published', 'unchanged', 'conflict', 'source-map']};
  } finally {await detail.close();}
}

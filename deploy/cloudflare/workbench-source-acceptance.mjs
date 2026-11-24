/** Exercise the Workbench candidate inside the existing disposable Worker and Chrome journey. */
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {join} from 'node:path';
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

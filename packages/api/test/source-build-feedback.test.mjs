/** Exercise build filtering against both real stores without opening a listener. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {createFeedbackServiceProvider} from '../dist/feedback-service/provider.js';

for (const kind of ['files', 'sqlite']) test(`${kind}: exact build feedback query includes legacy provenance and isolates spaces before limiting`, async t => {
  const root = await mkdtemp(join(tmpdir(), 'source-build-feedback-'));
  const feedback = await createFeedback({cwd: root, workspaceRoot: root, configFile: false,
    storage: kind === 'files' ? {kind} : {kind, database: join(root, 'feedback.db')}});
  const sourceBuild = {projectId: 'example', buildId: 'release-7'};
  const service = createFeedbackServiceProvider({server: {id: 'build-server', name: 'Builds'}, actor: async () => undefined,
    spaces: ['first', 'second'].map(id => ({id, name: id, directory: '.', feedback, async readSourceBuilds({buildId}) {
      return {projectId: sourceBuild.projectId, unavailable: 0,
        items: buildId === sourceBuild.buildId ? [{...sourceBuild, scripts: 1, publishedAt: null}] : []};
    }}))});
  t.after(async () => {await service.dispose(); await feedback.close(); await rm(root, {recursive: true, force: true});});
  const client = service.client(async () => ({id: 'reporter', spaceIds: ['first', 'second']}));
  const sourceCapture = {positions: [{markerId: 1, evidence: {kind: 'generated', script: 'https://example.test/release-7/main.js', line: 1, column: 20, build: sourceBuild}}]};
  const comment = (title, provenance) => ({title, body: title, contextRefs: [], ...provenance});
  const comments = [
    comment('Different build', {sourceBuild: {...sourceBuild, buildId: 'release-8'}, sourceCapture}),
    comment('Different project', {sourceBuild: {...sourceBuild, projectId: 'another'}}),
    comment('No recorded build'),
    comment('Text only', {sourceBuild}),
    comment('Legacy coordinate', {sourceCapture}),
  ];
  async function submit(spaceId, comments) {
    const result = await client.submitFeedback({spaceId, requestId: 'new-feedback', conversations: [{comments}]});
    assert.equal(result.state, 'returned');
    assert.equal(result.result.value.state, 'complete', JSON.stringify(result));
  }
  await submit('first', comments);
  await submit('second', [comment('Another space', {sourceBuild})]);
  const filter = (limit, build = sourceBuild) => client.listFeedback({spaceId: 'first', filter: {limit, sourceBuild: build}});
  const matched = await filter(20);
  assert.deepEqual(matched.items.map(item => item.title).sort(), ['Legacy coordinate', 'Text only']);
  assert.equal(matched.complete, true);
  const limited = await filter(1);
  assert.equal(limited.items.length, 1);
  assert.ok(matched.items.some(item => item.address === limited.items[0].address));
  assert.equal(limited.complete, false);
  const feedbackId = matched.items.find(item => item.title === 'Text only').address;
  const subject = await client.readFeedbackSubject({spaceId: 'first', feedbackId});
  assert.deepEqual(subject.record.record.metadata.feedbackService.sourceBuild, sourceBuild);
  assert.deepEqual((await client.readFeedbackSourcePositions({spaceId: 'first', feedbackId})).positions, []);
  assert.deepEqual((await filter(20, {...sourceBuild, buildId: 'unknown'})).items, []);
  const restricted = service.client(async () => ({id: 'reader', spaceIds: ['second']}));
  await assert.rejects(restricted.listFeedback({spaceId: 'first', filter: {sourceBuild}}), {status: 403});

  const progressQuery = {spaceId: 'first', projectId: sourceBuild.projectId, buildIds: [sourceBuild.buildId, 'release-8', 'unknown']};
  const first = await client.readSourceBuildFeedbackProgress(progressQuery);
  assert.equal(first.complete, true);
  assert.deepEqual(first.items.map(({basis, ...counts}) => counts), [
    {buildId: 'release-7', finished: 0, unfinished: 2, closable: 2},
    {buildId: 'release-8', finished: 0, unfinished: 1, closable: 1},
    {buildId: 'unknown', finished: 0, unfinished: 0, closable: 0},
  ]);
  const stale = {spaceId: 'first', requestId: 'close-stale', build: sourceBuild, count: 2, basis: first.items[0].basis};
  const readOnly = service.client(async () => ({id: 'reader', spaceIds: ['first'], capabilities: {create: false, reply: false, setStatus: false}}));
  assert.equal((await readOnly.readSourceBuildFeedbackProgress(progressQuery)).items[0].basis, undefined);
  await assert.rejects(readOnly.closeSourceBuildFeedback(stale), {status: 403});
  assert.equal((await client.setStatus({spaceId: 'first', requestId: 'mark-addressed', feedbackId, status: 'addressed'})).state, 'saved');
  assert.equal((await client.closeSourceBuildFeedback(stale)).reason, 'changed');
  const ready = (await client.readSourceBuildFeedbackProgress(progressQuery)).items[0];
  assert.equal(ready.closable, 2);
  const closure = {...stale, requestId: 'close-current', basis: ready.basis};
  const receipt = await client.closeSourceBuildFeedback(closure);
  assert.equal(receipt.state, 'complete', JSON.stringify(receipt));
  assert.equal(receipt.closed, 2);
  assert.deepEqual(await client.lookupRequest({spaceId: 'first', requestId: closure.requestId}), {state: 'found', result: receipt});
  assert.deepEqual((await filter(20)).items.map(item => item.status), ['closed', 'closed']);
  assert.equal((await filter(20, {...sourceBuild, buildId: 'release-8'})).items[0].status, 'open');
  assert.equal((await client.listFeedback({spaceId: 'second', filter: {sourceBuild}})).items[0].status, 'open');
  const updated = (await client.readSourceBuildFeedbackProgress(progressQuery)).items[0];
  assert.deepEqual(updated, {buildId: 'release-7', finished: 2, unfinished: 0, closable: 0});
  assert.equal((await client.setStatus({spaceId: 'first', requestId: 'reopen', feedbackId, status: 'open'})).state, 'saved');
  assert.deepEqual(await client.closeSourceBuildFeedback(closure), receipt);
  assert.equal((await client.readFeedbackSubject({spaceId: 'first', feedbackId})).record.record.metadata.status, 'open');

  const beforeRace = (await client.readSourceBuildFeedbackProgress(progressQuery)).items[0];
  const closeAgainstOldBody = {...closure, requestId: 'close-late-edit', count:beforeRace.closable, basis:beforeRace.basis};
  const setStatus = feedback.service.setStatus;
  feedback.service.setStatus = async (address, next, expected) => {
    feedback.service.setStatus = setStatus;
    assert.equal((await feedback.service.edit(address, {content:'Body changed just before closure'})).ok, true);
    return setStatus(address, next, expected);
  };
  const race = await client.closeSourceBuildFeedback(closeAgainstOldBody);
  assert.equal(race.state, 'partial', JSON.stringify(race));
  assert.equal(race.closed, 0);
  assert.equal(race.unconfirmed, 0);
  assert.equal(race.remaining, 1);
  const after = (await client.readFeedbackSubject({spaceId:'first',feedbackId})).record.record;
  assert.equal(after.content,'Body changed just before closure');
  assert.equal(after.metadata.status,'open');
  assert.deepEqual((await client.lookupRequest({spaceId:'first',requestId:closeAgainstOldBody.requestId})).result,race);

  if (kind === 'files') {
    for (const content of ['Embedded one', 'Embedded two']) {
      const created = await feedback.createAnnotation({directory: '.', format: 'yaml', draft: {content, metadata: {
        schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'},
        feedbackService: {serverId: 'build-server', spaceId: 'first', sourceBuild},
      }}});
      assert.equal(created.ok, true, JSON.stringify(created));
      assert.match(created.value.address, /comments\.yaml#comments\//);
    }
    const embedded = (await client.readSourceBuildFeedbackProgress(progressQuery)).items[0];
    assert.equal(embedded.closable, 3);
    const closed = await client.closeSourceBuildFeedback({...closure, requestId: 'close-embedded', count: embedded.closable, basis: embedded.basis});
    assert.equal(closed.state, 'complete', JSON.stringify(closed));
    assert.equal(closed.closed, 3);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {openFileFeedbackStore} from '@dancingai/feedback/storage/files';
import {openSqliteFeedbackStore} from '@dancingai/feedback/storage/sqlite';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';
import {openFeedbackClient} from '@dancingai/api/feedback';
for (const kind of ['files', 'sqlite']) test(`${kind}: portable handling retains native basis, report/confirm/reopen, actor journal and partial effects`, async t => {
  const root = await mkdtemp(join(tmpdir(), 'portable-handling-'));
  await mkdir(join(root, 'notes'));
  let owner, host, external, blockStatus = false, editBeforeStatus = false;
  t.after(async () => {await host?.close(); await owner?.close(); await external?.close?.(); await rm(root, {recursive: true, force: true});});
  const setup = async () => {
    const input = {cwd: root, workspaceRoot: root, configFile: false,
      storage: kind === 'files' ? {kind} : {kind, database: join(root, 'feedback.sqlite')}};
    owner = await createFeedback(input);
    external ??= kind === 'files' ? openFileFeedbackStore({root}) : await openSqliteFeedbackStore(input.storage);
    const original = owner.decisionsWithAdmission.bind(owner);
    let writes = 0;
    owner.decisionsWithAdmission = admit => original(async operation => {
      await admit(operation);
      if (editBeforeStatus && operation.kind === 'setStatus' && ++writes === (kind === 'files' ? 2 : 1)) {
        editBeforeStatus = false;
        // A second provider represents the external writer; the first already owns its decision write lane.
        const edited = await external.update(operation.address, {content: 'Changed after final comparison'});
        assert.equal(edited.ok, true, JSON.stringify(edited));
      }
      if (blockStatus && operation.kind === 'setStatus') throw new Error('Synthetic host admission withdrawn before status');
    });
    const binding = createFeedbackServiceBinding({server: {id: 'handling', name: 'Handling fixture'},
      actor: async request => ({id: request.headers.authorization === 'Bearer bob' ? 'bob' : 'alice'}),
      // Discovery metadata fixture only; real native authority/tickets are exercised by hosted tests.
      inspection: {mode: 'authenticated', profile: 'durable-v1', contextPath: '/api/v1/context', clientPath: '/client', runtimePath: '/runtime', ticketPath: '/api/v1/connection-tickets', spaceBindings: [{spaceId: 'one', projectId: 'original-project'}]},
      spaces: [{id: 'one', name: 'One', directory: 'notes', feedback: owner}]});
    host = await createLocalFeedbackApplication({roots: [], feedbackService: binding});
    const origin = await host.start();
    return {origin, client: await openFeedbackClient({origin, serverId: 'handling', headers: {authorization: 'Bearer alice'}})};
  };
  let {origin, client} = await setup();
  assert.equal(client.discovery.spaces[0].capabilities.handling, true);
  const uploaded = await client.uploadAttachment({spaceId:'one', requestId:'proof-upload', name:'evidence.txt', mediaType:'text/plain', bytes:Buffer.from('original material')});
  assert.equal(uploaded.state,'saved');
  const saved = await client.createFeedback({spaceId: 'one', requestId: 'create', body: 'Review this requirement', contextRefs: [],
    attachmentRefs: [{resourceId: uploaded.attachment.resourceId}]});
  assert.equal(saved.state, 'saved');
  const feedback = saved.feedbackId;
  const observed = await client.observeDecision({spaceId: 'one', feedback});
  assert.equal(observed.ok, true, JSON.stringify(observed));
  assert.equal(observed.value.materials.length, 1);
  assert.equal(observed.value.materials[0].content.state, 'verified');
  assert.equal((await client.compareDecision({spaceId: 'one', basis: observed.value})).value.unchanged, true);
  const reportInput = {spaceId: 'one', requestId: 'report', basis: observed.value, author: 'Alice', explanation: 'Implemented and observed'};
  const report = await client.reportHandling(reportInput);
  assert.equal(report.state, 'returned', JSON.stringify(report));
  assert.equal(report.result.ok, true, JSON.stringify(report));
  assert.deepEqual(report.result.steps.map(step => step.effect), ['saved', 'saved']);
  const processing = report.result.value.record.address;
  assert.equal((await client.readHandling({spaceId: 'one', address: processing})).value.kind, 'handling');
  assert.equal((await client.readFeedback({spaceId: 'one', feedbackId: feedback})).record.record.metadata.status, 'addressed');
  assert((await client.readFeedback({spaceId: 'one', feedbackId: feedback})).discussion.responses.items.some(item => item.address === processing));
  assert.deepEqual(await client.reportHandling(reportInput), report);
  const bob = await openFeedbackClient({origin, serverId: 'handling', headers: {authorization: 'Bearer bob'}});
  assert.equal((await bob.lookupRequest({spaceId: 'one', requestId: 'report'})).state, 'unknown');
  assert.equal((await bob.reportHandling(reportInput)).state, 'refused');
  const confirmation = await client.observeDecision({spaceId: 'one', feedback, processing});
  assert.equal(confirmation.ok, true, JSON.stringify(confirmation));
  const confirmed = await client.decideHandling({spaceId: 'one', requestId: 'confirm', basis: confirmation.value, author: 'Reviewer', explanation: 'Checked original material', choice: 'confirm'});
  assert.equal(confirmed.state, 'returned'); assert.equal(confirmed.result.ok, true, JSON.stringify(confirmed));
  assert.equal((await client.readFeedback({spaceId: 'one', feedbackId: feedback})).record.record.metadata.status, 'resolved');
  const reopening = await client.observeDecision({spaceId: 'one', feedback});
  const reopened = await client.decideHandling({spaceId: 'one', requestId: 'reopen', basis: reopening.value, author: 'Reviewer', explanation: 'New observed issue', choice: 'reopen'});
  assert.equal(reopened.result.ok, true, JSON.stringify(reopened));
  const basis = await client.observeDecision({spaceId: 'one', feedback});
  blockStatus = true;
  const partial = await client.reportHandling({spaceId: 'one', requestId: 'partial', basis: basis.value, author: 'Alice', explanation: 'Statement saved; status separately refused'});
  assert.equal(partial.state, 'returned'); assert.equal(partial.result.ok, false);
  assert.equal(partial.result.effect, 'partial');
  assert.deepEqual(partial.result.steps.map(step => step.effect), ['saved', 'none']);
  assert.equal((await client.readFeedback({spaceId: 'one', feedbackId: feedback})).record.record.metadata.status, 'open');
  blockStatus = false;
  let dispatches = 0;
  const uncertain = await openFeedbackClient({origin, serverId: 'handling', headers: {authorization: 'Bearer alice'}, fetch: async request => {
    const response = await fetch(request);
    if (request.url.endsWith('/report-handling')) {dispatches++; await response.arrayBuffer(); throw new Error('Synthetic response loss after dispatch');}
    return response;
  }});
  const lostInput = {spaceId: 'one', requestId: 'lost', basis: basis.value, author: 'Alice', explanation: 'Original lost response'};
  assert.equal((await uncertain.reportHandling(lostInput)).state, 'unknown'); assert.equal(dispatches, 1);
  const recovered = await client.lookupRequest({spaceId: 'one', requestId: 'lost'});
  assert.equal(recovered.state, 'found'); assert.equal(recovered.result.state, 'returned');
  await client.setStatus({spaceId: 'one', requestId: 'closed-without-review', feedbackId: feedback, status: 'closed'});
  const closed = await client.observeDecision({spaceId: 'one', feedback});
  const reopenedClosed = await client.decideHandling({spaceId: 'one', requestId: 'reopen-closed', basis: closed.value, author: 'Reviewer', explanation: 'Reopened closed comment', choice: 'reopen'});
  assert.equal(reopenedClosed.result.ok, true, JSON.stringify(reopenedClosed));
  const race = {spaceId: 'one', requestId: 'late-external-edit', basis: (await client.observeDecision({spaceId: 'one', feedback})).value, author: 'Reviewer', explanation: 'Explained the original version'};
  editBeforeStatus = true;
  const raced = await client.reportHandling(race);
  assert.equal(raced.result.error.code, 'basis_conflict', JSON.stringify(raced));
  assert.equal(raced.result.effect, 'partial');
  assert.deepEqual(raced.result.steps.map(step => step.effect), ['saved', 'none']);
  let unchanged = (await client.readFeedback({spaceId: 'one', feedbackId: feedback})).record.record;
  assert.equal(unchanged.content, 'Changed after final comparison');
  assert.equal(unchanged.metadata.status, 'open');
  await host.close(); await owner.close();
  ({origin, client} = await setup());
  assert.deepEqual((await client.lookupRequest({spaceId: 'one', requestId: race.requestId})).result, raced);
  assert.deepEqual(await client.lookupRequest({spaceId: 'one', requestId: 'report'}), {state: 'found', result: report});
  assert.deepEqual(await client.lookupRequest({spaceId: 'one', requestId: 'partial'}), {state: 'found', result: partial});
  assert.deepEqual(await client.lookupRequest({spaceId: 'one', requestId: 'lost'}), recovered);
});

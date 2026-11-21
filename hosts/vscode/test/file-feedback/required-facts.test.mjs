import assert from 'node:assert/strict';
import test from 'node:test';
import {access, mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {FileFeedbackSession} from '../../dist/file-feedback/session.js';
const good = value => {assert.ok(!value.error, JSON.stringify(value)); return value;};

test('sole owner and Editor preserve direct bodies, ordered embedded replies and query-only source receipts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'icomment-required-facts-')); let owner, session;
  try {
    await mkdir(join(root, 'docs'));
    await writeFile(join(root, 'docs/source.ts'), 'x'.repeat(8 * 1024 * 1024 + 1));
    const markdown = body => '---\nschema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: docs/source.ts}\n---\n' + body;
    await writeFile(join(root, 'comment.md'), markdown('Original body.'));
    await writeFile(join(root, 'thread.yaml'), 'schema: feedback-collection\ncomments:\n  a:\n    status: open\n    target: {kind: file, ref: docs/source.ts}\n    content: Embedded.\n    replies:\n      second: {content: Second., sequence: 2, reply_to: thread.yaml#comments/a/replies/first}\n      first: {content: First., sequence: 1}\n');
    owner = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false});
    const body = good(await owner.records.read('comment.md'));
    assert.equal(body.items[0].record.content, 'Original body.'); assert.equal(body.observations, undefined);
    await assert.rejects(access(join(root, '.xschema-cache')));
    const thread = good(await owner.records.read('thread.yaml#comments/a'));
    assert.deepEqual(thread.embeddedResponses.map(item => item.read.record.content), ['First.', 'Second.']);
    const list = good(await owner.service.queries.summaries({kind:'annotations',match:'all'}));
    assert.equal(list.items.length, 2);
    const observation = list.observations.at(-1);
    assert.equal(observation.evidence.requirements, 'complete');
    assert.ok(observation.evidence.capabilities.text.notRequested > 0);
    assert.ok(observation.inputReference);
    const inputs = await owner.readInputs(observation.inputReference, {limit: 50, maxBytes: 65536});
    assert.ok(!inputs.error);
    await writeFile(join(root, 'comment.md'), markdown('Changed body.'));
    const fresh = good(await owner.records.read('comment.md'));
    assert.equal(fresh.items[0].record.content, 'Changed body.');
    assert.notEqual(fresh.items[0].fingerprint, body.items[0].fingerprint);
    assert.equal(fresh.observations, undefined);
    await owner.invalidate({kind: 'paths', paths: ['comment.md']});
    const updatedSummary = good(await owner.service.queries.summaries({kind:'annotations',match:'all'})).items.find(item => item.address === 'comment.md');
    assert.equal(updatedSummary.preview, undefined); assert.equal('read' in updatedSummary, false);
    assert.equal(updatedSummary.fingerprint, fresh.items[0].fingerprint);
    session = await FileFeedbackSession.open(process.execPath, root);
    const direct = await session.call('read', {address: 'thread.yaml#comments/a'});
    assert.equal(direct.record.observations, undefined);
    assert.deepEqual(direct.embeddedResponses.items.map(item => item.read.record.body.text), ['First.', 'Second.']);
    const responses = good(await session.call('responses', {address: direct.address}));
    assert.ok(responses.observations[0].inputReference);
    assert.deepEqual(responses.items.map(item => item.read.record.body.text), ['First.', 'Second.']);
  } finally {await session?.close(); await owner?.close(); await rm(root, {recursive: true, force: true});}
});

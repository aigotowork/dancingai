import test from 'node:test';
import assert from 'node:assert/strict';
import {access, mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {FileFeedbackSession} from '../../dist/file-feedback/session.js';

test('direct discussion observes only explicit records while target discovery includes remote placements', async () => {
  const root = await mkdtemp('/tmp/review-direct-'), log = []; let session;
  const annotation = (ref, content) => `---\nschema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: ${ref}}\n---\n${content}`;
  try {
    for (const path of ['docs/.icomments', 'other']) await mkdir(join(root, path), {recursive: true});
    await writeFile(join(root, 'docs/source.md'), 'Actual source');
    await writeFile(join(root, 'docs/.icomments/a.md'), annotation('docs/source.md', 'body must not enter log'));
    await writeFile(join(root, 'other/reply.md'), '---\nschema: feedback-response\nreply_to: docs/.icomments/a.md\n---\nRemote response');
    await writeFile(join(root, 'other/remote.md'), annotation('docs/source.md', 'Remote annotation'));
    session = await FileFeedbackSession.open(process.execPath, root, () => ({}), (event, detail) => log.push({event, ...detail}));
    const discussion = await session.call('read', {address: 'docs/.icomments/a.md'});
    assert.equal(discussion.record.items[0].record.body.text, 'body must not enter log');
    assert.equal(discussion.record.direct.kind, 'direct');
    assert.equal(discussion.record.observations, undefined);
    assert.equal(discussion.embeddedResponses.items.length, 0);
    await assert.rejects(access(join(root, '.xschema-cache')));
    const result = (await session.call('context', {file: join(root, 'docs/source.md')})).result;
    assert.deepEqual(result.items.map(item => item.address).sort(), ['docs/.icomments/a.md', 'other/remote.md']);
    assert.equal(result.coverage.nearby, false);
    const replies = await session.call('responses', {address: discussion.address});
    assert.equal(replies.items[0].address, 'other/reply.md');
    assert.ok(replies.observations[0].inputReference);
    await session.close();
    assert.ok(log.some(event => event.event === 'child.exit' && event.code === 0));
    assert.ok(!JSON.stringify(log).includes('must not enter log'));
    assert.match(await readFile(join(root, 'docs/.icomments/a.md'), 'utf8'), /body must not enter log/);
  } finally {await session?.close(); await rm(root, {recursive: true, force: true});}
});

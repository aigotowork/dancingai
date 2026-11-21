import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {FileFeedbackSession} from '../../dist/file-feedback/session.js';
const good = value => {assert.ok(!value.error, JSON.stringify(value)); return value;};

test('direct and indexed Editor reads share scan admission while unrelated binary bodies remain unrequested', async () => {
  const root = await mkdtemp(join(tmpdir(), 'icomment-source-admission-')); let owner, session;
  try {
    await writeFile(join(root, 'source.md'), '# Source');
    await writeFile(join(root, 'comment.yaml'), 'schema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: source.md}\ncontent: Opinion.\n');
    await writeFile(join(root, 'excluded.yaml'), 'schema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: source.md}\ncontent: Excluded.\n');
    await writeFile(join(root, 'large.mp4'), Buffer.alloc(8 * 1024 * 1024 + 1, 0xff));
    const scan = {include: ['.'], exclude: ['excluded.yaml'], ignore: 'none'};
    owner = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false, scan});
    const denied = await owner.records.read('excluded.yaml');
    assert.ok(denied.error || denied.items.every(item => item.state === 'unavailable'));
    const listed = good(await owner.service.queries.summaries({kind:'annotations',match:'all'}));
    assert.deepEqual(listed.items.map(item => item.address), ['comment.yaml']);
    assert.equal(listed.observations.at(-1).evidence.requirements, 'complete');
    assert.ok(listed.observations.at(-1).evidence.capabilities.text.notRequested > 0);
    session = await FileFeedbackSession.open(process.execPath, root, () => ({scan}));
    const direct = await session.call('read', {address: 'excluded.yaml'});
    assert.ok(direct.record.error || direct.record.items.every(item => item.state === 'unavailable'));
    const available = await session.call('read', {address: 'comment.yaml'});
    assert.equal(available.record.items[0].record.body.text, 'Opinion.'); assert.equal(available.record.observations, undefined);
    assert.deepEqual(good(await session.call('all', {limit: 50})).items.map(item => item.address), ['comment.yaml']);
  } finally {await session?.close(); await owner?.close(); await rm(root, {recursive: true, force: true});}
});

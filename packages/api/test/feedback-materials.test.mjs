import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';
import {openFeedbackClient} from '@dancingai/api/feedback';

for (const kind of ['files', 'sqlite']) test(`${kind}: binary uploads recover their exact receipt without creating or duplicating a message`, async t => {
  const root = await mkdtemp(join(tmpdir(), 'clipboard-material-'));
  let owner, host;
  t.after(async () => {await host?.close(); await owner?.close(); await rm(root, {recursive: true, force: true});});
  owner = await createFeedback({storage: kind === 'files' ? {kind} : {kind, database: join(root, 'data.db')}, cwd: root, workspaceRoot: root, configFile: false});
  host = await createLocalFeedbackApplication({roots: [], feedbackService: createFeedbackServiceBinding({
    server: {id: 'clipboard', name: 'Clipboard'},
    actor: async request => request.headers.authorization === 'Bearer secret' ? {id: 'alice'} : undefined,
    spaces: [{id: 'one', name: 'One', feedback: owner, directory: '.'}],
  })});
  const origin = await host.start(), options = {origin, headers: {authorization: 'Bearer secret'}};
  const client = await openFeedbackClient(options);
  assert.equal(client.discovery.spaces[0].capabilities.attachmentUpload, true);
  const input = {spaceId: 'one', requestId: 'copy', name: '截图.png', mediaType: 'image/png', bytes: Buffer.from('original PNG pixels')};
  const saved = await client.uploadAttachment(input);
  assert.equal(saved.state, 'saved', JSON.stringify(saved));
  assert.deepEqual(await client.uploadAttachment(input), saved);
  assert.deepEqual(await client.lookupAttachmentUpload({spaceId: 'one', requestId: input.requestId}), {state: 'found', result: saved});
  assert.equal((await client.uploadAttachment({...input, name: 'changed.png'})).state, 'refused');
  assert.equal((await fetch(saved.attachment.readUrl)).status, 401);
  const download = await fetch(saved.attachment.readUrl, {headers: options.headers});
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('content-disposition'), "attachment; filename*=UTF-8''%E6%88%AA%E5%9B%BE.png");
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), input.bytes);
  assert.equal((await client.listFeedback({spaceId: 'one'})).items.length, 0);

  const lossy = await openFeedbackClient({...options, fetch: async request => {
    const response = await fetch(request);
    if (request.method === 'POST' && request.url.endsWith('/attachment-upload')) {
      await response.body.cancel();
      throw Error('ack lost');
    }
    return response;
  }});
  const lost = await lossy.uploadAttachment({...input, requestId: 'lost'});
  assert.equal(lost.state, 'unknown');
  const recovered = await client.lookupAttachmentUpload({spaceId: 'one', requestId: 'lost'});
  assert.equal(recovered.state, 'found');
  assert.equal(recovered.result.state, 'saved');

  const create = {spaceId: 'one', requestId: 'create-with-refs', body: '', contextRefs: [], attachmentRefs: [{resourceId: saved.attachment.resourceId}]};
  const written = await client.createFeedback(create);
  assert.equal(written.state, 'saved', JSON.stringify(written));
  assert.deepEqual(await client.createFeedback(create), written);
  const opened = await client.readAttachment({spaceId: 'one', feedbackId: written.feedbackId, resourceId: saved.attachment.resourceId});
  assert.deepEqual(Buffer.from(opened.bytesBase64, 'base64'), input.bytes);
  assert.equal((await client.listFeedback({spaceId: 'one'})).items.length, 1);
});

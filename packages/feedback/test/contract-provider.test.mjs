import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdir, mkdtemp, realpath, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {createRouterClient, ORPCError} from '@orpc/server';
import {createFeedback, createFeedbackProvider} from '@dancingai/feedback/node';
import {bindFeedbackContract} from '@dancingai/feedback/provider';

const good = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};
const items = result => {assert.equal('error' in result, false, JSON.stringify(result)); return result.items;};

for (const kind of ['files', 'sqlite']) {
  test(`${kind}: fixed-share replies reuse the selected source and reject another source with the same record address`, async t => {
    const root = await mkdtemp(join(tmpdir(), 'feedback-contract-source-'));
    t.after(() => rm(root, {recursive: true, force: true}));
    const otherRoot = kind === 'files' ? join(root, 'other') : root;
    if (kind === 'files') await mkdir(otherRoot);
    const open = (cwd, name) => createFeedback({cwd, workspaceRoot: cwd, configFile: false,
      storage: kind === 'files' ? {kind} : {kind, database: join(root, name + '.sqlite')}});
    const original = await open(root, 'original'), other = await open(otherRoot, 'other');
    t.after(async () => {await original.close(); await other.close();});
    const address = 'one.yaml', draft = {content: 'Original feedback.', metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}}};
    good(await original.service.create(address, draft));
    good(await other.service.create(address, draft));
    const client = createRouterClient(bindFeedbackContract({feedback: original}), {context: {}});
    const fixed = good(await client.sharing.submit({selection: {kind: 'addresses', addresses: [address]}, destination: 'fixed.json', title: 'Original source'}));
    assert.equal(fixed.share.source, original.sharing.source);
    assert.notEqual(original.sharing.source, other.sharing.source);
    const input = {share: fixed.address, author: 'External reviewer', destinations: ['external-reply.yaml'],
      response: {format: 'feedback-share-responses/1', shareDigest: fixed.digest, replies: [{position: 0, address, content: 'External discussion.', resources: []}]}};
    const preview = good(await client.shareResponses.preview(input));
    assert.equal(preview.entries[0].basis.share.source, original.sharing.source);
    // Explicitly borrowing a readable fixed store does not authorize current writes in another source.
    const foreign = createRouterClient(bindFeedbackContract({feedback: {...other, sharing: {...other.sharing, reader: original.sharing.reader}}}), {context: {}});
    const refused = await foreign.shareResponses.preview(input);
    assert.equal(refused.ok, false); assert.equal(refused.error.code, 'out_of_scope');
    const refusedImport = await foreign.shareResponses.import({...input, expectedVersion: preview.version});
    assert.equal(refusedImport.ok, false); assert.equal(refusedImport.effect, 'none');
    assert.equal(refusedImport.error.code, 'out_of_scope');
    good(await client.shareResponses.import({...input, expectedVersion: preview.version}));
    const response = items(await client.records.read({address: input.destinations[0]}))[0].record;
    assert.equal(response.metadata.share_response.share.source, original.sharing.source);
    assert.equal(response.content, 'External discussion.');
  });

  test(`${kind}: contract caller reaches common CRUD, replies, Review, resources, decisions and sharing`, async t => {
    const root = await mkdtemp(join(tmpdir(), 'feedback-contract-'));
    t.after(() => rm(root, {recursive: true, force: true}));
    await writeFile(join(root, 'target.md'), 'Original target');
    const provider = await createFeedbackProvider({cwd: root, workspaceRoot: root, configFile: false, storage: kind === 'files' ? {kind} : {kind, database: join(root, 'feedback.sqlite')}});
    t.after(() => provider.close());
    const c = provider.client;
    const info = await c.info({});
    assert.equal(info.storage.kind, kind);
    if (kind === 'files') {
      assert.equal(info.workspace.placement.format, 'auto');
      assert.deepEqual(info.workspace.scan, info.readingScope);
      assert.ok(Array.isArray(info.workspace.rules));
      assert.ok(Array.isArray(info.workspace.locations));
    } else assert.equal(info.workspace.placement, undefined);
    const annotation = good(await c.annotations.create({directory: '.', draft: {content: 'Clarify this.', metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: 'target.md'}, custom: {retained: 42}}}})).address;
    good(await c.records.edit({address: annotation, patch: {content: 'Clarify with evidence.'}}));
    assert.equal(items(await c.records.read({address: annotation}))[0].record.metadata.custom.retained, 42);
    const reply = good(await c.discussion.reply({to: annotation, content: 'Added evidence.'})).address;
    assert.equal(good(await c.discussion.root({address: reply})), annotation);
    const responses = await c.discussion.responses({to: annotation});
    assert.ok(items(responses).some(item => item.address === reply));
    if (kind === 'files') {
      assert.ok(responses.observations?.length, 'indexed replies retain original query observations');
      for (const observation of responses.observations) {
        assert.equal(typeof observation.evidence.capabilities.entry.available, 'number');
        assert.equal(typeof observation.evidence.capabilities.format.available, 'number');
      }
    }
    const review = kind === 'files' ? 'review.yaml' : 'reviews/selected';
    good(await c.records.create({address: review, draft: {content: '', metadata: {schema: 'feedback-review', members: [annotation]}}}));
    assert.equal(items(await c.reviews.members({review}))[0].read.record.address, annotation);
    const resource = good(await c.resources.import({directory: '.', name: 'proof.bin', mediaType: 'application/octet-stream', bytes: [0, 255, 128]}));
    good(await c.resources.attach({owner: annotation, resource: resource.address}));
    assert.deepEqual(good(await c.resources.read({address: resource.address, options: {owner: annotation}})).bytes, [0, 255, 128]);
    assert.equal(good(await c.resources.list({owner: annotation})).items[0].address, resource.address);
    const selection = {kind: 'addresses', addresses: [annotation]};
    const preview = good(await c.sharing.preview({selection}));
    const fixed = good(await c.sharing.submit({selection, destination: 'fixed.json', title: 'Selected feedback', expectedVersion: preview.version}));
    assert.equal(good(await c.sharing.read({address: fixed.address, expectedDigest: fixed.digest})).digest, fixed.digest);
    const asset = fixed.share.content.resources.find(item => item.content.state === 'copied').content.asset;
    assert.deepEqual(good(await c.sharing.readAsset({reference: {address: fixed.address, digest: fixed.digest}, asset})), [0, 255, 128]);
    const basis = good(await c.decisions.observe({feedback: annotation}));
    assert.equal(good(await c.decisions.compare({basis})).unchanged, true);
    const handled = good(await c.decisions.report({address: kind === 'files' ? 'handling.yaml' : 'handling/one', basis, author: 'Implementer', explanation: 'Evidence added.'}));
    assert.equal(handled.record.metadata.handling.kind, 'processing');
    assert.equal(items(await c.records.read({address: annotation}))[0].record.metadata.status, 'addressed');
    const handoff = await c.paths.handoff({address: annotation});
    assert.equal(handoff.storage.kind, kind);
    assert.equal(await realpath(handoff.workspace), await realpath(root));
    const sourceBytes = Array.from(new TextEncoder().encode('Original external source'));
    const batch = {source: {provider: 'contract-test', collection: 'selected'}, records: [{externalRecordId: 'comment-one', resource: {externalId: 'source-one', label: 'Original source'},
      version: {externalId: 'version-one', capturedAt: null}, text: {name: 'source.txt', digest: 'sha256:' + createHash('sha256').update(Uint8Array.from(sourceBytes)).digest('hex'), byteLength: sourceBytes.length},
      body: 'External comment', material: {state: 'bytes', bytes: sourceBytes}}]};
    const importPreview = good(await c.importing.preview({directory: '.', batch}));
    assert.equal(importPreview.canSubmit, true);
    const delivery = await c.importing.submit({directory: '.', batch, expectedVersion: importPreview.version});
    assert.equal(delivery.ok, true, JSON.stringify(delivery));
    assert.equal(items(await c.records.read({address: delivery.items[0].address}))[0].record.content, 'External comment');
    good(await c.records.remove({address: review}));
    await provider.close();
    await assert.rejects(c.records.read({address: annotation}));
  });
}

test('binding validates inputs, executes a write once and retains unknown effects', async () => {
  let writes = 0;
  const original = {ok: false, effect: 'unknown', error: {code: 'io_error', message: 'Original write may have completed', address: 'one.yaml'}};
  const feedback = {service: {remove: async () => {writes++; return original;}}};
  const client = createRouterClient(bindFeedbackContract({feedback}), {context: {}});
  assert.deepEqual(await client.records.remove({address: 'one.yaml'}), original);
  assert.equal(writes, 1);
  await assert.rejects(client.records.remove({address: 42}));
  assert.equal(writes, 1);
});

test('host admission runs before dispatch; precise creation admission stays at the original writer', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-contract-admission-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const feedback = await createFeedback({cwd: root, configFile: false, storage: {kind: 'files'}});
  t.after(() => feedback.close());
  const observed = [];
  const router = bindFeedbackContract({feedback,
    authorize: async ({context, operation}) => {observed.push(operation); if (context.denied) throw new ORPCError('FORBIDDEN');},
    creationAdmission: async (_context, operation) => {observed.push(operation.kind); throw new Error('Original creation refused');},
  });
  const denied = createRouterClient(router, {context: {denied: true}});
  await assert.rejects(denied.records.remove({address: 'one.yaml'}), error => error.code === 'FORBIDDEN');
  const client = createRouterClient(router, {context: {denied: false}});
  const result = await client.records.create({address: 'one.yaml', draft: {content: 'Retain me.', metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}}}});
  assert.equal(result.ok, false); assert.equal(result.effect, 'none');
  assert.ok(observed.includes('create'));
  assert.equal((await feedback.records.read('one.yaml')).items[0].state, 'unavailable');
});

test('owned close drains admitted host checks and refuses new calls without replay', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-contract-close-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  let enter, release;
  const entered = new Promise(resolve => {enter = resolve;});
  const gate = new Promise(resolve => {release = resolve;});
  const provider = await createFeedbackProvider({cwd: root, configFile: false, storage: {kind: 'files'}}, {
    authorize: async () => {enter(); await gate;},
  });
  t.after(() => provider.close());
  const admitted = provider.client.records.create({address: 'one.yaml', draft: {content: 'One write.', metadata: {schema: 'feedback-review', members: []}}});
  await entered;
  let closed = false;
  const closing = provider.close().then(() => {closed = true;});
  await Promise.resolve();
  assert.equal(closed, false);
  await assert.rejects(provider.client.records.read({address: 'one.yaml'}));
  release();
  good(await admitted);
  await closing;
  assert.equal(closed, true);
});

test('host progress remains a native context observer and is excluded from wire input', async () => {
  const seen = [];
  const progress = {phase: 'view', view: 'summaries', progress: {kind: 'sample'}};
  const feedback = {service: {queries: {summaries: async (_selection, options) => {
    assert.equal(options.limit, 3);
    options.onProgress(progress);
    return {error: {code: 'unavailable', message: 'Finite query observation'}};
  }}}};
  const router = bindFeedbackContract({feedback, queryOptions: context => ({onProgress: context.onProgress})});
  const client = createRouterClient(router, {context: {onProgress: value => seen.push(value)}});
  assert.equal((await client.records.summaries({selection: {kind: 'records'}, options: {limit: 3}})).error.code, 'unavailable');
  assert.deepEqual(seen, [progress]);
  await assert.rejects(client.records.summaries({selection: {kind: 'records'}, options: {onProgress() {}}}));
});

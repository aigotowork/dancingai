import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, mkdir, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parse} from 'yaml';
import {createFeedback} from '@dancingai/feedback/node';

async function open(t, input) {
  const owner = await createFeedback({...input, storage: {kind: 'files'}});
  t.after(() => owner.close());
  return owner;
}

const draft = (ref = '.', kind = 'directory', content = 'Saved feedback.') => ({metadata: {schema: 'feedback-annotation', status: 'open', target: {kind, ref}}, content});
const saved = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value.address;};
const observed = result => {assert.equal('error' in result, false, JSON.stringify(result)); return result;};
const addresses = result => observed(result).items.map(item => {assert.equal(item.kind, 'summary'); assert.ok(!('record' in item)); return item.address;});
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'current-handoff-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  await mkdir(join(root, 'admin/src'), {recursive: true});
  await writeFile(join(root, 'admin/src/login.tsx'), 'export const Login = () => null;\n');
  const input = {cwd: root, workspaceRoot: root, configFile: false};
  return {root, input, files: await open(t, input)};
}

test('direct directory and materials budgets exclude unrelated large files while indexed discovery remains bounded', async t => {
  const {root, input, files} = await fixture(t);
  const address = saved(await files.createAnnotation({directory: 'admin', draft: draft('admin')}));
  const arbitrary = saved(await files.service.create('admin/review.yaml', draft('admin')));
  await writeFile(join(root, 'large.yaml'), 'schema: feedback-annotation\nstatus: open\ntarget: {kind: directory, ref: .}\ncontent: ' + 'x'.repeat(8192));
  const budgets = {max_file_bytes: 4096, max_total_bytes: 4096};
  const bounded = await open(t, {...input, budgets});
  const list = observed(await bounded.listDirectory({directory: 'admin'}));
  assert.deepEqual(addresses(list), [address, arbitrary]);
  assert.ok(list.items.every(item => item.schema === 'feedback-annotation' && item.status === 'open' && item.fingerprint));
  assert.ok(list.items.every(item => item.preview.text === 'Saved feedback.'));
  assert.equal(list.embeddedResponses, undefined);
  assert.equal(list.direct.kind, 'direct'); assert.equal(list.provenance, undefined); assert.equal(list.observations, undefined);
  assert.ok(!list.direct.paths.includes('large.yaml'));
  assert.equal(observed((await bounded.materials(address)).record).items[0].state, 'valid');
  assert.equal((await bounded.service.queries.summaries({kind: 'records'})).error.code, 'input_limit');
  const excluded = await open(t, {...input, budgets, scan: {include: ['.'], exclude: [arbitrary]}});
  assert.deepEqual(addresses(await excluded.listDirectory({directory: 'admin'})), [address]);
  await writeFile(join(root, arbitrary), 'schema: feedback-annotation\nstatus: open\ntarget: {kind: directory, ref: admin}\ncontent: ' + 'x'.repeat(8192));
  const failed = observed(await bounded.records.read(arbitrary));
  assert.equal(failed.items[0].state, 'unavailable'); assert.equal(failed.coverage.complete, false);
  assert.ok(failed.diagnostics.some(item => item.code === 'resource_too_large'));
  assert.equal(observed(await bounded.records.read(address)).items[0].state, 'valid');
});

test('F1/F2: shared creation keeps directory numbers independent, long Markdown separate and handoff canonical', async t => {
  const {root, input, files} = await fixture(t);
  const rootAddress = saved(await files.createAnnotation({directory: '.', draft: draft()}));
  const adminAddress = saved(await files.createAnnotation({directory: 'admin', draft: draft('admin')}));
  assert.equal(rootAddress, '.icomments/comments.yaml#comments/c100');
  assert.equal(adminAddress, 'admin/.icomments/comments.yaml#comments/c100');
  assert.equal(files.paths.resolve('admin/#c100'), adminAddress);
  assert.deepEqual(files.handoff('#c100', 'admin'), {workspace: files.workspace.root, address: adminAddress, directory: 'admin', storage: {kind: 'files'}});
  const long = saved(await files.createAnnotation({directory: 'admin', name: 'long-report', draft: draft('admin', 'directory', 'long '.repeat(501))}));
  assert.equal(long, 'admin/.icomments/long-report.md');
  const reopened = await open(t, input);
  saved(await reopened.service.remove(adminAddress));
  assert.equal(saved(await reopened.createAnnotation({directory: 'admin', draft: draft('admin')})), 'admin/.icomments/comments.yaml#comments/c101');
  assert.equal(observed(await reopened.service.queries.read(rootAddress)).items[0].record.content, 'Saved feedback.');
  const sub = await open(t, {cwd: join(root, 'admin'), configFile: false});
  assert.equal(observed(await sub.service.queries.read(sub.paths.resolve('c101'))).items[0].record.content, 'Saved feedback.');
});

test('F3: storage direct/subtree selection applies before limit while root-stored source targets and ancestor context remain discoverable', async t => {
  const {root, files} = await fixture(t);
  const global = saved(await files.createAnnotation({directory: '.', draft: draft('admin/src/login.tsx', 'file')}));
  const ancestor = saved(await files.createAnnotation({directory: '.', draft: draft()}));
  const local = saved(await files.createAnnotation({directory: 'admin', draft: draft('admin')}));
  const child = saved(await files.createAnnotation({directory: 'admin/src', draft: draft('admin/src/login.tsx', 'file')}));
  const arbitrary = saved(await files.service.create('admin/arbitrary.md', draft('admin')));
  await writeFile(join(root, 'admin/.icomments/bad.yaml'), 'schema: feedback-annotation\nstatus: [\n');
  const direct = observed(await files.listDirectory({directory: 'admin', limit: 20}));
  assert.deepEqual(addresses(direct).sort(), [local, arbitrary].sort());
  assert.ok(direct.diagnostics.some(item => item.subject?.path === 'admin/.icomments/bad.yaml'));
  assert.deepEqual(addresses(await files.listDirectory({directory: 'admin', recursive: true})).sort(), [local, child, arbitrary].sort());
  assert.equal(addresses(await files.listDirectory({directory: 'admin/src', limit: 1}))[0], child);
  assert.deepEqual(addresses(await files.listDirectory({directory: '.'})), [global, ancestor]);
  const context = observed(await files.service.queries.fileContext('admin/src/login.tsx'));
  assert.ok(context.items.some(item => item.address === global && item.applicability === 'direct'));
  assert.ok(context.items.some(item => item.address === ancestor && item.applicability === 'scope'));
  assert.equal((await files.listDirectory({directory: '../escape'})).error.code, 'invalid_request');
});

test('F8: hand edits, renamed/deleted relations and explicit scan exclusions retain current content and gaps', async t => {
  const {root, input, files} = await fixture(t);
  const address = saved(await files.createAnnotation({directory: 'admin', draft: draft('admin')}));
  saved(await files.service.create('review.md', {metadata: {schema: 'feedback-review', members: [address]}, content: ''}));
  const carrier = join(root, 'admin/.icomments/comments.yaml');
  await writeFile(carrier, (await readFile(carrier, 'utf8')).replace('Saved feedback.', 'User changed body.').replace('status: open', 'status: addressed'));
  const edited = observed(await files.service.queries.read(address)).items[0].record;
  assert.equal(edited.content, 'User changed body.'); assert.equal(edited.metadata.status, 'addressed');
  await rename(carrier, join(root, 'admin/.icomments/renamed.yaml'));
  assert.equal(observed(await files.service.queries.read(address)).items[0].state, 'unavailable');
  const members = observed(await files.service.queries.reviewMembers('review.md'));
  assert.equal(members.items[0].relation.resolution, 'missing');
  assert.equal(files.paths.resolve('admin/#c100'), address);
  const narrow = await open(t, {...input, scan: {include: ['admin/src'], exclude: []}});
  assert.equal(addresses(await narrow.listDirectory({directory: '.', recursive: true})).length, 0);
  assert.deepEqual(observed(await narrow.listDirectory({directory: '.', recursive: true})).coverage.selection.include, ['admin/src']);
});

test('shared replies allocate across facades, retain parent/thread and report a failed second effect independently', async t => {
  const {root, input, files} = await fixture(t), other = await open(t, input);
  const owner = saved(await files.createAnnotation({directory: '.', draft: draft()}));
  const replies = await Promise.all(Array.from({length: 8}, (_, i) => (i % 2 ? files : other).createReply({to: owner, content: `Reply ${i}`} ).then(saved)));
  assert.equal(new Set(replies).size, 8);
  assert.ok(replies[7].endsWith('/r8'));
  const nested = saved(await files.createReply({to: replies[0], content: 'Reply to reply.'}));
  const read = observed(await files.service.queries.read(nested)).items[0].record;
  assert.equal(files.paths.reference(nested, read.metadata.thread), owner); assert.equal(files.paths.reference(nested, read.metadata.reply_to), replies[0]);
  assert.equal(read.metadata.sequence, 9);
  assert.equal((await files.service.setStatus(owner, ' ')).effect, 'none');
  assert.equal(observed(await files.service.queries.read(nested)).items[0].record.content, 'Reply to reply.');
  assert.equal(observed(await files.service.queries.read(owner)).items[0].record.metadata.status, 'open');
  const disk = parse(await readFile(join(root, '.icomments/comments.yaml'), 'utf8'));
  assert.equal(disk.comments.c100.next_reply, 10);
});

test('saved materials read Resource locations, plain text and explicit missing references without live services', async t => {
  const {root, files} = await fixture(t);
  await writeFile(join(root, 'evidence.txt'), 'Saved scene, offline.');
  saved(await files.service.create('resource.yaml', {metadata: {schema: 'feedback-resource', location: {file: 'evidence.txt'}}, content: 'Saved source descriptor.'}));
  saved(await files.service.create('url.yaml', {metadata: {schema: 'feedback-resource', location: {uri: 'https://example.test/never-fetch'}}, content: ''}));
  const value = draft('admin/src/login.tsx', 'file');
  saved(await files.service.create('missing.yaml', {metadata: {schema: 'feedback-resource', location: {file: 'missing.png'}}, content: ''}));
  value.metadata.resources = ['resource.yaml', 'url.yaml', 'missing.yaml'];
  const address = saved(await files.createAnnotation({directory: '.', draft: value}));
  const materials = await files.materials(address);
  assert.equal(materials.complete, false);
  assert.ok(materials.items.some(item => item.address === 'resource.yaml' && item.state === 'record'));
  assert.ok(materials.items.some(item => item.address === 'evidence.txt' && item.content === 'Saved scene, offline.'));
  assert.ok(materials.items.some(item => item.uri === 'https://example.test/never-fetch' && item.state === 'external'));
  assert.ok(materials.items.some(item => item.address === 'missing.png' && item.state === 'unavailable'));
  const limited = await files.materials(address, {limit: 1});
  assert.equal(limited.complete, false); assert.ok(limited.items.some(item => item.diagnostics.some(d => d.code === 'truncated')));
});

test('F2/F6: Admin-root automatic save and reply remain the same target, materials and discussion from a parent workspace', async t => {
  const {root, files: parent} = await fixture(t);
  const admin = await open(t, {cwd: join(root, 'admin'), workspaceRoot: join(root, 'admin'), configFile: false});
  await writeFile(join(root, 'admin/evidence.txt'), 'Same physical evidence bytes.');
  saved(await admin.service.create('.icomments/resource.yaml', {metadata: {schema: 'feedback-resource', location: {file: '../evidence.txt'}, journeyContext: {digest: 'sha256:retained', referenceBase: 'target'}}, content: 'Scene descriptor.'}));
  const value = draft('src/login.tsx', 'file'); value.metadata.resources = ['.icomments/resource.yaml'];
  const localAddress = saved(await admin.createAnnotation({directory: '.', draft: value}));
  const reply = saved(await admin.createReply({to: localAddress, content: 'Processed from Admin.', outputs: ['src/login.tsx']}));
  const parentAddress = 'admin/' + localAddress;
  const matches = observed(await parent.service.queries.forFile('admin/src/login.tsx'));
  assert.ok(matches.items.some(item => item.address === parentAddress));
  assert.equal(observed(await parent.service.queries.responses(parentAddress)).items[0].address, 'admin/' + reply);
  const materials = await parent.materials(parentAddress);
  assert.equal(materials.complete, true, JSON.stringify(materials));
  assert.ok(materials.items.some(item => item.address === 'admin/evidence.txt' && item.content === 'Same physical evidence bytes.'));
  const descriptor = materials.items.find(item => item.address === 'admin/.icomments/resource.yaml').record;
  assert.equal(descriptor.metadata.journeyContext.digest, 'sha256:retained');
  const read = observed(await parent.service.queries.read('admin/' + reply)).items[0].record;
  assert.equal(parent.paths.reference(read.address, read.metadata.outputs[0]), 'admin/src/login.tsx');
  const disk = parse(await readFile(join(root, 'admin/.icomments/comments.yaml'), 'utf8'));
  assert.equal(disk.comments.c100.target.ref, '../src/login.tsx');
  assert.equal(disk.comments.c100.resources[0], './resource.yaml');
  const concurrent = await Promise.all([
    admin.createReply({to: localAddress, content: 'Child-root reply.'}),
    parent.createReply({to: parentAddress, content: 'Parent-root reply.'}),
  ]);
  assert.ok(saved(concurrent[0]).endsWith('/r2')); assert.ok(saved(concurrent[1]).endsWith('/r3'));
  const direct = saved(await admin.service.create('explicit.md', draft('src/login.tsx', 'file')));
  assert.equal(observed(await admin.service.queries.read(direct)).items[0].record.metadata.target.ref, 'src/login.tsx');
});

test('retained session creates and immediately reads real allocated records, then refuses new work after close', async t => {
  const {input} = await fixture(t), session = await open(t, input);
  t.after(() => session.close());
  const current = await session.bind({...input, storage: {kind: 'files'}});
  observed(await current.service.queries.summaries({kind: 'annotations', match: 'all'}));
  const owner = saved(await current.createAnnotation({directory: '.', draft: draft()}));
  assert.equal(observed(await current.service.queries.read(owner)).items[0].state, 'valid');
  const reply = saved(await current.createReply({to: owner, content: 'Retained reply.'}));
  assert.equal(observed(await current.service.queries.read(reply)).items[0].record.content, 'Retained reply.');
  assert.ok(addresses(await current.listDirectory({directory: '.'})).includes(reply));
  await current.materials(owner);
  await session.close();
  await assert.rejects(current.createAnnotation({directory: '.', draft: draft()}), /closed/);
  await assert.rejects(current.createReply({to: owner, content: 'After close.'}), /closed/);
  await assert.rejects(current.listDirectory({directory: '.'}), /closed/);
  await assert.rejects(current.materials(owner), /closed/);
});

test('explicit scan scope admits ancestors and excludes unrelated inputs without nearby inference', async t => {
  const {root, files, input} = await fixture(t);
  const directory = saved(await files.createAnnotation({directory: 'admin', draft: draft('admin')}));
  const project = saved(await files.createAnnotation({directory: '.', draft: draft()}));
  await mkdir(join(root, 'other/.icomments'), {recursive: true});
  await writeFile(join(root, 'other/.icomments/bad.yaml'), 'schema: [');
  await writeFile(join(root, 'admin/unrelated.md'), '---\nbroken: [\n---\nUnrelated source.');
  const scan = {include: ['.'], exclude: ['other', 'admin/unrelated.md']};
  const current = await open(t, {...input, scan});
  const result = observed(await current.service.queries.fileContext('admin/src/login.tsx'));
  assert.equal(result.items.find(item => item.address === directory).target.resolution, 'resolved');
  assert.equal(result.items.find(item => item.address === project).target.resolution, 'resolved');
  assert.deepEqual(current.readingScope.include, scan.include); assert.deepEqual(current.readingScope.exclude, scan.exclude);
  assert.ok(!result.diagnostics.some(item => item.subject?.path === 'other/.icomments/bad.yaml'));
  const narrow = await open(t, {...input, scan: {include: ['admin/src', 'admin/.icomments'], exclude: []}});
  const limited = observed(await narrow.service.queries.fileContext('admin/src/login.tsx'));
  assert.equal(limited.items.find(item => item.address === directory).target.resolution, 'unscanned');
  assert.equal(limited.coverage.complete, false);
});

test('same configuration reuses its index; changed scan revokes old direct, query and write facades', async t => {
  const {files, input} = await fixture(t);
  const admin = saved(await files.createAnnotation({directory: 'admin', draft: draft('admin')}));
  const project = saved(await files.createAnnotation({directory: '.', draft: draft()}));
  const selected = {...input, query: {sourceCache: 'auto', refresh: {intervalMs: 300000}}};
  const owner = await open(t, selected), first = observed(await owner.service.queries.summaries({kind: 'annotations', match: 'all'}));
  const same = await owner.bind({...selected, storage: {kind: 'files'}}), repeated = observed(await same.service.queries.summaries({kind: 'annotations', match: 'all'}));
  assert.deepEqual(repeated.observations.at(-1).receipt, first.observations.at(-1).receipt);
  const narrow = await owner.bind({storage: {kind: 'files'}, ...selected, scan: {include: ['admin'], exclude: []}});
  for (const action of [() => same.records.read(project), () => same.service.queries.summaries({kind: 'annotations', match: 'all'}),
    () => same.createReply({to: project, content: 'Revoked write.'})]) await assert.rejects(action(), /configuration changed/);
  const result = observed(await narrow.service.queries.summaries({kind: 'annotations', match: 'all'}));
  assert.deepEqual(result.items.map(item => item.address), [admin]);
  assert.notEqual(result.observations.at(-1).receipt.epoch, first.observations.at(-1).receipt.epoch);
  const restored = await owner.bind({...selected, storage: {kind: 'files'}});
  assert.equal(observed(await restored.records.read(project)).items[0].state, 'valid');
  await assert.rejects(narrow.records.read(admin), /configuration changed/);
});

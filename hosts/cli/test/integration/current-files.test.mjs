import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';

import {workspace, entry, cleanEnv} from './current-files-fixture.mjs';

const annotation = (ref = 'report.md') => ({ schema: 'feedback-annotation', target: { kind: 'file', ref }, status: 'open', custom: { retain: 'yes' } });
const addresses = report => report.result.items.map(item => item.address ?? item.record?.address ?? item.document?.address);

test('real file help and original root help need no configuration, stdin or writes', async t => {
  const { root, run } = await workspace(t);
  await writeFile(join(root, '.icomment.yaml'), 'invalid: [');
  const before = await readdir(root);
  for (const command of [[], ['query'], ['workspace'], ['get'], ['materials'], ['discussion'], ['handoff'], ['list'], ['create'], ['edit'], ['reply'], ['status'], ['delete'], ['query', 'for-file'], ['query', 'for-project'], ['query', 'file-context'], ['query', 'review-members'], ['query', 'review-responses'], ['query', 'responses-to']]) {
    assert.match(run([...command, '--help'], { env: { ICOMMENT_FILE_CONFIG: '/missing/explicit/config', ICOMMENT_FILE_FORMAT: 'bad' } }), /dancingai file/);
  }
  assert.deepEqual(await readdir(root), before);
  const original = spawnSync(process.execPath, [entry, 'packet', 'inspect', '--help'], { cwd: root, env: cleanEnv, encoding: 'utf8' });
  assert.equal(original.status, 0); assert.match(original.stdout, /Packet/);
  assert.match(run(['get', 'note.md', '--body', 'ignored'], { code: 1 }) || '', /^$/);
});

test('ordinary CRUD preserves long Markdown and unknown fields; stdin and direct external edits are current', async t => {
  const { base, root, run, create } = await workspace(t);
  const body = '## 完整意见\r\n\n' + '正文 😀 [引用](../report.md)\r\n'.repeat(600);
  const bodyPath = join(base, 'opinion.md'), input = join(base, 'annotation.json');
  await writeFile(bodyPath, body); await writeFile(input, JSON.stringify({ metadata: annotation() }));
  const created = run(['create', '--input', input, '--body-file', bodyPath, '--path', '.icomments/note.md']);
  assert.equal(created.result.result.ok, true);
  let read = run(['get', '.icomments/note.md']).result.items[0].record;
  assert.equal(read.content, body); assert.deepEqual(read.metadata.custom, { retain: 'yes' });
  assert.equal(run(['edit', '.icomments/note.md', '--body-file', '-'], { input: 'Changed through stdin\n' }).result.result.ok, true);
  const patch = join(base, 'patch.json'); await writeFile(patch, JSON.stringify({ metadata: { set: { status: 'waiting-on-author' } } }));
  run(['edit', '.icomments/note.md', '--patch', patch]);
  read = run(['get', '.icomments/note.md']).result.items[0].record;
  assert.equal(read.metadata.status, 'waiting-on-author'); assert.equal(read.content, 'Changed through stdin\n'); assert.deepEqual(read.metadata.custom, { retain: 'yes' });
  const currentPath = join(root, '.icomments/note.md'), current = await readFile(currentPath, 'utf8');
  await writeFile(currentPath, current.replace('waiting-on-author', 'resolved').replace('Changed through stdin', 'Direct external edit'));
  read = run(['get', '.icomments/note.md']).result.items[0].record;
  assert.equal(read.metadata.status, 'resolved'); assert.equal(read.content, 'Direct external edit\n');
  await create('resource.yaml', { schema: 'feedback-resource', location: { uri: 'https://example.invalid/material' } }, 'Material');
  assert.equal(run(['get', 'resource.yaml']).result.items[0].record.content, 'Material');
  run(['delete', 'resource.yaml']); run(['get', 'resource.yaml'], { code: 1 });
  run(['create', '--input', input, '--body-file', bodyPath, '--path', '.icomments/note.md'], { code: 1 });
  assert.equal((await readFile(currentPath, 'utf8')).includes('Direct external edit'), true);
});

test('five product queries and direct responses use real files anywhere in scan', async t => {
  const { root, run, create } = await workspace(t);
  await create('.icomments/a.md', annotation());
  await create('notes/elsewhere.yaml', annotation(), 'Cross-directory opinion');
  await create('.icomments/project.md', { schema: 'feedback-annotation', target: { kind: 'directory', ref: '../' }, status: 'open' }, 'Project direction');
  await create('reviews/round.md', { schema: 'feedback-review', members: ['notes/elsewhere.yaml', '.icomments/a.md'] }, 'Whole round');
  assert.equal(run(['query', 'for-file', 'report.md']).result.items.length, 2);
  assert.equal(run(['query', 'for-project']).result.items.length, 1);
  const context = run(['query', 'file-context', 'report.md']).result;
  assert.equal(context.items.length, 3); assert.equal(context.items.filter(item => item.applicability === 'scope').length, 1);
  const members = run(['query', 'review-members', 'reviews/round.md']).result.items;
  assert.deepEqual(members.map(item => item.ref), ['notes/elsewhere.yaml', '.icomments/a.md']);
  const reply = run(['reply', '.icomments/a.md', '--body', 'Addressed in source', '--status', 'addressed']);
  assert.equal(reply.result.steps.length, 2); assert.equal(reply.result.steps.every(step => step.result.ok), true);
  assert.match(reply.result.steps[0].address, /^\.icomments\/a\.md#replies\/r1$/);
  run(['reply', 'reviews/round.md', '--body', 'Whole round response']);
  assert.equal(run(['query', 'review-responses', 'reviews/round.md']).result.items.length, 2);
  assert.equal(run(['query', 'responses-to', 'reviews/round.md']).result.items.length, 1);
  const all = addresses(run(['list', '--recursive'])); assert.ok(all.includes('reviews/round.md')); assert.ok(all.includes('notes/elsewhere.yaml'));
  await rename(join(root, 'notes/elsewhere.yaml'), join(root, 'notes/renamed.yaml'));
  const after = run(['query', 'review-members', 'reviews/round.md'], { code: 2 }).result.items;
  assert.equal(after.length, 2); assert.equal(after[0].relation.resolution, 'missing');
  assert.ok(addresses(run(['list', '--recursive'])).includes('notes/renamed.yaml'));
  assert.equal(run(['reply', 'reviews/round.md', '--body', 'The missing member needs correction']).result.steps[0].result.ok, true);
});

test('workspace defaults, config, ENV/CLI and three placement modes use the shared resolver', async t => {
  const { base, root, run } = await workspace(t);
  assert.equal(run(['workspace']).result.root, root);
  assert.equal(run(['--workspace', join(root, 'report.md'), 'workspace']).result.root, root);
  const input = join(base, 'draft.json'); await writeFile(input, JSON.stringify({ metadata: annotation(), content: 'Placement opinion' }));
  await mkdir(join(root, 'research/deep'), { recursive: true });
  const nearby = run(['create', '--input', input, '--directory', 'research/deep']).result.address;
  assert.equal(dirname(nearby.split('#')[0]), 'research/deep/.icomments');
  await writeFile(join(root, '.icomment.yaml'), 'schema: icomment-workspace\nrules:\n  - scope: ./research\n    placement: {base: scope-directory, directory: .icomments}\n');
  assert.equal(run(['workspace'], { cwd: join(root, 'research/deep') }).result.root, root);
  const central = run(['create', '--input', input, '--directory', 'research/deep']).result.address;
  assert.equal(dirname(central.split('#')[0]), 'research/.icomments');
  const hidden = run(['create', '--input', input, '--directory', 'research/deep', '--placement-base', 'target-directory', '--placement-directory', '.', '--filename-prefix', '.icomment-', '--record-format', 'yaml']).result.address;
  assert.match(hidden, /^research\/deep\/\.icomment-comments\.yaml#comments\/c100$/);
  const override = run(['--workspace', root, '--format', 'json', 'workspace'], { env: { ICOMMENT_FILE_WORKSPACE: '/nonexistent/workspace', ICOMMENT_FILE_FORMAT: 'text' } });
  assert.equal(override.result.root, root);
  assert.equal(typeof run(['workspace'], { cwd: base, env: { ICOMMENT_FILE_WORKSPACE: root, ICOMMENT_FILE_FORMAT: 'text' } }), 'string');
  run(['workspace', '--config', join(base, 'missing.yaml')], { code: 1 });
});

test('bad candidate data does not hide healthy records and failed reply never changes status', async t => {
  const { root, run, create } = await workspace(t);
  await create('.icomments/healthy.md', annotation());
  await writeFile(join(root, '.icomments/bad.yaml'), 'schema: feedback-annotation\ntarget: [\n');
  const partial = run(['list'], { code: 2 });
  assert.ok(addresses(partial).includes('.icomments/healthy.md')); assert.ok(partial.result.diagnostics.length > 0);
  await rm(join(root, '.icomments/bad.yaml'));
  await writeFile(join(root, '.icomments/anchored.md'), '---\nschema: feedback-annotation\ntarget: {kind: file, ref: report.md}\nstatus: open\nextra: &original {value: retained}\nalias: *original\n---\nOriginal opinion\n');
  const report = run(['reply', '.icomments/anchored.md', '--body', 'Reply needs an editable owner', '--status', 'addressed'], { code: 1 });
  assert.equal(report.result.steps[0].result.ok, false); assert.equal(report.result.steps.length, 1);
  assert.match(await readFile(join(root, '.icomments/anchored.md'), 'utf8'), /status: open/);
});

test('F2/F3: directory short addresses, current cwd and target queries keep root and child c100 separate', async t => {
  const { base, root, run } = await workspace(t);
  await mkdir(join(root, 'admin/src'), { recursive: true });
  await writeFile(join(root, 'admin/src/login.tsx'), 'export const Login = 1;\n');
  await writeFile(join(root, '.icomment.yaml'), 'schema: icomment-workspace\n');
  const draft = JSON.stringify({ metadata: annotation('admin/src/login.tsx'), content: 'Root-owned, Admin-targeted' });
  const rootAddress = run(['create', '--input', '-'], { input: draft }).result.address;
  const childAddress = run(['create', '--input', '-', '--directory', 'admin'], { input: JSON.stringify({ metadata: annotation(), content: 'Child-owned feedback' }) }).result.address;
  assert.equal(rootAddress, '.icomments/comments.yaml#comments/c100');
  assert.equal(childAddress, 'admin/.icomments/comments.yaml#comments/c100');
  assert.equal(run(['get', 'c100']).result.items[0].record.content, 'Root-owned, Admin-targeted');
  assert.equal(run(['get', 'admin/#c100']).result.items[0].record.content, 'Child-owned feedback');
  assert.equal(run(['get', '#c100'], { cwd: join(root, 'admin') }).result.items[0].record.address, childAddress);
  assert.equal(run(['get', rootAddress], { cwd: join(root, 'admin/src') }).result.items[0].record.content, 'Root-owned, Admin-targeted');
  assert.equal(run(['get', rootAddress, '--workspace', root], { cwd: base, env: { ICOMMENT_FILE_WORKSPACE: '/missing' } }).workspace, root);
  run(['get', 'c100'], { cwd: join(root, 'admin/src'), code: 1 });
  assert.deepEqual(addresses(run(['list'])), [rootAddress]);
  assert.deepEqual(addresses(run(['list', '--directory', 'admin'])), [childAddress]);
  assert.deepEqual(addresses(run(['list'], { cwd: join(root, 'admin') })), [childAddress]);
  assert.deepEqual(new Set(addresses(run(['list', '--recursive']))), new Set([rootAddress, childAddress]));
  assert.equal(run(['list', '--recursive', '--limit', '1'], { code: 2 }).result.coverage.truncated, true);
  assert.deepEqual(addresses(run(['query', 'for-file', 'admin/src/login.tsx'])), [rootAddress]);
  const recipe = run(['handoff', 'admin/#c100']).result;
  assert.equal(recipe.executable, 'dancingai');
  assert.equal(recipe.address, childAddress); assert.equal(recipe.workspace, root);
  assert.equal(recipe.observation.coverage.complete, true);
  const copied = spawnSync(process.execPath, [entry, ...recipe.argv], { cwd: base, env: cleanEnv, encoding: 'utf8', timeout: 20000 });
  assert.equal(copied.status, 0, copied.stderr); assert.match(copied.stdout, /Child-owned feedback/);
  run(['reply', 'admin/#c100', '--body', 'Changed and verified in the original discussion']);
  assert.equal(run(['get', 'admin/#c100']).result.items[0].record.metadata.status, 'open');
  run(['status', 'admin/#c100', 'addressed']);
  const discussion = run(['discussion', 'admin/#c100']).result;
  assert.equal(discussion.record.items[0].record.metadata.status, 'addressed');
  assert.equal(discussion.responses.items[0].read.record.content, 'Changed and verified in the original discussion');
  assert.equal(run(['get', 'c100']).result.items[0].record.metadata.status, 'open');
});

test('F6/F8: shared allocation survives deletion, long bodies and external duplicate-key repair', async t => {
  const { root, run } = await workspace(t);
  const draft = content => JSON.stringify({ metadata: annotation(), content });
  run(['create', '--input', '-'], { input: draft('First') });
  run(['delete', 'c100']);
  assert.equal(run(['create', '--input', '-'], { input: draft('Second') }).result.address, '.icomments/comments.yaml#comments/c101');
  const long = '长正文 😀\r\n'.repeat(4000);
  const address = run(['create', '--input', '-'], { input: draft(long) }).result.address;
  assert.match(address, /\.md$/);
  assert.equal(run(['get', address]).result.items[0].record.content, long);
  const collection = join(root, '.icomments/comments.yaml'), original = await readFile(collection, 'utf8');
  await writeFile(collection, original.replace('Second', 'External edit'));
  assert.equal(run(['get', 'c101']).result.items[0].record.content, 'External edit');
  const renamed = join(root, '.icomments/custom.yaml');
  await rename(collection, renamed);
  run(['get', 'c101'], { code: 1 });
  assert.equal(run(['get', '.icomments/custom.yaml#comments/c101']).result.items[0].record.content, 'External edit');
  await writeFile(collection, 'schema: feedback-collection\nnext_comment: 102\ncomments:\n  c101: {target: {kind: file, ref: report.md}, status: open, content: One}\n  c101: {target: {kind: file, ref: report.md}, status: open, content: Two}\n');
  run(['get', 'c101'], { code: 1 });
  run(['status', 'c101', 'addressed'], { code: 1 });
  assert.match(await readFile(collection, 'utf8'), /content: One/);
  assert.match(await readFile(collection, 'utf8'), /content: Two/);
  run(['get', '../outside.yaml'], { code: 1 });
  run(['list', '--directory', '../'], { code: 1 });
});

test('F6: saved resources and source bodies remain readable with missing material and bounded-content diagnostics', async t => {
  const { root, run, create } = await workspace(t);
  const context = JSON.stringify({ contextId: 'saved-context', digest: 'retained-digest', run: { id: 'actual-run', occurrence: 'step-2/attempt-1' } });
  await mkdir(join(root, 'evidence'));
  await writeFile(join(root, 'evidence/context.json'), context);
  await writeFile(join(root, 'evidence/details.txt'), 'Saved scene body\n'.repeat(100));
  await create('evidence/scene.yaml', { schema: 'feedback-resource', location: { file: './context.json' },
    digest: 'sha256:' + createHash('sha256').update(context).digest('hex'), journeyContext: { digest: 'retained-digest' } });
  await create('evidence/details.yaml', { schema: 'feedback-resource', location: { file: './details.txt' } });
  await create('evidence/missing.yaml', { schema: 'feedback-resource', location: { file: './missing.png' } });
  await create('evidence/remote.yaml', { schema: 'feedback-resource', location: { uri: 'http://127.0.0.1:1/never-fetch' } });
  await create('.icomments/materials.md', { ...annotation(), resources: ['evidence/scene.yaml', 'evidence/details.yaml', 'evidence/missing.yaml', 'evidence/remote.yaml'] });
  const result = run(['materials', '.icomments/materials.md', '--max-chars', '200'], { code: 2 }).result;
  assert.equal(result.complete, false);
  assert.ok(result.items.some(item => item.address === 'evidence/context.json' && item.content === context));
  assert.ok(result.items.some(item => item.address === 'evidence/missing.png' && item.state === 'unavailable' && item.diagnostics.length));
  assert.ok(result.items.some(item => item.uri === 'http://127.0.0.1:1/never-fetch' && item.state === 'external'));
  assert.ok(result.items.some(item => item.address === 'evidence/details.txt' && item.diagnostics.some(diagnostic => diagnostic.code === 'truncated')));
  const text = run(['materials', '.icomments/materials.md', '--max-chars', '5000', '--format', 'text'], { code: 2 });
  assert.match(text, /Saved scene body\n/); assert.match(text, /retained-digest/); assert.match(text, /missing\.png/);
  assert.match(text, /Materials complete: false/);
  assert.equal(run(['materials', '.icomments/materials.md', '--limit', '1'], { code: 2 }).result.complete, false);
});

test('reply/status preserves a saved response on a real filesystem status failure; unknown body writes are never retried', async t => {
  const { base, root, run, create } = await workspace(t);
  await create('.icomments/owner.md', annotation());
  const preload = join(base, 'fail-file-effect.mjs');
  await writeFile(preload, `
import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
const rename = fs.promises.rename;
let writes = 0;
fs.promises.rename = async function(source, destination) {
  if (destination === process.env.FAIL_STATUS_PATH && ++writes === 2) throw Object.assign(new Error('Injected status rename failure'), {code:'EACCES'});
  return rename.call(this, source, destination);
};
const open = fs.promises.open;
fs.promises.open = async function(path, flags, ...rest) {
  const handle = await open.call(this, path, flags, ...rest);
  if (path === process.env.FAIL_REPLY_PATH && typeof flags === 'number' && flags & fs.constants.O_WRONLY) {
    const writeFile = handle.writeFile.bind(handle);
    handle.writeFile = async (...args) => {await writeFile(...args); throw Object.assign(new Error('Injected error after body bytes'), {code:'EIO'});};
  }
  return handle;
};
syncBuiltinESMExports();
`);
  const partial = run(['reply', '.icomments/owner.md', '--path', '.icomments/reply.md', '--body', 'Saved despite later failure', '--status', 'addressed'], {
    code: 2, nodeArgs: ['--import', preload], env: { FAIL_STATUS_PATH: join(root, '.icomments/owner.md') },
  }).result;
  assert.equal(partial.steps[0].result.ok, true); assert.equal(partial.steps[1].result.ok, false);
  assert.equal(partial.steps[1].result.effect, 'none');
  assert.match(await readFile(join(root, '.icomments/reply.md'), 'utf8'), /Saved despite later failure/);
  assert.equal(run(['get', '.icomments/owner.md']).result.items[0].record.metadata.status, 'open');
  const unknown = run(['reply', '.icomments/owner.md', '--path', '.icomments/unknown.md', '--body', 'Bytes landed', '--status', 'addressed'], {
    code: 3, nodeArgs: ['--import', preload], env: { FAIL_REPLY_PATH: join(root, '.icomments/unknown.md') },
  }).result;
  assert.equal(unknown.steps.length, 1); assert.equal(unknown.steps[0].result.effect, 'unknown');
  assert.match(await readFile(join(root, '.icomments/unknown.md'), 'utf8'), /Bytes landed/);
  assert.equal(run(['query', 'responses-to', '.icomments/owner.md']).result.items.length, 2);
  assert.equal(run(['get', '.icomments/owner.md']).result.items[0].record.metadata.status, 'open');
});

test('nested-root automatic creation retains original targets, saved materials and replies when read from the parent', async t => {
  const { root, run } = await workspace(t);
  const child = join(root, 'admin');
  await mkdir(join(child, 'src'), { recursive: true }); await mkdir(join(child, 'evidence'));
  await writeFile(join(child, 'src/login.tsx'), 'export const Login = 1;\n');
  await writeFile(join(child, 'evidence/scene.txt'), 'Saved Admin scene\n');
  run(['create', '--workspace', child, '--path', '.icomments/scene.yaml', '--input', '-'], {
    input: JSON.stringify({ metadata: { schema: 'feedback-resource', location: { file: '../evidence/scene.txt' } } }),
  });
  const saved = run(['create', '--workspace', child, '--input', '-'], {
    input: JSON.stringify({ metadata: { ...annotation('src/login.tsx'), resources: ['.icomments/scene.yaml'] }, content: 'Admin opinion' }),
  }).result.address;
  run(['reply', '--workspace', child, saved, '--body', 'Verified in Admin']);
  const canonical = `admin/${saved}`;
  // Internal child caches must be excluded by the canonical scanner. A binary
  // user attachment remains a separate, honest text-coverage limitation.
  const target = run(['query', 'for-file', 'admin/src/login.tsx']);
  assert.deepEqual(addresses(target), [canonical]);
  assert.equal(target.result.coverage.complete, true);
  assert.ok(!target.result.coverage.omissions.some(item => item.subject?.path?.includes('.xschema-cache')));
  const materials = run(['materials', canonical]).result;
  assert.equal(materials.complete, true);
  assert.ok(materials.items.every(item => ['file', 'record'].includes(item.state)));
  assert.ok(materials.items.some(item => item.address === 'admin/evidence/scene.txt' && item.content === 'Saved Admin scene\n'));
  const discussion = run(['discussion', canonical]).result;
  assert.equal(discussion.record.coverage.complete, true);
  assert.equal(discussion.responses.coverage.complete, true);
  assert.equal(discussion.responses.items[0].read.record.content, 'Verified in Admin');
  const childRecipe = run(['handoff', '--workspace', child, saved]).result;
  assert.equal(childRecipe.workspace, child); assert.equal(childRecipe.address, saved);
  run(['status', canonical, 'addressed']);
  assert.equal(run(['get', '--workspace', child, saved]).result.items[0].record.metadata.status, 'addressed');
});

test('list returns bounded source summaries while explicit get retains the complete body', async t => {
  const {run, create} = await workspace(t), body = 'Complete original body. '.repeat(20_000);
  await create('.icomments/large.md', {...annotation(), description: 'Large Markdown record'}, body);
  const listed = run(['list']).result;
  const item = listed.items.find(item => item.address === '.icomments/large.md');
  assert.equal(item.kind, 'summary'); assert.equal(item.model, 'supported');
  assert.equal('record' in item, false); assert.equal('read' in item, false); assert.equal('content' in item, false);
  assert.ok(!item.preview || [...item.preview.text].length <= 160);
  assert.equal(run(['get', item.address]).result.items[0].record.content, body);
  const indexed = run(['list', '--recursive']).result.items.find(item => item.address === '.icomments/large.md');
  assert.equal(indexed.kind, 'summary'); assert.equal(indexed.preview, undefined);
  assert.equal(indexed.description, 'Large Markdown record');
  const text = run(['list', '--recursive', '--format', 'text']);
  assert.match(text, /summary; model=supported/); assert.match(text, /Large Markdown record/); assert.ok(!text.includes(body));
});

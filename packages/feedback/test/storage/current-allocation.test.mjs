import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, mkdir, readFile, rename, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parse} from 'yaml';
import {openFileFeedbackStore, resolveFileFeedbackWorkspace, resolveFileFeedbackAddress, fileFeedbackDirectory, fileFeedbackRef} from '@dancingai/feedback/storage/files';

const draft = {metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}}, content: 'Saved opinion.'};
const saved = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value.address;};
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'current-allocation-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const workspace = await resolveFileFeedbackWorkspace({cwd: root, configFile: false});
  return {root, workspace, store: openFileFeedbackStore(workspace)};
}

test('F1: independent stores serialize same-process collection creates, retain counters across reopen/delete and allow same number in a child', async t => {
  const {root, workspace, store} = await fixture(t), collection = '.icomments/comments.yaml';
  const other = openFileFeedbackStore(workspace);
  const addresses = await Promise.all(Array.from({length: 16}, (_, i) => (i % 2 ? store : other).createAnnotation(collection, draft).then(saved)));
  assert.equal(new Set(addresses).size, 16);
  assert.deepEqual(addresses, Array.from({length: 16}, (_, i) => `${collection}#comments/c${100 + i}`));
  for (const address of addresses) saved(await store.remove(address));
  const reopened = openFileFeedbackStore(await resolveFileFeedbackWorkspace({cwd: root, configFile: false}));
  assert.equal(saved(await reopened.createAnnotation(collection, draft)), `${collection}#comments/c116`);
  assert.equal(saved(await reopened.createAnnotation('admin/.icomments/comments.yaml', draft)), 'admin/.icomments/comments.yaml#comments/c100');
  assert.equal(parse(await readFile(join(root, collection), 'utf8')).next_comment, 117);
});

test('F8: external/manual numeric keys advance the watermark; delete never rewinds it and duplicate YAML keys are refused unchanged', async t => {
  const {root, store} = await fixture(t), collection = 'notes.yaml';
  saved(await store.createAnnotation(collection, draft));
  saved(await store.create({...draft, address: `${collection}#comments/c800`}));
  saved(await store.remove(`${collection}#comments/c800`));
  assert.equal(saved(await store.createAnnotation(collection, draft)), `${collection}#comments/c801`);
  const source = await readFile(join(root, collection), 'utf8');
  await writeFile(join(root, collection), source.replace('next_comment: 802', 'next_comment: 101').replace('  c801:', '  c900:'));
  assert.equal(saved(await store.createAnnotation(collection, draft)), `${collection}#comments/c901`);
  const duplicate = 'schema: feedback-collection\ncomments:\n  c100: {}\n  c100: {}\n';
  await writeFile(join(root, collection), duplicate);
  const failed = await store.createAnnotation(collection, draft);
  assert.equal(failed.ok, false); assert.equal(failed.effect, 'none'); assert.equal(failed.error.code, 'invalid_document');
  assert.equal(await readFile(join(root, collection), 'utf8'), duplicate);
});

test('F8: invalid/exhausted counters, aliases, explicit collisions and malformed drafts do not replace the carrier', async t => {
  const {root, store} = await fixture(t), collection = 'notes.yaml';
  for (const counter of ['99', '-1', '1.5', 'bad', 'null', '9007199254740991']) {
    const source = `schema: feedback-collection\nnext_comment: ${counter}\ncomments: {}\n`;
    await writeFile(join(root, collection), source);
    const result = await store.createAnnotation(collection, draft);
    assert.equal(result.ok, false, counter); assert.equal(result.effect, 'none');
    assert.equal(await readFile(join(root, collection), 'utf8'), source);
  }
  await rm(join(root, collection));
  const address = saved(await store.createAnnotation(collection, draft));
  assert.equal((await store.create({...draft, address})).error.code, 'already_exists');
  const before = await readFile(join(root, collection), 'utf8');
  assert.equal((await store.createAnnotation(collection, {...draft, content: ' '})).effect, 'none');
  assert.equal(await readFile(join(root, collection), 'utf8'), before);
  await writeFile(join(root, collection), 'schema: feedback-collection\ncomments: &saved {}\nextra: *saved\n');
  assert.equal((await store.createAnnotation(collection, draft)).error.code, 'invalid_document');
});

test('F2: short addresses select exactly one configured collection with a visible workspace base', async t => {
  const {root, workspace} = await fixture(t);
  assert.equal(resolveFileFeedbackAddress(workspace, 'c100', 'admin'), 'admin/.icomments/comments.yaml#comments/c100');
  assert.equal(resolveFileFeedbackAddress(workspace, 'admin/#c100', 'src'), 'admin/.icomments/comments.yaml#comments/c100');
  assert.equal(resolveFileFeedbackAddress(workspace, './#c100'), '.icomments/comments.yaml#comments/c100');
  assert.equal(resolveFileFeedbackAddress(workspace, 'long.md'), 'long.md');
  assert.equal(resolveFileFeedbackAddress(workspace, '.icomments/comments.yaml#comments/c100'), '.icomments/comments.yaml#comments/c100');
  assert.equal(resolveFileFeedbackAddress(workspace, 'custom.yaml#comments/c101/replies/r1'), 'custom.yaml#comments/c101/replies/r1');
  for (const address of ['../#c100', '/tmp/#c100', 'x//y/#c100', 'x/#c100#c101', 'bad.txt', 'notes.yaml#c100']) assert.throws(() => resolveFileFeedbackAddress(workspace, address), undefined, address);
  await mkdir(join(root, 'admin/src'), {recursive: true});
  await writeFile(join(root, '.icomment.yaml'), 'schema: icomment-workspace\nrules:\n  - scope: admin\n    placement: {base: scope-directory, directory: reviews/feedback, filename_prefix: chosen-}\n');
  const configured = await resolveFileFeedbackWorkspace({cwd: join(root, 'admin/src')});
  const canonical = 'admin/reviews/feedback/chosen-comments.yaml#comments/c100';
  assert.equal(configured.root, workspace.root);
  assert.equal(resolveFileFeedbackAddress(configured, '#c100', 'admin/src'), canonical);
  assert.equal(fileFeedbackDirectory(configured, canonical), 'admin');
  assert.equal(fileFeedbackDirectory(configured, 'admin/arbitrary.md'), 'admin');
  assert.equal(fileFeedbackRef('admin/.icomments/comments.yaml#comments/c100', 'admin/src/a.ts'), '../src/a.ts');
  assert.equal(fileFeedbackRef('admin/.icomments/comments.yaml', '.'), '../../');
  assert.equal(fileFeedbackRef('admin/.icomments/comments.yaml', 'admin/.icomments/comments.yaml#comments/c100'), './comments.yaml#comments/c100');
});

test('F8: root escape, symlink parent/leaf and renamed carriers never resolve to another record', async t => {
  const {root, store} = await fixture(t), external = await mkdtemp(join(tmpdir(), 'allocation-external-'));
  t.after(() => rm(external, {recursive: true, force: true}));
  await symlink(external, join(root, 'linked'));
  assert.equal((await store.createAnnotation('linked/comments.yaml', draft)).error.code, 'out_of_scope');
  assert.equal((await store.createAnnotation('../comments.yaml', draft)).effect, 'none');
  const address = saved(await store.createAnnotation('comments.yaml', draft));
  await rename(join(root, 'comments.yaml'), join(root, 'moved.yaml'));
  assert.equal((await store.read(address)).error.code, 'not_found');
  assert.equal((await store.read(address.replace('comments.yaml', 'moved.yaml'))).ok, true);
  await symlink(join(root, 'moved.yaml'), join(root, 'comments.yaml'));
  assert.equal((await store.createAnnotation('comments.yaml', draft)).error.code, 'out_of_scope');
});

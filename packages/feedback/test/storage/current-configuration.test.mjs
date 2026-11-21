/** @aiPurpose Verify ordinary config edits, exact placement parity and side-effect-free previews against real temporary files. */
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readdir, readFile, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {readFileFeedbackConfiguration as read, previewFileFeedbackConfiguration as preview, updateFileFeedbackConfiguration as update, resolveFileFeedbackWorkspace, fileFeedbackAddress} from '@dancingai/feedback/storage/files';

const nearby = {base: 'target-directory', directory: '.icomments', filename_prefix: '', format: 'markdown'};
const central = {...nearby, base: 'scope-directory', format: 'yaml'};
const hidden = {...nearby, directory: '.', filename_prefix: '.icomment-'};
async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), 'feedback-config-'));
  try {await run(root, join(root, '.icomment.yaml'));} finally {await rm(root, {recursive: true, force: true});}
}
test('defaults and cancelled previews create nothing; explicit save matches prospective placement', () => fixture(async (root, path) => {
  const state = await read(root);
  assert.equal(state.state, 'valid'); assert.equal(state.exists, false); assert.equal(state.configFile.endsWith('/.icomment.yaml'), true);
  for (const placement of [nearby, central, hidden]) {
    const change = {scope: 'reports', placement}, sample = {directory: 'reports/nested', name: 'annotation-example'};
    const result = await preview(root, change, sample);
    assert.deepEqual(await readdir(root), []);
    assert.equal(result.address, placement === central ? 'reports/.icomments/annotation-example.yaml' : placement === hidden ? 'reports/nested/.icomment-annotation-example.md' : 'reports/nested/.icomments/annotation-example.md');
  }
  const change = {scope: 'reports', placement: central}, sample = {directory: 'reports/nested', name: 'note'};
  const projected = await preview(root, change, sample);
  await update(root, change);
  assert.equal(fileFeedbackAddress(await resolveFileFeedbackWorkspace({cwd: root, workspaceRoot: root}), sample), projected.address);
  assert.deepEqual(await readdir(root), ['.icomment.yaml']);
  assert.match(await readFile(path, 'utf8'), /schema: icomment-workspace/);
}));
test('AST updates preserve comments, scan and unrelated rules; direct edits are reread', () => fixture(async (root, path) => {
  const original = '# keep header\nschema: icomment-workspace\nplacement:\n  format: markdown # carrier comment\nscan: # scan comment\n  include: [.]\n  exclude: [vendor]\n  ignore: none\nrules:\n  - scope: reports\n    placement:\n      format: markdown # scoped comment\n  - scope: reports/special\n    placement:\n      directory: .special # untouched\n';
  await writeFile(path, original);
  const change = {scope: 'reports', placement: central};
  const projected = await preview(root, change, {directory: 'reports/special', name: 'note'});
  assert.equal(projected.address, 'reports/special/.special/note.md'); // deeper rule wins
  assert.equal(await readFile(path, 'utf8'), original);
  await update(root, change);
  const result = await readFile(path, 'utf8');
  for (const comment of ['# keep header', '# carrier comment', '# scan comment', '# scoped comment', '# untouched']) assert.ok(result.includes(comment), comment);
  const state = await read(root);
  assert.equal(state.state, 'valid'); assert.deepEqual(state.workspace.scan, {include: ['.'], exclude: ['vendor'], ignore: 'none'});
  assert.equal(state.workspace.rules.length, 2);
  await writeFile(path, result.replace('ignore: none', 'ignore: standard'));
  assert.equal((await read(root)).workspace.scan.ignore, 'standard');
  await update(root, {scope: '.', placement: hidden});
  assert.equal((await read(root)).workspace.rules.length, 2);
}));
test('malformed, unknown keys and duplicate scopes remain readable diagnostics without destructive repair', () => fixture(async (root, path) => {
  for (const original of ['schema: [broken', '{}\n', 'schema: icomment-workspace\ncustom: retain-me\n', 'schema: icomment-workspace\nrules:\n - scope: a\n - scope: ./a\n']) {
    await writeFile(path, original);
    const state = await read(root);
    assert.equal(state.state, 'invalid'); assert.ok(state.diagnostic); assert.equal(state.exists, true);
    await assert.rejects(preview(root, {scope: '.', placement: nearby}, {directory: '.', name: 'note'}));
    await assert.rejects(update(root, {scope: '.', placement: nearby}));
    assert.equal(await readFile(path, 'utf8'), original);
  }
}));
test('invalid edits and aliases cannot write; no temp files survive', () => fixture(async (root, path) => {
  await assert.rejects(update(root, {scope: '../outside', placement: nearby}));
  await assert.rejects(update(root, {scope: '.', placement: {...nearby, directory: '..'}}));
  assert.deepEqual(await readdir(root), []);
  const original = 'schema: icomment-workspace\nplacement: &same\n  format: markdown\nrules:\n  - scope: reports\n    placement: *same\n';
  await writeFile(path, original);
  assert.equal((await read(root)).state, 'valid');
  await assert.rejects(update(root, {scope: '.', placement: central}), /aliases\/anchors/);
  assert.equal(await readFile(path, 'utf8'), original);
  assert.deepEqual(await readdir(root), ['.icomment.yaml']);
}));
test('symlink configs are never followed or overwritten', () => fixture(async (root, path) => {
  await mkdir(join(root, 'other'));
  const target = join(root, 'other', 'config.yaml');
  const original = 'schema: icomment-workspace\n';
  await writeFile(target, original); await symlink(target, path);
  assert.equal((await read(root)).state, 'invalid');
  await assert.rejects(update(root, {scope: '.', placement: nearby}));
  assert.equal(await readFile(target, 'utf8'), original);
}));

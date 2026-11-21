/** Prepare, compile and check a private consumer against borrowed Context declarations only. */
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {access, cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const [action, selection] = process.argv.slice(2);
const evidence = join(root, 'products/.docs/inline-feedback-evidence/attempt-consumer-local.json');
const owned = ['capabilities/feedback/application/src/bindings/files/retained.ts', 'capabilities/feedback/application/src/services/contracts.ts',
  'capabilities/feedback/application/src/bindings/files/node.ts', 'apps/vscode/src/file-feedback/child.ts', 'apps/vscode/src/file-feedback/session.ts',
  'apps/vscode/src/file-feedback/protocol.ts', 'apps/vscode/src/file-feedback/progress.ts',
  'capabilities/feedback/application/test/current-retained-lifecycle.test.mjs', 'apps/vscode/test/file-feedback/progress.test.mjs',
  'apps/vscode/test/file-feedback/progress-session.test.mjs', 'apps/vscode/test/file-feedback/attempt-consumer-local.mjs',
  'apps/vscode/test/file-feedback/progress-child.test.mjs',
  'apps/vscode/test/file-feedback/attempt-consumption.test.mjs', 'apps/vscode/test/file-feedback/reading-presentation.test.mjs',
  'capabilities/feedback/application/README.md', 'apps/vscode/docs/current-files.md'];
const packages = {feedback: 'capabilities/feedback/application', editor: 'apps/vscode'};
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function hashes(base, files) {return Object.fromEntries(await Promise.all(files.map(async file => [file, hash(await readFile(join(base, file)))])));}
async function leaves(base) {
  return (await readdir(base, {recursive: true, withFileTypes: true})).filter(item => item.isFile()).map(item => join(item.parentPath, item.name).slice(base.length + 1)).sort();
}
async function tree(base) {return hashes(base, await leaves(base));}
async function shared() {return Object.fromEntries(await Promise.all(['capabilities/xschema/dist', 'capabilities/feedback/application/dist', 'apps/vscode/dist'].map(async dir => [dir, await tree(join(root, dir))])));}
const save = report => writeFile(evidence, JSON.stringify(report, null, 2) + '\n');
async function dependencies(source, target, overrides) {
  await mkdir(target, {recursive: true});
  for (const name of await readdir(source)) {
    if (name.startsWith('.')) continue;
    if (name.startsWith('@')) {
      await mkdir(join(target, name), {recursive: true});
      for (const member of await readdir(join(source, name))) await symlink(overrides[name + '/' + member] ?? await realpath(join(source, name, member)), join(target, name, member));
    } else await symlink(await realpath(join(source, name)), join(target, name));
  }
}
async function syncInputs(report) {
  for (const [name, path] of Object.entries(packages)) {
    const destination = join(report.privateDirectory, name);
    await rm(join(destination, 'src'), {recursive: true, force: true});
    for (const item of ['src', 'package.json', 'tsconfig.json']) await cp(join(root, path, item), join(destination, item), {recursive: true});
  }
  for (const path of owned.filter(path => path.includes('/test/'))) {
    const name = path.startsWith('apps/') ? 'editor' : 'feedback', suffix = path.split('/test/')[1];
    await mkdir(dirname(join(report.privateDirectory, name, 'test', suffix)), {recursive: true});
    await cp(join(root, path), join(report.privateDirectory, name, 'test', suffix));
  }
  report.productInputs = await hashes(root, owned);
  report.borrowedInputs = Object.fromEntries(await Promise.all(Object.entries(packages).map(async ([name, path]) => [name,
    {...await tree(join(root, path, 'src')), ...await hashes(join(root, path), ['package.json', 'tsconfig.json'])}])));
  await save(report);
}
if (action === 'prepare') {
  assert.ok(selection, 'prepare <canonical private Context package>');
  try {await access(evidence); throw new Error('Existing evidence must not be replaced.');} catch (error) {if (error.code !== 'ENOENT') throw error;}
  const privateDirectory = await mkdtemp(join(tmpdir(), 'hula-attempt-consumer-'));
  const report = {status: 'active', startedAt: new Date().toISOString(), node: process.version, privateDirectory, commands: [], sharedBefore: await shared(),
    scope: 'Private Feedback/Editor compile and fake-core/transport checks only; no real Context source query, native host, VSIX or shared output refresh.'};
  await save(report);
  const context = join(privateDirectory, 'context');
  await mkdir(context); await cp(join(selection, 'package.json'), join(context, 'package.json'));
  const declarations = (await leaves(join(selection, 'dist'))).filter(path => path.endsWith('.d.ts'));
  for (const file of declarations) {await mkdir(dirname(join(context, 'dist', file)), {recursive: true}); await cp(join(selection, 'dist', file), join(context, 'dist', file));}
  report.contextDeclarations = await hashes(join(context, 'dist'), declarations);
  report.contextDeclarationSource = resolve(selection);
  for (const file of ['index.js', 'contexts/index.js']) await writeFile(join(context, 'dist', file), "throw new Error('Types-only Context: real runtime use is not authorized by this local runner.');\n");
  await syncInputs(report);
  const overrides = {'@icomment/xschema': context, '@dancingai/feedback': join(privateDirectory, 'feedback')};
  await dependencies(join(root, 'capabilities/feedback/node_modules'), join(privateDirectory, 'feedback/node_modules'), overrides);
  await dependencies(join(root, 'apps/vscode/node_modules'), join(privateDirectory, 'editor/node_modules'), overrides);
  await save(report); console.log(JSON.stringify({privateDirectory, declarations: declarations.length}));
} else {
  const report = JSON.parse(await readFile(evidence, 'utf8')); assert.equal(report.status, 'active');
  async function run(args, cwd) {
    const attempt = {command: [process.execPath, ...args], cwd, startedAt: new Date().toISOString()};
    try {Object.assign(attempt, {exitCode: 0}, await promisify(execFile)(process.execPath, args, {cwd, maxBuffer: 2 * 1024 * 1024}));}
    catch (error) {Object.assign(attempt, {exitCode: error.code ?? null, signal: error.signal ?? null, stdout: error.stdout, stderr: error.stderr, message: error.message});}
    report.commands.push(attempt); await save(report); console.log(JSON.stringify(attempt));
    if (attempt.exitCode !== 0) process.exitCode = 1;
    return attempt.exitCode === 0;
  }
  if (action === 'build') {
    await syncInputs(report);
    const tsc = join(root, 'capabilities/xschema/node_modules/typescript/bin/tsc');
    for (const name of selection ? [selection] : ['feedback', 'editor']) if (!await run([tsc, '-p', 'tsconfig.json'], join(report.privateDirectory, name))) break;
    report.privateOutputs = Object.fromEntries(await Promise.all(Object.keys(packages).map(async name => [name, await tree(join(report.privateDirectory, name, 'dist')).catch(() => ({}))]))); await save(report);
  } else if (action === 'test') {
    const cases = selection === 'owner' ? ['feedback', '--experimental-test-module-mocks', '--test', 'test/current-retained-lifecycle.test.mjs']
      : selection === 'child' ? ['editor', '--experimental-test-module-mocks', '--test', 'test/file-feedback/progress-child.test.mjs']
      : ['editor', '--test', ...(selection === 'session' ? ['test/file-feedback/progress-session.test.mjs'] : ['test/file-feedback/progress.test.mjs'])];
    const [name, ...args] = cases, testPath = args.at(-1);
    await cp(join(root, packages[name], testPath), join(report.privateDirectory, name, testPath));
    await run(args, join(report.privateDirectory, name));
  } else if (action === 'finish') {
    report.sharedAfter = await shared(); assert.deepEqual(report.sharedAfter, report.sharedBefore);
    assert.deepEqual(await hashes(root, owned), report.productInputs, 'Source changed after private build.');
    report.privateOutputs = Object.fromEntries(await Promise.all(Object.keys(packages).map(async name => [name, await tree(join(report.privateDirectory, name, 'dist'))])));
    await rm(report.privateDirectory, {recursive: true}); await assert.rejects(access(report.privateDirectory));
    report.cleanup = {privateDirectoryRemoved: true, actualQueryChildrenStarted: 0, originalWorkspaceQueries: 0};
    report.status = 'completed'; report.finishedAt = new Date().toISOString(); await save(report); console.log('Local evidence finalized; private files removed.');
  } else throw new Error('prepare|build|test|finish required');
}

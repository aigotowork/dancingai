/** Record finite shared-candidate consumption without replacing prior captures or rebuilding Context. */
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile, writeFile, readdir, mkdtemp, rm, access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const [operation, capture, selector, pattern] = process.argv.slice(2);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const production = ['capabilities/feedback/application/src/bindings/files', 'capabilities/feedback/application/src/services', 'capabilities/feedback/application/src/composition', 'apps/vscode/src/file-feedback'];
const output = ['capabilities/feedback/application/dist/bindings/files', 'capabilities/feedback/application/dist/services', 'capabilities/feedback/application/dist/composition', 'apps/vscode/dist/file-feedback'];
const testInputs = ['capabilities/feedback/application/test/current-relation-surface.test.mjs',
  'apps/vscode/test/file-feedback/required-facts.test.mjs', 'apps/vscode/test/file-feedback/runtime-consumption.mjs',
  'apps/vscode/test/file-feedback/attempt-consumption.test.mjs', 'apps/vscode/test/file-feedback/reading-presentation.test.mjs'];
async function snapshot() {
  const files = {};
  for (const directory of [...production, ...output]) {
    for (const entry of await readdir(join(root, directory), {recursive: true, withFileTypes: true})) if (entry.isFile()) {
      const path = join(entry.parentPath, entry.name);
      files[path.slice(root.length)] = hash(await readFile(path));
    }
  }
  for (const path of [...testInputs, ...['capabilities/feedback/application', 'apps/vscode'].flatMap(dir => [dir + '/package.json', dir + '/tsconfig.json'])]) {
    files[path] = hash(await readFile(join(root, path)));
  }
  return Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b)));
}
async function verify(candidate) {
  for (const category of ['sourceHashes', 'buildHashes']) for (const [path, expected] of Object.entries(candidate[category])) {
    assert.equal(hash(await readFile(join(root, 'capabilities/xschema', path))), expected, path);
  }
  return {checkedAt: new Date().toISOString(), equal: true,
    sourceLeaves: Object.keys(candidate.sourceHashes).length, buildLeaves: Object.keys(candidate.buildHashes).length};
}
const fixtures = async () => (await readdir(tmpdir())).filter(name => /^(feedback-relation-surface-|feedback-relation-fallback-|icomment-required-facts-|feedback-attempt-real-|feedback-attempt-close-|icomment-display-)/.test(name)).sort();
assert.ok(capture && ['prepare', 'run', 'finish'].includes(operation), 'prepare|run|finish <capture> [candidate path|build|facade|child] [test pattern]');
const capturePath = resolve(root, capture);
const save = report => writeFile(capturePath, JSON.stringify(report, null, 2) + '\n');
if (operation === 'prepare') {
  const evidence = JSON.parse(await readFile(join(root, 'capabilities/xschema/.docs/file-data-system/.controller/observation/integration-evidence.json'), 'utf8'));
  const candidate = selector.split('.').reduce((value, key) => value[key], evidence);
  const candidateBefore = await verify(candidate);
  const report = {status: 'running', startedAt: new Date().toISOString(), node: process.version, candidatePath: selector,
    candidate: {capturedAt: candidate.capturedAt, sourceHashes: candidate.sourceHashes, buildHashes: candidate.buildHashes},
    candidateBefore, productBefore: await snapshot(), fixturesBefore: await fixtures(), commands: [],
    limits: ['Finite fixture consumption only; no original-workspace query, Context build, native profile, VSIX or budget change.']};
  await writeFile(capturePath, JSON.stringify(report, null, 2) + '\n', {flag: 'wx'});
  report.temporaryDirectory = await mkdtemp(join(tmpdir(), 'icomment-runtime-consumption-'));
  await save(report); console.log(JSON.stringify(candidateBefore));
} else {
  const report = JSON.parse(await readFile(capturePath, 'utf8'));
  assert.equal(report.status, 'running', 'A finished capture cannot be reused.');
  async function run(command, args, extraEnv = {}, childCapture) {
    const attempt = {command: [command, ...args], startedAt: new Date().toISOString(), before: await snapshot()}, start = performance.now();
    try {
      Object.assign(attempt, {exitCode: 0}, await promisify(execFile)(command, args, {cwd: root, env: {...process.env, ...extraEnv}, maxBuffer: 8 * 1024 * 1024}));
    } catch (error) {
      Object.assign(attempt, {exitCode: error.code ?? null, signal: error.signal ?? null, stdout: error.stdout ?? '', stderr: error.stderr ?? '', message: error.message});
    }
    attempt.elapsedMs = performance.now() - start; attempt.after = await snapshot();
    if (childCapture) {
      try {attempt.capture = JSON.parse(await readFile(childCapture, 'utf8'));}
      catch (error) {attempt.captureError = error.message;}
    }
    report.commands.push(attempt); await save(report);
    console.log(JSON.stringify({command: attempt.command, exitCode: attempt.exitCode, elapsedMs: attempt.elapsedMs, stdout: attempt.stdout, stderr: attempt.stderr}));
    if (attempt.exitCode !== 0) process.exitCode = 1;
    return attempt.exitCode === 0;
  }
  if (operation === 'run') {
    assert.ok(['build', 'facade', 'child', 'attempt', 'ipc'].includes(selector));
    if (selector === 'build') {
      assert.ok(!report.commands.some(attempt => attempt.command[0] === 'npm'), 'Build refresh runs once per binding.');
      if (await run('npm', ['run', 'build', '--prefix', 'capabilities/feedback/application'])) await run('npm', ['run', 'build', '--prefix', 'apps/vscode']);
      report.productAfterRefresh = await snapshot(); await save(report);
    } else if (selector === 'facade') {
      await run(process.execPath, ['--test', ...(pattern ? ['--test-name-pattern=' + pattern] : []), testInputs[0]]);
    } else if (selector === 'attempt') {
      const path = join(report.temporaryDirectory, `attempt-${report.commands.length}.json`);
      await run(process.execPath, ['--test', testInputs[3]], {ICOMMENT_ATTEMPT_REAL: '1', ICOMMENT_ATTEMPT_EVIDENCE: path}, path);
    } else if (selector === 'ipc') {
      const path = join(report.temporaryDirectory, `ipc-${report.commands.length}.json`);
      await run(process.execPath, ['--test', '--test-name-pattern=actual child IPC carries', testInputs[4]], {ICOMMENT_PRESENTATION_EVIDENCE: path}, path);
    } else {
      const path = join(report.temporaryDirectory, `child-${report.commands.length}.json`);
      await run(process.execPath, ['--test', '--test-name-pattern=required-facts facade and actual child', testInputs[1]], {ICOMMENT_REQUIRED_FACTS_EVIDENCE: path}, path);
    }
  } else {
    report.candidateAfter = await verify(report.candidate); report.productAfter = await snapshot();
    report.fixturesAfter = await fixtures();
    assert.deepEqual(report.fixturesAfter.filter(name => !report.fixturesBefore.includes(name)), [], 'Owned fixture remains.');
    for (const [path, before] of Object.entries(report.productBefore)) if (production.some(dir => path.startsWith(dir + '/'))) assert.equal(report.productAfter[path], before, path);
    for (const [path, built] of Object.entries(report.productAfterRefresh)) if (output.some(dir => path.startsWith(dir + '/'))) assert.equal(report.productAfter[path], built, path);
    const childAttempts = report.commands.filter(attempt => attempt.capture);
    assert.ok(childAttempts.length && childAttempts.every(attempt => attempt.capture.cleanup?.childExited && attempt.capture.cleanup?.fixtureRemoved
      || attempt.capture.samples?.some(sample => sample.cleanup?.childExited) && attempt.capture.samples.every(sample => sample.cleanup?.fixtureRemoved)
      || attempt.capture.exit?.code === 0 && attempt.capture.exit?.signal === null));
    report.cleanup = {ownedChildrenClosed: true, fixturesRemoved: true, temporaryDirectoryRemoved: true};
    await rm(report.temporaryDirectory, {recursive: true}); await assert.rejects(access(report.temporaryDirectory));
    report.status = selector ?? 'passed'; report.finishedAt = new Date().toISOString();
    await save(report); console.log(JSON.stringify({status: report.status, candidate: report.candidateAfter, cleanup: report.cleanup}));
  }
}

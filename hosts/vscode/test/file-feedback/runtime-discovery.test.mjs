/** Exercise host PATH discovery with disposable files and real bounded Node probes, without a Code profile. */
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {delimiter, join} from 'node:path';
import test from 'node:test';
import {detectReviewRuntimes, inspectReviewRuntime} from '../../dist/file-feedback/settings/runtime.js';
const realNode = await realpath(process.execPath);

async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), 'review-runtime-discovery-')), previous = process.env.PATH;
  const project = join(root, 'project'); await mkdir(project);
  try {await run({root, project});}
  finally {if (previous === undefined) delete process.env.PATH; else process.env.PATH = previous; await rm(root, {recursive:true, force:true});}
}

test('missing PATH prefixes do not hide a later supported Node or authorize project executables', {skip: process.platform === 'win32'}, () => fixture(async ({root, project}) => {
  const missing = Array.from({length:20}, (_, i) => join(root, `missing-${i}`));
  const directory = join(root, 'directory'), blocked = join(root, 'non-executable'), alias = join(root, 'project-alias'), host = join(root, 'host');
  for (const path of [directory, blocked, alias, host]) await mkdir(path);
  await mkdir(join(directory, 'node'));
  await writeFile(join(blocked, 'node'), 'not executable', {mode:0o644});
  const marker = join(root, 'project-ran');
  await writeFile(join(project, 'node'), `#!/bin/sh\nprintf executed > '${marker}'\n`, {mode:0o755});
  await symlink(project, join(root, 'root-alias'));
  await symlink(join(project, 'node'), join(alias, 'node'));
  await symlink(process.execPath, join(host, 'node'));
  await symlink(process.execPath, join(project, 'host-node'));
  process.env.PATH = [...missing, directory, blocked, project, alias, host].join(delimiter);
  const detected = await detectReviewRuntimes([join(root, 'root-alias')]);
  assert.ok(detected.some(item => item.path === process.execPath || item.path === realNode), JSON.stringify(detected));
  assert.ok(detected.every(item => /^v24\.(?:2[1-9]|[3-9]\d|\d{3,})\.\d+$/.test(item.version)));
  await assert.rejects(inspectReviewRuntime(join(project, 'host-node'), [project]), /不能执行/);
  await assert.rejects(readFile(marker), {code:'ENOENT'});
}));
test('discovery probes at most twelve distinct executable candidates after presence filtering', {skip: process.platform === 'win32'}, () => fixture(async ({root, project}) => {
  const attempts = join(root, 'attempts'), directories = [];
  for (let i = 0; i < 13; i++) {
    const directory = join(root, `candidate-${i}`); await mkdir(directory); directories.push(directory);
    // Unsupported standalone versions return quickly and record each actual process invocation.
    await writeFile(join(directory, 'node'), `#!/bin/sh\nprintf '${i}\\n' >> '${attempts}'\nif [ "$1" = '--version' ]; then printf 'v24.20.0'; else printf '{"node":"24.20.0","electron":false}'; fi\n`, {mode:0o755});
  }
  // Duplicate aliases must not consume additional slots in the execution budget.
  const aliases = [];
  for (let i = 0; i < 14; i++) {const directory = join(root, `alias-${i}`); await mkdir(directory); await symlink(join(directories[0], 'node'), join(directory, 'node')); aliases.push(directory);}
  process.env.PATH = [...aliases, ...directories].join(delimiter);
  await detectReviewRuntimes([project]);
  const invoked = new Set((await readFile(attempts, 'utf8')).trim().split('\n'));
  assert.ok(invoked.has('1'), 'Repeated symlink aliases must leave room for another executable');
  assert.ok(invoked.size <= 12); assert.equal(invoked.has('12'), false);
}));

test('cancelled discovery stops before executing candidates', () => fixture(async ({project}) => {
  const stopped = new AbortController(); stopped.abort(new Error('Discovery cancelled'));
  await assert.rejects(detectReviewRuntimes([project], stopped.signal), /Discovery cancelled/);
}));

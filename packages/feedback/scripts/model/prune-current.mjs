/** @aiPurpose Remove only the exact former model output leaves after their new output has built. */
import {createHash} from 'node:crypto';
import {copyFile, lstat, mkdtemp, mkdir, readFile, rmdir, unlink, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../../dist/model/', import.meta.url));
const modules = ['address', 'index', 'ports', 'records', 'validation', 'reviews/index', 'importing/index',
  'decisions/contracts', 'decisions/index', 'decisions/validation', 'sharing/contracts', 'sharing/index',
  'sharing/json', 'sharing/responses/codec', 'sharing/responses/contracts', 'sharing/responses/index'];
const leaves = modules.flatMap(name => ['.js', '.d.ts'].map(extension => name + extension));
const pending = [];
const directories = ['', 'current', 'current/sharing', 'current/sharing/responses', 'current/decisions', 'current/reviews', 'current/importing'];
for (const directory of directories) {
  try {if (!(await lstat(join(root, directory))).isDirectory()) throw new Error(`Refusing a non-directory or symlink: ${directory}`);}
  catch (error) {if (error.code !== 'ENOENT') throw error;}
}
for (const leaf of leaves) {
  const source = join(root, 'current', leaf), replacement = join(root, 'model', leaf);
  let prior;
  try {prior = await lstat(source);} catch (error) {if (error.code === 'ENOENT') continue; throw error;}
  if (!prior.isFile() || !(await lstat(replacement)).isFile()) throw new Error(`Refusing non-file or missing replacement for ${leaf}`);
  const digest = createHash('sha256').update(await readFile(source)).digest('hex');
  pending.push({leaf, source, digest});
}
if (pending.length) {
  const recovery = await mkdtemp(join(tmpdir(), 'feedback-core-current-output-'));
  for (const {leaf, source} of pending) {
    const backup = join(recovery, leaf); await mkdir(dirname(backup), {recursive: true}); await copyFile(source, backup);
  }
  await writeFile(join(recovery, 'manifest.json'), JSON.stringify({root, leaves: pending}, null, 2) + '\n');
  for (const {leaf, source, digest} of pending) {
    if (createHash('sha256').update(await readFile(join(recovery, leaf))).digest('hex') !== digest) throw new Error(`Recovery bytes differ: ${leaf}`);
    if (createHash('sha256').update(await readFile(source)).digest('hex') !== digest) throw new Error(`Generated output changed during cleanup: ${source}`);
    await unlink(source);
  }
  console.log(`Removed ${pending.length} exact dist/current leaves; recovery: ${recovery}`);
}
for (const directory of ['sharing/responses', 'sharing', 'decisions', 'reviews', 'importing', '']) {
  try {await rmdir(join(root, 'current', directory));} catch (error) {if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error;}
}

// The original discussion producer has no active implementation or export.
for (const extension of ['js', 'd.ts']) await rm(new URL(`../dist/discussion.${extension}`, import.meta.url), {force: true});

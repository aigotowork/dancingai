/** @aiPurpose Run the scoped TypeScript Mock checks without installing another test runner or touching shared build outputs. */
import {build} from 'esbuild';
import {mkdtemp, rm} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../../../..');
const temporary = await mkdtemp(join(root, '.context-contract-check-'));
try {
  const entry = join(temporary, 'check.mjs');
  await build({entryPoints: [join(here, 'context-mock.check.ts')], outfile: entry, bundle: true, packages: 'external', platform: 'node', format: 'esm', logLevel: 'warning'});
  await import(pathToFileURL(entry).href);
} finally {
  await rm(temporary, {recursive: true, force: true});
}

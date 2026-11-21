/** @aiPurpose Load frontend TypeScript public graphs in focused Node checks using the existing esbuild toolchain. */
import { build } from 'esbuild';
import { after } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function loadTestModule(entry) {
  const temporary = await mkdtemp(join(dirname(fileURLToPath(import.meta.url)), '.test-module-'));
  after(() => rm(temporary, { recursive: true, force: true }));
  const outfile = join(temporary, 'module.mjs');
  await build({ entryPoints: [fileURLToPath(entry)], outfile, bundle: true, platform: 'node', packages: 'external', format: 'esm', jsx: 'automatic', logLevel: 'silent' });
  return import(pathToFileURL(outfile).href);
}

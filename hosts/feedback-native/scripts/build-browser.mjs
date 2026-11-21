/** Bundles the public browser entry from compiled application and public capability outputs. */
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { resolve, relative } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const result = await build({
  absWorkingDir: root, entryPoints: ['dist/index.js'], outfile: 'dist/browser.js',
  bundle: true, format: 'esm', platform: 'browser', target: 'chrome114',
  tsconfigRaw: {}, metafile: true, write: false,
});
const inputs = [];
for (const name of Object.keys(result.metafile.inputs)) {
  const path = resolve(root, name);
  if (!path.endsWith('.js') || path.includes('/v1/')) throw new Error(`Expected compiled public browser input: ${name}`);
  inputs.push({ path: relative(root, path), sha256: createHash('sha256').update(await readFile(path)).digest('hex') });
}
for (const file of result.outputFiles) await writeFile(file.path, file.contents);
await writeFile(resolve(root, 'dist/browser-build.json'), JSON.stringify({ inputs, outputs: result.metafile.outputs }, null, 2) + '\n');

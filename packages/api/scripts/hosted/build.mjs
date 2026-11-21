import {readFile, access} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const root = fileURLToPath(new URL('../../', import.meta.url));
let manifest, entry;
try {
  manifest = JSON.parse(await readFile(resolve(root, 'build-inputs/manifest.json'), 'utf8'));
  entry = resolve(root, 'build-inputs', manifest.sourceEntry);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  // Resolve the API's public source exports from its package boundary in a source checkout.
  const api = createRequire(new URL('../../package.json', import.meta.url));
  manifest = JSON.parse(await readFile(api.resolve('../../protocol/feedback-bindings-build-inputs.json'), 'utf8'));
  entry = api.resolve('../../src/service/build-source.js');
}
for (const file of manifest.files) await access(resolve(dirname(entry), file));
const result = await build({entryPoints: [entry], outfile: resolve(root, 'dist/portable.mjs'),
  bundle: true, packages: 'external', format: manifest.format, platform: manifest.platform, target: manifest.target,
  metafile: true});
const external = [...new Set(Object.values(result.metafile.outputs).flatMap(output => output.imports.filter(item => item.external).map(item => item.path)))];
if (external.some(name => !name.startsWith('node:') && !manifest.externalPackages.includes(name))) throw new Error('Unselected portable runtime dependency');
console.log(`Built public authenticated bindings; external packages: ${external.join(', ')}`);

await import('./generate.mjs');

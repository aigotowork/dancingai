import { build } from 'esbuild';
import { mkdir, readFile, rm, writeFile, copyFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = new URL('../dist/', import.meta.url);
await rm(output, { recursive: true, force: true });
await mkdir(new URL('examples/', output), { recursive: true });
await mkdir(new URL('examples/resources/', output), { recursive: true });
await mkdir(new URL('examples/catalog/resources/', output), { recursive: true });
const common = { absWorkingDir: root, bundle: true, platform: 'browser', target: 'es2022', metafile: true, legalComments: 'none', minify: true, loader: { '.css': 'text' } };
for (const variant of [
  { entryPoints: ['src/index.ts'], format: 'esm', outfile: 'dist/inspection-design.mjs' },
  { entryPoints: ['src/auto.ts'], format: 'iife', globalName: 'InspectionDesign', outfile: 'dist/inspection-design.js' },
]) {
  const result = await build({ ...common, ...variant });
  const unresolved = Object.values(result.metafile.outputs).flatMap(entry => entry.imports);
  if (unresolved.length) throw new Error(`Browser artifact contains unresolved imports: ${JSON.stringify(unresolved)}`);
}
const declaration = spawnSync(process.execPath, [fileURLToPath(import.meta.resolve('typescript/bin/tsc')), '-p', 'tsconfig.json'], { cwd: root, stdio: 'inherit' });
if (declaration.status !== 0) process.exit(declaration.status ?? 1);
const classic = await readFile(new URL('inspection-design.js', output), 'utf8');
const publication = await readFile(new URL('../examples/design-manifest.json', import.meta.url), 'utf8');
for (const name of ['inline.html', 'url.html', 'catalog.html', 'workspace.html']) {
  const template = await readFile(new URL(`../examples/${name}`, import.meta.url), 'utf8');
  const original = template.replace('__INSPECTION_DESIGN_PUBLICATION__', publication.replace(/</g, '\\u003c'));
  await writeFile(new URL(`examples/${name}`, output), original.replaceAll('../dist/inspection-design.js', '../inspection-design.js'));
  if (name === 'inline.html') {
    const offline = original.replace('<script src="../dist/inspection-design.js"', `<script`).replace(/(<script\s+data-inspection-auto[^>]*>)[\s\S]*?<\/script>/, (_match, opening) => `${opening}\n${classic.replace(/<\/script/gi, '<\\/script')}\n</script>`);
    await writeFile(new URL('examples/offline.html', output), offline);
  }
}
await copyFile(new URL('../examples/design-manifest.json', import.meta.url), new URL('examples/design-manifest.json', output));
await copyFile(new URL('../examples/business.html', import.meta.url), new URL('examples/business.html', output));
await copyFile(new URL('../examples/design-manifest.json', import.meta.url), new URL('examples/catalog/design-manifest.json', output));
for (const destination of ['examples/resources/confirmation.html', 'examples/catalog/resources/confirmation.html']) {
  await copyFile(new URL('../examples/resources/confirmation.html', import.meta.url), new URL(destination, output));
}
process.stdout.write('Built closed browser artifacts, declarations and URL/inline/offline consumers.\n');

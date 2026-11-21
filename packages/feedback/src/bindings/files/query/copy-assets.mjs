/** Copy only owned, data-only query definitions beside compiled query code. */
import {copyFile, mkdir, readdir, rm} from 'node:fs/promises';
import {resolve, sep} from 'node:path';
import {pathToFileURL} from 'node:url';
const [sourceDirectory, targetDirectory] = process.argv.slice(2);
if (!sourceDirectory || !targetDirectory) throw new Error('Expected explicit source and output query directories.');
const source = pathToFileURL(resolve(sourceDirectory) + sep), target = pathToFileURL(resolve(targetDirectory) + sep);
await mkdir(target, {recursive:true});
// Retired public execution paths must not survive an incremental package build.
for (const name of ['index.js', 'index.d.ts', 'discovery.js', 'discovery.d.ts', 'views.yaml', 'current-sources.view.yaml', 'current-edges.view.yaml']) {
  await rm(new URL(name, target), {force: true});
}
for (const name of ['reading-scope.js', 'reading-scope.d.ts']) await rm(new URL('../' + name, target), {force: true});
async function copyDefinitions(from, to) {
  await mkdir(to, {recursive: true});
  for (const entry of await readdir(from, {withFileTypes: true})) {
    if (entry.isDirectory()) await copyDefinitions(new URL(entry.name + '/', from), new URL(entry.name + '/', to));
    else if (entry.isFile() && entry.name.endsWith('.yaml')) await copyFile(new URL(entry.name, from), new URL(entry.name, to));
  }
}
await copyDefinitions(source, target);

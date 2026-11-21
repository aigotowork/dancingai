/** Stage the API package's version-matched Workbench for Workers Assets. */
import {mkdir, readdir, copyFile, rm, lstat, writeFile} from 'node:fs/promises';
import {resolve, join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundledWorkbenchDirectory} from '@dancingai/api/workbench/assets';
import {readAgentDocumentation} from '../../packages/api/assets/agent-docs/index.mjs';

const source = process.argv[2] ? resolve(process.argv[2]) : bundledWorkbenchDirectory();
const output = fileURLToPath(new URL('./dist/assets', import.meta.url)), target = join(output, 'ui');
const index = join(source, 'index.html'), assets = join(source, 'assets');
const browserFile = /\.(?:js|css|woff2?|svg|png|webp|jpg|jpeg|gif|wasm)$/;
const files = (await readdir(assets, {withFileTypes: true})).filter(entry => entry.isFile() && browserFile.test(entry.name));
if (!(await lstat(index)).isFile() || !files.some(entry => entry.name.endsWith('.js'))) throw new Error('Build the product Workbench before staging assets');
const docs = await readAgentDocumentation();
await rm(output, {recursive: true, force: true});
await mkdir(join(target, 'assets'), {recursive: true});
await copyFile(index, join(target, 'index.html'));
await copyFile(new URL('../../packages/api/assets/browser/dancingai.js', import.meta.url), join(output, 'dancingai.js'));
await Promise.all(files.map(({name}) => copyFile(join(assets, name), join(target, 'assets', name))));
for (const [path, asset] of docs) {
  const filename = join(output, path);
  await mkdir(dirname(filename), {recursive: true});
  await writeFile(filename, asset.body);
}
console.log(`Staged Workbench index and ${files.length} browser assets at ${target}`);

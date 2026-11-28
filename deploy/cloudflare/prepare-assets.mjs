/** Stage the API package's public downloads and Workbench for Workers Assets. */
import {mkdir, readdir, copyFile, readFile, rm, lstat, writeFile} from 'node:fs/promises';
import {resolve, join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {bundledWorkbenchDirectory} from '@dancingai/api/workbench/assets';
import {BROWSER_EXTENSION_SUFFIX, PROJECT_CLI_SUFFIX, PROJECT_CLI_INSTALLER_SUFFIX, PROJECT_SDK_PREVIEW_SUFFIX, REACT_VITE_SUFFIX, projectTool} from '@dancingai/api/service/fetch';
import {stageBrowserExtension} from './browser-extension.mjs';
import {stampProductionBuild} from './production-worker.mjs';
import {readAgentDocumentation} from '../../packages/api/assets/agent-docs/index.mjs';

const source = process.argv[2] ? resolve(process.argv[2]) : bundledWorkbenchDirectory();
const output = fileURLToPath(new URL('./dist/assets', import.meta.url)), target = join(output, 'ui');
const index = join(source, 'index.html'), assets = join(source, 'assets');
const browserFile = /\.(?:js|css|woff2?|svg|png|webp|jpg|jpeg|gif|wasm)$/;
const files = (await readdir(assets, {withFileTypes: true})).filter(entry => entry.isFile() && browserFile.test(entry.name));
if (!(await lstat(index)).isFile() || !files.some(entry => entry.name.endsWith('.js'))) throw new Error('Build the product Workbench before staging assets');
const docs = await readAgentDocumentation();
const tools = [PROJECT_CLI_SUFFIX, PROJECT_CLI_INSTALLER_SUFFIX, PROJECT_SDK_PREVIEW_SUFFIX, REACT_VITE_SUFFIX].map(projectTool);
for (const tool of tools) {
  const info = await lstat(new URL('../../packages/api/assets/' + tool.asset, import.meta.url));
  if (!info.isFile() || !info.size) throw new Error('Build ' + tool.filename + ' before staging assets');
}
await rm(output, {recursive: true, force: true});
await mkdir(join(target, 'assets'), {recursive: true});
const stagedIndex = join(target, 'index.html');
if (process.env.DANCINGAI_STAMP_PRODUCTION_BUILD === '1') {
  const html = stampProductionBuild(await readFile(index, 'utf8'),
    process.env.DANCINGAI_RELEASE_SHA, process.env.DANCINGAI_WORKBENCH_BUILD_ID);
  await writeFile(stagedIndex, html);
} else await copyFile(index, stagedIndex);
await copyFile(new URL('../../packages/api/assets/browser/dancingai.js', import.meta.url), join(output, 'dancingai.js'));
for (const tool of tools) {
  const file = join(output, tool.suffix);
  await mkdir(dirname(file), {recursive: true});
  await copyFile(new URL('../../packages/api/assets/' + tool.asset, import.meta.url), file);
}
await Promise.all(files.map(({name}) => copyFile(join(assets, name), join(target, 'assets', name))));
for (const [path, asset] of docs) {
  const filename = join(output, path);
  await mkdir(dirname(filename), {recursive: true});
  await writeFile(filename, asset.body);
}
await stageBrowserExtension(join(output, BROWSER_EXTENSION_SUFFIX));
console.log(`Staged Workbench index and ${files.length} browser assets at ${target}`);

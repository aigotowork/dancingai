/** Exercise installed tarballs in a temporary project outside this repository. */
import assert from 'node:assert/strict';
import {cp, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = await mkdtemp(join(tmpdir(), 'dancingai-consumer-'));
function run(command, args) {
  const result = spawnSync(command, args, {cwd: directory, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024});
  if (result.status !== 0) throw new Error(result.stdout + result.stderr);
  return result.stdout;
}
try {
  await cp(join(root, 'dist/packages'), directory, {recursive: true});
  run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund']);
  run('npm', ['rebuild', 'better-sqlite3']);
  run('npm', ['install', '--save-dev', '--ignore-scripts', '--no-audit', '--no-fund', '@types/react@19.3.0', '@types/react-dom@19.3.0', '@types/node@24.10.1']);
  await writeFile(join(directory, 'consumer.ts'), `
import {createElement} from 'react';
import {Inspection} from '@dancingai/inspection-page/react';
import {openRemoteApiClient} from '@dancingai/api/sdk';
import {createFeedback} from '@dancingai/feedback/node';
import {createInspectionServiceBinding} from '@dancingai/api/binding';
import {installDebugTools} from '@dancingai/inspection/client';
export const view = createElement(Inspection);
export const connect = () => openRemoteApiClient({endpoint:'http://127.0.0.1:8822/'});
export {createFeedback, createInspectionServiceBinding, installDebugTools};
`);
  run('node', [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict', '--exactOptionalPropertyTypes', '--module', 'nodenext', '--target', 'es2022', 'consumer.ts']);
  console.log('Independent strict public declarations passed.');
  await writeFile(join(directory, 'consumer.mjs'), `
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToString} from 'react-dom/server';
import {Inspection} from '@dancingai/inspection-page/react';
import {createFeedback} from '@dancingai/feedback/node';
import {createInspectionServiceBinding} from '@dancingai/api/binding';
import {bundledWorkbenchDirectory} from '@dancingai/api/workbench/assets';
import {stat, mkdir, readFile} from 'node:fs/promises';
import {join} from 'node:path';
assert.equal(renderToString(createElement(Inspection)), '');
assert.equal(typeof createInspectionServiceBinding, 'function');
assert((await stat(join(bundledWorkbenchDirectory(), 'index.html'))).isFile());
assert(JSON.parse(await readFile(import.meta.resolve('@dancingai/inspection-contracts/design-context/schema/publication.json').replace('file://',''),'utf8')).$schema);
for (const kind of ['files', 'sqlite']) {
 const cwd = join(import.meta.dirname, kind); await mkdir(cwd);
 const feedback = await createFeedback({cwd, workspaceRoot: cwd, configFile: false, storage: kind === 'files' ? {kind} : {kind, database: join(cwd,'feedback.sqlite')}});
 try {
  const created = await feedback.createAnnotation({directory: '.', draft: {metadata: {schema:'feedback-annotation', status:'open', target:{kind:'directory',ref:'.'}}, content:'Installed public package'}});
  assert.equal(created.ok,true,JSON.stringify(created));
  assert.equal((await feedback.records.read(created.value.address)).items[0].state,'valid');
 } finally {await feedback.close();}
}
console.log('Independent installation, SSR, schemas, assets and files/SQLite passed.');
`);
  console.log(run('node', ['consumer.mjs']).trim());
  const browser = await build({stdin: {contents: `export {Inspection} from '@dancingai/inspection-page/react'; export {mountLocalInspectionPage} from '@dancingai/inspection-page/local'; export {openRemoteApiClient} from '@dancingai/api/sdk'; export * as core from '@dancingai/inspection/core'; export * as visual from '@dancingai/inspection/visual'; export * as capture from '@icomment/sources/browser';`, resolveDir: directory}, bundle: true, write: false, platform: 'browser', format: 'esm', metafile: true, logLevel: 'warning'});
  assert(!Object.keys(browser.metafile.inputs).some(file => /better-sqlite|\/hosted\/|\/inspection\/server\/|node:/.test(file)));
  console.log(`Independent browser bundle: ${Object.keys(browser.metafile.inputs).length} modules, no Node providers.`);
} finally {await rm(directory, {recursive: true, force: true});}

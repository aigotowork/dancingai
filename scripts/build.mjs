/** Build the public source graph once per package; Workbench assets follow API/Page. */
import ts from 'typescript';
import {cp, mkdir, readdir, readFile, rm, stat, open} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const order = ['service-contract', 'cli', 'feedback', 'inspection-contracts', 'capture', 'ui', 'inspection', 'api', 'vite-plugin', 'page'];
export async function run(command, args, cwd = root) {
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, {cwd, stdio: 'inherit'});
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(`${command} exited ${code}`)));
  });
}
/** One build writer per checkout; recover stale locks without touching running processes. */
export async function acquireBuildLock(root) {
  const directory = path.join(root, 'node_modules/.cache/dancingai-dev'), lockPath = path.join(directory, 'watch.lock'); await mkdir(directory, {recursive: true});
  for (;;) {
    try {const file = await open(lockPath, 'wx'); await file.writeFile(String(process.pid)); await file.close(); return async () => {await rm(lockPath, {force: true});};}
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const pid = Number(await readFile(lockPath, 'utf8').catch(() => '0'));
      if (!pid) throw Error(`Another dev session is initializing (${lockPath}). Retry after it starts.`);
      try {process.kill(pid, 0);} catch (reason) {if (reason.code === 'ESRCH') {await rm(lockPath, {force: true}); continue;} throw reason;}
      throw Error(`A build/development session already owns this workspace (PID ${pid}). Use that session; stop it before starting another.`);
    }
  }
}
export async function resources(source, destination) {
  for (const entry of await readdir(source, {withFileTypes: true})) {
    const from = path.join(source, entry.name), to = path.join(destination, entry.name);
    if (entry.isDirectory()) await resources(from, to);
    else if (!/\.(?:ts|tsx)$/.test(entry.name) || /\.d\.(?:ts|mts)$/.test(entry.name)) {
      await mkdir(path.dirname(to), {recursive: true}); await cp(from, to);
    }
  }
}
// Compare real inputs/outputs directly; no separate preparation registry or cache state.
async function modifiedSince(filename, time) {
  if (/\/ui\/src\/styles\/generated\.(?:js|ts)$/.test(filename)) return false;
  const info = await stat(filename);
  if (info.mtimeMs > time) return true;
  if (!info.isDirectory()) return false;
  for (const entry of await readdir(filename)) if (await modifiedSince(path.join(filename, entry), time)) return true;
  return false;
}
export async function currentOutputs(directory, manifest, inputs) {
  const outputs = [];
  function collect(value) {
    if (typeof value === 'string') outputs.push(value);
    else for (const nested of Object.values(value)) collect(nested);
  }
  collect(manifest.exports);
  try {
    // Every public output must exist, including copied styles and declarations.
    const times = await Promise.all(outputs.map(output => stat(path.join(directory, output))));
    const built = times.filter((_, index) => outputs[index].startsWith('./dist/'));
    const time = Math.min(...(built.length ? built : times).map(info => info.mtimeMs));
    for (const input of inputs) if (await modifiedSince(path.join(directory, input), time)) return false;
    return true;
  } catch (error) {if (error.code === 'ENOENT') return false; throw error;}
}
async function packageBuild(name, force = true) {
  const directory = path.join(root, 'packages', name);
  const manifest = JSON.parse(await readFile(path.join(directory, 'package.json'), 'utf8'));
  if (name === 'api') await run('node', ['scripts/build-agent-docs.mjs']);
  if (name === 'cli') return false;
  const inputs = ['src', 'package.json', 'tsconfig.json', ...(name === 'capture' ? ['browser', 'delivery', 'cli', 'vscode', 'web-sdk'] : []), ...(['ui', 'page'].includes(name) ? ['scripts'] : [])];
  if (!force && await currentOutputs(directory, manifest, inputs)) {
    if (name === 'page') {
      await mkdir(path.join(root, 'packages/api/assets/browser'), {recursive: true});
      await cp(path.join(directory, 'dist/browser/dancingai.global.js'), path.join(root, 'packages/api/assets/browser/dancingai.js'));
    }
    return false;
  }
  await rm(path.join(directory, 'dist'), {recursive: true, force: true});
  if (name === 'ui') await run('node', ['scripts/styles.mjs'], directory);
  const configFile = ts.readConfigFile(path.join(directory, 'tsconfig.json'), ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, directory);
  // Preserve the TS -> package JS -> browser bundle chain for downstream diagnostic builds.
  const program = ts.createProgram(parsed.fileNames, {...parsed.options, sourceMap: true, inlineSources: true});
  const diagnostics = [...parsed.errors, ...ts.getPreEmitDiagnostics(program)];
  if (diagnostics.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {getCanonicalFileName: f => f, getCurrentDirectory: () => root, getNewLine: () => '\n'}));
  const emitted = program.emit();
  if (emitted.emitSkipped) throw new Error(`Declarations not emitted: ${name}`);
  await resources(path.join(directory, 'src'), path.join(directory, 'dist', name === 'capture' ? 'src' : ''));
  if (name === 'capture') for (const platform of ['browser', 'delivery', 'cli', 'vscode', 'web-sdk']) await resources(path.join(directory, platform), path.join(directory, 'dist', platform));
  if (name === 'page') {
    await run('node', ['scripts/build-browser.mjs'], directory);
    await mkdir(path.join(root, 'packages/api/assets/browser'), {recursive: true});
    await cp(path.join(directory, 'dist/browser/dancingai.global.js'), path.join(root, 'packages/api/assets/browser/dancingai.js'));
  }
  console.log(`Built ${manifest.name}`);
  return true;
}
async function main() {
  const development = process.argv.includes('--development');
  const selected = development ? undefined : process.argv[2];
  if (selected && !order.includes(selected)) throw new Error(`Unknown package ${selected}`);
  let changed = !development;
  for (const name of selected ? [selected] : order) {
    changed = await packageBuild(name, changed) || changed;
    if (name === 'api') {
      await run('node', ['scripts/build-project-cli.mjs']);
      const sdkDir = 'packages/api/assets/project-cli';
      const packer = path.join(root, 'scripts/pack-project-sdk.mjs');
      const sdk = await stat(path.join(root, sdkDir, 'dancingai-sdk-preview.tgz')).catch(() => undefined);
      const source = await stat(packer);
      if (changed || !sdk || sdk.mtimeMs < source.mtimeMs) await run('node', [packer, '--asset', sdkDir]);
    }
    if (!selected && name === 'page') await run('node', ['scripts/build-react-vite.mjs', '--stage-download']);
  }
  if (!selected) {
    const assets = path.join(root, 'packages/api/assets/workbench/bundled');
    const workbenchCurrent = development && !process.env.DANCINGAI_WORKBENCH_BUILD_ID && !changed && await currentOutputs(path.join(root, 'workbench'), {exports: {html: '../packages/api/assets/workbench/bundled/index.html'}}, ['src', 'product.html', 'vite.config.ts', 'scripts', 'tsconfig.product.json']);
    if (!workbenchCurrent) {
      await rm(assets, {recursive: true, force: true});
      await run('node', ['scripts/build-current.mjs', '--out', assets], path.join(root, 'workbench'));
    }
    if (!development) {
      await run('node', ['scripts/build-workbench.mjs']);
      await run('pnpm', ['exec', 'vite', 'build'], path.join(root, 'examples/reading-room'));
      await run('node', ['scripts/build.mjs'], path.join(root, 'examples/inspection-service'));
    }
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const release = await acquireBuildLock(root);
  try {await main();} finally {await release();}
}

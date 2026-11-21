/** @aiPurpose Compile workspace changes incrementally and publish validated outputs without clearing live dist. */
import ts from 'typescript';
import {readFile, writeFile, mkdir, readdir, rm, rename, stat} from 'node:fs/promises';
import {join, relative, resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {order, resources, run} from './build.mjs';

export const repository = fileURLToPath(new URL('../', import.meta.url));
export const cacheDirectory = root => join(root, 'node_modules/.cache/dancingai-dev');
export const packageInputs = name => ['src', 'package.json', 'tsconfig.json', ...(name === 'capture' ? ['browser', 'delivery', 'cli', 'vscode', 'web-sdk'] : []), ...(['ui', 'page'].includes(name) ? ['scripts'] : [])];
export const generatedInput = path => /\/ui\/src\/styles\/generated\.(?:js|ts)$/.test(path.replaceAll('\\', '/'));
let interrupted = false;

async function files(directory) {
  const result = [];
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await files(path)); else result.push(path);
  }
  return result;
}
async function bytes(path) {try {return await readFile(path);} catch (error) {if (error.code === 'ENOENT') return undefined; throw error;}}
async function inputState(root, value) {
  const paths = [];
  for (const input of packageInputs(value.name)) {
    const path = join(value.directory, input), info = await stat(path);
    paths.push(...(info.isDirectory() ? await files(path) : [path]));
  }
  paths.push(join(repository, 'scripts/dev-build.mjs'), join(repository, 'scripts/build.mjs'));
  const state = [];
  for (const path of paths.filter(path => !generatedInput(path)).sort()) {
    const info = await stat(path); state.push([relative(root, path), info.mtimeMs, info.size]);
  }
  return JSON.stringify(state);
}
async function preparedPackage(root, value) {
  const cache = join(cacheDirectory(root), value.name), state = await bytes(join(cache, 'inputs.json')), published = await bytes(join(cache, 'published.json'));
  if (!state || !published || state.toString() !== await inputState(root, value)) return false;
  for (const path of JSON.parse(published.toString())) if (!await stat(path).catch(() => undefined)) return false;
  return true;
}
async function atomicWrite(path, content) {
  await mkdir(dirname(path), {recursive: true});
  const temporary = `${path}.dev-${process.pid}`;
  try {await writeFile(temporary, content); await rename(temporary, path);} finally {await rm(temporary, {force: true});}
}
/** Publish per-file replacements atomically; a failed dependency batch can restore all earlier writes. */
export async function recoverPublication(root) {
  const journal = join(cacheDirectory(root), 'publication');
  const entries = await readdir(journal).catch(error => {if (error.code === 'ENOENT') return []; throw error;});
  if (!entries.includes('committed')) for (const entry of entries.filter(name => name.endsWith('.json')).sort().reverse()) {
    const record = JSON.parse(await readFile(join(journal, entry), 'utf8'));
    if (record.exists) await atomicWrite(record.path, await readFile(join(journal, entry + '.bytes')));
    else await rm(record.path, {force: true});
  }
  await rm(journal, {recursive: true, force: true});
}
export function publication(journal) {
  const originals = new Map(), changed = new Set();
  async function remember(path, previous) {
    if (originals.has(path)) return;
    if (journal) {
      const entry = join(journal, String(originals.size).padStart(8, '0') + '.json');
      if (previous) await atomicWrite(entry + '.bytes', previous);
      await atomicWrite(entry, Buffer.from(JSON.stringify({path, exists: previous !== undefined})));
    }
    originals.set(path, previous);
  }
  return {
    changed,
    async write(path, value) {
      if (interrupted) throw Error('Development build interrupted.');
      const previous = await bytes(path);
      if (previous?.equals(value)) return;
      await remember(path, previous);
      await atomicWrite(path, value); changed.add(path);
    },
    async remove(path) {
      if (interrupted) throw Error('Development build interrupted.');
      const previous = await bytes(path); if (!previous) return;
      await remember(path, previous);
      await rm(path, {force: true}); changed.add(path);
    },
    async rollback() {
      for (const [path, previous] of [...originals].reverse()) {
        if (previous) await atomicWrite(path, previous); else await rm(path, {force: true});
      }
      if (journal) await rm(journal, {recursive: true, force: true});
    },
    async commit() {
      if (journal) {
        await atomicWrite(join(journal, 'committed'), Buffer.from('committed'));
        await rm(journal, {recursive: true, force: true});
      }
    },
  };
}
/** Workspace manifests define dependency propagation; native export names stay authoritative. */
export async function developmentPackages(root = repository, names = order) {
  return Promise.all(names.map(async name => {
    const directory = join(root, 'packages', name), manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
    return {name, directory, manifest};
  }));
}
export function affectedPackages(packages, changed) {
  const affected = new Set(changed);
  for (let previous = -1; previous !== affected.size;) {
    previous = affected.size;
    const names = new Set(packages.filter(value => affected.has(value.name)).map(value => value.manifest.name));
    for (const value of packages) {
      const dependencies = {...value.manifest.dependencies, ...value.manifest.peerDependencies, ...value.manifest.devDependencies};
      if (Object.keys(dependencies).some(name => names.has(name))) affected.add(value.name);
    }
  }
  return packages.filter(value => affected.has(value.name));
}
async function compilePackage(root, value, transaction) {
  const {name, directory, manifest} = value;
  if (name === 'cli') return; // This package exports source JavaScript.
  const inputs = await inputState(root, value);
  const cache = join(cacheDirectory(root), name), output = join(cache, 'dist');
  await mkdir(output, {recursive: true});
  const previousOutputs = await bytes(join(cache, 'published.json'));
  if (previousOutputs) for (const path of JSON.parse(previousOutputs.toString())) {
    if (!await stat(join(output, relative(join(directory, 'dist'), path))).catch(() => undefined)) {
      await rm(join(cache, 'build.tsbuildinfo'), {force: true}); break;
    }
  }
  if (name === 'ui') await run('node', ['scripts/styles.mjs', output], directory);
  const config = ts.readConfigFile(join(directory, 'tsconfig.json'), ts.sys.readFile);
  if (config.error) throw Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, directory);
  const options = {...parsed.options, configFilePath: join(directory, 'tsconfig.json'), outDir: output, incremental: true, tsBuildInfoFile: join(cache, 'build.tsbuildinfo'), noEmitOnError: true, sourceMap: true, inlineSources: true};
  const builder = ts.createIncrementalProgram({rootNames: parsed.fileNames, options});
  const program = builder.getProgram(), diagnostics = [...parsed.errors, ...ts.getPreEmitDiagnostics(program)];
  if (diagnostics.length) throw Error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {getCanonicalFileName: file => file, getCurrentDirectory: () => root, getNewLine: () => '\n'}));
  if (builder.emit().emitSkipped) throw Error(`Emit failed: ${name}`);
  // TypeScript does not remove old output for deleted or newly unreachable source files.
  const expected = new Set();
  for (const source of program.getSourceFiles()) {
    if (source.isDeclarationFile || !source.fileName.startsWith(resolve(options.rootDir ?? directory) + '/') || !/\.[cm]?tsx?$/.test(source.fileName)) continue;
    for (const path of ts.getOutputFileNames({options, fileNames: [source.fileName]}, source.fileName, false)) expected.add(path);
  }
  for (const path of await files(output)) {
    if (!expected.has(path) && !(name === 'ui' && ['styles.css', 'tokens.css'].includes(relative(output, path)))) await rm(path);
  }
  await resources(join(directory, 'src'), join(output, name === 'capture' ? 'src' : ''));
  if (name === 'capture') for (const path of ['browser', 'delivery', 'cli', 'vscode', 'web-sdk']) await resources(join(directory, path), join(output, path));
  if (name === 'page') await run('node', ['scripts/build-browser.mjs', output + '/browser'], directory);
  const published = new Set();
  for (const path of await files(output)) {
    const destination = join(directory, 'dist', relative(output, path)); published.add(destination);
    let content = await readFile(path);
    if (path.endsWith('.map')) {
      const map = JSON.parse(content);
      if (!map.sourceRoot && map.sources) map.sources = map.sources.map(source => relative(dirname(destination), resolve(dirname(path), source)));
      content = Buffer.from(JSON.stringify(map));
    }
    await transaction.write(destination, content);
  }
  const record = join(cache, 'published.json'), recorded = await bytes(record);
  const previous = recorded ? JSON.parse(recorded.toString()) : await files(join(directory, 'dist')).catch(error => {if (error.code === 'ENOENT') return []; throw error;});
  for (const path of previous) if (!published.has(path)) await transaction.remove(path);
  await transaction.write(record, Buffer.from(JSON.stringify([...published])));
  await transaction.write(join(cache, 'inputs.json'), Buffer.from(inputs));
  function checkExports(exports) {
    if (typeof exports === 'string' && exports.startsWith('./dist/') && !exports.includes('*') && !published.has(join(directory, exports))) throw Error(`${manifest.name}: missing export output ${exports}; include its source in tsconfig.json`);
    if (exports && typeof exports === 'object') for (const child of Object.values(exports)) checkExports(child);
  }
  checkExports(manifest.exports);
  if (name === 'page') await transaction.write(join(root, 'packages/api/assets/browser/dancingai.js'), await readFile(join(output, 'browser/dancingai.global.js')));
}
/** One batch is serialized by the supervisor; failures roll back live bytes and invalidate staged compiler caches. */
export async function buildDevelopment({root = repository, names = order, changed = [], initial = false, application = 'playground', log = console.log} = {}) {
  await recoverPublication(root);
  const packages = await developmentPackages(root, names), dirty = new Set(changed), transaction = publication(join(cacheDirectory(root), 'publication'));
  if (dirty.has('dependencies')) for (const value of packages) dirty.add(value.name);
  if (initial) for (const value of packages) {
    if (value.name !== 'cli' && !await preparedPackage(root, value)) dirty.add(value.name);
  }
  const affected = affectedPackages(packages, dirty);
  try {
    for (const value of affected) {log(`[dev] Compiling ${value.manifest.name}`); await compilePackage(root, value, transaction);}
    // Reading Room serves bundled Workbench assets; Playground serves its source directly.
    const workbench = join(root, 'packages/api/assets/workbench/bundled');
    const workbenchMissing = initial && !await bytes(join(workbench, 'index.html'));
    if ((application === 'examples/reading-room' && (affected.length || changed.includes('workbench'))) || workbenchMissing) {
      const output = join(cacheDirectory(root), 'workbench'); await rm(output, {recursive: true, force: true});
      await run('node', ['scripts/build-current.mjs', '--out', output], join(root, 'workbench'));
      for (const path of await files(output)) await transaction.write(join(workbench, relative(output, path)), await readFile(path));
    }
    await transaction.commit();
    return {packages: affected.map(value => value.name), changed: [...transaction.changed]};
  } catch (error) {
    await transaction.rollback();
    for (const value of affected) {
      await rm(join(cacheDirectory(root), value.name, 'dist'), {recursive: true, force: true});
      await rm(join(cacheDirectory(root), value.name, 'build.tsbuildinfo'), {force: true});
    }
    throw error;
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const signal of ['SIGTERM', 'SIGINT', 'disconnect']) process.once(signal, () => {interrupted = true;});
  try {const result = await buildDevelopment(JSON.parse(process.argv[2])); process.send?.({type: 'built', result});}
  catch (error) {console.error(error.stack ?? error.message); process.exitCode = 1;}
  finally {if (process.connected) process.disconnect();}
}

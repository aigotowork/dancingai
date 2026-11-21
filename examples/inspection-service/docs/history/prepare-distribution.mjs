/** Assemble explicit, already-built public packages; never install/build product source. */
import {spawnSync} from 'node:child_process';
import {cp, mkdir, readFile, writeFile, access, readdir, rename} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';

const [inventoryPath, outputPath, resume] = process.argv.slice(2);
if (!inventoryPath || !outputPath) throw new TypeError('Usage: node scripts/prepare-distribution.mjs ABSOLUTE_INVENTORY NEW_OUTPUT_DIRECTORY');
const inventory = JSON.parse(await readFile(inventoryPath, 'utf8'));
if (inventory.missing?.length) throw new Error('Resolve the complete selected package graph first');
const output = resolve(outputPath);
if (resume !== '--resume') await mkdir(output); // Resume retains completed artifacts and the original failure.
const packageRoot = join(output, 'packages'), staging = join(output, 'staging');
const rows = [], dependencies = {}, overrides = {}, names = new Map();
const version = node => node.key.endsWith('#producer') ? '0.0.0-functional2120' : node.manifest.version;
const filename = node => join(node.manifest.name.replace(/^@/, ''), version(node), 'package.tgz');
const run = (args, cwd) => {
  const result = spawnSync('npm', args, {cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024});
  if (result.error || result.status !== 0) throw new Error(`npm ${args.join(' ')} failed: ${result.error ?? result.stderr}`);
  return JSON.parse(result.stdout);
};
const exportPaths = value => typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(exportPaths) : [];
const exists = async file => {try {await access(file); return true;} catch {return false;}};
const compareTree = async (source, target) => {
  let count = 0;
  for (const entry of await readdir(source, {withFileTypes: true})) {
    const left = join(source, entry.name), right = join(target, entry.name);
    if (entry.isDirectory()) count += await compareTree(left, right);
    else {if (!(await readFile(left)).equals(await readFile(right))) throw new Error(`Copy mismatch ${left}`); count++;}
  }
  return count;
};
const retained = resume === '--resume' ? JSON.parse(await readFile(join(output, 'selection.partial.json'), 'utf8')).packages : [];
for (const [key, node] of Object.entries(inventory.nodes)) {
  const previous = retained.find(row => row.key === key);
  if (previous) {
    if (previous.source !== node.source || JSON.stringify(previous.originalManifest) !== JSON.stringify(node.manifest)) throw new Error(`Resume source changed ${key}`);
    rows.push(previous);
    const spec = 'file:distribution/' + previous.artifact;
    if (!names.has(node.manifest.name)) {names.set(node.manifest.name, key); dependencies[node.manifest.name] = spec; overrides[`${node.manifest.name}@${previous.version}`] = '$' + node.manifest.name;}
    else overrides[`${node.manifest.name}@${previous.version}`] = spec;
    continue;
  }
  const source = node.source, target = join(staging, String(rows.length + 1)), original = node.manifest;
  if (await exists(target)) {
    const history = join(output, 'failed-staging'); await mkdir(history, {recursive: true});
    await rename(target, join(history, `${rows.length + 1}-${Date.now()}`));
  }
  const manifest = structuredClone(original), edges = inventory.edges.filter(edge => edge.from === key);
  manifest.version = version(node);
  delete manifest.devDependencies; delete manifest.scripts; delete manifest.private;
  delete manifest.bundleDependencies; delete manifest.bundledDependencies;
  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    if (!manifest[field]) continue;
    for (const dependency of Object.keys(manifest[field])) {
      const edge = edges.find(edge => edge.name === dependency);
      if (edge) manifest[field][dependency] = version(inventory.nodes[edge.to]);
      else if (field === 'optionalDependencies' || original.peerDependenciesMeta?.[dependency]?.optional) delete manifest[field][dependency];
      else throw new Error(`Unresolved ${key} ${field} ${dependency}`);
    }
  }
  const roots = new Set(['dist', 'package.json', ...exportPaths(original.exports).filter(path => path.startsWith('./')).map(path => path.slice(2).split('/')[0]), ...Object.values(typeof original.bin === 'string' ? {bin: original.bin} : original.bin ?? {}).map(path => path.replace(/^\.\//, '').split('/')[0])]);
  const copied = [];
  for (const file of run(['pack', '--dry-run', '--ignore-scripts', '--json'], source)[0].files) {
    const path = file.path;
    if (path.startsWith('node_modules/')) continue;
    if (node.internal && !original.files && !roots.has(path.split('/')[0]) && !/^(?:readme|licen[sc]e|notice)(?:[.-]|$)/i.test(path)) continue;
    await mkdir(dirname(join(target, path)), {recursive: true});
    await cp(join(source, path), join(target, path), {dereference: true});
    if (!(await readFile(join(source, path))).equals(await readFile(join(target, path)))) throw new Error(`Copy mismatch ${key} ${path}`);
    copied.push(path);
  }
  for (const [relative, supplied] of Object.entries(node.supplemental ?? {})) {
    if (await exists(join(target, relative))) throw new Error(`Supplement would replace a public file: ${key} ${relative}`);
    await cp(supplied, join(target, relative), {recursive: true, dereference: true});
    await compareTree(supplied, join(target, relative));
  }
  for (const path of exportPaths(original.exports).filter(path => path.startsWith('./') && !path.includes('*'))) {
    if (!await exists(join(target, path))) {
      if (await exists(join(source, path))) {
        const top = path.slice(2).split('/')[0];
        await cp(join(source, top), join(target, top), {recursive: true, dereference: true});
        await compareTree(join(source, top), join(target, top));
        continue;
      }
      // A registry package's unpublished, opt-in author condition is retained
      // verbatim. It is not a supported runtime import in this consumer.
      if (!node.internal && path.startsWith('./src/')) continue;
      throw new Error(`Missing public export ${key} ${path}`);
    }
  }
  await writeFile(join(target, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
  const destination = join(packageRoot, dirname(filename(node)));
  await mkdir(destination, {recursive: true});
  const packed = run(['pack', '--ignore-scripts', '--json', '--pack-destination', destination], target)[0];
  await rename(join(destination, packed.filename), join(packageRoot, filename(node)));
  const spec = 'file:distribution/packages/' + filename(node);
  if (!names.has(original.name)) {
    names.set(original.name, key); dependencies[original.name] = spec;
    overrides[`${original.name}@${manifest.version}`] = '$' + original.name;
  } else overrides[`${original.name}@${manifest.version}`] = spec;
  rows.push({key, name: original.name, version: manifest.version, source, artifact: 'packages/' + filename(node), bytes: packed.size, publicFilesCompared: copied.length, supplemental: node.supplemental ?? {}, originalManifest: original, publishedManifest: manifest});
  await writeFile(join(output, 'selection.partial.json'), JSON.stringify({packages: rows}, null, 2) + '\n');
  console.log(`${rows.length}/${Object.keys(inventory.nodes).length} ${key}`);
}
await writeFile(join(output, 'selection.json'), JSON.stringify({boundary: 'Selected accepted public JS/DTS/resources. Direct byte copying, no product build. Only publication metadata normalized to actual selected resolutions. Producer Overlay remains a distinct installed version. Files profile; registry author-only source conditions are not enabled.', packages: rows, edges: inventory.edges}, null, 2) + '\n');
await writeFile(join(output, 'consumer-manifest.json'), JSON.stringify({dependencies, overrides}, null, 2) + '\n');

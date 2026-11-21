/** Produce relocatable tarballs and one independent consumer manifest, without registry publication. */
import {cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(process.argv[2] ?? join(root, 'dist/packages'));
await mkdir(output, {recursive: true});
const staging = await mkdtemp(join(tmpdir(), 'dancingai-pack-'));
const consumer = {name: 'dancingai-independent-consumer', private: true, type: 'module', engines: {node: '>=24.21.0 <25'}, dependencies: {}};
try {
  for (const name of await readdir(join(root, 'packages'))) {
    const source = join(root, 'packages', name), directory = join(staging, name);
    const manifest = JSON.parse(await readFile(join(source, 'package.json'), 'utf8'));
    await mkdir(directory);
    for (const file of manifest.files) {
      await cp(join(source, file), join(directory, file), {recursive: true});
    }
    if (name === 'api') await readFile(join(directory, 'assets/workbench/bundled/index.html'));
    delete manifest.scripts;
    for (const section of ['dependencies', 'peerDependencies']) for (const [dep, value] of Object.entries(manifest[section] ?? {})) {
      if (value.startsWith('workspace:') || dep === '@icomment/xschema') manifest[section][dep] = '0.1.0';
      else if (/^(file:|link:)/.test(value)) throw new Error(`Unresolved distribution dependency ${dep}`);
    }
    await writeFile(join(directory, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
    const packed = spawnSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', output], {cwd: directory, encoding: 'utf8'});
    if (packed.status !== 0) throw new Error(packed.stderr);
    const [artifact] = JSON.parse(packed.stdout);
    consumer.dependencies[manifest.name] = './' + artifact.filename;
  }
  const xschema = 'icomment-xschema-0.1.0.tgz';
  await cp(join(root, 'vendor', xschema), join(output, xschema));
  consumer.dependencies['@icomment/xschema'] = './' + xschema;
  consumer.dependencies.react = '19.3.0'; consumer.dependencies['react-dom'] = '19.3.0';
  await writeFile(join(output, 'package.json'), JSON.stringify(consumer, null, 2) + '\n');
  console.log(`Independent distribution: ${output}`);
} finally {await rm(staging, {recursive: true, force: true});}

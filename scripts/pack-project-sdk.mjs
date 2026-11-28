/** Package the Node consumer independently of the API server and repository. */
import {execFile} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {isBuiltin} from 'node:module';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {build} from 'esbuild';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const api = join(root, 'packages/api');
const tsupPackage = fileURLToPath(import.meta.resolve('tsup/package.json'));
const {bin} = JSON.parse(await readFile(tsupPackage, 'utf8'));
const tsup = join(dirname(tsupPackage), bin.tsup);
const entry = join(api, 'src/project-sdk.ts');

const args = process.argv.slice(2);
const asset = args.includes('--asset');
const output = resolve(args.find(arg => arg !== '--asset') ?? join(root, 'dist/sdk'));
await mkdir(join(root, 'dist'), {recursive: true});
await mkdir(output, {recursive: true});
const staging = await mkdtemp(join(root, 'dist/.pack-sdk-'));
const apiManifest = JSON.parse(await readFile(join(api, 'package.json'), 'utf8'));
try {
  const pkg = {
    name: '@dancingai/sdk', version: '0.1.0', description: 'Node SDK for a hosted DancingAI project',
    type: 'module', engines: {node: '>=24.21.0 <25'},
    files: ['project-sdk.js', 'project-sdk.d.ts'],
    exports: {'.': {types: './project-sdk.d.ts', import: './project-sdk.js'}},
    types: './project-sdk.d.ts',
    publishConfig: {access: 'public'},
    // These packages supply public types. The executable bundles its dependencies.
    dependencies: Object.fromEntries(['zod', '@orpc/contract'].map(name => [name, apiManifest.dependencies[name]])),
  };
  await writeFile(join(staging, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
  await writeFile(join(staging, 'tsconfig.json'), JSON.stringify({
    extends: join(api, 'tsconfig.json'), compilerOptions: {rootDir: join(api, 'src')}, files: [entry],
  }));
  const {metafile, outputFiles} = await build({
    absWorkingDir: root, entryPoints: [entry], outfile: join(staging, 'project-sdk.js'),
    bundle: true, platform: 'node', format: 'esm', target: 'node24', minify: true, legalComments: 'eof',
    metafile: true, write: false,
  });
  if (outputFiles.length !== 1 || Object.values(metafile.outputs).some(file => file.imports.some(entry => !entry.external || !isBuiltin(entry.path))))
    throw new Error('Project SDK must use only Node built-ins at runtime');
  await writeFile(outputFiles[0].path, outputFiles[0].contents);
  await run(process.execPath, [tsup, entry, '--format', 'esm', '--dts-only', '--dts-resolve', '--out-dir', '.'],
    {cwd: staging, timeout: 90_000}).catch(error => {throw new Error(error.stderr || error.message);});
  const declaration = await readFile(join(staging, 'project-sdk.d.ts'), 'utf8');
  if (declaration.includes('@dancingai/')) throw new Error('SDK public types depend on a private DancingAI package');
  await writeFile(join(staging, 'README.md'), `# DancingAI Node SDK

Connect to an existing DancingAI project using its URL and project token.

\`\`\`js
import {openProjectClient} from '@dancingai/sdk';

const client = await openProjectClient({
  endpoint: 'https://feedback.example.com/projects/acme/',
  token: process.env.DANCINGAI_TOKEN,
});
console.log(await client.listFeedback({}));
\`\`\`

Keep credentials in the Node process environment. This package does not run a service.
`);
  const {stdout} = await run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', output],
    {cwd: staging, timeout: 30_000});
  const tarball = join(output, JSON.parse(stdout)[0].filename);
  const target = join(output, 'dancingai-sdk-preview.tgz');
  if (asset) await rename(tarball, target);
  console.log(asset ? target : tarball);
} finally {await rm(staging, {recursive: true, force: true});}

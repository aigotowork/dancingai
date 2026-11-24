#!/usr/bin/env node
/** Stage the built public package closure with the independent production native profile. */
import {cp, mkdir, readdir, readFile, writeFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root = fileURLToPath(new URL('../', import.meta.url));
if (process.argv.length !== 3) throw new Error('Usage: node service/prepare.mjs NEW_DIRECTORY (after pnpm build:deploy && pnpm pack:all)');
const destination = resolve(process.argv[2]);
const distribution = JSON.parse(await readFile(join(root,'dist/packages/package.json'),'utf8'));
const publicPackages = new Map();
for (const directory of await readdir(join(root, 'packages'))) {
  const manifest = JSON.parse(await readFile(join(root, 'packages', directory, 'package.json'), 'utf8'));
  publicPackages.set(manifest.name, {directory, manifest});
}
const selected = new Set();
function select(name) {
  if (selected.has(name)) return;
  selected.add(name);
  const {manifest} = publicPackages.get(name);
  for (const [dependency, version] of Object.entries(manifest.dependencies ?? {})) {
    if (publicPackages.has(dependency)) select(dependency);
    else if (version.startsWith('workspace:')) throw new Error(`Unknown public workspace dependency ${dependency}`);
  }
}
select('@dancingai/api');
await mkdir(destination); // Refuse existing installations, data and prior bundles.
await mkdir(join(destination,'packages'));
const manifest = {name:'dancingai-service',version:'0.1.0',private:true,type:'module',engines:{node:'>=24.21.0 <25'},scripts:{start:'node run.mjs',check:'node scripts/check-package.mjs'},dependencies:{},overrides:{'better-sqlite3':'13.0.3'}};
for (const name of selected) {
  const {manifest: pkg} = publicPackages.get(name);
  const tar = distribution.dependencies[pkg.name].replace(/^\.\//,'');
  await cp(join(root,'dist/packages',tar),join(destination,'packages',tar));
  manifest.dependencies[pkg.name] = 'file:packages/' + tar;
}
const xschema = 'icomment-xschema-0.1.0.tgz';
await cp(join(root,'dist/packages',xschema),join(destination,'packages',xschema));
manifest.dependencies['@icomment/xschema'] = 'file:packages/' + xschema;
await writeFile(join(destination,'package.json'),JSON.stringify(manifest,null,2)+'\n');
for (const name of ['Dockerfile','.dockerignore','compose.yaml','compose.loopback.yaml']) await cp(join(root,'deploy/docker',name),join(destination,name));
for (const name of ['run.mjs','admin.mjs','inspection-storage.mjs','smoke.mjs','bootstrap.example.json','projects.example.json']) await cp(join(root,'service',name),join(destination,name));
await mkdir(join(destination,'scripts'));
for (const name of ['health.mjs','access.mjs','access-smoke.mjs','check-package.mjs','feedback-bytes.mjs','project-secrets.mjs']) await cp(join(root,'service/scripts',name),join(destination,'scripts',name));
await mkdir(join(destination,'docs'));
for (const name of ['projects.md','local.md']) await cp(join(root,'service/docs',name),join(destination,'docs',name));
const result = spawnSync('npm',['install','--package-lock-only','--ignore-scripts','--no-audit','--no-fund'],{cwd:destination,stdio:'inherit'});
if(result.status !== 0) throw new Error('Production lock generation failed');
await writeFile(join(destination,'production-lock-provenance.json'),JSON.stringify({node:process.version,profile:'sqlite13-production',sqlite:'13.0.3',source:'public dist/packages tarballs'},null,2)+'\n');
console.log(`Prepared ${selected.size + 1} public tarballs at ${destination}; npm ci builds the independent SQLite13 profile.`);

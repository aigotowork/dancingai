/** @aiPurpose External installation of optional hosts; no browser/editor registration or user configuration. */
import assert from 'node:assert/strict';
import {cp,mkdir,mkdtemp,rm,readFile,writeFile,access,lstat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url)),directory=await mkdtemp(join(tmpdir(),'dancingai-host-consumer-'));
function run(command,args){const r=spawnSync(command,args,{cwd:directory,encoding:'utf8',timeout:command==='npm'?300000:30000,maxBuffer:4*1024*1024});if(r.status!==0)throw Error(r.stdout+r.stderr+(r.error?.message??''));return r.stdout;}
try{
 await cp(resolve(process.argv[2] ?? join(root,'dist/hosts')),directory,{recursive:true});
 run('npm',['install','--ignore-scripts','--no-audit','--no-fund']);run('npm',['rebuild','better-sqlite3']);
 const modules=join(directory,'node_modules'), bin=join(modules,'.bin');
 const cli=JSON.parse(await readFile(join(modules,'@dancingai/cli-host/package.json'),'utf8'));
 assert.deepEqual(Object.keys(cli.bin),['dancingai']);
 await assert.rejects(lstat(join(bin,'icomment')),{code:'ENOENT'});
 const executable=join(bin,'dancingai');
 for(const [args,expected] of [
   [['--help'],/dancingai file --help/],
   [['file','--help'],/Usage: dancingai file/],
   [['local','recover','--help'],/Usage: dancingai local recover/],
   [['service','--help'],/runtime sessions/],
 ]) assert.match(run(executable,args),expected);
 const workspace=join(directory,'reading-recipe');
 await mkdir(workspace);
 await writeFile(join(workspace,'source.md'),'Original source\n');
 const content='Feedback retained at the original address';
 const input=join(directory,'feedback.json');
 await writeFile(input,JSON.stringify({metadata:{schema:'feedback-annotation',target:{kind:'file',ref:'source.md'},status:'open'},content}));
 const saved=JSON.parse(run(executable,['file','create','--workspace',workspace,'--input',input]));
 const {address}=saved.result;
 const {result:recipe}=JSON.parse(run(executable,['file','handoff','--workspace',workspace,address]));
 assert.equal(recipe.executable,'dancingai');
 assert.equal(recipe.workspace,workspace);
 assert.equal(recipe.address,address);
 assert.match(run(join(bin,recipe.executable),recipe.argv),new RegExp(content));
 // These public implementation subpaths remain independently importable.
 run(process.execPath,['--input-type=module','-e',
   "await Promise.all(['@dancingai/cli-host/cli','@dancingai/cli-host/service'].map(path => import(path)))"]);
 const manifest=JSON.parse(await readFile(join(directory,'package.json'),'utf8'));
 for(const name of Object.keys(manifest.dependencies).filter(n=>n.startsWith('@'))){const p=JSON.parse(await readFile(join(directory,'node_modules',name,'package.json'),'utf8'));for(const file of p.files??[]){try{await access(join(directory,'node_modules',name,file));}catch(error){if(!['README.md','docs','extension'].includes(file))throw error;}}}
 console.log('All optional host tarballs installed independently; CLI help, installed reading handoff and runtime resources passed. No system registration performed.');
}finally{await rm(directory,{recursive:true,force:true});}

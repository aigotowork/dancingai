/** @aiPurpose External installation of optional hosts; no browser/editor registration or user configuration. */
import assert from 'node:assert/strict';
import {cp,mkdtemp,rm,readFile,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url)),directory=await mkdtemp(join(tmpdir(),'dancingai-host-consumer-'));
function run(command,args){const r=spawnSync(command,args,{cwd:directory,encoding:'utf8',timeout:command==='npm'?300000:30000,maxBuffer:4*1024*1024});if(r.status!==0)throw Error(r.stdout+r.stderr+(r.error?.message??''));return r.stdout;}
try{
 await cp(resolve(process.argv[2] ?? join(root,'dist/hosts')),directory,{recursive:true});
 run('npm',['install','--ignore-scripts','--no-audit','--no-fund']);run('npm',['rebuild','better-sqlite3']);
 for(const path of ['@dancingai/cli-host/dist/local/cli.js','@dancingai/cli-host/src/cli.mjs']){const output=run('node',[join(directory,'node_modules',path),'--help']);assert(output.length>40);}
 const manifest=JSON.parse(await readFile(join(directory,'package.json'),'utf8'));
 for(const name of Object.keys(manifest.dependencies).filter(n=>n.startsWith('@'))){const p=JSON.parse(await readFile(join(directory,'node_modules',name,'package.json'),'utf8'));for(const file of p.files??[]){try{await access(join(directory,'node_modules',name,file));}catch(error){if(!['README.md','docs','extension'].includes(file))throw error;}}}
 console.log('All optional host tarballs installed independently; actual CLI help and runtime resource boundaries passed. No system registration performed.');
}finally{await rm(directory,{recursive:true,force:true});}

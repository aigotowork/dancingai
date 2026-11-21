/** @aiPurpose Stage optional real hosts over the same public package release, without platform registration. */
import {cp,mkdir,mkdtemp,readdir,readFile,rm,writeFile,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url)),out=resolve(process.argv[2] ?? join(root,'dist/hosts')),packages=resolve(process.argv[3] ?? join(root,'dist/packages'));
await mkdir(out,{recursive:true});await cp(packages,out,{recursive:true});
const consumer=JSON.parse(await readFile(join(out,'package.json'),'utf8'));
const staging=await mkdtemp(join(tmpdir(),'dancingai-host-pack-'));
const manifests=new Map();for(const area of ['packages','hosts'])for(const entry of await readdir(join(root,area),{withFileTypes:true})){if(!entry.isDirectory())continue;try{await access(join(root,area,entry.name,'package.json'));}catch(error){if(error.code==='ENOENT')continue;throw error;}const name=entry.name;const m=JSON.parse(await readFile(join(root,area,name,'package.json'),'utf8'));manifests.set(m.name,m);}
try{
 for(const entry of await readdir(join(root,'hosts'),{withFileTypes:true})){
  if(!entry.isDirectory())continue;try{await access(join(root,'hosts',entry.name,'package.json'));}catch(error){if(error.code==='ENOENT')continue;throw error;}const host=entry.name;
  const source=join(root,'hosts',host),m=JSON.parse(await readFile(join(source,'package.json'),'utf8')),target=join(staging,host);
  await mkdir(target);
  for(const file of m.files??(host==='cli'?['src','README.md']:['dist','README.md'])){try{await cp(join(source,file),join(target,file),{recursive:true});}catch(e){if(e.code!=='ENOENT')throw e;}}
  delete m.scripts;delete m.devDependencies;
  for(const section of ['dependencies','peerDependencies'])for(const [name,value]of Object.entries(m[section]??{})){if(name==='@icomment/xschema'){m[section][name]='0.1.0';}else if(value.startsWith('workspace:')){if(!manifests.has(name))throw Error('Missing public dependency '+name);m[section][name]=manifests.get(name).version;}else if(/^(file:|link:)/.test(value))throw Error('Unresolved host dependency '+name);}
  await writeFile(join(target,'package.json'),JSON.stringify(m,null,2)+'\n');
  const result=spawnSync('npm',['pack','--ignore-scripts','--json','--pack-destination',out],{cwd:target,encoding:'utf8'});if(result.status!==0)throw Error(result.stderr);
  consumer.dependencies[m.name]='./'+JSON.parse(result.stdout)[0].filename;
 }
 await writeFile(join(out,'package.json'),JSON.stringify(consumer,null,2)+'\n');console.log('Independent optional hosts: '+out);
}finally{await rm(staging,{recursive:true,force:true});}

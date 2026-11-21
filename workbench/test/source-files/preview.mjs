import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdtemp,mkdir,writeFile,readFile} from 'node:fs/promises';
import {tmpdir,networkInterfaces} from 'node:os';
import {join} from 'node:path';
import {createInspectionServiceBinding} from '@dancingai/api/binding';
const candidate=process.env.SOURCE_WORKBENCH_CANDIDATE;
if(!candidate?.startsWith('/'))throw Error('SOURCE_WORKBENCH_CANDIDATE must select an absolute built Product directory');
const stateFile=process.env.SOURCE_PREVIEW_STATE??'/tmp/source-preview-state.json';
const retained=process.env.SOURCE_PREVIEW_REUSE?JSON.parse(await readFile(stateFile,'utf8')):undefined;
const root=retained?.root??await mkdtemp(join(tmpdir(),'source-preview-')),source=join(root,'source');
if(!retained){await mkdir(source);await mkdir(join(source,'src'));await mkdir(join(root,'data'));}
await writeFile(join(source,'src','Example.tsx'),'export function Example() {\n  return <button>你好，DancingAI</button>;\n}\n');await writeFile(join(source,'README.md'),'# Project source\n');
const host=Object.values(networkInterfaces()).flat().find(v=>v?.family==='IPv4'&&!v.internal)?.address??'127.0.0.1';const port=Number(process.env.SOURCE_PREVIEW_PORT??6289),origin=`http://${host}:${port}`;

const binding=await createInspectionServiceBinding({mount:{publicOrigin:origin,basePath:'/dancingai/'},server:{id:'source-preview',name:'DancingAI · 源码评审预览'},feedback:{kind:'owned',input:{cwd:join(root,'data'),workspaceRoot:join(root,'data'),configFile:false,storage:{kind:'files'}},space:{id:'source-preview',name:'源码评审',directory:'annotations'}},inspection:{kind:'local',projectId:'source-preview'},sourceFiles:{instanceId:randomUUID(),sources:[{id:'project',directory:source,writable:false}]},access:{mode:'public',async authenticate(){return{id:'preview-user'};},async authorize(){return{read:true,create:true,reply:true,setStatus:true};}},workbench:{kind:'directory',directory:candidate}});
const server=createServer((req,res)=>{void binding.handleRequest(req,res).then(handled=>{if(!handled)res.writeHead(404).end();}).catch(e=>{console.error(e);res.writeHead(500).end();});});
server.on('upgrade',(req,socket,head)=>{if(!binding.handleUpgrade(req,socket,head))socket.destroy();});
await new Promise(r=>server.listen(port,'0.0.0.0',r));await writeFile(stateFile,JSON.stringify({root,source,url:origin+'/dancingai/ui/#/files?space=source-preview',endpoint:binding.endpoint}));console.log(origin+'/dancingai/ui/#/files?space=source-preview');
process.on('SIGTERM',async()=>{await binding.close();server.close();});

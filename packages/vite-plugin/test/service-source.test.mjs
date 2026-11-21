/** The public plugin supplies matching Source roots during development, and none during preview. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer as httpServer} from 'node:http';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer,preview} from 'vite';
import {dancingAI} from '@dancingai/vite-plugin';
import {openProjectSourceClient} from '@dancingai/api/local-source';
async function port(){const server=httpServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const value=server.address().port;await new Promise(r=>server.close(r));return value;}
test('service:true automatically shares the instrumentation sourceRoot and preview omits filesystem access',async t=>{
 const root=await mkdtemp(join(tmpdir(),'dancingai-vite-source-')),app=join(root,'app');await mkdir(app);await mkdir(join(root,'src'));await mkdir(join(app,'dist'));
 await writeFile(join(root,'src','hello.ts'),'export const hello = "sourceRoot";');await writeFile(join(app,'index.html'),'<main>Development app</main>');await writeFile(join(app,'dist','index.html'),'<main>Preview app</main>');
 const devPort=await port(),previewPort=await port();let development,production;
 t.after(async()=>{await development?.close();if(production)await new Promise(r=>production.httpServer.close(r));await rm(root,{recursive:true,force:true});t.diagnostic('Closed test hosts');});
 t.diagnostic('Starting embedded development service');
 development=await createServer({root:app,configFile:false,logLevel:'silent',plugins:[dancingAI({sourceRoot:'..',service:true})],server:{host:'127.0.0.1',port:devPort,watch:null}});await development.listen();
 t.diagnostic('Reading automatically configured source');
 const source=await openProjectSourceClient({endpoint:`http://127.0.0.1:${devPort}/dancingai/`});assert.deepEqual(source.session.sources,[{id:'project',writable:false}]);
 assert.equal((await source.client.read({sourceId:'project',path:'src/hello.ts'})).content,'export const hello = "sourceRoot";');
 t.diagnostic('Starting preview without filesystem capability');
 production=await preview({root:app,configFile:false,logLevel:'silent',plugins:[dancingAI({sourceRoot:'..',service:true})],preview:{host:'127.0.0.1',port:previewPort}});
 t.diagnostic('Checking preview refusal');
 await assert.rejects(openProjectSourceClient({endpoint:`http://127.0.0.1:${previewPort}/dancingai/`}));
});

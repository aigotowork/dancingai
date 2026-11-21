/** @aiPurpose Verify a renamed, injected diagnostic browser artifact maps an actual error to original TypeScript. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {SourceMap} from 'node:module';
import {chromium} from 'playwright';
test('inline map survives script renaming and resolves an actual error through package JS to TS', {timeout:90000}, async () => {
 const output=await mkdtemp(join(tmpdir(),'dancingai-source-map-'));
 let browser,server;
 try {
  const build=spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/build-browser.mjs',import.meta.url)),output],{env:{...process.env,DANCINGAI_BROWSER_SOURCEMAP:'inline'},encoding:'utf8'});
  assert.equal(build.status,0,build.stderr);
  const artifact=await readFile(join(output,'dancingai.global.js'));
  const inline=/sourceMappingURL=data:application\/json;base64,([^\s]+)/.exec(artifact.toString());assert.ok(inline);
  const map=JSON.parse(Buffer.from(inline[1],'base64'));
  server=createServer((request,response)=>{response.setHeader('content-type',request.url==='/renamed/dancingai.js'?'text/javascript':'text/html');response.end(request.url==='/renamed/dancingai.js'?artifact:'<!doctype html><html><body><main>Source map probe</main></body></html>');});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin=`http://127.0.0.1:${server.address().port}`;
  browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-proxy-server']});
  const page=await browser.newPage(),cdp=await page.context().newCDPSession(page);await cdp.send('Debugger.enable');
  let browserRecognizedMap=false;
  cdp.on('Debugger.scriptParsed',event=>{if(event.url===origin+'/renamed/dancingai.js')browserRecognizedMap=event.sourceMapURL?.startsWith('data:application/json;base64,');});
  await page.goto(origin);await page.addScriptTag({url:origin+'/renamed/dancingai.js'});
  const stack=await page.evaluate(async()=>{
   const mounted=window.DancingAI.mount({service:false,frames:false});await mounted.ready;
   const inspection=window.dancingai.inspection;
   const lease=inspection.register({id:'source-map-test',label:'Source map',isCurrent:()=>true,list:()=>({items:[],truncated:false}),inspect:()=>({id:'a',label:'A',type:'Model',data:null,relations:[],gaps:[]})});
   try {inspection.objects.get(inspection.reference('source-map-test','a'));throw Error('Expected unavailable native object');}
   catch(error){return error.stack;}
   finally{lease.dispose();mounted.dispose();}
  });
  assert.equal(browserRecognizedMap,true);
  const position=/\/renamed\/dancingai\.js:(\d+):(\d+)/.exec(stack);assert.ok(position,stack);
  const original=new SourceMap(map).findEntry(Number(position[1])-1,Number(position[2])-1);
  assert.match(original.originalSource,/runtime\/objects\/registry\.ts$/);
  const index=map.sources.findIndex(source=>source.endsWith('/runtime/objects/registry.ts'));
  assert.ok(index>=0);assert.match(map.sourcesContent[index].split('\n')[original.originalLine],/This object has no exposed native instance/);
 } finally {await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));await rm(output,{recursive:true,force:true});}
});

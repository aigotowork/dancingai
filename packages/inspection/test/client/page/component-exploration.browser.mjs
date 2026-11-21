/** Native React commits + original provider/Core graph; bundles source in memory without shared builds. */
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
const repository = fileURLToPath(new URL('../../../../../', import.meta.url));
const requireTool = createRequire(join(repository, '.tools/inspection-development/package.json'));
const requireReact = createRequire(join(repository, 'capabilities/inspection/workspace/package.json'));
const {build} = createRequire(requireTool.resolve('tsup'))('esbuild');
const {chromium} = requireTool('@playwright/test');
const evidence = join(repository, `capabilities/inspection/client/.local/component-exploration-${Date.now()}`);
await mkdir(evidence, {recursive:true});
let fixture = `
import {installReact19ComponentIdentity} from '@dancingai/inspection/react';
import {ComponentDebugBus} from '@dancingai/inspection/core';
import {readComponentExploration} from '${join(repository,'capabilities/inspection/client/src/page/component-exploration.ts')}';
const definitions = ['Subject','Child','OtherRoot'].map((displayName,index)=>({useSiteId:'dus_'+String(index+1).padStart(32,'0'),displayName,meta:{role:'layout'},source:{file:'fixture.js',line:[SUBJECT_LINE,CHILD_LINE,OTHER_LINE][index],column:0}}));
const producer = installReact19ComponentIdentity({scope:document,definitions:{generation:0,definitions}});
const React = await import('react');
const {createRoot} = await import('react-dom/client');
const {flushSync} = await import('react-dom');
const h=React.createElement, bus=new ComponentDebugBus({appName:'Continuous original Runtime'});
let setCount, generation=0, admitted=true, delay=25, measures=0, held;
function Subject(){const [count,set]=React.useState(0);setCount=set;return h('main',null,'Count '+count,
  h(Child,{'data-dancingai-use-site-id':definitions[1].useSiteId}));}
function Child(){return h('section',null,'Nested current child');}
function OtherRoot(){return h('aside',null,'Independent Runtime root');}
const root=createRoot(document.querySelector('#root')), other=createRoot(document.querySelector('#other'));
function mount(key){flushSync(()=>root.render(h(Subject,{key,'data-dancingai-use-site-id':definitions[0].useSiteId})));}
flushSync(()=>other.render(h(OtherRoot,{'data-dancingai-use-site-id':definitions[2].useSiteId})));
function capture(){const value=producer.refresh({generation:++generation,definitionGeneration:0});if(value.status!=='ok')throw new Error(JSON.stringify(value));bus.replaceComponentIndex(value.value);return value.value.records;}
mount('original');capture();const lease=producer.acquireProviderPorts();
const current=()=>{if(!admitted||document.defaultView.document!==document)throw new Error('Original Document/session revoked');};
let refreshQueued=false;producer.subscribeInvalidation(()=>{if(refreshQueued)return;refreshQueued=true;queueMicrotask(()=>{refreshQueued=false;if(admitted)capture();});});
const query={componentAtPoint:async()=>undefined,componentHighlight:async componentId=>{
  measures++;const boxes=[];const result=lease.association.withComponentDomRoots(componentId,element=>{const box=element.getBoundingClientRect();if(box.width&&box.height)boxes.push({x:box.x,y:box.y,width:box.width,height:box.height});});
  if(held){const pause=held;held=undefined;await pause;}else await new Promise(resolve=>setTimeout(resolve,delay));
  return result.status==='ok'?{componentId,boxes}:undefined;
}};
const read=()=>readComponentExploration(bus,query,{kind:'inventory'},current);
window.explorationFixture={get generation(){return generation;},async run(){
  const original=bus.searchComponents({}).components, subject=original.find(record=>record.displayName==='Subject');
  if(!subject||original.length!==3)throw new Error('Expected native two-root/three-component capture: '+JSON.stringify(original));
  let commits=0;const timer=setInterval(()=>{flushSync(()=>setCount(value=>value+1));capture();commits++;},20);
  const samples=[],start=performance.now();
  try{while(performance.now()-start<800){const before=generation,inventory=await read();samples.push({before,after:generation,ids:inventory.components.map(node=>node.id),boxes:inventory.boxes.map(box=>box.componentId),text:document.querySelector('main').textContent});}}
  finally{clearInterval(timer);}
  let release;held=new Promise(resolve=>release=resolve);const replacing=read();mount('replacement');const next=capture().find(record=>record.displayName==='Subject');release();const replacement=await replacing;
  held=new Promise(resolve=>release=resolve);const unmounting=read();flushSync(()=>root.unmount());capture();release();const unmounted=await unmounting;
  held=new Promise(resolve=>release=resolve);const withdrawing=read();admitted=false;producer.dispose();release();let revoked;try{await withdrawing;}catch(error){revoked=error.message;}
  flushSync(()=>other.unmount());
  return {version:React.version,commits,samples,measures,original,oldSubject:subject.id,newSubject:next.id,replacement,unmounted,revoked};
}};
`;
fixture = fixture.replace('SUBJECT_LINE',String(fixture.split('\n').findIndex(line=>line.startsWith('function mount('))+1))
  .replace('CHILD_LINE',String(fixture.split('\n').findIndex(line=>line.includes("h(Child,"))+1))
  .replace('OTHER_LINE',String(fixture.split('\n').findIndex(line=>line.startsWith('flushSync(()=>other.render'))+1));
await writeFile(join(evidence,'fixture.js'),fixture);
const alias=Object.fromEntries(['shared','protocol','runtime-core','runtime-react'].map(name=>[`@dancingai/${name}`,join(repository,`capabilities/inspection/${name}/src/index.ts`)]));
alias['@dancingai/inspection/overlay']=join(repository,'capabilities/inspection/overlay-agent/src/index.ts');
alias['@dancingai/ui/dom']=join(repository,'capabilities/ui/src/dom/index.ts');
alias.react=dirname(requireReact.resolve('react'));alias['react-dom']=dirname(requireReact.resolve('react-dom'));
const output=await build({stdin:{contents:fixture,resolveDir:repository,sourcefile:'fixture.js'},write:false,bundle:true,format:'esm',platform:'browser',target:'es2022',alias,define:{'process.env.NODE_ENV':'"development"'},logLevel:'error'});
const server=createServer((request,response)=>{if(request.url==='/fixture.js'){response.setHeader('content-type','text/javascript');response.end(output.outputFiles[0].text);}else response.end('<!doctype html><title>Continuous original Runtime</title><div id="root"></div><div id="other"></div><script type="module" src="/fixture.js"></script>');});
let browser;const errors=[];
try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  browser=await chromium.launch({headless:true,channel:'chrome'});const page=await browser.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);await page.waitForFunction(()=>window.explorationFixture);
  const result=await page.evaluate(()=>window.explorationFixture.run());
  await writeFile(join(evidence,'result.json'),JSON.stringify({...result,errors},null,2));
  assert.deepEqual(errors,[]);assert(result.commits>=20);assert(result.samples.length>=5);
  assert(result.samples.every(sample=>sample.after>sample.before&&sample.ids.includes(result.oldSubject)&&sample.boxes.includes(result.oldSubject)),'every inventory progresses across real React commit generations while preserving mounted IDs and measurable roots');
  assert.notEqual(result.oldSubject,result.newSubject);
  assert(!result.replacement.components.some(node=>node.id===result.oldSubject));
  assert(result.replacement.components.some(node=>node.id===result.newSubject));
  assert(!result.replacement.boxes.some(box=>box.componentId===result.oldSubject||box.componentId===result.newSubject),'no old geometry transferred to the remounted ID');
  assert.equal(result.unmounted.components.length,1);assert.equal(result.unmounted.components[0].displayName,'OtherRoot');
  assert.equal(result.unmounted.boxes.length,1);assert.equal(result.unmounted.boxes[0].componentId,result.unmounted.components[0].id);
  assert.match(result.revoked,/Original Document\/session revoked/);
  console.log(`PASS native React ${result.version}: ${result.commits} continuous commits, ${result.samples.length} completed inventories, two roots, true replacement/unmount and revoke: ${evidence}`);
}catch(error){await writeFile(join(evidence,'failure.json'),JSON.stringify({error:String(error),errors},null,2));console.error(`Native exploration evidence: ${evidence}`);throw error;}
finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}

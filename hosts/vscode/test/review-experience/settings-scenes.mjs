/** Fresh native Settings and default scope must work before any runtime is acquired. */
import assert from 'node:assert/strict';
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {run,bridge,connect,delay,enterComment} from './driver.mjs';
const c=await connect(), source=join(run.workspace,'docs/report.md');
const text=()=>c.evaluate('document.body.innerText');
async function until(check,label){for(let i=0;i<100;i++){const result=await check();if(result)return result;await delay(100)}throw Error('Timed out: '+label)}
try{
 await bridge('source',{path:source,exact:'Original disk text.'});
 await bridge('command',{id:'icomment.review.focus'});
 await c.click('[aria-label="设置"]');
 await until(async()=>(await text()).includes('Default Comment Mode'),'native settings controls');
 assert.equal((await bridge('facts')).children.length,0);
 assert.equal((await bridge('facts')).runtime.globalValue,undefined);
 await c.screenshot('settings-defaults');
 await writeFile(join(run.evidence,'settings-dom.json'),JSON.stringify(await c.evaluate("[...document.querySelectorAll('[data-key]')].map(e=>({key:e.getAttribute('data-key'),html:e.outerHTML.slice(0,6000)}))"),null,2));
 // Select the actual native scope option while Node is still unspecified.
 await bridge('startCommand',{id:'icomment.files.selectWorkspace'});
 await c.click('.quick-input-list .monaco-list-row','当前路径（默认）');
 await until(async()=>(await bridge('facts')).pending.every(p=>p.settled),'scope selected');
 assert.equal((await bridge('facts')).children.length,0);
 assert.deepEqual((await bridge('facts')).messages,[]);
 await bridge('source',{path:source,exact:'Original disk text.'});
 await bridge('command',{id:'icomment.files.start'});
 await until(async()=>(await text()).includes('当前范围'),'default review ready');
 assert.equal((await bridge('facts')).children.length,1);
 assert.equal((await bridge('facts')).runtime.globalValue,undefined);
 await c.click('[aria-label="添加评论"]');
 await enterComment(c,'无需先设置 Node 的默认评论。');
 const records=await until(async()=>{try{const names=await readdir(join(run.workspace,'docs/.icomments'));return names.length&&names}catch{return false}},'default saved record');
 assert.match(await readFile(join(run.workspace,'docs/.icomments',records[0]),'utf8'),/无需先设置 Node/);
 await c.screenshot('settings-default-save');
 // Use the public configuration API only in this disposable profile; the next real save consumes it live.
 await bridge('configure',{key:'saveLocation',value:'hidden'});
 await bridge('configure',{key:'format',value:'yaml'});
 await bridge('source',{path:join(run.workspace,'docs/other.md'),exact:'Explorer target.'});
 await bridge('command',{id:'icomment.files.create'});
 await enterComment(c,'原生 Settings 修改后立即使用隐藏 YAML。');
 const yaml=await until(async()=> (await readdir(join(run.workspace,'docs'))).find(n=>n.startsWith('.icomment-')&&n.endsWith('.yaml')),'configured saved record');
 const record=await readFile(join(run.workspace,'docs',yaml),'utf8'); assert.match(record,/原生 Settings 修改后/);
 assert.equal((await bridge('facts')).children.length,1,'placement changes reuse one session');
 await assert.rejects(readFile(join(run.workspace,'.icomment.yaml')),{code:'ENOENT'});
 // A bad explicit executable must not prevent opening Settings or choosing a scope.
 await bridge('configure',{key:'runtimeExecutable',value:'/missing/explicit-node'});
 await bridge('command',{id:'icomment.files.settings'});
 await until(async()=>(await text()).includes('Default Comment Mode'),'settings despite unavailable runtime');
 await bridge('startCommand',{id:'icomment.files.selectWorkspace'});
 await c.click('.quick-input-list .monaco-list-row','当前路径（默认）');
 await until(async()=>(await bridge('facts')).pending.every(p=>p.settled),'scope despite unavailable runtime');
 await bridge('configure',{section:'icomment',key:'defaultCommentMode',value:'inline'});
 await bridge('source',{path:source,exact:'Original disk text.'});
 await bridge('command',{id:'icomment.files.create'});
 const facts=await bridge('facts');assert.equal(facts.threads.at(-1).context,'inline-draft');assert.deepEqual(facts.messages,[]);
 await c.screenshot('settings-inline-default');
 await writeFile(join(run.evidence,'settings-state.json'),JSON.stringify({defaultRecord:records[0],configuredRecord:yaml,record,facts,checks:['Settings and current scope with no Node','automatic Node without config writes','default nearby Markdown save','live hidden YAML override, no project configuration created','Settings/scope and default inline with unavailable explicit Node'],limits:'Real Code renderer Settings entry, scope choice and comment typing/save. Configuration values changed through actual VSCode configuration API in isolated User settings; not a claim of mouse interaction with every Settings widget.'},null,2));
 console.log(JSON.stringify({settings:'passed'}));
}catch(e){await c.screenshot('settings-failure');await writeFile(join(run.evidence,'settings-failure.json'),JSON.stringify({error:e.stack,facts:await bridge('facts')},null,2));throw e}finally{c.close()}

/** F1/F6/F8: real native save, official copied CLI read/reply and refreshed current files. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createFileFeedbackReadRecipe} from '@dancingai/cli/current-files';
import {run,bridge,connect,delay,enterComment} from './driver.mjs';

const c=await connect(), checkpoints=[], initialClipboard=await bridge('clipboard');
const source=join(run.workspace,'docs/report.md'), address='docs/.icomments/comments.yaml#comments/c100';
const carrier=join(run.workspace,'docs/.icomments/comments.yaml');
const cli=fileURLToPath(new URL('../../../feedback-cli/dist/local/cli.js',import.meta.url));
async function until(check,label){for(let i=0;i<150;i++){const value=await check();if(value)return value;await delay(100)}throw Error('Timed out: '+label)}
async function checkpoint(id,expected){
 const startedAt=new Date().toISOString(),before=await bridge('facts');
 const layout=await c.evaluate(`({viewport:{width:innerWidth,height:innerHeight},focus:document.activeElement?.getAttribute('aria-label'),controls:[...document.querySelectorAll('[aria-label]')].filter(e=>e.getBoundingClientRect().width&&/评论|意见|读取命令/.test(e.getAttribute('aria-label'))).map(e=>({role:e.getAttribute('role'),label:e.getAttribute('aria-label')}))})`);
 await c.screenshot(id);
 const after=await bridge('facts');assert.equal(after.active,before.active);
 checkpoints.push({id,expected,startedAt,endedAt:new Date().toISOString(),layout,before,after,image:id+'.png',text:id+'.txt'});
 await writeFile(join(run.evidence,'file-native-checkpoints.json'),JSON.stringify(checkpoints,null,2));
}
async function command(args){const result=await promisify(execFile)(run.node,[cli,...args]);return result.stdout}
try{
 assert.equal((await bridge('facts')).children.length,0);
 await bridge('source',{path:source,text:'# Research report\n\nDirty selected file-native text.\n',exact:'Dirty selected file-native text.'});
 await bridge('command',{id:'icomment.files.start'});
 await c.click('[aria-label="添加评论"]');
 await enterComment(c,'File-native Editor opinion.');
 await until(async()=>{try{return (await readFile(carrier,'utf8')).includes('File-native Editor opinion.')}catch{return false}},'allocated native c100');
 const stored=await readFile(carrier,'utf8');assert.match(stored,/c100:/);assert.match(stored,/author:/);assert.match(stored,/Dirty selected file-native text/);
 assert.equal(await readFile(source,'utf8'),'# Research report\n\nOriginal disk text.\n');
 await until(async()=>(await bridge('facts')).threads.some(t=>t.context==='current-discussion'&&t.comments.some(s=>s.includes('File-native Editor opinion.'))),'saved discussion');
 await checkpoint('files-saved','Native Comments saved a c100 record with dirty quote and author; source disk remains unchanged.');

 await c.click('[aria-label="复制 Agent 读取命令"]');
 const recipe=createFileFeedbackReadRecipe({workspace:run.workspace,address});
 await until(async()=>await bridge('clipboard')===recipe.command,'official clipboard recipe');
 const read=await command(recipe.argv);assert.match(read,/File-native Editor opinion/);
 await writeFile(join(run.evidence,'file-native-cli-read.txt'),read);
 const replyBody=join(run.temporary,'reply.md');await writeFile(replyBody,'Agent reply to the same current file.');
 const reply=await command(['file','reply','--workspace',run.workspace,'--body-file',replyBody,'--',address]);
 await writeFile(join(run.evidence,'file-native-cli-reply.json'),reply);
 assert.match(await readFile(carrier,'utf8'),/status: open/,'reply must not update status');
 await c.click('[aria-label="刷新意见"]');
 await until(async()=>(await bridge('facts')).threads.some(t=>t.comments.some(s=>s.includes('Agent reply to the same current file.'))),'CLI reply visible');
 await checkpoint('files-cli-reply','Official CLI reads the copied address and replies; native refresh shows the same discussion with open status.');

 await c.click('[aria-label="更新状态"]');
 await c.click('.quick-input-list .monaco-list-row','已处理');
 await until(async()=>(await readFile(carrier,'utf8')).includes('status: addressed'),'independent status');
 await writeFile(carrier,(await readFile(carrier,'utf8')).replace('File-native Editor opinion.','Manually edited current opinion.'));
 await c.click('[aria-label="刷新意见"]');
 await until(async()=>(await bridge('facts')).threads.some(t=>t.comments.some(s=>s.includes('Manually edited current opinion.'))),'direct edit visible');
 await checkpoint('files-external-edit','Manual carrier edits are visible after refresh, while explicit status is independently addressed.');
 // Inject the original directory URI; typing/save remain native renderer actions.
 await bridge('command',{id:'icomment.files.createDirectory',args:[join(run.workspace,'docs')]});
 await enterComment(c,'Directory opinion with a portable target.');
 await until(async()=>(await bridge('facts')).threads.filter(t=>t.context==='current-discussion'&&t.comments.some(s=>s.includes('Directory opinion with a portable target.'))).at(-1)?.uri==='icomment-review-scope:/docs.md','saved discussion uses resolved directory URI');
 const scoped=await bridge('facts');assert.ok(scoped.active.startsWith('icomment-review-scope:'));
 assert.match((await bridge('document',{uri:scoped.active})).text,/\n\ndocs\n\n/);
 assert.match(await readFile(carrier,'utf8'),/c101:/);
 await checkpoint('files-directory','Saved directory discussion displays the query-resolved docs target, preserving carrier-relative storage.');
 const facts=await bridge('facts');assert.deepEqual(facts.messages,[]);assert.equal(facts.children.length,1);
 await writeFile(join(run.evidence,'file-native-result.json'),JSON.stringify({status:'passed',address,recipe,carrier:await readFile(carrier,'utf8'),checkpoints:checkpoints.map(v=>v.id),facts,limits:'Real original-identity Code, native Comments/toolbar mouse actions, official CLI and provider. Fixture source/selection, start and directory URI use actual VSCode API. Clipboard sampled via host and restored. CDP renderer capture; no installed profile or human usability claim.'},null,2));
 console.log(JSON.stringify({files:'passed',address}));
}catch(error){await c.screenshot('files-failure').catch(()=>{});await writeFile(join(run.evidence,'file-native-failure.json'),JSON.stringify({error:error.stack,checkpoints,facts:await bridge('facts')},null,2));throw error}
finally{await bridge('clipboard',{text:initialClipboard});c.close()}

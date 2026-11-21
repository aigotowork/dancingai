/** Actual Code dirty/Untitled/Git adoption, independent public reads and bounded failure effects. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,cp} from 'node:fs/promises';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {createFileFeedbackReadRecipe} from '@dancingai/cli/current-files';
import {createFeedback} from '@dancingai/feedback/node';
import {run,bridge,connect,delay,enterComment} from './driver.mjs';
const c=await connect(),checkpoints=[];
let reader;
const commands=async(id,args=[])=>bridge('command',{id,args});
const until=async(check,label)=>{for(let n=0;n<150;n++){const result=await check();if(result)return result;await delay(100)}throw Error('Timed out '+label)};
async function checkpoint(id,expected){const facts=await bridge('facts');const layout=await c.evaluate(`({viewport:{width:innerWidth,height:innerHeight},focus:document.activeElement?.getAttribute('aria-label'),controls:[...document.querySelectorAll('[aria-label]')].filter(e=>e.getBoundingClientRect().width&&/评论|原材料|Git|意见/.test(e.getAttribute('aria-label'))).map(e=>({role:e.getAttribute('role'),label:e.getAttribute('aria-label')}))})`);await c.screenshot(id);checkpoints.push({id,expected,facts,layout,image:id+'.png'});await writeFile(join(run.evidence,'editor-adoption-checkpoints.json'),JSON.stringify(checkpoints,null,2));}
async function saved(address,body){await until(async()=>{const value=await reader.records.read(address);return value.items?.[0]?.record?.content===body&&value.items[0].record},body);const value=await reader.records.read(address);return value.items[0].record}
async function materials(address){const links=await reader.resources(address);assert.equal(links.ok,true);const rows=[];for(const item of links.value.items){assert.ok(item.address);const result=await reader.readResource(item.address,{owner:address});assert.equal(result.ok,true);assert.equal(result.value.state,'bytes');rows.push({address:item.address,source:result.value.resource.record.metadata.source,text:Buffer.from(result.value.bytes).toString('utf8'),digest:result.value.digest})}return rows}
async function openComparison(base,head){await bridge('answers',{values:[{index:0},{value:base},{...(base==='commit'?{value:'HEAD'}:{value:'sample.txt'})},...(base==='commit'?[{value:'sample.txt'}]:[]),{value:head},...(head==='commit'?[{value:'HEAD'}]:[]),{value:'sample.txt'},{value:'确认比较'}]});await commands('icomment.files.git.open');await until(async()=>(await c.evaluate('document.body.innerText')).includes('iComment Git'),'Git diff');}
try{
 reader=await createFeedback({storage: {kind: 'files'}, cwd:run.workspace,workspaceRoot:run.workspace,query:{index:'memory'}});
 const source=join(run.workspace,'sample.txt'),dirty='one\ndirty value\nlast\n';
 await bridge('source',{path:source,text:dirty,exact:'dirty value'});
 await commands('icomment.files.create');await enterComment(c,'Dirty original feedback.');
 const dirtyAddress='.icomments/comments.yaml#comments/c100';await saved(dirtyAddress,'Dirty original feedback.');
 const dirtyMaterials=await materials(dirtyAddress);assert.equal(dirtyMaterials[0].text,dirty);assert.equal(dirtyMaterials[0].source.dirty,true);assert.equal(await readFile(source,'utf8'),'one\nindex value\nlast\n');
 await checkpoint('adoption-dirty','Dirty selection and full original buffer saved; disk remains index value.');
 await bridge('answers',{values:[{index:0}]});await commands('icomment.files.originals');const originalUri=(await bridge('facts')).active;assert.equal((await bridge('document',{uri:originalUri})).text,dirty);
 const cli=fileURLToPath(new URL('../../../feedback-cli/dist/local/cli.js',import.meta.url));
 const cliRead=await promisify(execFile)(run.node,[cli,...createFileFeedbackReadRecipe({workspace:run.workspace,address:dirtyAddress}).argv]);assert.match(cliRead.stdout,/Dirty original feedback/);await writeFile(join(run.evidence,'adoption-cli-read.txt'),cliRead.stdout);
 await promisify(execFile)(run.node,[cli,'file','resource','export',dirtyMaterials[0].address,'--workspace',run.workspace,'--output',join(run.evidence,'cli-original.txt')]);assert.equal(await readFile(join(run.evidence,'cli-original.txt'),'utf8'),dirty);
 await bridge('untitled',{text:'Untitled original\nquote here\n',exact:'quote here'});await commands('icomment.files.create');await enterComment(c,'Untitled feedback.');
 const untitledAddress='.icomments/comments.yaml#comments/c101',untitled=await saved(untitledAddress,'Untitled feedback.');assert.equal(untitled.metadata.target.kind,'resource');const untitledMaterials=await materials(untitledAddress);assert.equal(untitledMaterials[0].source.untitled,true);assert.equal(untitledMaterials[0].text,'Untitled original\nquote here\n');
 await checkpoint('adoption-untitled','Untitled target is saved Resource; no invented file or Save As.');
 await bridge('source',{path:source,text:dirty,exact:'dirty value'});
 await openComparison('commit','working-tree');
 await bridge('answers',{values:[{value:'旧侧'},{index:0}]});await commands('icomment.files.git.comment');await enterComment(c,'Git old-side feedback.');
 const gitAddress='.icomments/comments.yaml#comments/c102';await saved(gitAddress,'Git old-side feedback.');const git=await materials(gitAddress);assert.equal(git.length,2);assert.equal(git[0].text,'one\nold value\nlast\n');assert.equal(git[1].text,dirty);assert.ok(git[0].source.commit);assert.equal(git[1].source.commit,null);assert.equal(git[0].source.hunk.oldRange.startLine,2);assert.equal(git[0].source.atomicPair,false);
 await commands('icomment.files.refresh');await until(async()=>(await bridge('facts')).threads.some(t=>t.comments.some(s=>s.includes('Git old-side feedback.'))&&t.range===undefined),'old quote unlocated in current');
 await commands('icomment.files.git.original');await until(async()=>(await c.evaluate('document.body.innerText')).includes('保存的 Git 原材料'),'saved Git pair');await checkpoint('adoption-git-original','Saved Git readonly diff preserves base/head, old hunk not falsely located in current text.');
 await bridge('source',{path:source,text:'one\nnew current text\nlast\n',exact:'new current text'});
 const reread=await materials(gitAddress);assert.deepEqual(reread,git);
 await openComparison('index','working-tree');await bridge('answers',{values:[{value:'新侧'},{index:0}]});await commands('icomment.files.git.comment');await enterComment(c,'Git index-to-buffer feedback.');
 const indexAddress='.icomments/comments.yaml#comments/c103';await saved(indexAddress,'Git index-to-buffer feedback.');const indexed=await materials(indexAddress);assert.equal(indexed.find(x=>x.source.kind==='index').text,'one\nindex value\nlast\n');assert.equal(indexed.find(x=>x.source.kind==='index').source.commit,null);
 // Mutable-input conflict after comparison open: no draft or write may occur.
 await openComparison('commit','working-tree');const before=(await bridge('facts')).threads.length;
 await bridge('editBuffer',{path:source,text:'one\nchanged after comparison\nlast\n'});
 await bridge('answers',{values:[{value:'新侧'},{index:0}]});await commands('icomment.files.git.comment');const conflict=await bridge('facts');assert.equal(conflict.threads.length,before);assert.ok(conflict.messages.some(x=>/变化|改变|changed|不再|版本/.test(x.message)));
 await checkpoint('adoption-conflict','Changed mutable source refuses capture before new draft/write.');
 // Lost result after actual resource commit: one import remains; native draft cannot replay.
 await writeFile(join(run.workspace,'unknown.txt'),'original disk\n');await bridge('source',{path:join(run.workspace,'unknown.txt'),text:'unknown original\n',exact:'unknown original'});await commands('icomment.files.create');await bridge('dropReply',{operation:'importMaterial'});await enterComment(c,'Unknown material feedback.');
 await until(async()=>(await bridge('facts')).threads.some(t=>t.label?.includes('未确认')),'unknown preserved');const unknown=await bridge('facts');assert.ok(unknown.threads.some(t=>t.comments.includes('Unknown material feedback.')));assert.equal(unknown.dropped.operation,'importMaterial');assert.equal(unknown.dropped.reply.value.ok,true);await bridge('threadCommand',{id:'icomment.files.comment.save',text:'Do not replay.'});assert.notEqual((await reader.records.read('.icomments/comments.yaml#comments/c104')).items?.[0]?.state,'valid');
 await checkpoint('adoption-unknown','Dropped successful import reply leaves original draft blocked; second explicit save cannot replay.');
 await mkdir(join(run.evidence,'workspace-copy'));await cp(run.workspace,join(run.evidence,'workspace-copy'),{recursive:true});
 await writeFile(join(run.evidence,'editor-adoption-result.json'),JSON.stringify({status:'passed',dirtyAddress,dirtyMaterials,untitledAddress,untitledMaterials,gitAddress,git,indexAddress,indexed,conflict,unknown,checkpoints:checkpoints.map(x=>x.id),limits:'Real Code original activation/native Comments/CDP typing and save, real Git API/filesystem/Node provider. Git pickers/modal answers are explicitly counted fixture substitutions. Conflict and IPC lost reply are injected conditions. CLI reads same record; Workbench surface acceptance is separate.'},null,2));
 console.log(JSON.stringify({adoption:'passed',evidence:run.evidence}));
}catch(error){await c.screenshot('adoption-failure').catch(()=>{});await writeFile(join(run.evidence,'editor-adoption-failure.json'),JSON.stringify({error:error.stack,facts:await bridge('facts'),checkpoints},null,2));throw error}
finally{await reader?.close();c.close()}

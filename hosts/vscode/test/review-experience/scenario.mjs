import assert from 'node:assert/strict';
import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {run,bridge,connect,delay,enterComment} from './driver.mjs';
const c=await connect(),checks=[];
const text=()=>c.evaluate('document.body.innerText');
async function waitFor(value){for(let n=0;n<80;n++){if((await text()).includes(value))return;await delay(100)}throw new Error('visible text missing: '+value)}
const save=async name=>c.screenshot(name);
const source=join(run.workspace,'docs/report.md');
const original='# Research report\n\n前😀 prefix\nselected 🦕 words\nsuffix 后😀\n\nContinue reading here.\n';
const facts=()=>bridge('facts');
const clickPick=label=>c.click('.quick-input-list .monaco-list-row',label);
async function typeComment(body){await enterComment(c,body,{save:false})}
try{
 assert.equal((await facts()).children.length,0);assert.equal((await facts()).documents.filter(d=>d.uri.startsWith('file:')).length,0);assert.equal((await facts()).messages.length,0);await save('01-idle');
 await bridge('source',{path:source,text:original,exact:'selected 🦕 words'});
 await c.click('[aria-label="Toggle Chat"]');await c.click('[aria-label="iComment"]');await waitFor('开始阅读与评论');await save('02-idle-sidebar');assert.equal((await facts()).children.length,0);
 await c.click('a','开始阅读与评论');await waitFor('当前范围');assert.equal((await facts()).children.length,1);assert.equal((await facts()).runtime.globalValue,undefined);await save('05-ready');checks.push('S1 visible sidebar -> automatic host Node discovery -> default workspace; idle starts no provider and no Node setting is written');
 // Native renderer-owned toolbar action, retaining the source selection when sidebar gains focus.
 const menu=[];
 await c.click('[aria-label="添加评论"]');
 await waitFor('保存评论');await save('07-native-input');const body='需要说明这里的结论。\n\n请补充样本与依据。';await typeComment(body);await save('08-native-body');await c.click('.monaco-button','保存评论');await waitFor('待处理');await delay(300);await save('09-native-saved');
 let state=await facts();assert.equal(state.messages.length,0);assert.equal(state.active,new URL('file://'+source).toString());
 const files=await readdir(join(run.workspace,'docs/.icomments'));assert.equal(files.length,1);const address='docs/.icomments/'+files[0];const record=await readFile(join(run.workspace,address),'utf8');assert.match(record,/exact: selected 🦕 words/);assert.ok(record.includes(body));assert.equal(await readFile(source,'utf8'),'# Research report\n\nOriginal disk text.\n');assert.equal(state.threads.at(-1).range[0]?.line??state.threads.at(-1).range.start?.line,3);
 checks.push('S2 visible native comment input/save retains dirty reversed emoji quote; source disk unchanged, source remains active, no success notification or repeated scope picker');
 // VSCode itself follows the user default comments.openView; close this native panel with its visible control to continue reading.
 if(await c.evaluate(`!!document.querySelector('[aria-label="Hide Panel (⌘J)"]')`))await c.click('[aria-label="Hide Panel (⌘J)"]');
 await c.click('.monaco-button','展开编辑');await waitFor('返回原文讨论');const long='长文补充：请说明研究方法。\n\n- 样本边界\n- 证据来源\n\n结论应能追溯。';await c.call('Input.insertText',{text:long});await save('10-long-editor');await c.click('.codelens-decoration a','返回原文');assert.equal((await facts()).active,new URL('file://'+source).toString());await save('11-long-return');
 await c.click('[aria-label="展开编辑"]');await delay(200);await c.click('.codelens-decoration a','保存评论');await waitFor('长文补充：请说明研究方法。');await delay(300);await save('12-long-saved');assert.equal((await facts()).active,new URL('file://'+source).toString());
 checks.push('S2 explicit native expand -> named Markdown long reply -> visible return -> reopen same draft -> CodeLens save returns to source and same discussion');
 const replyFile=join(run.temporary,'reply.txt');await writeFile(replyFile,'Agent 当前回复：已补充依据，等待人工核对。');const cli=join(run.evidence,'cli.json');const result=await promisify(execFile)(run.node,[new URL('../../../feedback-cli/dist/local/cli.js',import.meta.url).pathname,'file','--workspace',run.workspace,'reply',address,'--body-file',replyFile]);await writeFile(cli,result.stdout);assert.equal(JSON.parse(result.stdout).result.steps[0].result.ok,true);
 assert.match(await readFile(join(run.workspace,address),'utf8'),/status: open/);await c.click('[aria-label="刷新意见"]');await waitFor('Agent 当前回复');await save('13-cli-reply');
 await c.click('[aria-label="更新状态"]');await waitFor('已处理');await save('14-status-picker');await clickPick('已处理');await delay(500);await save('15-status-updated');assert.match(await readFile(join(run.workspace,address),'utf8'),/status: addressed/);checks.push('S3 actual independent CLI Response -> visible manual refresh -> current native replies -> explicit status picker; reply alone leaves status open');
 await writeFile(join(run.evidence,'scene-state.json'),JSON.stringify({checks,address,source,original,menu,record,facts:await facts()},null,2));
 console.log(JSON.stringify({stage:'S1-S3',checks,evidence:run.evidence}));
}catch(error){await save('failure').catch(()=>{});await writeFile(join(run.evidence,'failure.json'),JSON.stringify({error:error.stack,checks,facts:await facts()},null,2));throw error}finally{c.close()}

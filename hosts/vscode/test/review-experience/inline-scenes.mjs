import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {run,bridge,connect,delay,enterComment} from './driver.mjs';
const c=await connect(), path=join(run.workspace,'docs/report.md');
const observed=[];
async function until(check,label){for(let i=0;i<100;i++){const value=await check();if(value)return value;await delay(100)}throw new Error(`Timed out: ${label}`)}
async function commandPalette(title){await bridge('command',{id:'workbench.action.showCommands'});await c.call('Input.insertText',{text:title});await c.click('.quick-input-list .monaco-list-row',title);await delay(300)}
try{
 const before=await readFile(path,'utf8');
 await bridge('source',{path,text:'# Inline review\n\n原文尚未保存。保留七天的操作记录。\n',exact:'保留七天'});
 await commandPalette('添加评论');
 await until(async()=>{const facts=await bridge('facts');return facts.threads.some(t=>t.context==='inline-draft-separate')},'shared Markdown composer');
 await enterComment(c,'为什么是七天？',{save:false});
 await c.click('[aria-label="独立保存 ▾"]');
 await until(async()=>{const facts=await bridge('facts');return facts.threads.some(t=>t.context==='inline-draft')},'inline mode button');
 await c.click('[aria-label="文件内 ▾"]');
 await until(async()=>{const facts=await bridge('facts');return facts.threads.some(t=>t.context==='inline-draft-separate')},'separate mode button');
 await c.click('[aria-label="独立保存 ▾"]');
 await c.screenshot('inline-mode-switch-retains-body');
 await c.click('.editor-group-container.active .monaco-button','写入原文');
 const authored=await until(async()=>{const d=await bridge('document',{path});return d.text.includes('为什么是七天？')?d:null},'buffer write');
 assert.equal(authored.dirty,true);assert.equal(await readFile(path,'utf8'),before);
 const lines=authored.text.split('\n').filter(l=>l.startsWith('<!--'));assert.equal(lines.length,2);assert.match(lines[1],/reply=.*by="" \|  -->/);
 await c.screenshot('inline-authored-dirty');observed.push({scene:'create',modeRoundTripRetainedBody:true,dirty:true,lines,unchangedDisk:true});
 // Actual text editor undo/redo; source activation is a fixture seam, not menu evidence.
 await bridge('source',{path});await bridge('command',{id:'undo'});
 const undone=await bridge('document',{path});assert.ok(!undone.text.includes('<!-- icomment:'));assert.ok(undone.text.includes('原文尚未保存'));
 await bridge('command',{id:'redo'});await until(async()=> (await bridge('document',{path})).text.includes('<!-- icomment:'),'redo');
 await bridge('command',{id:'workbench.action.files.save'});
 assert.ok((await readFile(path,'utf8')).includes('为什么是七天？'));
 await until(async()=>{const f=await bridge('facts');return f.threads.some(t=>t.label?.includes('文件内')&&t.label.includes('已保存'))},'saved thread label');
 const parent=/id=([^ ]+)/.exec(lines[0])[1], placeholder=/id=([^ ]+)/.exec(lines[1])[1];
 await bridge('command',{id:'icomment.inline.open',args:[parent]});
 await until(()=>c.evaluate(`[...document.querySelectorAll('.editor-group-container.active .review-thread-reply-button, .editor-group-container.active .comment-form .monaco-editor')].some(e=>e.getBoundingClientRect().width>0)`),'reply input visible');
 await c.screenshot('inline-before-reply');
 await enterComment(c,'已补充容量估算。',{save:false});await c.click('.editor-group-container.active .monaco-button','写入回复');
 const replied=await until(async()=>{const d=await bridge('document',{path});return d.text.includes('已补充容量估算。')?d:null},'reply write');
 assert.equal(replied.text.split('\n').filter(l=>l.startsWith('<!--')).length,2);assert.ok(replied.text.includes(`id=${placeholder}`));assert.ok(!replied.text.includes('status=addressed'));
 await c.screenshot('inline-reply-template-filled');
 // Use real toolbar and picker for status.
 await c.click('[aria-label="更新状态"]');await c.click('.quick-input-list .monaco-list-row','已处理');
 await until(async()=> (await bridge('document',{path})).text.includes('status=addressed'),'status write');
 await bridge('source',{path});await bridge('command',{id:'workbench.action.files.save'});
 const saved=await readFile(path,'utf8');assert.ok(saved.includes('status=addressed'));observed.push({scene:'reply-status',placeholderReused:placeholder,saved});
 // An external agent edits the actual saved file. Refresh via the public read action.
 await writeFile(path,saved.replace('已补充容量估算。','Agent 外部改写回复。'));
 await until(async()=> (await bridge('document',{path})).text.includes('Agent 外部改写回复。'),'external reload');
 await bridge('command',{id:'icomment.inline.start'});await bridge('command',{id:'icomment.inline.open',args:[parent]});
 await until(async()=>{const f=await bridge('facts');return f.threads.some(t=>t.comments.includes('Agent 外部改写回复。'))},'external reply read');
 await c.screenshot('inline-external-reply');
 // A copied file with a long selection and a multiline draft exercises actual host composition.
 const other=join(run.workspace,'docs/other.md'), long='开头😀'+ '需要解释的材料。'.repeat(20)+'结束🚀';
 await bridge('source',{path:other,text:'# Long reference\n\n'+long+'\n',exact:long});
 await commandPalette('添加文件内评论');
 await until(()=>c.evaluate(`[...document.querySelectorAll('.editor-group-container.active .comment-form .monaco-editor')].some(e=>e.getBoundingClientRect().width>0)`),'long comment input');
 await c.click('[aria-label="展开编辑"]');
 await until(async()=> (await bridge('facts')).active?.startsWith('untitled:'),'native Markdown draft');
 await c.call('Input.insertText',{text:'第一段需要解释。\n\n第二段补充边界。'});
 await c.click('.codelens-decoration a','写入原文');
 const longDoc=await until(async()=>{const d=await bridge('document',{path:other});return d.text.includes('第一段需要解释。')?d:null},'long draft write');
 assert.ok(longDoc.text.includes('head='));assert.ok(longDoc.text.includes('tail='));assert.ok(!longDoc.text.includes('quote='));
 assert.equal(longDoc.text.split('<!-- icomment:').length-1,1);assert.ok(longDoc.text.includes('第一段需要解释。\n\n第二段补充边界。'));
 await until(async()=>{const facts=await bridge('facts');return facts.active===('file://'+other)},'return to original source after long draft');
 await c.screenshot('inline-long-reference-draft');
 observed.push({scene:'long-reference-draft',text:longDoc.text});
 await bridge('source',{path:other});await bridge('command',{id:'workbench.action.files.save'});
 // External malformed neighbor is readable as a diagnostic and disables writes.
 await writeFile(other,longDoc.text+'\n<!-- icomment:v1 id=broken head="only" | 坏引用 -->\n');
 await until(async()=> (await bridge('document',{path:other})).text.includes('id=broken'),'malformed file reload');
 await bridge('command',{id:'icomment.inline.start'});
 await c.screenshot('inline-malformed-diagnostic');
 const facts=await bridge('facts');assert.equal(facts.children.length,0);assert.equal(facts.runtime.globalValue,undefined);assert.deepEqual(facts.messages,[]);
 await writeFile(join(run.evidence,'inline-result.json'),JSON.stringify({observed,facts,limits:'Actual Code activation and native command-palette/Comments/status picker interaction. Source/selection, undo/redo/save and readback use explicit VSCode command/API seams. No installed user profile.'},null,2));
 console.log(JSON.stringify({inline:'passed',externalNodeChildren:0,templateId:placeholder}));
}catch(error){await c.screenshot('inline-failure').catch(()=>{});await writeFile(join(run.evidence,'inline-failure-facts.json'),JSON.stringify(await bridge('facts'),null,2));throw error;}finally{c.close()}

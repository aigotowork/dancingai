import assert from 'node:assert/strict';import {writeFile,readFile} from 'node:fs/promises';import {join} from 'node:path';import {run,bridge,connect,delay} from './driver.mjs';
const c=await connect();try{
 await c.key('p','KeyP',12);await c.call('Input.insertText',{text:'iComment: 选择评审范围'});await delay(200);await c.click('.quick-input-list .monaco-list-row','iComment: 选择评审范围');await c.screenshot('32-close-waiting-picker');
 const started=Date.now();assert.equal((await bridge('close')).ok,true);assert.ok(Date.now()-started<5000);const facts=await bridge('facts');assert.ok(facts.children.every(x=>x.exited&&x.code===0));assert.equal((await bridge('close')).ok,true);
 for(let i=0;i<50&&(await c.evaluate('document.body.innerText')).includes('选择本地目录…');i++)await delay(50);
 assert.ok(!(await c.evaluate('document.body.innerText')).includes('选择本地目录…'));await c.screenshot('33-closed');await writeFile(join(run.evidence,'close-state.json'),JSON.stringify({facts,closedWithinMs:Date.now()-started},null,2));
}finally{c.close()}

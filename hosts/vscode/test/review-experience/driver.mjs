import {readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
if(!process.env.REVIEW_RUN_FILE)throw new Error('Set REVIEW_RUN_FILE to this owned host run.json, or use acceptance.mjs.');
export const run=JSON.parse(await readFile(process.env.REVIEW_RUN_FILE,'utf8'));
export const delay=ms=>new Promise(r=>setTimeout(r,ms));
export async function bridge(kind,fields={}){const id=`${Date.now()}-${Math.random().toString(16).slice(2)}`,p=join(run.bridge,id);await writeFile(p+'.tmp',JSON.stringify({kind,...fields}));await rename(p+'.tmp',p+'.request.json');for(let n=0;n<1200;n++){try{const r=JSON.parse(await readFile(p+'.response.json','utf8'));if(r.error)throw new Error(r.error);return r.result}catch(e){if(e.code!=='ENOENT')throw e}await delay(50)}throw new Error('bridge timeout '+kind)}
export async function connect(){const targets=await fetch(`http://127.0.0.1:${run.port}/json/list`).then(r=>r.json());const target=targets.find(t=>t.type==='page'&&t.title.includes(run.id));if(!target)throw new Error('owned renderer not found '+JSON.stringify(targets));const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let n=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(new Error(JSON.stringify(m.error))):p.resolve(m.result)}};
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++n;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
 const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value};
 const click=async(selector,text)=>{
  let pos;
  for(let attempt=0;attempt<60;attempt++){
   pos=await evaluate(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>${text?`e.textContent.includes(${JSON.stringify(text)})`:'true'}&&e.getBoundingClientRect().width);if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
   if(pos)break;await delay(50);
  }
  if(!pos)throw new Error('missing visible element '+selector+' '+(text??''));
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...pos});
  await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...pos});await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...pos});await delay(250)
 };

 const key=async(key,code=key,modifiers=0)=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key,code,modifiers});await call('Input.dispatchKeyEvent',{type:'keyUp',key,code,modifiers})};
 const screenshot=async name=>{await delay(250);const r=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(run.evidence,name+'.png'),Buffer.from(r.data,'base64'));await writeFile(join(run.evidence,name+'.txt'),await evaluate('document.body.innerText'));};
 return {call,evaluate,click,key,screenshot,target,close:()=>ws.close()};
}

/** Enter into the active document's native thread, avoiding a different visible split editor. */
export async function enterComment(c,body,{save=true}={}){
 const selector='.editor-group-container.active .comment-form .monaco-editor';
 const collapsed=await c.evaluate(`(()=>{const e=[...document.querySelectorAll('.editor-group-container.active .review-thread-reply-button')].filter(e=>e.getBoundingClientRect().width>0).at(-1);if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 if(collapsed){await c.call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...collapsed});await c.call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...collapsed});}
 let focused=false;
 for(let attempt=0;attempt<80;attempt++){
  const pos=await c.evaluate(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(selector)})].filter(e=>e.getBoundingClientRect().width>0).at(-1);if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return{x:r.x+Math.min(100,r.width/2),y:r.y+Math.min(40,r.height/2)}})()`);
  if(pos){await c.call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...pos});await c.call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...pos});}
  await delay(50);
  focused=await c.evaluate(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(selector)})].filter(e=>e.getBoundingClientRect().width>0).at(-1);return !!e&&e.contains(document.activeElement)&&e.classList.contains('focused')})()`);
  if(focused)break;
 }
 if(!focused)throw Error('native comment editor did not acquire focus');
 await c.call('Input.insertText',{text:body});
 let observed=false;
 for(let attempt=0;attempt<80;attempt++){const facts=await bridge('facts');observed=facts.documents.some(d=>d.uri.startsWith('comment:')&&d.text===body);if(observed)break;await delay(50)}
 if(!observed)throw Error('native comment typing did not reach its text model');
 if(save){await c.evaluate(`[...document.querySelectorAll('.editor-group-container.active .monaco-button')].find(e=>e.textContent==='保存评论')?.scrollIntoView({block:'center'})`);await c.click('.editor-group-container.active .monaco-button','保存评论');await delay(300)}
}

/** Exact body association, visible pinned identity, named overview and late-read fencing. */
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const tooling=createRequire(new URL('../../../../../.tools/inspection-development/package.json',import.meta.url));
const {chromium,expect}=tooling('@playwright/test');
const {build}=createRequire(new URL('../../../../ui/package.json',import.meta.url))('esbuild');
const src=new URL('../../../src/overlay/',import.meta.url);
const bundle=await build({stdin:{contents:`export {createBrowserComponentExploration} from ${JSON.stringify(new URL('exploration/adapters.ts',src).pathname)};export {BrowserOverlaySurface} from ${JSON.stringify(new URL('browser/browser-overlay-surface.ts',src).pathname)};`,resolveDir:src.pathname},bundle:true,write:false,format:'esm',platform:'browser',alias:{'@dancingai/ui/dom':new URL('../../../../ui/src/dom/index.js',import.meta.url).pathname}});
const output=new URL(`../../.local/exploration-interaction-${Date.now()}/`,import.meta.url);await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true,channel:'chrome'}),page=await browser.newPage({viewport:{width:1100,height:760}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 await page.setContent('<style>body{margin:0}#subject{width:650px;height:680px;background:#fafcfb}#first{position:absolute;left:60px;top:100px;width:440px;height:120px;background:#def}#second{position:absolute;left:60px;top:390px;width:440px;height:120px;background:#def}#business{position:absolute;left:90px;top:290px}#panel{position:fixed;left:700px;top:60px;width:380px;z-index:2147483001;background:white}</style><main id="subject" data-node="app"><section id="first" data-node="first">First</section><button id="business">Business action in fragment gap</button><section id="second" data-node="second">Second</section></main><div id="panel" data-tool></div>');
 await page.addScriptTag({type:'module',content:bundle.outputFiles[0].text+'\nwindow.factories={createBrowserComponentExploration,BrowserOverlaySurface};'});await page.waitForFunction(()=>window.factories);
 await page.evaluate(()=>{
  window.reads=0;window.active=0;window.maxActive=0;window.hold=false;window.pending=[];window.clicked=0;window.selected=[];
  document.querySelector('#business').onclick=()=>window.clicked++;
  const components=[{id:'app',displayName:'App',childCount:2},{id:'group',parentId:'app',displayName:'Fragment group',childCount:2},{id:'wrapper',parentId:'app',displayName:'Coincident wrapper',childCount:0},{id:'first',parentId:'group',displayName:'First card',childCount:0},{id:'second',parentId:'group',displayName:'Second card',childCount:0}];
  const box=id=>document.querySelector(id).getBoundingClientRect().toJSON();
  window.pinned=new window.factories.BrowserOverlaySurface({document});window.pinned.highlightComponent({componentId:'app',label:'App',boxes:[box('#subject')]});
  window.explorer=window.factories.createBrowserComponentExploration({document,container:document.querySelector('#panel'),initialTechnical:true,selectedId:'app',selectedHighlight:'host',cancel(){},onSelect:id=>window.selected.push(id),isToolUiTarget:target=>target instanceof Element&&!!target.closest('[data-tool]'),
   readInventory:async()=>({components,truncated:false,boxes:[{componentId:'app',box:box('#subject')},{componentId:'wrapper',box:box('#subject')},{componentId:'group',box:{x:60,y:100,width:440,height:410},basis:'descendant-dom'},{componentId:'first',box:box('#first')},{componentId:'second',box:box('#second')}]}),
   readSummary:async componentId=>({componentId,state:['enabled: true'],events:['click']}),
   resolveNodeAtPoint:async point=>{window.reads++;window.active++;window.maxActive=Math.max(window.maxActive,window.active);const target=document.elementFromPoint(point.x,point.y)?.closest('[data-node]')?.dataset.node;try{if(window.hold)await new Promise(resolve=>window.pending.push(resolve));return target;}finally{window.active--;}}
  });window.explorer.setEnabled(true);
 });
 const root=page.locator('[data-dancingai-component-overview]'),panel=page.locator('#panel');await panel.getByRole('button',{name:'显示结构轮廓',exact:true}).click();await panel.getByRole('button',{name:'全部深度',exact:true}).click();await root.locator('[data-node-id="first"]').waitFor();
 await page.mouse.move(240,160);await expect(root.locator('.exploration-boundary[data-current] .exploration-label')).toHaveText('First card');await expect(root.getByRole('tooltip')).toBeVisible();
 await page.locator('#business').click();await expect.poll(()=>page.evaluate(()=>window.clicked)).toBe(1);await expect(root.locator('.exploration-boundary[data-current] .exploration-label')).toHaveText('App');
 const pinned=page.locator('[data-dancingai-overlay-label]');const pin=await pinned.boundingBox();assert.ok(pin.y>=0&&pin.y+pin.height<=760,'pinned identity at viewport top remains visible');
 await panel.getByRole('button',{name:'显示全部名称',exact:true}).click();await expect(root.locator('.exploration-label:visible')).toHaveCount(5);
 const labels=await root.locator('.exploration-label-line:visible').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().toJSON()));
 for(let i=0;i<labels.length;i++)for(let j=i+1;j<labels.length;j++){const a=labels[i],b=labels[j];assert.ok(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top,'overview names must not overlap');}
 assert.equal(await page.evaluate(()=>window.selected.length),0,'naming and hovering never select/capture');await page.screenshot({path:new URL('all-names.png',output).pathname});
 await panel.getByRole('button',{name:'仅显示当前名称',exact:true}).click();
 await page.evaluate(()=>window.hold=true);await page.mouse.move(220,150);await expect.poll(()=>page.evaluate(()=>window.pending.length)).toBe(1);
 await page.mouse.move(220,450);await page.mouse.move(250,450);await page.evaluate(()=>{window.hold=false;window.pending.splice(0).forEach(resolve=>resolve());});
 await expect(root.locator('.exploration-boundary[data-current] .exploration-label')).toHaveText('Second card');assert.equal(await page.evaluate(()=>window.maxActive),1);
  await page.evaluate(()=>window.hold=true);await page.mouse.move(220,155);await expect.poll(()=>page.evaluate(()=>window.pending.length)).toBe(1);
  await panel.getByRole('button',{name:'App',exact:true}).focus();await page.evaluate(()=>{window.hold=false;window.pending.splice(0).forEach(resolve=>resolve());});
  await expect(root.locator('.exploration-boundary[data-current] .exploration-label')).toHaveText('App');
 await page.evaluate(()=>window.hold=true);await page.mouse.move(230,150);await expect.poll(()=>page.evaluate(()=>window.pending.length)).toBe(1);await page.evaluate(()=>{window.explorer.setEnabled(false);window.pending.splice(0).forEach(resolve=>resolve());});
 await expect(root.locator('[data-node-id]')).toHaveCount(0);await expect(pinned).toBeVisible();assert.equal((await pinned.boundingBox()).y,pin.y);
 // Dense coincident owners must omit local overflow; tree focus must still reveal any omitted name.
 await page.evaluate(()=>{
  window.explorer.dispose();
  const components=Array.from({length:18},(_,i)=>({id:`dense-${i}`,displayName:`Dense ${i}`,childCount:0}));
  window.explorer=window.factories.createBrowserComponentExploration({document,container:document.querySelector('#panel'),initialTechnical:true,cancel(){},
   readInventory:async()=>({components,truncated:false,boxes:components.map(component=>({componentId:component.id,box:{x:200,y:200,width:320,height:220}}))}),
   readSummary:async componentId=>({componentId,state:[],events:[]})});window.explorer.setEnabled(true);
 });
 await panel.getByRole('button',{name:'显示全部名称',exact:true}).click();
 await expect(root.locator('.box')).toHaveCount(18);
 assert.ok(await root.locator('.exploration-label:visible').count()<18,'crowded overview omits names rather than sending them across the viewport');
 await expect(root.locator('.box[data-node-id="dense-17"] .exploration-label')).toBeHidden();
 await panel.getByRole('button',{name:'Dense 17',exact:true}).focus();
 await expect(root.locator('.box[data-node-id="dense-17"] .exploration-boundary[data-current] .exploration-label')).toBeVisible();
 const dense=await root.locator('.exploration-label-line:visible').evaluateAll(nodes=>nodes.map(element=>{
  const rect=element.getBoundingClientRect(),box=element.closest('.box').getBoundingClientRect();
  return {x:rect.x,y:rect.y,width:rect.width,height:rect.height,distance:Math.hypot(rect.x-box.x,rect.y-(box.y+2-rect.height))};
 }));
 for(const label of dense)assert.ok(label.distance<=2*(label.height+2)+0.1,'dense names stay within two rows of their owner');
 for(let i=0;i<dense.length;i++)for(const b of dense.slice(i+1)){const a=dense[i];assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y,'dense names do not overlap');}
 assert.deepEqual(errors,[]);await writeFile(new URL('result.json',output),JSON.stringify({passed:true,errors,pinned:pin,labels,dense,checks:['exact body association, including selected component','merged fragment gap preserves business click and resolves actual parent','five named overview labels including coincident wrappers do not overlap','one active lookup plus latest pointer, obsolete reply ignored','disable withdraws late hover without erasing independent pinned identity','dense coincident labels stay local and omitted labels remain available through tree focus']},null,2)+'\n');console.log(JSON.stringify({passed:true,evidence:output.pathname}));
}catch(error){await page.screenshot({path:new URL('failure.png',output).pathname});throw error;}finally{await browser.close();}

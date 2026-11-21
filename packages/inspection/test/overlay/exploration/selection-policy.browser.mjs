/** Selection/preview scenarios shared by Runtime and neutral DOM explorers. Run through test:exploration. */
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const tooling = createRequire(new URL('../../../../../.tools/inspection-development/package.json', import.meta.url));
const {chromium, expect} = tooling('@playwright/test');
const {build} = createRequire(new URL('../../../../ui/package.json', import.meta.url))('esbuild');
const src = new URL('../../../src/overlay/', import.meta.url);
const bundle = await build({stdin:{contents:`export {createBrowserComponentExploration,createBrowserStructureExploration} from ${JSON.stringify(new URL('exploration/adapters.ts',src).pathname)};export {BrowserOverlaySurface} from ${JSON.stringify(new URL('browser/browser-overlay-surface.ts',src).pathname)};`,resolveDir:src.pathname},bundle:true,write:false,format:'esm',platform:'browser',alias:{'@dancingai/ui/dom':new URL('../../../../ui/src/dom/index.js',import.meta.url).pathname}});
const output = new URL(`../../.local/selection-policy-${Date.now()}/`, import.meta.url); await mkdir(output,{recursive:true});
const browser = await chromium.launch({headless:true,channel:'chrome'});
const results=[];
try { for (const basis of ['runtime','dom-derived']) {
 const page = await browser.newPage({viewport:{width:1100,height:760}}), errors=[], checks=[];
 page.on('pageerror',e=>errors.push(e.message));
 try {
  await page.setContent('<style>body{margin:0}#app{width:640px;height:700px;background:#fafcfb}#group{position:absolute;left:50px;top:100px;width:500px;height:480px}#first{position:absolute;left:20px;top:30px;width:420px;height:180px;background:#def}#leaf{position:absolute;left:60px;top:65px;width:200px;height:50px;background:#adc}#second{position:absolute;left:20px;top:290px;width:420px;height:140px;background:#fed}#business{position:absolute;left:70px;top:600px}#tools{position:fixed;left:700px;top:40px;width:380px;max-height:700px;overflow:auto;z-index:2147483001;background:white}</style><main id="app" data-node="app"><section id="group" data-node="group"><article id="first" data-node="first">First<div id="leaf" data-node="leaf">Leaf</div></article><article id="second" data-node="second">Second</article></section><button id="business">Business</button></main><aside id="tools" data-tool><div id="details"></div><div id="compact"></div><div id="panel"></div></aside>');
  await page.addScriptTag({type:'module',content:bundle.outputFiles[0].text+'\nwindow.factories={createBrowserComponentExploration,createBrowserStructureExploration,BrowserOverlaySurface};'}); await page.waitForFunction(()=>window.factories);
  await page.evaluate(basis=>{
   // Reused component names must never become selection identity (two Card instances).
   const spec=[['app',undefined,'App'],['group','app','Group'],['first','group','Card'],['leaf','first','Leaf'],['second','group','Card']];
   const box=id=>document.getElementById(id).getBoundingClientRect().toJSON();
   window.confirmed=undefined;window.selections=[];window.references=[];window.clicked=0;window.hold=false;window.pending=[];window.active=0;window.maxActive=0;
   document.querySelector('#business').onclick=()=>window.clicked++;
   window.pinned=new window.factories.BrowserOverlaySurface({document});
   window.confirm=id=>{window.confirmed=id;document.querySelector('#details').textContent=id??'';if(id)window.pinned.highlightComponent({componentId:id,label:id,boxes:[box(id)]});else window.pinned.clear();window.explorer.setSelected(id);};
   const options={document,container:document.querySelector('#panel'),compactContainer:document.querySelector('#compact'),selectedHighlight:'host',initialTechnical:true,cancel(){},onSelect:id=>{window.selections.push(id);window.confirm(id);},onReference:id=>window.references.push(id),isToolUiTarget:target=>target instanceof Element&&!!target.closest('[data-tool]'),resolveNodeAtPoint:async point=>{const id=document.elementFromPoint(point.x,point.y)?.closest('[data-node]')?.dataset.node;window.active++;window.maxActive=Math.max(window.maxActive,window.active);try{if(window.hold)await new Promise(resolve=>window.pending.push(resolve));return id;}finally{window.active--;}}};
   if(basis==='runtime')window.explorer=window.factories.createBrowserComponentExploration({...options,readInventory:async()=>({components:spec.map(([id,parentId,displayName])=>({id,parentId,displayName,childCount:spec.filter(n=>n[1]===id).length})),boxes:spec.map(([id])=>({componentId:id,box:box(id)})),truncated:false}),readSummary:async componentId=>({componentId,state:['enabled: true'],events:['click']})});
   else window.explorer=window.factories.createBrowserStructureExploration({...options,readStructure:async()=>({basis:'dom-derived',gaps:[],truncated:false,nodes:spec.map(([id,parentId,label])=>({id,parentId,label,tag:label,provenance:'dom-derived',box:box(id)}))})});
   window.explorer.setEnabled(true);
  },basis);
  const root=page.locator('[data-dancingai-component-overview]'), panel=page.locator('#panel');
  await panel.getByRole('button',{name:'App',exact:true}).waitFor();
  const hovered=root.locator('.box[data-hover-node-id]');
  const assertSelection=async id=>{assert.equal(await page.evaluate(()=>window.confirmed),id);await expect(page.locator('#details')).toHaveText(id);await expect(page.locator(`[data-dancingai-component-id="${id}"] [data-dancingai-overlay-label]`)).toBeVisible();assert.equal(await root.locator('.box[data-emphasis]:not([data-host-selected])').count(),0,'Explorer must never paint another confirmed selection');};
  const assertPreview=async id=>{await expect(hovered).toHaveAttribute('data-node-id',id);const style=await hovered.evaluate(el=>({fill:getComputedStyle(el).backgroundColor,stroke:getComputedStyle(el).borderTopStyle,preview:el.hasAttribute('data-preview')}));assert.deepEqual(style,{fill:'rgba(0, 0, 0, 0)',stroke:'dashed',preview:true},'preview must visibly differ from confirmed selection');await expect(root.locator(`.box[data-node-id="${id}"] .exploration-label-role`)).toHaveText('预览');};
  // A host current target must not start alongside an unrelated ancestor union.
  await expect(root.locator('.box')).toHaveCount(0);
  await expect(panel.getByRole('button',{name:'显示结构轮廓',exact:true})).toHaveAttribute('aria-pressed','false');
  await page.evaluate(()=>window.confirm('first'));await assertSelection('first');
  await expect(root.locator('.box')).toHaveCount(0);
  await panel.getByRole('button',{name:'App',exact:true}).focus();await assertPreview('app');await assertSelection('first');
  await panel.getByRole('button',{name:'显示结构轮廓',exact:true}).focus();
  await expect(root.locator('.box')).toHaveCount(0);await assertSelection('first');
  await panel.locator('[data-tree-node-id="second"]').getByRole('button',{name:'Card',exact:true}).click();await assertSelection('second');
  await expect(root.locator('.box')).toHaveCount(0);
  checks.push('host target is the default, explicit row preview is transient, sibling confirmation never adds an ambient ancestor');
  await page.evaluate(()=>window.confirm(undefined));
  await panel.getByRole('button',{name:'显示结构轮廓',exact:true}).click();
  await root.locator('[data-node-id="app"]').waitFor();
  checks.push('explicit structure observation restores overview without changing host selection');
  // The original failure: at depth one the exact child was silently promoted to App.
  await page.mouse.move(400,280);await expect(hovered).toHaveAttribute('data-node-id','first');await assertPreview('first'); checks.push('coarse depth preserves exact identity without a selection');
  await page.evaluate(()=>window.confirm('first'));await assertSelection('first');await expect(hovered).toHaveCount(0);
  await page.mouse.move(10,690);await expect.poll(()=>page.evaluate(()=>window.active)).toBe(0);await page.waitForTimeout(100);await expect(hovered).toHaveCount(0);await assertSelection('first');checks.push('automatic ancestor background cannot compete with selected child');
  await page.mouse.move(400,470);await assertPreview('second');await assertSelection('first');
  await page.screenshot({path:new URL(`${basis}-sibling.png`,output).pathname});checks.push('sibling preview distinct, selected roots/details stable');
  await panel.locator('[data-tree-node-id="second"]').getByRole('button',{name:'Card',exact:true}).click();await assertSelection('second');
  await page.evaluate(()=>window.confirm('first'));checks.push('same-named sibling instances select by supplied identity');
  await page.mouse.move(220,220);await assertPreview('leaf');await assertSelection('first');checks.push('exact descendant below painted depth remains semantic');
  const selected=await page.evaluate(()=>window.selections.length);
  await panel.getByRole('button',{name:'App',exact:true}).focus();await assertPreview('app');await assertSelection('first');checks.push('explicit keyboard ancestor preview remains available');
  await panel.getByRole('button',{name:'App',exact:true}).click();await assertSelection('app');assert.equal(await page.evaluate(()=>window.selections.length),selected+1);checks.push('explicit ancestor selection still confirms through host');
  await page.evaluate(()=>window.confirm('first'));
  // A point response captured before a newer intent must never restore that old target.
  const pending=async()=>{await page.mouse.move(1090,740);await page.evaluate(()=>window.hold=true);await page.mouse.move(400,470);await expect.poll(()=>page.evaluate(()=>window.pending.length)).toBe(1);};
  const release=async()=>{await page.evaluate(()=>{window.hold=false;window.pending.splice(0).forEach(resolve=>resolve());});await expect.poll(()=>page.evaluate(()=>window.active)).toBe(0);};
  for(const intent of ['selection','reconfirmation','focus','depth','filter','compact']){
   await pending();
   if(intent==='selection')await page.evaluate(()=>window.confirm('leaf'));
   if(intent==='reconfirmation')await page.evaluate(()=>window.confirm('first'));
   if(intent==='focus')await page.evaluate(()=>window.explorer.focus('first'));
   if(intent==='depth')await page.evaluate(()=>document.querySelector('#panel [aria-label="深度 +"]').click());
   if(intent==='filter')await page.evaluate(()=>document.querySelector('#panel [aria-label="只看业务 / 布局"],#panel [aria-label="只看语义节点"]').click());
   if(intent==='compact')await page.evaluate(()=>window.explorer.setCompact(true));
   await release();await expect(hovered).toHaveCount(0);await assertSelection(await page.evaluate(()=>window.confirmed));
   await page.evaluate(()=>{window.explorer.setCompact(false);window.explorer.focus(undefined);window.confirm('first');});
   checks.push(`late point result rejected after ${intent}`);
  }
  await panel.getByRole('button',{name:'显示全部名称',exact:true}).click();await assertSelection('first');
  await root.locator('.box[data-node-id="app"] .exploration-label').focus();await assertPreview('app');await assertSelection('first');
  await panel.getByRole('button',{name:'仅显示当前名称',exact:true}).click();
  checks.push('named-label keyboard preview uses the same subordinate role');
  await page.locator('#business').click();assert.equal(await page.evaluate(()=>window.clicked),1);await assertSelection('first');checks.push('names are presentation-only, business clicks pass through');
  await page.mouse.move(400,470);await assertPreview('second');await page.mouse.move(750,50);await expect(hovered).toHaveCount(0);await assertSelection('first');
  await page.mouse.move(400,470);await assertPreview('second');await page.evaluate(()=>document.dispatchEvent(new PointerEvent('pointerleave')));await expect(hovered).toHaveCount(0);await assertSelection('first');checks.push('tool/leave clear transient preview only');
  await pending();await page.evaluate(()=>window.explorer.setEnabled(false));await release();await expect(root.locator('[data-node-id]')).toHaveCount(0);await assertSelection('first');
  await page.evaluate(()=>window.explorer.setEnabled(true));
  await panel.getByRole('button',{name:'隐藏结构轮廓',exact:true}).click();
  await expect(root.locator('.box')).toHaveCount(0);await assertSelection('first');
  await page.evaluate(()=>{window.explorer.setEnabled(false);window.explorer.setEnabled(true);});
  await panel.getByRole('button',{name:'App',exact:true}).waitFor();
  await expect(root.locator('.box')).toHaveCount(0);
  await expect(panel.getByRole('button',{name:'显示结构轮廓',exact:true})).toHaveAttribute('aria-pressed','false');
  await assertSelection('first');checks.push('turning overview off and re-enabling retains target-only preference and independent current paint');
  await page.evaluate(()=>window.explorer.dispose());await expect(root).toHaveCount(0);await assertSelection('first');checks.push('withdrawal/disposal reject stale work and preserve native selection');
  assert.equal(await page.evaluate(()=>window.maxActive),1);assert.deepEqual(await page.evaluate(()=>window.references),[]);assert.deepEqual(errors,[]);
  results.push({basis,checks,errors});
 }catch(error){await page.screenshot({path:new URL(`${basis}-failure.png`,output).pathname});await writeFile(new URL('failure.json',output),JSON.stringify({basis,error:String(error),checks,errors},null,2));throw error;}finally{await page.close();}
}
 await writeFile(new URL('result.json',output),JSON.stringify({passed:true,results},null,2)+'\n');console.log(JSON.stringify({passed:true,evidence:output.pathname,results}));
}finally{await browser.close();}

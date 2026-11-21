/** Source-only closed-root interaction probe; no subject mutation port is supplied. */
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const tooling=createRequire(new URL('../../../../.tools/inspection-development/package.json',import.meta.url));
const ui=createRequire(new URL('../../../ui/package.json',import.meta.url));
const {chromium}=tooling('@playwright/test'),{build}=ui('esbuild');
const evidence=process.env.CSS_VISUAL_EVIDENCE_DIR??`/tmp/css-visual-controls-${Date.now()}`;
await mkdir(evidence,{recursive:true});
const bundle=await build({stdin:{contents:`
import {valueControl,advancedControl} from './css-workspace/controls.js';
import {propertyTool} from './css-workspace/values.js';
import {cssWorkspaceStyles} from './css-workspace/layouts/workspace.js';
import {cssVisualControlStyles} from './css-workspace/visual/controls-styles.js';
import {uiStyles} from '../../../ui/src/styles/install.js';
window.api={valueControl,advancedControl,propertyTool,cssWorkspaceStyles,cssVisualControlStyles,uiStyles};
`,resolveDir:fileURLToPath(new URL('../../src/overlay/',import.meta.url))},bundle:true,write:false,format:'esm',platform:'browser',alias:{'@dancingai/ui/dom':fileURLToPath(new URL('../../../ui/src/dom/index.js',import.meta.url))}});
const browser=await chromium.launch({headless:true,channel:'chrome'});
const context=await browser.newContext({viewport:{width:900,height:820},hasTouch:true});
const page=await context.newPage();page.setDefaultTimeout(5000);
const errors=[],checkpoints=[],checks=[];page.on('pageerror',error=>errors.push(error.message));
const state=fn=>page.evaluate(fn);
async function handle(selector){return page.evaluateHandle(selector=>window.root.querySelector(selector),selector);}
async function click(selector){const item=await handle(selector);assert(item.asElement(),selector);await item.asElement().click();await item.dispose();}
async function fill(label,value){const item=await handle(`[aria-label="${label}"]`);await item.asElement().fill(value);await item.dispose();}
async function choose(label,value){const item=await handle(`select[aria-label="${label}"]`);await item.asElement().selectOption(value);await item.dispose();}
async function mount(name,value,siblings=[]){await page.evaluate(({name,value,siblings})=>window.mount(name,value,siblings),{name,value,siblings});}
async function shot(id){
  checkpoints.push(await page.evaluate(id=>({id,time:performance.now(),property:window.property,changes:[...window.changes],localAnimations:window.root.querySelector('.css-editor').getAnimations({subtree:true}).map(animation=>({state:animation.playState,target:animation.effect?.target?.className})),values:Array.from(window.root.querySelectorAll('input,select,textarea'),node=>({label:node.getAttribute('aria-label'),value:node.value,disabled:node.disabled})),subjectStyle:document.querySelector('#subject').getAttribute('style')}),id));
  await page.screenshot({path:path.join(evidence,`${id}.png`)});
}
async function check(id,action){await action();checks.push(id);}
try {
  await page.setContent('<main id="subject" style="width:72%;display:flex;transition:none">Subject remains unchanged</main><div id="tool"></div>');
  await page.addScriptTag({type:'module',content:bundle.outputFiles[0].text});await page.waitForFunction(()=>window.api);
  await state(()=>{
    window.root=document.querySelector('#tool').attachShadow({mode:'closed'});window.cleanups=[];window.changes=[];window.mediaListeners=0;
    const nativeMatch=window.matchMedia.bind(window);
    window.matchMedia=query=>{const media=nativeMatch(query),add=media.addEventListener.bind(media),remove=media.removeEventListener.bind(media);media.addEventListener=(type,listener,...args)=>{if(type==='change')window.mediaListeners++;return add(type,listener,...args);};media.removeEventListener=(type,listener,...args)=>{if(type==='change')window.mediaListeners--;return remove(type,listener,...args);};return media;};
    const style=document.createElement('style');style.textContent=window.api.uiStyles+window.api.cssWorkspaceStyles+window.api.cssVisualControlStyles+':host{position:fixed;inset:12px 12px 12px auto;width:min(370px,calc(100vw - 24px));font-family:system-ui;background:white;color:#0f172a}.css-workspace{overflow:auto;height:100%;padding:8px;box-sizing:border-box}.css-workspace .css-editor{display:block;position:static;width:100%;max-width:100%;max-height:none;overflow:visible;padding:0}.probe-title{font-size:14px;margin:0 0 8px}';window.root.append(style);
    window.workspace=document.createElement('section');window.workspace.className='css-workspace';window.root.append(window.workspace);
    window.close=()=>{for(const cleanup of window.cleanups)cleanup();window.cleanups=[];window.workspace.replaceChildren();};
    window.mount=(name,value,siblings=[])=>{
      window.close();window.property=name;window.changes=[];
      const panel=document.createElement('section');panel.className='css-editor';const title=document.createElement('h2');title.className='probe-title';title.textContent=name;panel.append(title);
      const row={name,value},change=next=>window.changes.push(next);
      panel.append(window.api.valueControl(document,row,value,change,window.api.propertyTool(name),cleanup=>window.cleanups.push(cleanup),()=>siblings));
      panel.append(window.api.advancedControl(document,row,value,change,()=>{}));window.workspace.append(panel);
    };
  });
  const original=await state(()=>document.querySelector('#subject').getAttribute('style'));
  await check('width outlier retained, range expands, numeric is unbounded',async()=>{
    await mount('width','2400px');assert.deepEqual(await state(()=>window.changes),[]);
    assert.deepEqual(await state(()=>({value:window.root.querySelector('input[type=number]').value,max:window.root.querySelector('input[type=number]').max,range:Number(window.root.querySelector('input[type=range]').max)>2400})),{value:'2400',max:'',range:true});
    await fill('width 数值','12500');assert.equal(await state(()=>window.changes.at(-1)),'12500px');assert(Number(await state(()=>window.root.querySelector('input[type=range]').max))>12500);
    await shot('width-outlier');
  });
  await check('unit-preserving pointer and keyboard scalar editing; explicit range expansion',async()=>{
    await mount('width','12rem');const range=await handle('input[type=range]'),rect=await range.asElement().boundingBox();await page.mouse.move(rect.x+rect.width*.35,rect.y+rect.height/2);await page.mouse.down();await page.mouse.move(rect.x+rect.width*.7,rect.y+rect.height/2,{steps:8});await page.mouse.up();await range.dispose();assert.match(await state(()=>window.changes.at(-1)),/rem$/);
    const previous=await state(()=>({value:window.changes.at(-1),max:Number(window.root.querySelector('input[type=range]').max),count:window.changes.length}));await click('[aria-label="width 扩大拖动范围"]');assert.equal(await state(()=>Number(window.root.querySelector('input[type=range]').max)),previous.max*2);assert.equal(await state(()=>window.changes.length),previous.count);
    await mount('height','180%');const scalar=await handle('input[type=range]');await scalar.asElement().focus();await page.keyboard.press('ArrowRight');await scalar.dispose();assert.match(await state(()=>window.changes.at(-1)),/%$/);await choose('height 单位','em');assert.match(await state(()=>window.changes.at(-1)),/em$/);
    await mount('margin-left','-8px');assert(Number(await state(()=>window.root.querySelector('input[type=range]').min))<0);await fill('margin-left 数值','-90');assert.equal(await state(()=>window.changes.at(-1)),'-90px');
    for(const name of ['border-top-width','border-top-left-radius']){await mount(name,'6px');assert.equal(await state(()=>window.root.querySelector('input[type=range]').min),'0');}
  });
  await check('expressions, two-axis radii and complex easing never project a draft',async()=>{
    for(const [name,value] of [['width','calc(100% - var(--gap))'],['border-top-left-radius','10px 20%'],['transition-timing-function','steps(4, jump-start), ease-in']]){
      await mount(name,value);assert.deepEqual(await state(()=>window.changes),[]);assert.equal(await state(()=>window.root.querySelector('textarea').value),value);
      if(name!=='transition-timing-function')assert.equal(await state(()=>window.root.querySelector('input[type=range]')),null);
    }
  });
  await check('visual layout uses real CSS, keyboard selection and local animated rearrangement',async()=>{
    await mount('flex-direction','row');const selected=await handle('[role=radio][aria-checked=true]');await selected.asElement().focus();await page.keyboard.press('ArrowRight');await selected.dispose();
    assert.equal(await state(()=>window.root.activeElement.dataset.value),'row-reverse');assert.equal(await state(()=>window.changes.at(-1)),'row-reverse');
    await click('[role=radio][data-value=column]');assert.equal(await state(()=>window.root.querySelector('select').value),'column');
    assert.equal(await state(()=>getComputedStyle(window.root.querySelector('.css-visual-layout>.css-visual-stage .css-visual-layout-subject')).flexDirection),'column');
    assert(await state(()=>window.root.querySelector('.css-editor').getAnimations({subtree:true}).length)>0);
    await page.waitForFunction(()=>window.root.querySelector('.css-editor').getAnimations({subtree:true}).every(animation=>animation.playState==='finished'));
    const positions=await state(()=>Array.from(window.root.querySelectorAll('.css-visual-layout>.css-visual-stage .css-visual-layout-item'),node=>({x:node.getBoundingClientRect().x,y:node.getBoundingClientRect().y})));assert.equal(positions[0].x,positions[1].x);assert(positions[1].y>positions[0].y);await shot('layout-column');
    await mount('display','flex');await click('[role=radio][data-value=grid]');assert.equal(await state(()=>getComputedStyle(window.root.querySelector('.css-visual-layout>.css-visual-stage .css-visual-layout-subject')).display),'grid');await shot('layout-grid-moving');
    await page.waitForFunction(()=>window.root.querySelector('.css-editor').getAnimations({subtree:true}).every(animation=>animation.playState==='finished'));
    const grid=await state(()=>Array.from(window.root.querySelectorAll('.css-visual-layout>.css-visual-stage .css-visual-layout-item'),node=>({x:node.getBoundingClientRect().x,y:node.getBoundingClientRect().y})));assert(grid[1].x>grid[0].x);assert.equal(grid[1].y,grid[0].y);assert(grid[2].y>grid[0].y);await shot('layout-grid');
    await mount('align-items','center',[{name:'display',value:'grid'},{name:'justify-content',value:'end'}]);assert.equal(await state(()=>getComputedStyle(window.root.querySelector('.css-visual-layout>.css-visual-stage .css-visual-layout-subject')).display),'grid');
    const count=await state(()=>window.changes.length);await click('.css-visual-demo-modes button:first-child');assert.equal(await state(()=>window.changes.length),count);
    await page.waitForFunction(()=>window.root.querySelector('.css-editor').getAnimations({subtree:true}).every(animation=>animation.playState==='finished'));await shot('alignment-tiles');
    await mount('align-items','center',[{name:'display',value:'grid'},{name:'grid-template-columns',value:'1fr'},{name:'grid-template-rows',value:'repeat(4, 1fr)'}]);
    const oneColumn=await state(()=>Array.from(window.root.querySelectorAll('.css-visual-layout>.css-visual-stage .css-visual-layout-item'),node=>({x:node.getBoundingClientRect().x,y:node.getBoundingClientRect().y})));assert.equal(oneColumn[0].x,oneColumn[1].x);assert(oneColumn[1].y>oneColumn[0].y);
  });
  await check('display tiles distinguish stacked block, inline flow, width-bearing inline-block, flex and grid',async()=>{
    await mount('display','block');
    const tiles=await state(()=>Object.fromEntries(['block','inline','inline-block','flex','grid'].map(value=>[value,Array.from(window.root.querySelectorAll(`[role=radio][data-value="${value}"] .css-visual-layout-item`),node=>({x:node.getBoundingClientRect().x,y:node.getBoundingClientRect().y}))])));
    assert.equal(tiles.block[0].x,tiles.block[1].x);assert(tiles.block[1].y>tiles.block[0].y);
    for(const value of ['inline','flex']){assert(tiles[value][1].x>tiles[value][0].x);assert.equal(tiles[value][0].y,tiles[value][3].y);}
    for(const value of ['inline-block','grid']){assert(tiles[value][1].x>tiles[value][0].x);assert.equal(tiles[value][0].y,tiles[value][1].y);assert(tiles[value][2].y>tiles[value][0].y);}
    for(const value of ['inline','inline-block']){
      await click(`[role=radio][data-value="${value}"]`);await page.waitForFunction(()=>window.root.querySelector('.css-editor').getAnimations({subtree:true}).every(animation=>animation.playState==='finished'));
      const demo=await state(()=>{const subject=window.root.querySelector('.css-visual-layout>.css-visual-stage .css-visual-layout-subject');return {display:getComputedStyle(subject).display,items:Array.from(subject.children,node=>({x:node.getBoundingClientRect().x,y:node.getBoundingClientRect().y}))};});assert.equal(demo.display,value);
      if(value==='inline')assert.equal(demo.items[0].y,demo.items[3].y);else assert(demo.items[2].y>demo.items[0].y);
      await shot(`display-${value}`);
    }
  });
  await check('border style tiles are selected, touch-operable and retain a synchronized select fallback',async()=>{
    await mount('border-top-style','solid');const tile=await handle('[role=radio][data-value=double]');await tile.asElement().tap();await tile.dispose();assert.equal(await state(()=>window.changes.at(-1)),'double');
    assert.equal(await state(()=>window.root.querySelector('[data-value=double]').getAttribute('aria-checked')),'true');
    assert.equal(await state(()=>getComputedStyle(window.root.querySelector('.css-visual-layout>.css-visual-stage .css-visual-layout-subject')).borderTopStyle),'double');await shot('border-style-tiles');
    await click('.css-visual-select-fallback summary');await choose('border-top-style','dashed');assert.equal(await state(()=>window.root.querySelector('[data-value=dashed]').getAttribute('aria-checked')),'true');
  });
  await check('Bézier mouse drag, keyboard and numeric fallback preserve legal x and unbounded y',async()=>{
    await mount('transition-timing-function','cubic-bezier(.25, -.4, .7, 1.4)');assert.deepEqual(await state(()=>window.changes),[]);await shot('easing-initial-overshoot');
    const point=await handle('[data-handle="1"]'),rect=await point.asElement().boundingBox();await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await page.mouse.down();await page.mouse.move(rect.x+45,rect.y-20,{steps:8});assert(await state(()=>{const p=window.root.querySelector('[data-handle="1"]');return p.hasPointerCapture(1);}));await page.mouse.up();await point.dispose();assert.match(await state(()=>window.changes.at(-1)),/^cubic-bezier/);
    const second=await handle('[data-handle="2"]');await second.asElement().focus();await page.keyboard.press('Shift+ArrowUp');await second.dispose();assert(Number(await state(()=>window.root.querySelector('[aria-label="transition-timing-function y2"]').value))>1);
    await fill('transition-timing-function y1','-2.35');assert.match(await state(()=>window.changes.at(-1)),/-2\.35/);await fill('transition-timing-function x1','1.5');assert(!/1\.5,/.test(await state(()=>window.changes.at(-1))));
    await fill('transition-timing-function x1','.3');await shot('easing-dragged');
  });
  await check('local motion has independent endpoints, cancels on reduced motion and never animates subject',async()=>{
    await mount('transition-timing-function','ease-out');await click('[aria-label="transition-timing-function 播放"]');assert.equal(await state(()=>window.root.querySelector('.css-visual-easing').dataset.motionState),'playing');assert.equal(await state(()=>document.querySelector('#subject').getAnimations().length),0);await shot('easing-playing');
    await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>window.root.querySelector('.css-visual-easing').dataset.motionState==='reduced-motion');assert.equal(await state(()=>window.root.querySelector('.css-editor').getAnimations({subtree:true}).length),0);
    await click('[aria-label="transition-timing-function 起点"]');assert.equal(await state(()=>window.root.querySelector('.css-visual-motion-dot').style.transform),'translateX(0px)');await click('[aria-label="transition-timing-function 播放"]');assert.equal(await state(()=>window.root.querySelector('.css-visual-easing').dataset.motionState),'reduced-motion');await shot('easing-reduced-motion');
    await mount('flex-direction','row');await click('[role=radio][data-value=column]');assert.equal(await state(()=>window.root.querySelector('.css-editor').getAnimations({subtree:true}).length),0);await page.emulateMedia({reducedMotion:'no-preference'});
  });
  await check('native touch pointer drag and close during captured pointer have deterministic teardown',async()=>{
    await page.setViewportSize({width:390,height:820});await mount('transition-timing-function','ease');const point=await handle('[data-handle="1"]'),rect=await point.asElement().boundingBox();await point.dispose();const cdp=await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:rect.x+rect.width/2,y:rect.y+rect.height/2}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:rect.x+rect.width/2+40,y:rect.y+rect.height/2-15}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});assert.match(await state(()=>window.changes.at(-1)),/^cubic-bezier/);await shot('easing-touch-390');
    const next=await handle('[data-handle="1"]'),area=await next.asElement().boundingBox();await next.dispose();await page.mouse.move(area.x+area.width/2,area.y+area.height/2);await page.mouse.down();await state(()=>{window.closedPoint=window.root.querySelector('[data-handle="1"]');window.closedCount=window.changes.length;window.close();});await page.mouse.move(25,25);await page.mouse.up();assert.equal(await state(()=>window.changes.length===window.closedCount),true);assert.equal(await state(()=>window.closedPoint.hasPointerCapture(1)),false);assert.equal(await state(()=>window.mediaListeners),0);await cdp.detach();
  });
  await check('320/390/480px controls remain within the viewport without horizontal overflow',async()=>{
    for(const width of [320,390,480]){await page.setViewportSize({width,height:820});for(const name of ['border-top-style','transition-timing-function','width']){await mount(name,name==='width'?'120px':name.includes('timing')?'ease':'solid');assert.equal(await state(()=>{const panel=window.root.querySelector('.css-editor'),bounds=panel.getBoundingClientRect();return bounds.left>=0&&bounds.right<=innerWidth&&panel.scrollWidth<=panel.clientWidth+1;}),true);await shot(`${name}-${width}`);}}
  });
  assert.equal(await state(()=>document.querySelector('#subject').getAttribute('style')),original);await state(()=>window.close());assert.equal(await state(()=>window.mediaListeners),0);assert.deepEqual(errors,[]);
  await writeFile(path.join(evidence,'result.json'),JSON.stringify({status:'pass',browser:browser.version(),checks,checkpoints,errors,limitations:['Isolated source controls in a closed ShadowRoot, not final Page/MV3 artifacts.','Chromium mouse/keyboard and CDP touch, not physical touch hardware or other browsers.','Numeric/keyboard semantics checked; screen-reader speech and OS-native dialogs not covered.']},null,2));console.log('PASS visual CSS controls',evidence);
}catch(error){await writeFile(path.join(evidence,'failure.json'),JSON.stringify({message:error.message,stack:error.stack,checks,checkpoints,errors},null,2));await page.screenshot({path:path.join(evidence,'failure.png')});console.error('Evidence',evidence);throw error;}
finally{await browser.close();}

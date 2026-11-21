/** Readable previews: real closed-root pointer/keyboard/touch, geometry and cleanup. Source only. */
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const tool=createRequire(new URL('../../../../.tools/inspection-development/package.json',import.meta.url));
const {chromium}=tool('@playwright/test');
const ui=createRequire(new URL('../../../ui/package.json',import.meta.url)),{build}=ui('esbuild');
const bundle=await build({stdin:{contents:`
import {createBrowserCssWorkspace} from './css-workspace/browser.js';
import {createValueSample} from './css-workspace/samples.js';
window.api={createBrowserCssWorkspace,createValueSample};`,resolveDir:fileURLToPath(new URL('../../src/overlay/',import.meta.url))},bundle:true,write:false,format:'esm',platform:'browser',alias:{'@dancingai/ui/dom':fileURLToPath(new URL('../../../ui/src/dom/index.js',import.meta.url)),'@dancingai/ui/styles':fileURLToPath(new URL('../../../ui/src/styles/install.js',import.meta.url))}});
const evidence=new URL(`../../../../products/.controller/context-workspace/evidence/css-editing/enlarged-${Date.now()}/`,import.meta.url);await mkdir(evidence,{recursive:true});
const browser=await chromium.launch({headless:true,channel:'chrome'}),page=await browser.newPage({viewport:{width:1000,height:760},hasTouch:true});page.setDefaultTimeout(6000);
const errors=[],checkpoints=[];page.on('pageerror',error=>errors.push(error.message));
const evaluate=(fn,arg)=>page.evaluate(fn,arg);
async function handle(selector){const result=await page.evaluateHandle(selector=>window.shadow.querySelector(selector),selector);assert(result.asElement(),`missing ${selector}`);return result.asElement();}
async function sample(name){const result=await page.evaluateHandle(name=>Array.from(window.shadow.querySelectorAll('.css-row')).find(row=>row.firstElementChild.textContent===name)?.querySelector('.css-value-sample'),name);assert(result.asElement(),`missing sample ${name}`);return result.asElement();}
async function named(name){const result=await page.evaluateHandle(name=>Array.from(window.shadow.querySelectorAll('button')).find(node=>node.getAttribute('aria-label')===name||node.textContent===name),name);assert(result.asElement(),`missing action ${name}`);return result.asElement();}
async function opened(){await page.waitForFunction(()=>{const panel=window.shadow.querySelector('.css-sample-popover:popover-open');return panel?.dataset.huiPlacement&&getComputedStyle(panel).visibility==='visible';});}
async function closed(){await page.waitForFunction(()=>!window.shadow.querySelector('.css-sample-popover:popover-open'));}
async function capture(id){checkpoints.push(await evaluate(id=>{
  const panel=window.shadow.querySelector('.css-sample-popover:popover-open')??window.shadow.querySelector('.css-editor:popover-open'),specimen=panel?.querySelector('.css-value-preview'),subject=specimen?.querySelector('.css-sample-subject'),css=subject&&getComputedStyle(subject);
  const rect=node=>{const r=node?.getBoundingClientRect();return r&&{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
  return {id,time:performance.now(),viewport:{width:innerWidth,height:innerHeight},active:window.shadow.activeElement?.getAttribute('aria-label'),panel:rect(panel),specimen:rect(specimen),subject:rect(subject),pinned:panel?.dataset.pinned,aria:panel&&{role:panel.getAttribute('role'),label:panel.getAttribute('aria-label')},styles:css&&{borderTopWidth:css.borderTopWidth,borderTopStyle:css.borderTopStyle,borderTopColor:css.borderTopColor,borderTopLeftRadius:css.borderTopLeftRadius,fontFamily:css.fontFamily,fontSize:css.fontSize,display:css.display},subjectPageStyle:document.querySelector('#subject').getAttribute('style')};
},id));await page.screenshot({path:fileURLToPath(new URL(`${id}.png`,evidence))});}
try{
  await page.setContent('<main id="subject" style="border:7px dashed red;border-radius:22px;font:20px serif">Inspected subject</main><button id="outside">Outside action</button><div id="tool"></div>');
  await page.addScriptTag({type:'module',content:bundle.outputFiles[0].text});await page.waitForFunction(()=>window.api);
  await evaluate(()=>{
    window.shadow=document.querySelector('#tool').attachShadow({mode:'closed'});
    const hostStyle=document.createElement('style');hostStyle.textContent=':host{all:initial;position:fixed;right:12px;top:12px;width:min(410px,calc(100vw - 24px));height:calc(100dvh - 24px);z-index:999999}#container{height:100%;background:white}';window.shadow.append(hostStyle);
    const container=document.createElement('div');container.id='container';window.shadow.append(container);
    const entries=[['border-top-width','7px'],['border-top-style','dashed'],['border-top-color','rgb(220, 30, 45)'],['border-top-left-radius','22px'],['font-family','serif'],['font-size','20px'],['display','flex'],['justify-content','space-between'],['transition-duration','2s'],['background-image','url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%274%27 height=%274%27/%3E")']];
    for(const side of ['right','bottom','left'])for(const [part,value]of [['width','3px'],['style','solid'],['color','rgb(20, 80, 160)']])entries.push([`border-${side}-${part}`,value]);
    window.rows=entries.map(([name,value])=>({name,value,...name==='border-top-width'?{details:['Supplied border width'],declarations:[{source:'stylesheet',value,priority:''}]}:{}}));
    window.current=true;window.applied=[];window.observation=()=>({label:'Preview fixture',groups:[{id:'fixture',label:'Visual values',rows:window.rows}],gaps:[],text:'fixture'});
    window.workspace=window.api.createBrowserCssWorkspace({container,isCurrent:()=>window.current,readPage:()=>window.observation(),copyText:async()=>{}});
    window.workspace.setTarget({key:'fixture',label:'Preview fixture',isCurrent:()=>window.current,read:window.observation,createPreview:()=>({apply(values){window.applied.push(values);return {changed:values.map(item=>item.property),preserved:[]};},reset:()=>({changed:[],preserved:[]}),dispose:()=>({changed:[],preserved:[]})})},{activate:true});
  });
  await page.waitForFunction(()=>window.shadow.querySelectorAll('.css-row').length>10);
  const initialStyle=await evaluate(()=>document.querySelector('#subject').getAttribute('style'));
  const border=await sample('border-top-width');
  // Passive hover preserves an unrelated focused input and exposes a useful actual-size border.
  const search=await handle('[aria-label="搜索 CSS"]');await search.focus();await border.hover();await opened();await capture('hover-border');
  assert.equal(await evaluate(()=>window.shadow.activeElement?.getAttribute('aria-label')),'搜索 CSS');
  const geometry=checkpoints.at(-1);assert(geometry.specimen.width>=250);assert(geometry.specimen.height>=120);assert(geometry.subject.width>=180);assert.equal(geometry.styles.borderTopWidth,'7px');assert.equal(geometry.styles.borderTopStyle,'dashed');assert.equal(geometry.styles.borderTopColor,'rgb(220, 30, 45)');assert.equal(geometry.styles.borderTopLeftRadius,'22px');assert.equal(geometry.styles.fontSize,'20px');
  assert.equal(await evaluate(()=>window.shadow.querySelector('.css-sample-popover').getRootNode()===window.shadow),true);
  assert.equal(await evaluate(()=>document.body.querySelectorAll('.css-sample-popover').length),0);
  // Pointer transfer into the enlarged surface remains readable; leaving both surfaces dismisses it.
  await (await handle('.css-sample-popover:popover-open')).hover();await page.mouse.move(20,200);await closed();await border.hover();await opened();
  // Hover -> click pins without the shared click toggle closing it; mouse leave retains it.
  await border.click();await page.mouse.move(20,200);await page.waitForFunction(()=>window.shadow.querySelector('.css-sample-popover:popover-open')?.dataset.pinned==='true');await capture('pinned-border');
  await page.keyboard.press('Escape');await closed();
  await border.tap();await opened();await (await named('关闭预览 border-top-width')).click();await closed();assert.equal(await border.getAttribute('aria-pressed'),'false');
  // Keyboard focus opens passively; Tab can continue to the value editor without a focus trap.
  const firstName=await named('编辑值 border-top-width');await firstName.focus();await page.keyboard.press('Shift+Tab');await opened();
  assert.equal(await evaluate(()=>window.shadow.activeElement?.classList.contains('css-value-sample')),true);await page.keyboard.press('Escape');await closed();
  await page.keyboard.press('Tab');assert.equal(await evaluate(()=>window.shadow.activeElement?.getAttribute('aria-label')),'编辑值 border-top-width');
  // Touch pin and outside light dismiss use actual browser input.
  await border.tap();await opened();assert.equal(await border.getAttribute('aria-pressed'),'true');await page.locator('#outside').tap();await closed();
  // Preview leaves row edits and source/image disclosures operable, and does not displace them on hover.
  await border.hover();await opened();await firstName.click();await page.waitForFunction(()=>window.shadow.querySelector('.css-editor:popover-open'));await closed();
  await (await handle('.css-editor [aria-label="border-top-width 数值"]')).fill('9');
  await (await handle('.css-editor [data-css-property="border-top-style"] > details > summary')).click();await (await handle('.css-editor [aria-label="border-top-style 原值"]')).fill('double');
  await (await handle('.css-editor [data-css-property="border-top-color"] > details > summary')).click();await (await handle('.css-editor [aria-label="border-top-color 原值"]')).fill('rgb(20, 150, 90)');
  await (await handle('.css-editor .css-value-preview')).scrollIntoViewIfNeeded();await capture('editor-draft');const draft=checkpoints.at(-1);assert.equal(draft.styles.borderTopWidth,'9px');assert.equal(draft.styles.borderTopStyle,'double');assert.equal(draft.styles.borderTopColor,'rgb(20, 150, 90)');assert.deepEqual(await evaluate(()=>window.applied),[]);
  // The color row's sample remains exposed beside this editor; covered rows are not forced.
  await (await sample('border-top-color')).hover();assert.equal(await evaluate(()=>!!window.shadow.querySelector('.css-editor:popover-open')),true);assert.equal(await evaluate(()=>!!window.shadow.querySelector('.css-sample-popover:popover-open')),false);await page.keyboard.press('Escape');
  const source=await named('声明详情 border-top-width · 1 条声明');await source.click();await page.waitForFunction(()=>window.shadow.querySelector('.css-row-popover:popover-open'));await border.hover();assert.equal(await evaluate(()=>!!window.shadow.querySelector('.css-row-popover:popover-open')),true);await page.keyboard.press('Escape');
  const image=await named('预览图片 background-image');await image.click();await page.waitForFunction(()=>window.shadow.querySelector('.css-row-popover:popover-open img')?.naturalWidth===4);await border.hover();assert.equal(await evaluate(()=>!!window.shadow.querySelector('.css-row-popover:popover-open img')),true);await page.keyboard.press('Escape');
  // Same API in an enlarged editor specimen rereads sibling drafts on update, independent of selected field.
  await evaluate(()=>{
    const root=window.shadow.querySelector('.css-workspace');window.standalone=window.api.createValueSample(document,window.rows[0],()=>window.rows,{presentation:'preview'});root.append(window.standalone.element);
    window.rows=window.rows.map(row=>({...row,value:({'border-top-style':'double','border-top-color':'rgb(20, 150, 90)','border-top-left-radius':'31px','font-family':'monospace'})[row.name]??row.value}));window.standalone.update('9px');
  });
  const updated=await evaluate(()=>{const css=getComputedStyle(window.standalone.element.querySelector('.css-sample-subject'));return {width:css.borderTopWidth,style:css.borderTopStyle,color:css.borderTopColor,radius:css.borderTopLeftRadius,font:css.fontFamily};});assert.deepEqual(updated,{width:'9px',style:'double',color:'rgb(20, 150, 90)',radius:'31px',font:'monospace'});
  await evaluate(()=>{window.standalone.dispose();window.standalone.element.remove();});
  // Enlarged layout demonstrates sibling display + alignment using real child geometry.
  const layout=await sample('justify-content');await layout.hover();await opened();await capture('layout-siblings');
  const layoutGeometry=await evaluate(()=>{const subject=window.shadow.querySelector('.css-sample-popover:popover-open .css-sample-subject');return {display:getComputedStyle(subject).display,children:Array.from(subject.children).map(child=>({x:child.getBoundingClientRect().x,width:child.getBoundingClientRect().width}))};});assert.equal(layoutGeometry.display,'flex');assert(layoutGeometry.children[2].x-layoutGeometry.children[0].x>100);await page.keyboard.press('Escape');
  // Motion animates only tool DOM, cancels on compact/dispose, and honors live reduced-motion changes.
  const motion=await sample('transition-duration');await motion.click();await opened();const play=await handle('.css-sample-popover:popover-open [data-css-sample="motion"]');await play.click();await page.waitForFunction(()=>window.shadow.querySelector('.css-sample-popover:popover-open [data-css-sample="motion"]').dataset.sampleState==='playing');assert.equal(await evaluate(()=>document.querySelector('#subject').getAnimations().length),0);await capture('motion-playing');
  await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>window.shadow.querySelector('.css-sample-popover:popover-open [data-css-sample="motion"]').dataset.sampleState==='reduced-motion');assert.equal(await evaluate(()=>window.shadow.querySelector('.css-sample-popover:popover-open .css-sample-subject').getAnimations().length),0);await capture('motion-reduced');await page.emulateMedia({reducedMotion:'no-preference'});await play.click();
  await evaluate(()=>{window.motionNode=window.shadow.querySelector('.css-sample-popover:popover-open .css-sample-subject');window.workspace.setCompact(true);});assert.equal(await evaluate(()=>window.motionNode.getAnimations().length),0);assert.equal(await evaluate(()=>window.shadow.querySelectorAll('.css-sample-popover').length),0);await evaluate(()=>window.workspace.setCompact(false));
  // At narrow widths the useful enlarged preview stays inside the viewport.
  for(const width of [320,390]){await page.setViewportSize({width,height:760});const target=await sample('border-top-width');await target.tap();await opened();await capture(`border-${width}`);const scene=checkpoints.at(-1);assert(scene.panel.x>=0);assert(scene.panel.right<=width+1);assert(scene.specimen.width>=240);await page.keyboard.press('Escape');}
  await page.setViewportSize({width:1000,height:760});const lastMotion=await sample('transition-duration');await lastMotion.click();await opened();await (await handle('.css-sample-popover:popover-open [data-css-sample="motion"]')).click();await evaluate(()=>{window.lastMotionNode=window.shadow.querySelector('.css-sample-popover:popover-open .css-sample-subject');window.workspace.dispose();});assert.equal(await evaluate(()=>window.lastMotionNode.getAnimations().length),0);assert.equal(await evaluate(()=>window.shadow.querySelectorAll('.css-sample-popover').length),0);
  assert.equal(await evaluate(()=>document.querySelector('#subject').getAttribute('style')),initialStyle);assert.deepEqual(await evaluate(()=>window.applied),[]);assert.deepEqual(errors,[]);
  await writeFile(new URL('result.json',evidence),JSON.stringify({status:'pass',browser:browser.version(),checkpoints,updated,layoutGeometry,errors,scope:'Source-only closed ShadowRoot with actual workspace style assembly and editor integration. Actual mouse, keyboard and emulated touch. Native Chrome; production hosts, real touch hardware, other browsers and assistive technology not covered.'},null,2));console.log('PASS CSS previews',fileURLToPath(evidence));
}catch(error){await writeFile(new URL('failure.json',evidence),JSON.stringify({message:error.message,errors,checkpoints},null,2));await page.screenshot({path:fileURLToPath(new URL('failure.png',evidence))});console.error('Evidence',fileURLToPath(evidence));throw error;}
finally{await browser.close();}

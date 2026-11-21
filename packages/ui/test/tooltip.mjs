/** Public shared Tooltip: real Chrome, inherited styles, closed roots, native actions and touch. */
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';

const bundle = await build({stdin: {resolveDir: new URL('../', import.meta.url).pathname, loader:'tsx', contents:`
 import React from 'react'; import {createRoot} from 'react-dom/client';
 import {Surface,IconButton,Tooltip,Dialog} from './dist/index.js';
 import {installStyles} from './dist/styles/install.js';
 window.hints={clicks:0,roots:[]};
 window.hints.mount=(shadow=false)=>{
   const host=document.createElement('div');document.body.append(host);
   const target=shadow?host.attachShadow({mode:'closed'}):document;
   const lease=installStyles(target),mount=document.createElement('div');(shadow?target:host).append(mount);
   const root=createRoot(mount); window.hints.roots.push(target);
   root.render(<Surface theme="light"><IconButton label={shadow?'Shadow action':'Action'} onClick={()=>window.hints.clicks++}>+</IconButton>
    <Tooltip content="Link hint"><a href="#destination" onClick={()=>window.hints.clicks++}>Link</a></Tooltip>
    <IconButton label="Disabled" disabled>!</IconButton>
    <IconButton label="No hint" title="">!</IconButton>
    <Dialog open title="Dialog hint" onOpenChange={()=>{}}><IconButton label="Dialog action">+</IconButton></Dialog>
   </Surface>);
   return ()=>{root.unmount();lease.release();host.remove();};
 };
`},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome'});
const page=await browser.newPage({viewport:{width:800,height:600}}),errors=[];
page.on('pageerror',error=>errors.push(error.message));
async function trigger(label) {return page.evaluateHandle(label=>window.hints.roots.flatMap(r=>[...r.querySelectorAll('[aria-label]')]).find(n=>n.getAttribute('aria-label')===label),label);}
async function hint() {await page.waitForFunction(()=>window.hints.roots.some(r=>r.querySelector('.hui-tooltip')));return page.evaluate(()=>{const node=window.hints.roots.map(r=>r.querySelector('.hui-tooltip')).find(Boolean),s=getComputedStyle(node),r=node.getBoundingClientRect();return {font:s.fontSize,background:s.backgroundColor,color:s.color,local:!!node.closest('.hui-root'),width:r.width,height:r.height,within:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight};});}
async function dismiss() {await page.keyboard.press('Escape');await page.waitForFunction(()=>window.hints.roots.every(r=>!r.querySelector('.hui-tooltip')));}
async function touch(node,type) {await node.evaluate((n,type)=>n.dispatchEvent(new PointerEvent(type,{pointerType:'touch',pointerId:1,bubbles:true,composed:true})),type);}
try {
 await page.setContent('<button id="outside">Outside</button>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.evaluate(()=>{window.dispose=window.hints.mount();});
 await page.getByRole('dialog').waitFor();await page.getByRole('button',{name:'Dialog action',exact:true}).focus();
 const modal=await hint();assert.equal(modal.font,'11px');assert.equal(await page.locator('.hui-tooltip').evaluate(n=>!!n.closest('dialog')),true);await dismiss();
 await page.evaluate(()=>document.querySelector('dialog').close());
 const action=await trigger('Action');await action.evaluate(n=>n.focus());const base=await hint();
 assert.equal(base.font,'11px');assert(base.local&&base.within&&base.height<30);assert.notEqual(base.background,'rgba(0, 0, 0, 0)');
 assert.equal(await action.evaluate(n=>n.title),'');assert(await action.evaluate(n=>!!n.getAttribute('aria-describedby')));await dismiss();
 assert.equal(await action.evaluate(n=>n===document.activeElement),true);await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>window.hints.clicks),1);
 await action.evaluate(n=>n.blur());await action.asElement().hover();await hint();await dismiss();await page.mouse.move(0,0);
 await page.evaluate(()=>document.querySelector('.hui-root').dataset.huiTheme='dark');await action.evaluate(n=>n.focus());
 const dark=await hint();assert.notEqual(dark.background,base.background);assert.equal(dark.font,base.font);assert.notEqual(dark.background,dark.color);await dismiss();
 await page.setViewportSize({width:320,height:500});await action.evaluate(n=>{n.blur();n.focus();});assert((await hint()).within);await dismiss();
 const before=await page.evaluate(()=>window.hints.clicks);await touch(action,'pointerdown');await touch(action,'pointerup');await action.evaluate(n=>n.click());assert.equal(await page.evaluate(()=>window.hints.clicks),before+1);
 await touch(action,'pointerdown');await hint();await touch(action,'pointerup');await action.evaluate(n=>n.click());assert.equal(await page.evaluate(()=>window.hints.clicks),before+1,'long press must not execute the original action');await dismiss();
 await touch(action,'pointerdown');await touch(action,'pointercancel');await page.waitForTimeout(550);assert.equal(await page.locator('.hui-tooltip').count(),0);
 await touch(action,'pointerdown');await page.evaluate(()=>window.dispose());await page.waitForTimeout(550);assert.equal(await page.locator('.hui-tooltip').count(),0);
 await page.evaluate(()=>{window.hints.roots=[];window.dispose=window.hints.mount(true);});await page.waitForTimeout(100);
 await (await trigger('Dialog action')).evaluate(n=>n.closest('dialog').close());
 const shadow=await trigger('Shadow action');await shadow.evaluate(n=>n.focus());assert((await hint()).local);await dismiss();
 assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,checks:['focus-hover-escape','semantic-font-and-opaque-theme','narrow-viewport','dialog-portal','short-tap-long-press-cancel-unmount','closed-shadow-root'],base,dark}));
} finally {await browser.close();}

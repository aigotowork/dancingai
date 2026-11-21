/** Real click -> native HTTP clipboard fallback in a modal, then explicit Console-template editing. */
import {networkInterfaces} from 'node:os';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../../',import.meta.url)),errors=[];
const bundle=await build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';import {NativeObjectMethods} from '${root}packages/page/src/context-workspace/objects/methods.tsx';
window.copies=[];document.addEventListener('copy',()=>window.copies.push(document.getSelection()?.toString()));
window.calls=[];const object={add(child){if(!child||!child.isObject3D)throw Error('requires Object3D');window.calls.push(child);}};
window.dancingai={inspection:{objects:{get:()=>object}}};window.childObject={isObject3D:true};
createRoot(document.getElementById('app')).render(React.createElement(NativeObjectMethods,{document,object:{handle:{scope:'test',source:'canvas',generation:1,id:'object-1'},description:{methods:[{name:'add'}]}}}));`,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'esm',jsx:'automatic'});
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':'text/html');res.end(req.url==='/app.js'?bundle.outputFiles[0].text:'<html><body><div class="hui-root" id="app"></div><script type="module" src="/app.js"></script></body></html>');});
let browser;
try{await new Promise(resolve=>server.listen(0,'0.0.0.0',resolve));const port=server.address().port;browser=await chromium.launch({headless:true,args:['--no-proxy-server'],executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome'});const page=await browser.newPage();page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});page.on('console',message=>{if(message.type()==='error')console.error(message.text());});page.setDefaultTimeout(12000);
const lan=Object.values(networkInterfaces()).flat().find(address=>address?.family==='IPv4'&&!address.internal)?.address;if(!lan)throw Error('LAN HTTP verification requires a non-loopback IPv4 address');
await page.goto('http://'+lan+':'+port);assert.equal(await page.evaluate(()=>navigator.clipboard),undefined);await page.getByRole('button',{name:'查看 add 调用代码',exact:true}).click();const dialog=page.getByRole('dialog',{name:'add · JavaScript',exact:true});await dialog.waitFor();await dialog.getByRole('button',{name:'复制对象调用代码',exact:true}).click();await page.waitForFunction(()=>window.copies.length===1);const code=await page.evaluate(()=>window.copies[0]);assert.match(code,/const args = undefined/);assert.deepEqual(await dialog.locator('p[role="alert"]').allTextContents(),[]);assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'复制对象调用代码');
const result=await page.evaluate(async code=>{const execute=new (Object.getPrototypeOf(async function(){}).constructor)(code);try{await execute();return 'unexpected execution';}catch(error){return error.message;}},code);assert.match(result,/请先将 args/);assert.equal(await page.evaluate(()=>window.calls.length),0);
await page.evaluate(async code=>new (Object.getPrototypeOf(async function(){}).constructor)(code.replace('const args = undefined;','const args = [window.childObject];'))(),code);assert.equal(await page.evaluate(()=>window.calls[0]===window.childObject),true);
await page.evaluate(()=>Object.defineProperty(document,'execCommand',{configurable:true,value:()=>false}));await dialog.getByRole('button',{name:'复制对象调用代码',exact:true}).click();await dialog.getByRole('alert').filter({hasText:'复制失败'}).waitFor();assert.deepEqual(errors,[]);console.log('Passed: HTTP copy click, modal focus retained, unfilled template blocked, explicit object argument, visible copy failure, no uncaught browser errors.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}

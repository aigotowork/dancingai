/** Actual selected-object pixels across transformed Konva scene, CSS sizing and canvas clipping. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'});
try{
 const page=await browser.newPage({viewport:{width:1780,height:1100}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(process.env.OBJECT_INSPECTION_ORIGIN??'http://127.0.0.1:5462');await page.getByRole('button',{name:'检查 角色 · 探索者',exact:true}).click();
 const reader=page.getByRole('article',{name:'对象检查'});await reader.getByRole('button',{name:'读取截图',exact:true}).click();await reader.getByAltText('对象截图',{exact:true}).waitFor();
 const size=await reader.getByAltText('对象截图',{exact:true}).evaluate(async image=>{await image.decode();return {width:image.naturalWidth,height:image.naturalHeight};});assert.ok(size.width<100&&size.height<100,'default capture bounds rotated character only');
 await reader.getByText(/选中对象范围 ·/).waitFor();await reader.getByRole('button',{name:'整画布截图',exact:true}).click();await reader.getByText(/整张画布 ·/).waitFor();
 const full=await reader.getByAltText('对象截图',{exact:true}).evaluate(async image=>{await image.decode();return {width:image.naturalWidth,height:image.naturalHeight};});assert.deepEqual(full,{width:520,height:320});
 assert.equal(await reader.getByAltText('对象截图',{exact:true}).getAttribute('src'),await page.evaluate(()=>window.__objectExperiment.legacy.scene.adapter.screenshot()));
 const results=await page.evaluate(async()=>{
   const d=window.__objectExperiment;
   async function inspect(businessId){
    const id=d.originalId(businessId),ref=d.inspector.query('scene').items.find(item=>item.id===id).ref;
    const b=d.legacy.scene.adapter.read(id).node.box,s=d.legacy.scene.adapter.element.getBoundingClientRect();
    const result=await d.inspector.capture(ref),whole=await d.inspector.capture(ref,'scene');
    const [crop,scene]=await Promise.all([result.image.dataUrl,whole.image.dataUrl].map(async data=>createImageBitmap(await(await fetch(data)).blob())));
    const x=Math.max(0,Math.floor((b.x-s.x)*scene.width/s.width)),y=Math.max(0,Math.floor((b.y-s.y)*scene.height/s.height));
    const width=Math.min(scene.width,Math.ceil((b.x+b.width-s.x)*scene.width/s.width))-x,height=Math.min(scene.height,Math.ceil((b.y+b.height-s.y)*scene.height/s.height))-y;
    const expected=document.createElement('canvas'),actual=document.createElement('canvas');expected.width=actual.width=width;expected.height=actual.height=height;
    expected.getContext('2d').drawImage(scene,x,y,width,height,0,0,width,height);actual.getContext('2d').drawImage(crop,0,0);
    const a=actual.getContext('2d').getImageData(0,0,width,height).data,e=expected.getContext('2d').getImageData(0,0,width,height).data;
    let equal=a.length===e.length;for(let i=0;equal&&i<a.length;i++)equal=a[i]===e[i];
    const output={scope:result.image.scope,width:crop.width,height:crop.height,expectedWidth:width,expectedHeight:height,pixelsEqual:equal};crop.close();scene.close();return output;
   }
   const base=await inspect('hero');
   d.stage.scale({x:1.4,y:1.2});d.stage.position({x:12,y:6});d.stage.draw();const transformed=await inspect('hero');
   d.legacy.scene.adapter.element.style.width='390px';d.legacy.scene.adapter.element.style.height='240px';const cssScaled=await inspect('hero');
   const group=d.hero.getParent();group.id('test-group');const grouped=await inspect('test-group');
   d.hero.position({x:-35,y:90});d.stage.draw();const clipped=await inspect('hero');
   d.hero.position({x:-500,y:90});d.stage.draw();let offscreen;try{await inspect('hero');}catch(error){offscreen=error.code;}
   return {base,transformed,cssScaled,grouped,clipped,offscreen};
 });
 for(const name of ['base','transformed','cssScaled','grouped','clipped']){assert.equal(results[name].scope,'object');assert.equal(results[name].width,results[name].expectedWidth);assert.equal(results[name].height,results[name].expectedHeight);assert.equal(results[name].pixelsEqual,true,name+' uses exact scene pixels within selected bounds');}
 assert.equal(results.offscreen,'UNAVAILABLE');assert.deepEqual(errors,[]);console.log(JSON.stringify({defaultObjectCrop:true,explicitWholeScene:true,...results,errors}));
}finally{await browser.close();}

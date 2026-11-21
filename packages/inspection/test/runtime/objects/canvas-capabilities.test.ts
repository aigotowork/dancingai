import {JSDOM} from 'jsdom';
import {afterEach,expect,it,vi} from 'vitest';
import {createCanvasObjectProvider} from '../../../src/runtime/objects/canvas.js';
import {createObjectInspection} from '../../../src/runtime/objects/registry.js';
import type {CanvasScene} from '../../../src/runtime/canvas/contracts.js';

const cleanups:(()=>void)[]=[];
afterEach(()=>{for(const cleanup of cleanups.splice(0).reverse())cleanup();});
function fixture() {
  const dom=new JSDOM('<div id="canvas"></div>',{url:'http://localhost/'});cleanups.push(()=>dom.window.close());
  const element=dom.window.document.getElementById('canvas')!,object={value:1};
  let active=true;
  const box={x:10,y:20,width:30,height:40};
  element.getBoundingClientRect=()=>({x:0,y:0,width:100,height:100,toJSON(){return {x:0,y:0,width:100,height:100};}} as DOMRect);
  const scene:CanvasScene={id:'canvas-1',label:'Canvas',isCurrent:()=>active,adapter:{kind:'konva',element,isCurrent:()=>active,
    inventory:()=>({nodes:[{id:'a',label:'A',type:'Rect',box}],truncated:false}),read:id=>id==='a'?{node:{id,label:'A',type:'Rect',box},properties:{value:object.value},gaps:[]}:undefined,
    getObject:()=>object,hitTest:()=> 'a',screenshot:()=> 'data:image/png;base64,AAAA'}};
  const inspection=createObjectInspection(),lease=inspection.register(createCanvasObjectProvider(scene));cleanups.push(()=>inspection.dispose());
  return {scene,element,inspection,lease,object,box,deactivate:()=>{active=false;},handle:inspection.reference(scene.id,'a')};
}
it('exposes crop/scene/highlight on bounded objects and only offers isolated export when the engine supplies it',()=>{
  const f=fixture(),capabilities=f.inspection.inspect(f.handle).capabilities!;
  expect(capabilities.capture).toBeTypeOf('function');expect(capabilities.captureScene).toBeTypeOf('function');expect(capabilities.highlight).toBeTypeOf('function');expect(capabilities.exportObject).toBeUndefined();
  const exported=vi.fn(()=> 'data:image/png;base64,BBBB');f.scene.adapter.exportObject=exported;
  expect(createCanvasObjectProvider(f.scene).inspect('a')?.capabilities?.exportObject).toBeTypeOf('function');
});
it('keeps native identity, exact hit and image scope while rejecting changed geometry during a pending scene image',async()=>{
  const f=fixture();expect(f.inspection.getObject(f.handle)).toBe(f.object);expect(f.inspection.hitTest('canvas-1',{x:15,y:25})).toEqual(f.handle);
  expect(await f.inspection.capture(f.handle,'captureScene')).toMatchObject({scope:'scene'});
  let finish!:(value:string)=>void;f.scene.adapter.screenshot=()=>new Promise(resolve=>{finish=resolve;});
  const pending=f.inspection.capture(f.handle,'captureScene');f.box.x=50;finish('data:image/png;base64,AAAA');
  await expect(pending).rejects.toMatchObject({code:'STALE'});
});
it('withdraws tool highlights on unregister without destroying native objects',()=>{
  const f=fixture(),document=f.element.ownerDocument;f.inspection.highlight(f.handle);
  expect(document.querySelector('[data-dancingai-overlay-root="canvas-object"]')).not.toBeNull();
  f.lease.dispose();expect(document.querySelector('[data-dancingai-overlay-root="canvas-object"]')).toBeNull();expect(f.object.value).toBe(1);
});
it('rejects engine export after unregister or property mutation during its await',async()=>{
  const f=fixture();let finish!:(value:string)=>void;f.scene.adapter.exportObject=()=>new Promise(resolve=>{finish=resolve;});
  const pending=f.inspection.capture(f.handle,'exportObject');f.object.value=2;finish('data:image/png;base64,AAAA');await expect(pending).rejects.toMatchObject({code:'STALE'});
  const later=f.inspection.capture(f.handle,'exportObject');f.deactivate();finish('data:image/png;base64,AAAA');await expect(later).rejects.toMatchObject({code:'STALE'});
});

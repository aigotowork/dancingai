// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {registerCanvasScene} from '@dancingai/inspection/canvas';
import {acquireGlobalObjectInspection} from '@dancingai/inspection/objects/browser';
import {createFrameCanvasExecution} from '../../src/frames/canvas-execution.js';
import {createFrameCanvasAdapter} from '../../src/frames/canvas-adapter.js';
import type {FrameTarget} from '../../src/frames/target.js';
const cleanup:(()=>void)[]=[];
afterEach(()=>{cleanup.splice(0).reverse().forEach(close=>close());document.body.replaceChildren();});
function fixture(){
 const element=document.createElement('div');document.body.append(element);const box={x:10,y:20,width:30,height:40},object={value:1};let valid=true;
 element.getBoundingClientRect=()=>({x:0,y:0,width:100,height:100,toJSON(){return{x:0,y:0,width:100,height:100};}} as DOMRect);
 const registration=registerCanvasScene({kind:'konva',element,isCurrent:()=>valid,inventory:()=>({nodes:[{id:'a',label:'Rectangle',type:'Rect',box}],truncated:false}),read:id=>id==='a'?{node:{id,label:'Rectangle',type:'Rect',box},properties:{value:object.value},gaps:[]}:undefined,getObject:()=>object,screenshot:()=> 'data:image/png;base64,AAAA'});
 const publication=acquireGlobalObjectInspection(document),execution=createFrameCanvasExecution(document);cleanup.push(registration.dispose,publication.dispose,()=>execution.dispose());
 const target:FrameTarget={id:'child',path:['child'],label:'Child',url:location.href,title:'Child',runtime:false,isCurrent:()=>valid,call:async<T>(action:string,input?:unknown)=>{expect(action).toBe('canvas-workspace');return execution.execute(input) as Promise<T>;},invoke:async()=>{throw Error('Uses native child presentation');}};
 const adapter=createFrameCanvasAdapter(document,target,registration.scene.id);cleanup.push(adapter.dispose);return{adapter,execution,object,registration,deactivate(){valid=false;}};
}
it('borrows the native child identity while keeping visual leases and frozen materials in that Document',async()=>{
 const f=fixture();await f.adapter.refresh();expect(f.adapter.getSnapshot().error).toBeNull();const handle=f.adapter.list(f.registration.scene.id).items[0]!.handle;
 expect(f.adapter.select(handle)?.data).toMatchObject({value:1});
 const highlight=f.adapter.highlight(handle);await new Promise(resolve=>setTimeout(resolve,0));expect(document.querySelector('[data-dancingai-overlay-root="canvas-object"]')).not.toBeNull();highlight.dispose();await new Promise(resolve=>setTimeout(resolve,0));expect(document.querySelector('[data-dancingai-overlay-root="canvas-object"]')).toBeNull();
 expect(await f.adapter.capture(handle,'captureScene')).toMatchObject({scope:'scene',dataUrl:'data:image/png;base64,AAAA'});
 let selected:unknown;const structure=f.adapter.previewStructure!({basis:'runtime',capturedAt:'now',nodes:[{id:handle.id,label:'Rectangle',provenance:'runtime'}],truncated:false,gaps:[]},true,handle.id,value=>{selected=value;});await vi.waitFor(()=>expect(document.querySelector('[data-dancingai-component-overview]')).not.toBeNull());
 const overlay=document.querySelector('[data-dancingai-component-overview]')!;overlay.shadowRoot!.querySelector<HTMLButtonElement>('.exploration-label')!.click();await vi.waitFor(()=>expect(selected).toEqual(handle));structure.dispose();await vi.waitFor(()=>expect(document.querySelector('[data-dancingai-component-overview]')).toBeNull());
 expect(f.adapter.context(handle).page).toMatchObject({url:location.href});expect(()=>f.adapter.getNative(handle)).toThrow('所属iframe');expect(f.object.value).toBe(1);
 f.deactivate();expect(()=>f.adapter.inspect(handle)).toThrow('范围已结束');await expect(f.adapter.capture(handle,'captureScene')).rejects.toThrow();
});
it('rejects foreign source/generation, arbitrary execution, and captures after source withdrawal',async()=>{
 const f=fixture();await f.adapter.refresh();expect(f.adapter.getSnapshot().error).toBeNull();const handle=f.adapter.list(f.registration.scene.id).items[0]!.handle;
 await expect(f.execution.execute({command:'capture',source:handle.source,handle:{...handle,generation:handle.generation+1},kind:'captureScene'})).rejects.toThrow();
 await expect(f.execution.execute({command:'evaluate',source:handle.source,handle,lease:'unknown',code:'object.value=2'})).rejects.toThrow('不支持');expect(f.object.value).toBe(1);
 f.registration.dispose();await expect(f.execution.execute({command:'capture',source:handle.source,handle,kind:'captureScene'})).rejects.toThrow('已结束');await f.adapter.refresh();expect(f.adapter.getSnapshot().selection).toBeNull();expect(f.adapter.list(handle.source).items).toHaveLength(0);
});

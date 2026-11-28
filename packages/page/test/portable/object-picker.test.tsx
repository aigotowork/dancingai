/** @aiPurpose Verify custom-provider picking finds the visible object without running its business action. */
// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {acquireGlobalObjectInspection} from '@dancingai/inspection/objects/browser';
import {pickObjectSource} from '../../src/canvas/picker.js';
const cleanups:(()=>void)[]=[];
afterEach(()=>{for(const cleanup of cleanups.splice(0).reverse())cleanup();document.body.replaceChildren();});
it('previews authoritative bounds, suppresses business click, excludes tools and releases after selection',async()=>{
 const publication=acquireGlobalObjectInspection(document);cleanups.push(()=>publication.dispose());
 const handle=publication.inspection.register({id:'custom-scene',label:'Scene',isCurrent:()=>true,list:()=>({items:[{id:'actor',label:'Actor',type:'CanvasActor'}],truncated:false}),inspect:id=>({id,label:'Actor',type:'CanvasActor',data:{},relations:[],gaps:[],capabilities:{bounds:()=>({x:10,y:20,width:30,height:40})}}),hitTest:p=>p.x>=10&&p.x<=40&&p.y>=20&&p.y<=60?'actor':undefined});cleanups.push(()=>handle.dispose());
 const scene=document.createElement('button'),tool=document.createElement('button');tool.dataset.dancingaiPageTools='';document.body.append(scene,tool);
 const business=vi.fn(),selected=vi.fn(),cancelled=vi.fn();scene.addEventListener('click',business);
 const picker=pickObjectSource(document,'custom-scene',selected,cancelled);cleanups.push(()=>picker.dispose());
 scene.dispatchEvent(new MouseEvent('pointermove',{bubbles:true,clientX:15,clientY:25}));
 expect(document.querySelector<HTMLElement>('[data-dancingai-overlay-root="object-selection"]')!.style.display).toBe('block');
 tool.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:15,clientY:25}));expect(selected).not.toHaveBeenCalled();
 dispatchPointer(scene,'pointerdown',1);dispatchPointer(scene,'pointerup',1);await Promise.resolve();expect(selected).toHaveBeenCalledWith('actor');expect(business).not.toHaveBeenCalled();
 expect(document.querySelector('[data-dancingai-overlay-root="object-selection"]')).toBeNull();
 dispatchPointer(scene,'pointerdown',2);dispatchPointer(scene,'pointerup',2);expect(business).not.toHaveBeenCalled();expect(cancelled).not.toHaveBeenCalled();
 await new Promise(resolve=>setTimeout(resolve,510));
 scene.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail:1,composed:true,clientX:15,clientY:25}));
 expect(business).toHaveBeenCalledOnce();
});
it('Escape and source unregistration each cancel and remove the overlay',()=>{
 const publication=acquireGlobalObjectInspection(document);cleanups.push(()=>publication.dispose());
 const lease=publication.inspection.register({id:'ephemeral',label:'Scene',isCurrent:()=>true,list:()=>({items:[],truncated:false}),inspect:()=>undefined,hitTest:()=>undefined});
 const cancelled=vi.fn(),first=pickObjectSource(document,'ephemeral',vi.fn(),cancelled);cleanups.push(()=>first.dispose());
 window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));expect(cancelled).toHaveBeenCalledOnce();
 const second=pickObjectSource(document,'ephemeral',vi.fn(),cancelled);cleanups.push(()=>second.dispose());lease.dispose();expect(cancelled).toHaveBeenCalledTimes(2);
 expect(document.querySelector('[data-dancingai-overlay-root="object-selection"]')).toBeNull();
});

it('selects from the completed pointer gesture, blocks a double-click tail, and restores later clicks',()=>{
 const publication=acquireGlobalObjectInspection(document);cleanups.push(()=>publication.dispose());
 const handle=publication.inspection.register({id:'pointer-scene',label:'Scene',isCurrent:()=>true,list:()=>({items:[{id:'actor',label:'Actor',type:'CanvasActor'}],truncated:false}),inspect:id=>({id,label:'Actor',type:'CanvasActor',data:{},relations:[],gaps:[],capabilities:{bounds:()=>({x:0,y:0,width:100,height:100})}}),hitTest:()=> 'actor'});cleanups.push(()=>handle.dispose());
 const target=document.createElement('button');document.body.append(target);
 const business=vi.fn(),selected=vi.fn();target.addEventListener('click',business);
 const picker=pickObjectSource(document,'pointer-scene',selected,vi.fn());cleanups.push(()=>picker.dispose());
 const down=dispatchPointer(target,'pointerdown',1),up=dispatchPointer(target,'pointerup',1);
 target.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail:1}));
 target.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true,detail:2}));
 expect(down.defaultPrevented).toBe(true);expect(up.defaultPrevented).toBe(true);
 expect(selected).toHaveBeenCalledExactlyOnceWith('actor');expect(business).not.toHaveBeenCalled();
 target.click();expect(business).toHaveBeenCalledOnce();
 expect(document.querySelector('[data-dancingai-overlay-root="object-selection"]')).toBeNull();
});

it('blocks an unpickable shadow target and touch compatibility events until cancellation',()=>{
 const publication=acquireGlobalObjectInspection(document);cleanups.push(()=>publication.dispose());
 const handle=publication.inspection.register({id:'touch-scene',label:'Scene',isCurrent:()=>true,list:()=>({items:[],truncated:false}),inspect:()=>undefined,hitTest:()=>undefined});cleanups.push(()=>handle.dispose());
 const host=document.createElement('div'),shadow=host.attachShadow({mode:'open'}),target=document.createElement('button');shadow.append(target);document.body.append(host);
 const business=vi.fn(),selected=vi.fn();target.addEventListener('click',business);
 const picker=pickObjectSource(document,'touch-scene',selected,vi.fn());cleanups.push(()=>picker.dispose());
 const down=dispatchPointer(target,'pointerdown',2,'touch');
 const touchStart=new Event('touchstart',{bubbles:true,cancelable:true,composed:true});target.dispatchEvent(touchStart);
 const up=dispatchPointer(target,'pointerup',2,'touch');
 target.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,composed:true,detail:1}));
 expect(down.defaultPrevented).toBe(true);expect(touchStart.defaultPrevented).toBe(true);expect(up.defaultPrevented).toBe(true);
 expect(selected).not.toHaveBeenCalled();expect(business).not.toHaveBeenCalled();
 picker.dispose();target.click();expect(business).toHaveBeenCalledOnce();
});

function dispatchPointer(target:Element,type:string,pointerId:number,pointerType='mouse') {
 const event=new MouseEvent(type,{bubbles:true,cancelable:true,composed:true,clientX:15,clientY:25});
 Object.defineProperties(event,{pointerId:{value:pointerId},pointerType:{value:pointerType},isPrimary:{value:true},button:{value:0}});
 target.dispatchEvent(event);return event;
}

/** @aiPurpose Verify custom-provider picking finds the visible object without running its business action. */
// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {acquireGlobalObjectInspection} from '@dancingai/inspection/objects/browser';
import {pickObjectSource} from '../../src/canvas/picker.js';
const cleanups:(()=>void)[]=[];
afterEach(()=>{for(const cleanup of cleanups.splice(0).reverse())cleanup();document.body.replaceChildren();});
it('previews authoritative bounds, suppresses business click, excludes tools and releases after selection',()=>{
 const publication=acquireGlobalObjectInspection(document);cleanups.push(()=>publication.dispose());
 const handle=publication.inspection.register({id:'custom-scene',label:'Scene',isCurrent:()=>true,list:()=>({items:[{id:'actor',label:'Actor',type:'CanvasActor'}],truncated:false}),inspect:id=>({id,label:'Actor',type:'CanvasActor',data:{},relations:[],gaps:[],capabilities:{bounds:()=>({x:10,y:20,width:30,height:40})}}),hitTest:p=>p.x>=10&&p.x<=40&&p.y>=20&&p.y<=60?'actor':undefined});cleanups.push(()=>handle.dispose());
 const scene=document.createElement('button'),tool=document.createElement('button');tool.dataset.dancingaiPageTools='';document.body.append(scene,tool);
 const business=vi.fn(),selected=vi.fn(),cancelled=vi.fn();scene.addEventListener('click',business);
 const picker=pickObjectSource(document,'custom-scene',selected,cancelled);cleanups.push(()=>picker.dispose());
 scene.dispatchEvent(new MouseEvent('pointermove',{bubbles:true,clientX:15,clientY:25}));
 expect(document.querySelector<HTMLElement>('[data-dancingai-overlay-root="object-selection"]')!.style.display).toBe('block');
 tool.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:15,clientY:25}));expect(selected).not.toHaveBeenCalled();
 scene.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:15,clientY:25}));expect(selected).toHaveBeenCalledWith('actor');expect(business).not.toHaveBeenCalled();
 expect(document.querySelector('[data-dancingai-overlay-root="object-selection"]')).toBeNull();
 scene.click();expect(business).toHaveBeenCalledOnce();expect(cancelled).not.toHaveBeenCalled();
});
it('Escape and source unregistration each cancel and remove the overlay',()=>{
 const publication=acquireGlobalObjectInspection(document);cleanups.push(()=>publication.dispose());
 const lease=publication.inspection.register({id:'ephemeral',label:'Scene',isCurrent:()=>true,list:()=>({items:[],truncated:false}),inspect:()=>undefined});
 const cancelled=vi.fn(),first=pickObjectSource(document,'ephemeral',vi.fn(),cancelled);cleanups.push(()=>first.dispose());
 window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));expect(cancelled).toHaveBeenCalledOnce();
 const second=pickObjectSource(document,'ephemeral',vi.fn(),cancelled);cleanups.push(()=>second.dispose());lease.dispose();expect(cancelled).toHaveBeenCalledTimes(2);
 expect(document.querySelector('[data-dancingai-overlay-root="object-selection"]')).toBeNull();
});

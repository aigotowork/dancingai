import type {CanvasScene} from '@dancingai/inspection/browser';
import {isHtmlTool} from '../context-workspace/html/targets.js';

/** Exact scene hit testing, with business events blocked only while picking this canvas. */
export function pickCanvas(scene: CanvasScene, selected: (id: string) => void, cancelled: () => void) {
  const document = scene.adapter.element.ownerDocument, view = document.defaultView!;
  let active = true;
  const overlay = document.createElement('div');
  overlay.setAttribute('data-dancingai-overlay-root', 'canvas-selection');
  overlay.style.cssText = 'position:fixed;pointer-events:none;border:2px solid #3b82f6;background:rgb(59 130 246 / 10%);z-index:2147483000;display:none;box-sizing:border-box';
  document.documentElement.append(overlay);
  function idAt(event: MouseEvent) {
    if (!scene.isCurrent() || event.composedPath().some(node => node instanceof view.Element && isHtmlTool(node))) return;
    if (!event.composedPath().includes(scene.adapter.element)) return;
    return scene.adapter.hitTest({x: event.clientX, y: event.clientY});
  }
  function move(event: PointerEvent) {
    const id = idAt(event), box = id && scene.adapter.read(id)?.node.box;
    Object.assign(overlay.style, box ? {display: 'block', left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px`} : {display: 'none'});
  }
  function down(event: Event) {
    if (!scene.isCurrent() || !event.composedPath().includes(scene.adapter.element)) return;
    event.preventDefault(); event.stopImmediatePropagation();
  }
  function click(event: MouseEvent) {
    if (!event.composedPath().includes(scene.adapter.element)) return;
    const id = idAt(event); event.preventDefault(); event.stopImmediatePropagation();
    if (id) {dispose(); selected(id);}
  }
  function key(event: KeyboardEvent) {if (event.key === 'Escape') {event.preventDefault(); event.stopImmediatePropagation(); dispose(); cancelled();}}
  function cancel() {dispose(); cancelled();}
  function dispose() {
    if (!active) return; active = false;
    for (const type of ['pointerdown', 'mousedown', 'touchstart']) view.removeEventListener(type, down, true);
    view.removeEventListener('pointermove', move, true); view.removeEventListener('click', click, true);
    view.removeEventListener('keydown', key, true); view.removeEventListener('pagehide', cancel); overlay.remove();
  }
  for (const type of ['pointerdown', 'mousedown', 'touchstart']) view.addEventListener(type, down, {capture: true, passive: false});
  view.addEventListener('pointermove', move, true); view.addEventListener('click', click, true);
  view.addEventListener('keydown', key, true); view.addEventListener('pagehide', cancel, {once: true});
  return {dispose};
}

/** @aiPurpose Locate an application provider's objects through its authoritative hit test. @aiUsage Picking blocks business actions only on a hit, excludes tool surfaces, and releases on Escape, navigation or source retirement. */
export function pickObjectSource(document:Document,source:string,selected:(id:string)=>void,cancelled:()=>void) {
 const view=document.defaultView!,core=view.dancingai?.inspection;
 if(!core)throw Error('页面尚未发布对象来源。');
 const generation=core.sources().find(item=>item.id===source&&item.canPick)?.generation;
 if(generation===undefined)throw Error('原对象来源已结束或不支持点选。');
 let active=true;
 const current=()=>view.dancingai?.inspection===core&&core.sources().some(item=>item.id===source&&item.generation===generation);
 const overlay=document.createElement('div');
 overlay.setAttribute('data-dancingai-overlay-root','object-selection');
 overlay.style.cssText='position:fixed;pointer-events:none;border:2px solid #3b82f6;background:rgb(59 130 246 / 10%);z-index:2147483000;display:none;box-sizing:border-box';
 document.documentElement.append(overlay);
 function hit(event:MouseEvent){
  if(!current()){cancel();return;}
  if(event.composedPath().some(node=>node instanceof view.Element&&isHtmlTool(node)))return;
  return core!.hitTest(source,{x:event.clientX,y:event.clientY});
 }
 function move(event:PointerEvent){try{const ref=hit(event),box=ref&&core!.bounds(ref);Object.assign(overlay.style,box?{display:'block',left:`${box.x}px`,top:`${box.y}px`,width:`${box.width}px`,height:`${box.height}px`}:{display:'none'});}catch{cancel();}}
 function down(event:MouseEvent){try{if(hit(event)){event.preventDefault();event.stopImmediatePropagation();}}catch{cancel();}}
 function click(event:MouseEvent){try{const ref=hit(event);if(!ref)return;event.preventDefault();event.stopImmediatePropagation();dispose();selected(ref.id);}catch{cancel();}}
 function key(event:KeyboardEvent){if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();cancel();}}
 function cancel(){if(active){dispose();cancelled();}}
 const stop=core.subscribe(()=>{try{if(!current())cancel();}catch{cancel();}});
 function dispose(){if(!active)return;active=false;stop();overlay.remove();view.removeEventListener('pointermove',move,true);view.removeEventListener('pointerdown',down,true);view.removeEventListener('click',click,true);view.removeEventListener('keydown',key,true);view.removeEventListener('pagehide',cancel);view.removeEventListener('popstate',cancel);view.removeEventListener('hashchange',cancel);}
 view.addEventListener('pointermove',move,true);view.addEventListener('pointerdown',down,true);view.addEventListener('click',click,true);view.addEventListener('keydown',key,true);view.addEventListener('pagehide',cancel);view.addEventListener('popstate',cancel);view.addEventListener('hashchange',cancel);
 return {dispose};
}

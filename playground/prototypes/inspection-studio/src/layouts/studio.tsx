/** @aiPurpose Own viewport allocation, independent scrolling and accessible dock and composer resizing. */
import {useEffect,useRef,useState,type ReactNode,type CSSProperties,type PointerEvent,type KeyboardEvent} from 'react';

/** @aiPurpose Float a draggable inspector above the original page without changing page width. @aiUsage Parent retains width; movement and keyboard arrows are bounded to the preview host. */
export function StudioLayout({header,canvas,dock,width,setWidth,open}:{header:ReactNode;canvas:ReactNode;dock:ReactNode;width:number;setWidth:(value:number)=>void;open:boolean}) {
  const root=useRef<HTMLElement>(null),[bounds,setBounds]=useState({width:1440,height:870}),[position,setPosition]=useState<{x:number;y:number}|null>(null);
  const drag=useRef<{x:number;y:number;left:number;top:number}|null>(null);
  useEffect(()=>{const node=root.current;if(!node)return;const observer=new ResizeObserver(entries=>setBounds({width:entries[0].contentRect.width,height:entries[0].contentRect.height}));observer.observe(node);return()=>observer.disconnect();},[]);
  const mobile=bounds.width<=760,gap=mobile?10:12,actualWidth=Math.min(width,bounds.width-gap*2),height=mobile?Math.min(bounds.height-gap*2,Math.max(380,bounds.height*.7)):Math.min(700,bounds.height-gap*2);
  const left=Math.min(Math.max(gap,position?.x??bounds.width-actualWidth-gap),bounds.width-actualWidth-gap);
  const top=Math.min(Math.max(gap,position?.y??(mobile?bounds.height-height:gap)),Math.max(gap,bounds.height-height-gap));
  function resize(event:PointerEvent<HTMLDivElement>){event.currentTarget.setPointerCapture(event.pointerId);}
  function move(event:PointerEvent<HTMLDivElement>){if(event.currentTarget.hasPointerCapture(event.pointerId)&&root.current){const box=root.current.getBoundingClientRect();setWidth(Math.min(620,Math.max(320,left+actualWidth-(event.clientX-box.left))));}}
  function keys(event:KeyboardEvent<HTMLDivElement>){if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();setWidth(Math.min(620,Math.max(320,width+(event.key==='ArrowLeft'?20:-20))));}}
  const geometry={'--studio-dock-width':`${actualWidth}px`,'--studio-float-left':`${left}px`,'--studio-float-top':`${top}px`,'--studio-float-height':`${height}px`} as CSSProperties;
  return <div className="studio-app" data-ui-layout="inspection-studio" data-dock-open={open} style={geometry}>{header}<main ref={root} className="studio-workspace"><section className="canvas-slot" aria-label="页面现场">{canvas}</section>{open&&<aside className="floating-inspector" aria-label="检查与反馈浮层" data-ui-layout="floating-inspector"><div className="dock-resizer" role="separator" aria-label="调整检查面板宽度" aria-orientation="vertical" aria-valuenow={Math.round(actualWidth)} aria-valuemin={Math.min(320,actualWidth)} aria-valuemax={620} tabIndex={0} onPointerDown={resize} onPointerMove={move} onKeyDown={keys}/><div className="dock-slot"><div className="floating-drag-handle" role="button" tabIndex={0} aria-label="移动检查与反馈浮层" onPointerDown={event=>{event.currentTarget.setPointerCapture(event.pointerId);drag.current={x:event.clientX,y:event.clientY,left,top};}} onPointerMove={event=>{if(!event.currentTarget.hasPointerCapture(event.pointerId)||!drag.current)return;setPosition({x:drag.current.left+event.clientX-drag.current.x,y:drag.current.top+event.clientY-drag.current.y});}} onKeyDown={event=>{const offsets:Record<string,[number,number]>={ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowUp:[0,-24],ArrowDown:[0,24]};const offset=offsets[event.key];if(offset){event.preventDefault();setPosition({x:left+offset[0],y:top+offset[1]});}}}><span/></div>{dock}</div></aside>}</main></div>;
}

/** @aiPurpose Keep inspection and conversation simultaneously usable. @aiUsage Parent owns split value; drag and arrow keys change only region allocation. */
export function InspectionConversationLayout({inspector,composer,split,setSplit,focus}:{inspector:ReactNode;composer:ReactNode;split:number;setSplit:(value:number)=>void;focus:'both'|'inspect'|'compose'}) {
  const root=useRef<HTMLDivElement>(null),[height,setHeight]=useState(0);
  useEffect(()=>{const node=root.current;if(!node)return;const observer=new ResizeObserver(entries=>setHeight(entries[0].contentRect.height));observer.observe(node);return()=>observer.disconnect();},[]);
  const minimumComposerHeight=150,separatorHeight=6;
  const maximumShare=height?Math.max(35,Math.min(70,(height-minimumComposerHeight-separatorHeight)/height*100)):70;
  const visibleSplit=Math.min(maximumShare,split);
  function move(event:PointerEvent<HTMLDivElement>){if(event.currentTarget.hasPointerCapture(event.pointerId)&&root.current){const box=root.current.getBoundingClientRect();setSplit(Math.min(maximumShare,Math.max(35,(event.clientY-box.top)/box.height*100)));}}
  function keys(event:KeyboardEvent<HTMLDivElement>){if(['ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();setSplit(Math.min(maximumShare,Math.max(35,visibleSplit+(event.key==='ArrowUp'?-3:3))));}}
  return <div ref={root} className="inspection-conversation" data-ui-layout="inspection-conversation" data-focus={focus} style={{'--inspector-share':`${visibleSplit}%`} as CSSProperties}>
    <div className="inspector-slot">{inspector}</div><div className="composer-resizer" role="separator" aria-label="调整检查与反馈区高度" aria-orientation="horizontal" aria-valuenow={Math.round(visibleSplit)} aria-valuemin={35} aria-valuemax={Math.round(maximumShare)} tabIndex={0} onPointerDown={event=>event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={move} onKeyDown={keys}><span/></div><div className="composer-slot">{composer}</div>
  </div>;
}

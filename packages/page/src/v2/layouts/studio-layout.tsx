import {usePageIds} from '../../automation.js';
import {StudioTool as IconButton} from '../../context-workspace/studio-controls.js';
/** One bounded floating workspace; native panels and feedback retain their owners. */
import {Button,ToolPanelLayout} from '@dancingai/ui';
import {ArrowLeft, Braces, Code2, Layers, Boxes, MessageSquare, X, Maximize2, Minimize2, GripVertical} from 'lucide-react';
import {createPortal} from 'react-dom';
import {createContext, useContext, useCallback, useLayoutEffect, useRef, useState, type ReactNode, type Ref, type KeyboardEventHandler, type PointerEvent, type KeyboardEvent, type CSSProperties} from 'react';
import {bindFloatingPanelDrag, bindFloatingPanelResize, createPanelPreferences} from '@dancingai/ui/dom';
import type {CommentPlacementOptions} from '../lightweight/placement.js';
import {runtimePresentationStyles} from '../investigation/presentation/styles.js';
import {studioStyles} from '../../context-workspace/studio-styles.js';
export type ToolSurface = 'feedback' | 'html' | 'runtime' | 'css' | 'objects';
const PanelHeading = createContext<((heading: HTMLElement | null) => void) | undefined>(undefined);
export const useToolPanelHeading = () => useContext(PanelHeading);
const ActiveSurface = createContext<ToolSurface>('html');
const VisibleRegions = createContext({inspect: true, compose: true});
export const useVisibleToolRegions = () => useContext(VisibleRegions);
const HeadingTools = createContext<HTMLElement|null|undefined>(undefined);
const StudioFocus = createContext({focus:'both' as 'both'|'inspect'|'compose',toggle:(_surface:ToolSurface)=>{},setSubject:(_label:string)=>{}});
const PanelSubject = createContext<((label:string)=>void)|undefined>(undefined);
export const useToolPanelSubject=()=>useContext(PanelSubject);
/** Keep native controls in the prototype's single compact heading. */
export function ToolPanelTools({children,active=true}:{children:ReactNode;active?:boolean}) {const target=useContext(HeadingTools);if(!active)return null;return target?createPortal(children,target):target===undefined?<div className="dv-inspector-standalone-tools">{children}</div>:null;}

/** The shell owns movement and allocation. Hidden surfaces retain selection and drafts. */
export function TwoPanelLayout({rootRef, subject, launcher, status, feedback, inspection, css, objects, overlays, foreground='feedback', picking=false, mode='standard', lightExpanded=true, lightDetails=false, onKeyDown, inspectionOpen=true, feedbackOpen=true,inspectionSurface}: {
 rootRef?:Ref<HTMLDivElement>; subject:boolean; launcher:ReactNode; status?:ReactNode; feedback:ReactNode; inspection:ReactNode; css?:ReactNode; objects?:ReactNode; overlays?:ReactNode; foreground?:ToolSurface; picking?:boolean; mode?:'standard'|'lightweight'; lightExpanded?:boolean; lightDetails?:boolean; onKeyDown?:KeyboardEventHandler<HTMLDivElement>; inspectionOpen?:boolean; feedbackOpen?:boolean;inspectionSurface?:ToolSurface;
}) {
 const ids = usePageIds();
 const toolbar=useRef<HTMLElement>(null);
 const [toolbarGrip,setToolbarGrip]=useState<HTMLButtonElement|null>(null);
 const shell=useRef<HTMLDivElement>(null), corner=useRef<HTMLButtonElement>(null), last=useRef<ToolSurface>('html');
 if(foreground!=='feedback')last.current=foreground;
 const [focusedSubject,setFocusedSubject]=useState(''),[contentHeight,setContentHeight]=useState(0);
 const [split,setSplit]=useState(59),[focus,setFocus]=useState<'both'|'inspect'|'compose'>('both');
 const inspectVisible=inspectionOpen && (focus!=='compose'||!feedbackOpen), composeVisible=feedbackOpen && (focus!=='inspect'||!inspectionOpen);
 const maximumSplit=contentHeight?Math.max(35,Math.min(70,(contentHeight-156)/contentHeight*100)):70,visibleSplit=Math.min(maximumSplit,split);
 const resizeEnd=useRef<(()=>void)|undefined>(undefined);
 useLayoutEffect(()=>{const node=shell.current;if(!node)return;const measure=()=>setContentHeight(node.clientHeight);const observer=new ResizeObserver(measure);observer.observe(node);measure();return()=>observer.disconnect();},[]);
 useLayoutEffect(()=>()=>resizeEnd.current?.(),[]);
 useLayoutEffect(()=>{setFocus(value=>value==='both'?value:foreground==='feedback'?'compose':'inspect');},[foreground]);
 useLayoutEffect(()=>{if(subject||!toolbar.current||!toolbarGrip)return;const preferences=createPanelPreferences(toolbar.current.ownerDocument,'page');const drag=bindFloatingPanelDrag(toolbar.current,toolbarGrip,{keepFullyVisible:true,position:preferences.read('launcher').position,onPositionChange:position=>preferences.save('launcher',{position})});return()=>drag.dispose();},[subject,toolbarGrip]);
 useLayoutEffect(()=>{if(subject||!shell.current||!corner.current)return;const node=shell.current,preferences=createPanelPreferences(node.ownerDocument,'page');const drag=bindFloatingPanelDrag(node,node,{handleSelector:'.dv-tool-heading',keepFullyVisible:true,position:preferences.read('studio').position,onPositionChange:position=>preferences.save('studio',{position})});const appearance=node.ownerDocument.defaultView!.getComputedStyle(node);const minWidth=Number.parseFloat(appearance.getPropertyValue('--hui-studio-min-width')),minHeight=Number.parseFloat(appearance.getPropertyValue('--hui-studio-min-height'));const resize=bindFloatingPanelResize(node,corner.current,{...(Number.isFinite(minWidth)?{minWidth}:{}),...(Number.isFinite(minHeight)?{minHeight}:{})});return()=>{resize.dispose();drag.dispose();};},[subject]);
 function resize(event:PointerEvent<HTMLButtonElement>){
  if(event.button!==0||event.isPrimary===false)return;
  event.preventDefault();resizeEnd.current?.();const node=event.currentTarget, view=node.ownerDocument.defaultView!, top=event.clientY, originalSplit=visibleSplit, height=contentHeight||shell.current!.clientHeight,id=event.pointerId;
  const move=(next:globalThis.PointerEvent)=>{if(next.pointerId!==id)return;setSplit(Math.max(35,Math.min(maximumSplit,originalSplit+(next.clientY-top)/height*100)));};
  const end=(next?:globalThis.PointerEvent)=>{if(next&&next.pointerId!==id)return;view.removeEventListener('pointermove',move);view.removeEventListener('pointerup',end);view.removeEventListener('pointercancel',end);view.removeEventListener('blur',cancel);resizeEnd.current=undefined;};
  const cancel=()=>end();resizeEnd.current=cancel;
  view.addEventListener('pointermove',move);view.addEventListener('pointerup',end);view.addEventListener('pointercancel',end);view.addEventListener('blur',cancel);
 }
 function keyResize(event:KeyboardEvent<HTMLButtonElement>) {if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();setSplit(value=>Math.max(35,Math.min(maximumSplit,value+(event.key==='ArrowUp'?-3:3))));}
 return <StudioFocus.Provider value={{focus,setSubject:setFocusedSubject,toggle:surface=>setFocus(value=>value==='both'?(surface==='feedback'?'compose':'inspect'):'both')}}><ActiveSurface.Provider value={inspectionSurface??(foreground==='feedback'?last.current:foreground)}><div {...ids('workspace')} ref={rootRef} className={`dv-tools${subject?' dv-tools-subject':''}`} data-hui-tooltip-container="" data-mode={mode} data-light-expanded={lightExpanded} data-light-details={lightDetails} data-picking={picking} data-foreground={foreground} onKeyDown={onKeyDown}>
  <nav {...ids('toolbar')} ref={toolbar} className="dv-tool-launcher hui-toolbar" aria-label="页面工具"><VisibleRegions.Provider value={{inspect: inspectVisible, compose: composeVisible}}>{!subject&&<IconButton {...ids('toolbar-drag')} ref={setToolbarGrip} className="dv-launcher-drag" label="移动工具栏"><GripVertical/></IconButton>}{launcher}</VisibleRegions.Provider></nav>
  {status&&!picking&&<div {...ids('workspace-status')} className="dv-tool-status" role="status">{status}</div>}
  <div {...ids('panels')} ref={shell} className="dv-tool-panels" hidden={picking||(!inspectionOpen&&!feedbackOpen)} data-inspect={inspectVisible} data-compose={composeVisible} style={{'--hui-studio-split':visibleSplit/100} as CSSProperties}>
   <div {...ids('panel-focus-bar')} className="dv-studio-focus-return" hidden={focus==='both'}><Button {...ids('panel-focus-return')} variant="quiet" onClick={()=>setFocus('both')}><ArrowLeft/>返回</Button><span>{focusedSubject}</span></div>
   <div {...ids('inspection-region')} className="dv-studio-inspect" hidden={!inspectVisible}>{inspection}{css}{objects}</div>
   {inspectVisible&&composeVisible&&<button {...ids('panel-split-resize')} aria-controls={ids("inspection-region").id} className="dv-studio-split" role="separator" aria-label="调整检查与反馈分区" aria-orientation="horizontal" aria-valuemin={35} aria-valuemax={Math.round(maximumSplit)} aria-valuenow={Math.round(visibleSplit)} onPointerDown={event=>resize(event)} onKeyDown={event=>keyResize(event)}/>}
   <div {...ids('feedback-region')} className="dv-studio-compose" hidden={!composeVisible}>{feedback}</div>
   {!subject&&<button {...ids('panel-resize')} ref={corner} type="button" className="hui-panel-resize" aria-label="调整工作区大小"/>}
  </div>
  {overlays}
 </div></ActiveSurface.Provider></StudioFocus.Provider>;
}

/** Preserve the child root while selecting the visible inspection surface. */
export function ToolPanel({surface,name,open,onClose,onActivate,children,picking=false,contentHeading=surface==='feedback',compact=false}: {
 surface:ToolSurface; name:string;open:boolean;onClose():void;onActivate?():void;children:ReactNode;document:Document;subject:boolean;compact?:boolean;onCompactChange?(compact:boolean):void;contentHeading?:boolean;picking?:boolean;commentPlacement?:CommentPlacementOptions;
}) {
 const ids = usePageIds();
 const active=useContext(ActiveSurface),{focus,toggle,setSubject}=useContext(StudioFocus);
 const reportSubject=useCallback((label:string)=>{if(active===surface)setSubject(label);},[active,surface,setSubject]);
 const [headingTools,setHeadingTools]=useState<HTMLDivElement|null>(null);
 const headingHost=useRef<HTMLDivElement|null>(null),lastHeading=useRef<HTMLElement|null>(null);
 const borrowedTools=useRef<{node:HTMLElement;parent:HTMLElement}|null>(null);
 const attachHeading=useCallback((element:HTMLElement|null)=>{
  lastHeading.current=element;const previous=borrowedTools.current;
  if(previous){if(previous.parent.isConnected)previous.parent.append(previous.node);else previous.node.remove();borrowedTools.current=null;}
  const tools=element?.querySelector<HTMLElement>('[data-feedback-header-tools]');
  if(tools&&headingHost.current&&tools.parentElement){borrowedTools.current={node:tools,parent:tools.parentElement};headingHost.current.append(tools);}
  const close=element?.querySelector<HTMLButtonElement>('[aria-label="关闭反馈"]');if(close)close.hidden=true;
 },[]);
 const attachTools=useCallback((node:HTMLDivElement|null)=>{headingHost.current=node;setHeadingTools(node);if(lastHeading.current)attachHeading(lastHeading.current);},[attachHeading]);
 const Icon=surface==='feedback'?MessageSquare:surface==='runtime'?Layers:surface==='html'?Code2:surface==='css'?Braces:Boxes;
 return <ToolPanelLayout {...ids(`panel-${surface}`)} contentClassName="dv-tool-content" scroll={surface==='feedback'?'body':'nested'} className={`dv-tool-panel ${surface==='feedback'?'dv-tool-feedback':'dv-tool-inspection'}`} role="region" aria-label={name} data-surface={surface} data-compact={compact} data-active={surface==='feedback'||active===surface} data-picking={picking} hidden={!open} onPointerDownCapture={onActivate} onFocusCapture={onActivate} heading={<header {...ids(`panel-${surface}-heading`)} className="dv-tool-heading panel-heading" data-harness-panel-drag-handle="" data-ui-block={surface==='feedback'?'feedback-heading':'inspector-heading'}><div className="panel-name"><Icon className="inspector-mark"/><h2>{surface==='feedback'?'反馈':'Inspector'}</h2>{surface!=='feedback'&&<span className="dv-studio-mode mode-badge">{surface==='runtime'?'Runtime':surface==='objects'?'对象':surface==='html'?'HTML':'CSS'}</span>}</div><div className="panel-tools"><div {...ids(`panel-${surface}-heading-tools`)} ref={attachTools} className="dv-heading-tools"/><IconButton {...ids(`panel-${surface}-focus`)} label={focus==='both'?(surface==='feedback'?'专注写反馈':'专注检查'):'恢复检查与反馈分区'} onClick={()=>toggle(surface)}>{focus==='both'?<Maximize2/>:<Minimize2/>}</IconButton><IconButton {...ids(`panel-${surface}-close`)} label={`关闭${name}`} variant="quiet" onClick={onClose}><X/></IconButton></div></header>}>
  <PanelSubject.Provider value={reportSubject}><HeadingTools.Provider value={headingTools}><PanelHeading.Provider value={contentHeading?attachHeading:undefined}>{children}</PanelHeading.Provider></HeadingTools.Provider></PanelSubject.Provider>
 </ToolPanelLayout>;
}

export const twoPanelStyles=`
.dv-tools{position:fixed;top:var(--hui-studio-float-offset);right:var(--hui-studio-float-offset);max-width:calc(100vw - var(--hui-studio-viewport-inset));pointer-events:none;font:var(--hui-studio-font-control)/1.5 var(--hui-font);color:var(--hui-text)}
.dv-tool-launcher{pointer-events:auto;display:flex;gap:var(--hui-studio-tiny);width:fit-content;margin:0 0 var(--hui-studio-sm) auto;padding:var(--hui-studio-xs);border-radius:var(--hui-studio-float-radius);box-shadow:var(--hui-shadow)}
.dv-tools[data-picking="true"] .dv-tool-launcher{visibility:hidden}
.dv-tools .dv-tool-panels>.hui-panel-resize{cursor:nwse-resize;pointer-events:auto}.dv-tools .dv-tool-panels>.hui-panel-resize:hover{background-color:var(--hui-selected)}
.dv-launcher-drag{cursor:grab!important;touch-action:none!important}.dv-launcher-drag:active{cursor:grabbing!important}
.dv-tool-status{pointer-events:auto;max-width:var(--hui-studio-float-width);margin:0 0 var(--hui-studio-sm) auto;padding:var(--hui-studio-xs) var(--hui-studio-dense-pad);background:var(--hui-surface);border:1px solid var(--hui-border);border-radius:var(--hui-studio-radius);font-size:var(--hui-studio-font-xs)}
.dv-tool-panels{width:var(--hui-studio-float-width);--hui-studio-composer-action-inset:calc(var(--hui-resize-corner) + var(--hui-studio-xs));position:relative;pointer-events:auto;display:flex;flex-direction:column;height:min(var(--hui-studio-float-height),calc(100dvh - var(--hui-studio-viewport-block-inset)));max-height:calc(100dvh - var(--hui-studio-viewport-block-inset));max-width:calc(100vw - var(--hui-studio-viewport-inset));min-width:min(var(--hui-studio-min-width),calc(100vw - var(--hui-studio-viewport-inset)));padding-left:0;border:1px solid var(--hui-border);border-radius:var(--hui-studio-float-radius);box-shadow:var(--hui-studio-float-shadow);background:var(--hui-surface);overflow:hidden}
.dv-tool-panels :is(.dv-studio-actions,.composer-actions){padding-right:calc(var(--hui-resize-corner) + var(--hui-studio-xs))}
.dv-tool-panels.hui-panel-drag-handle{cursor:auto;touch-action:auto;user-select:auto}
.dv-tool-panels[hidden],.dv-studio-inspect[hidden],.dv-studio-compose[hidden],.dv-tool-panel[hidden],.dv-tool-panel[data-active="false"]{display:none!important}
.dv-studio-focus-return{display:flex;align-items:center;padding:var(--hui-studio-tiny) var(--hui-studio-dense-gap);border-bottom:1px solid var(--hui-border);gap:var(--hui-studio-sm);flex:none}.dv-studio-focus-return[hidden]{display:none}.dv-studio-focus-return .hui-button{font-size:var(--hui-studio-font-xs);min-height:var(--hui-studio-control);padding:var(--hui-studio-xs) var(--hui-studio-sm);gap:var(--hui-studio-xs)}.dv-studio-focus-return svg{width:var(--hui-studio-icon);height:var(--hui-studio-icon)}.dv-studio-focus-return>span{font-size:var(--hui-studio-font-xs);color:var(--hui-muted);margin-left:auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dv-studio-inspect,.dv-studio-compose{min-height:0;min-width:0;display:flex;flex-direction:column;flex:1;overflow:hidden}.dv-tool-panels[data-inspect=true][data-compose=true]>.dv-studio-inspect{flex:0 0 calc((100% - var(--hui-studio-grip-height))*var(--hui-studio-split))}
.dv-studio-split{display:grid;place-items:center;height:var(--hui-studio-split-height);min-height:var(--hui-studio-split-height);flex:none;border:0;border-block:1px solid var(--hui-border);padding:0;cursor:ns-resize;touch-action:none;background:var(--hui-canvas)}.dv-studio-split:after{content:'';width:var(--hui-studio-split-handle);height:var(--hui-studio-tiny);border-radius:var(--hui-studio-tiny);background:var(--hui-border)}.dv-studio-split:hover{background:var(--hui-selected)}.dv-studio-split:focus-visible{outline:2px solid var(--hui-accent);outline-offset:-2px}
.dv-tool-heading{cursor:grab;touch-action:none;user-select:none;display:flex;align-items:center;justify-content:space-between;gap:var(--hui-studio-xs);height:var(--hui-studio-panel-header);min-height:var(--hui-studio-panel-header);padding:0 var(--hui-studio-dense-pad);border-bottom:1px solid var(--hui-border)}.panel-name,.panel-tools,.dv-heading-tools{display:flex;align-items:center;gap:var(--hui-studio-tiny);min-width:0}.panel-name{gap:var(--hui-studio-dense-gap);flex:1;overflow:hidden}.panel-tools,.dv-heading-tools{flex:none}.dv-heading-tools>.dv-inventory-mode{flex:none}.dv-tool-heading h2{font-size:var(--hui-studio-font-control);font-weight:650;margin:0;flex:none}.inspector-mark{width:var(--hui-studio-icon);height:var(--hui-studio-icon);color:var(--hui-accent);flex:none}.dv-studio-mode{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:var(--hui-studio-font-xs);color:var(--hui-muted);background:var(--hui-canvas);border:1px solid var(--hui-border);border-radius:var(--hui-studio-xs);padding:0 var(--hui-studio-xs)}.draft-label{color:var(--hui-muted);font-size:var(--hui-studio-font-xs)}
.dv-tool-inspection>.dv-tool-content{overflow:hidden}.dv-tool-feedback>.dv-tool-content{overscroll-behavior:contain}.dv-tool-content p{overflow-wrap:anywhere}.dv-tool-content textarea{max-width:100%}.dv-tool-content>section{min-height:0}
.dv-inspection-picking{padding:var(--hui-studio-xs) var(--hui-studio-dense-pad);font-size:var(--hui-studio-font-xs);color:var(--hui-muted)}.dv-inspection-compact-controls[hidden]{display:none}.dv-inspection-tree{min-height:70px;min-width:0;overflow:auto;flex:1;padding:var(--hui-studio-xs) var(--hui-studio-sm)}.dv-inspection-details{min-height:0;overflow:auto;flex:1;padding:var(--hui-studio-sm);border-top:1px solid var(--hui-border)}.dv-inspection-tree[hidden],.dv-inspection-details[hidden]{display:none}.dv-css-workspace{height:100%;min-height:0;flex:1}.dv-studio-content-mount[hidden]{display:none}
.dv-tools .hui-icon-button{width:var(--hui-studio-control);min-width:var(--hui-studio-control);height:var(--hui-studio-control);min-height:var(--hui-studio-control);padding:0;border-radius:var(--hui-studio-radius);position:relative}.dv-tools .hui-icon-button svg{width:var(--hui-studio-icon);height:var(--hui-studio-icon)}.dv-tools .hui-button[aria-pressed=true]{background:var(--hui-selected);color:var(--hui-accent)}.dv-tools .hui-button{font-size:var(--hui-studio-font-control)}
.dv-tools-subject{position:relative;top:auto;right:auto;padding:var(--hui-studio-sm);max-width:100%}
/* A host in an auto-sized grid row can report no usable query height. Keep the editor usable inside that host. */
.dv-tools-subject>.dv-tool-panels{max-width:100%;min-height:var(--hui-studio-min-height);height:min(var(--hui-studio-float-height),calc(100cqh - var(--hui-studio-embedded-block-inset)))}
${studioStyles}
${runtimePresentationStyles}
`;

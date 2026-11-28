import {navigateInspectionTabs} from './tab-keyboard.js';
import {usePageIds, selectorKey} from '../automation.js';
/** @aiPurpose Inspect supplied native facts and hand off component source, structure and props together. */
import {MediaReader} from '@dancingai/ui';
import {anchoredSourceEvidence, snapshotSourceEvidence} from '../service-feedback/source-positions.js';
import {StudioTool as IconButton} from './studio-controls.js';
import {useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode,type RefObject} from 'react';
import {ToolPanelTools,useToolPanelSubject} from '../v2/layouts/studio-layout.js';
import {Button,Dialog,ValueSummaryList,NumberStepper,TreeRow,Popover,IconLink,CodeBlock,type ValueSummaryItem} from '@dancingai/ui';
import {ArrowLeft,Camera,Check,Copy,Download,Eye,EyeOff,FileCode2,Layers,ListTree,Minus,Monitor,Plus,RefreshCw,Square,Tags,X,Save,Info,ArrowUpRight,Infinity as InfinityIcon,MoreHorizontal} from 'lucide-react';
import {captureStructure,formatContextStructure,CONTEXT_MAX_NODES,type ContextCapture,type ContextSnapshot,type ContextVisualRole,type InspectionProvider,type InspectionStructure} from '@dancingai/inspection-contracts/context';
import {createStructurePreview} from '@dancingai/inspection/overlay';
import type {InspectionActionPorts} from './copy-actions.js';
import {contextImagePng,ProviderCopyActions} from './copy-actions.js';
import {useCopyNotice} from './interaction.js';
import type {PromptResourceInput} from '../feedback-ui/context-composer/contracts.js';
import {formatInspectionPanelCopy} from '../feedback-ui/context-composer/inspection-summary.js';
import {saveLocalReference, supportsLocalReferences} from '../local-reference/page.js';
import {RenderedContent} from '../v2/investigation/presentation/runtime-details.js';

type View='overview'|'state'|'structure'|'advanced';
export type StudioRange={rootId?:string;depth:number|null};
export function useWideStudio(root: RefObject<HTMLDivElement | null>, active: boolean) {
 const [wide,setWide]=useState(false);
 useEffect(()=>{
  const element=root.current;
  if(!active||!element)return;
  const measure=()=>setWide(element.clientWidth>=620);
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(measure):undefined;
  observer?.observe(element);measure();return()=>observer?.disconnect();
 },[root,active]);
 return active&&wide;
}
/** Only parentId defines a tree. The same bounded projection is used for reading, paint, copy and material. */
export function projectStudioStructure(input:InspectionStructure,rootId:string|undefined,depth:number|null):InspectionStructure {
 const byId=new Map(input.nodes.map(node=>[node.id,node]));
 const nodes=input.nodes.filter(node=>{let cursor=node,level=0;const seen=new Set([cursor.id]);while(cursor.id!==rootId&&cursor.parentId&&byId.has(cursor.parentId)){if(seen.has(cursor.parentId))return false;seen.add(cursor.parentId);cursor=byId.get(cursor.parentId)!;level++;}return (!rootId||cursor.id===rootId)&&(depth===null||level<=depth);});
 const children=new Map<string|undefined,typeof nodes>();const ids=new Set(nodes.map(node=>node.id));for(const node of nodes){const parent=node.parentId&&ids.has(node.parentId)?node.parentId:undefined;const siblings=children.get(parent)??[];siblings.push(node);children.set(parent,siblings);}const ordered:typeof nodes=[],seen=new Set<string>();const visit=(node:typeof nodes[number])=>{if(seen.has(node.id))return;seen.add(node.id);ordered.push(node);for(const child of children.get(node.id)??[])visit(child);};for(const node of children.get(undefined)??[])visit(node);for(const node of nodes)visit(node);
 return {...input,nodes:ordered};
}
export function studioResource(document:Document,name:string,value:unknown,feedbackAnchor?:PromptResourceInput['feedbackAnchor'],originalSource?:PromptResourceInput['sourceEvidence']):PromptResourceInput {
 const bytes=new TextEncoder().encode(JSON.stringify(value,null,2));let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
 const sourceEvidence=originalSource??anchoredSourceEvidence(document,feedbackAnchor);
 return {...(feedbackAnchor?{feedbackAnchor}:{}),...(sourceEvidence?{sourceEvidence}:{}),source:'file',name,mediaType:'application/json',base64:document.defaultView!.btoa(binary),page:{url:document.location.href,title:document.title},capturedAt:new Date().toISOString()};
}
/** @aiPurpose Render shared bounded summaries and disclose original values. @aiUsage Pass the supplied observation; compact changes only the row layout and preserves complete dialog/copy data. */
export function StudioValues({value,compact=false,follow=false}:{value:unknown;compact?:boolean;follow?:boolean}) {
 const [detail,setDetail]=useState<{label:string;value:unknown}>(),anchor=useRef<HTMLButtonElement|null>(null);
 useEffect(()=>{if(follow)setDetail(previous=>{if(!previous)return previous;const next=value!==null&&typeof value==='object'&&!Array.isArray(value)?(value as Record<string,unknown>)[previous.label]:value;return {...previous,value:next};});},[value,follow]);
 if(value===undefined)return <div className="dv-studio-empty">此项未提供</div>;
 const entries:[string,unknown][]=value!==null&&typeof value==='object'&&!Array.isArray(value)?Object.entries(value):[['值',value]];
 const items:ValueSummaryItem[]=entries.map(([name,item])=>({name,summary:JSON.stringify(item)??'undefined',actionLabel:`查看 ${name} 详情`,kind:typeof item==='string'?'string':typeof item==='number'?'number':typeof item==='boolean'?'boolean':'other'}));
 return <><ValueSummaryList items={items} variant={compact?'compact':'columns'} onSelect={(item,trigger)=>{anchor.current=trigger;setDetail({label:item.name,value:entries.find(([name])=>name===item.name)?.[1]});}}/><Dialog floating open={!!detail} onOpenChange={open=>{if(!open)setDetail(undefined);}} title={detail?.label??'值详情'} returnFocus={anchor.current}><CodeBlock className="dv-studio-value-detail" label={detail?.label??'值详情'} value={JSON.stringify(detail?.value,null,2)??'undefined'}/></Dialog></>;
}
/** Display recorded Hook values rather than the transport envelope; preserve absent/error outcomes as supplied. */
export function studioState(value:unknown):unknown {
 if(!value||typeof value!=='object'||Array.isArray(value))return value;
 const result=value as Record<string,unknown>,sample=result.snapshot;
 if(result.status==='found'&&sample&&typeof sample==='object'&&Array.isArray((sample as Record<string,unknown>).hooks)){
  return Object.fromEntries(((sample as Record<string,unknown>).hooks as Record<string,unknown>[]).map((hook,index)=>[typeof hook.name==='string'?hook.name:`槽位 ${typeof hook.index==='number'?hook.index+1:index+1}`,hook.value]));
 }
 return value;
}
function studioProps(value:unknown){return value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).filter(([key])=>!key.startsWith('data-dancingai-'))):value;}
function levels(structure:InspectionStructure){const byId=new Map(structure.nodes.map(node=>[node.id,node]));return new Map(structure.nodes.map(node=>{let level=0,parent=node.parentId;const seen=new Set([node.id]);while(parent&&byId.has(parent)&&!seen.has(parent)){seen.add(parent);level++;parent=byId.get(parent)!.parentId;}return [node.id,level];}));}

/** Extracted from the prototype's StructureDepthControl; all resumes the last numeric range. */
export function StudioDepthControl({depth,onDepth}:{depth:number|null;onDepth(depth:number|null):void}) {
 const finite=useRef(depth??2);useEffect(()=>{if(depth!==null)finite.current=depth;},[depth]);
 return <NumberStepper className="dv-studio-depth structure-depth-control" label="向下展示层数" value={depth??finite.current} displayValue={depth===null?'':undefined} inputDisabled={depth===null} min={0} max={CONTEXT_MAX_NODES-1} decreaseLabel="减少一层" increaseLabel="增加一层" onValueChange={onDepth}><IconButton label="所有后代" aria-pressed={depth===null} onClick={()=>onDepth(depth===null?finite.current:null)}><InfinityIcon/></IconButton></NumberStepper>;
}

/** The prototype's fact layout consumes the native sample without exposing transport envelopes. */
function StudioOverview({snapshot,source,onResource}:{snapshot:ContextSnapshot;source?:string;onResource?:()=>void}) {
 const state=snapshot.kind==='component'?studioState(snapshot.state):{tagName:snapshot.element.tag,...(snapshot.element.name?{name:snapshot.element.name}:{})};
 return <div className="object-overview"><h3 className="section-label">对象概况</h3><dl className="dv-studio-facts object-facts"><div><dt>类型</dt><dd>{snapshot.kind==='component'?'React 组件':'HTML 元素'}</dd></div>{snapshot.kind==='element'&&snapshot.rect&&<div><dt>尺寸</dt><dd>{Math.round(snapshot.rect.width)} × {Math.round(snapshot.rect.height)} <small>px</small></dd></div>}{source&&<div><dt>位置</dt><dd className="object-path">{source}</dd></div>}<div><dt>页面</dt><dd>{snapshot.page.title}</dd></div></dl><h3 className="section-label">{snapshot.kind==='element'?'元素属性':'当前状态'}<span>{new Date(snapshot.capturedAt).toLocaleTimeString()}</span></h3><div className="state-preview"><StudioValues value={state} compact/></div>{snapshot.kind==='component'&&snapshot.rendered&&<RenderedContent dom={{status:'found',value:snapshot.rendered}}/>}{snapshot.kind==='element'&&snapshot.element.text&&<><h3 className="section-label">可见内容</h3><pre>{snapshot.element.text}</pre></>}{onResource&&<button className="resource-shortcut" onClick={onResource}><span className="resource-shortcut-icon"><FileCode2/></span><span>关联资源</span><ArrowUpRight/></button>}</div>;
}

/** Native providers remain authoritative. Details are sampled without eager image capture. */
export function InspectionStudioPanel({document,provider,nodeId,active,onSelect,onHover,readSnapshot,captureImage,advanced,runtimeValues,selectedSource,...ports}:{
 document:Document;provider:InspectionProvider;nodeId:string|undefined;active:boolean;onSelect(id:string):void|Promise<boolean>;onHover?(id?:string):void;readSnapshot(id:string,signal:AbortSignal):Promise<ContextSnapshot>;captureImage?(id:string,role:ContextVisualRole,signal:AbortSignal):Promise<ContextCapture>;advanced?:ReactNode;
 runtimeValues?(id:string,active:boolean,revision:number):ReactNode;selectedSource?: InspectionStructure['nodes'][number]['source'];
}&InspectionActionPorts){
 const pageId = usePageIds();
 const ids = (name: string) => pageId(`${provider.kind === "html" ? "html" : "runtime"}-${name}`);
  const [view,setView]=useState<View>(runtimeValues?'state':'overview'),[range,setRange]=useState<StudioRange>({depth:2}),[paint,setPaint]=useState(false),[labels,setLabels]=useState(false),[inventory,setInventory]=useState<InspectionStructure>(),[observation,setObservation]=useState<{provider:InspectionProvider;id:string;value:ContextSnapshot}>(),[error,setError]=useState(''),[loading,setLoading]=useState(false),[revision,setRevision]=useState(0),[navigation,setNavigation]=useState(false),[search,setSearch]=useState(''),[sourceOpen,setSourceOpen]=useState(false),[gapsOpen,setGapsOpen]=useState(false),[saveOpen,setSaveOpen]=useState(false),[imageOpen,setImageOpen]=useState(false),[imageRole,setImageRole]=useState<ContextVisualRole>('selected'),[imageCapture,setImageCapture]=useState<ContextCapture>(),[imageBusy,setImageBusy]=useState(false),[manual,setManual]=useState<string>();
 const root=useRef<HTMLDivElement>(null),camera=useRef<HTMLButtonElement>(null),sourceButton=useRef<HTMLButtonElement>(null),navigator=useRef<HTMLButtonElement>(null),imagePending=useRef<AbortController | undefined>(undefined),latest=useRef({nodeId,active,provider,readSnapshot,captureImage,ports});latest.current={nodeId,active,provider,readSnapshot,captureImage,ports};
 const liveReader=!!runtimeValues, wide=useWideStudio(root,liveReader&&active);
 const snapshot=active&&observation?.provider===provider&&observation.id===nodeId?observation.value:undefined;
 const readOverview=!liveReader||view==='overview';
 const canRead=liveReader?active&&!!nodeId:!!snapshot&&!loading;
 const copyNotice=useCopyNotice();
 // Inventory belongs to the provider and explicit refresh, not to each selection.
 const inventoryCache=useRef<{provider:InspectionProvider;revision:number;structure:InspectionStructure}|undefined>(undefined);
 useEffect(()=>{
  const cached=inventoryCache.current;
  if(cached?.provider!==provider){inventoryCache.current=undefined;setInventory(undefined);}
  if(!active){if(cached?.provider===provider)inventoryCache.current={...cached,revision:-1};return;}
  if(cached?.provider===provider&&cached.revision===revision&&(!nodeId||cached.structure.nodes.some(node=>node.id===nodeId)))return;
  let current=true;const abort=new AbortController();
  void provider.readStructure({depth:CONTEXT_MAX_NODES,technical:false,...(nodeId?{selectedId:nodeId}:{})}).then(structure=>{
   if(current&&!abort.signal.aborted&&provider.isCurrent()){inventoryCache.current={provider,revision,structure};setInventory(structure);}
  }).catch(reason=>{if(current&&!abort.signal.aborted)setError(reason instanceof Error?reason.message:String(reason));});
  return()=>{current=false;abort.abort();};
 },[provider,nodeId,active,revision]);
 useEffect(()=>{setImageCapture(undefined);setImageOpen(false);setSourceOpen(false);setGapsOpen(false);setSaveOpen(false);return()=>imagePending.current?.abort();},[provider,nodeId,active]);
 useEffect(()=>{let current=true;const abort=new AbortController();setError('');setObservation(undefined);if(!active||!nodeId||!readOverview){setLoading(false);return()=>abort.abort();}setLoading(true);
  void latest.current.readSnapshot(nodeId,abort.signal).then(sample=>{if(current&&!abort.signal.aborted&&provider.isCurrent())setObservation({provider,id:nodeId,value:sample});}).catch(reason=>{if(current&&!abort.signal.aborted)setError(reason instanceof Error?reason.message:String(reason));}).finally(()=>{if(current)setLoading(false);});
  return()=>{current=false;abort.abort();};
 },[provider,nodeId,active,revision,readOverview]);
 useEffect(()=>{if(liveReader&&nodeId)setView('state');},[liveReader,provider,nodeId]);
 useEffect(()=>{setRange(previous=>({depth:previous.depth}));},[provider.kind,provider.scopeId]);
 const projection=useMemo(()=>inventory?projectStudioStructure(inventory,range.rootId,range.depth):undefined,[inventory,range]);
 const focusLabel=inventory?.nodes.find(node=>node.id===range.rootId)?.label;
 const evidence=snapshot && snapshotSourceEvidence(snapshot);
 const source=snapshot?.kind==='component'?snapshot.component.source:evidence?.kind==='original'?evidence.location:selectedSource??inventory?.nodes.find(node=>node.id===nodeId)?.source;
 const label=snapshot?.kind==='component'?snapshot.component.displayName:snapshot?.kind==='element'?`<${snapshot.element.tag}>${snapshot.element.name?' · '+snapshot.element.name:''}`:inventory?.nodes.find(node=>node.id===nodeId)?.label;
 const reportSubject=useToolPanelSubject();useEffect(()=>{if(active&&label)reportSubject?.(label);},[active,label,reportSubject]);
 const rangeRef=useRef({projection,snapshot,view,range});rangeRef.current={projection,snapshot,view,range};
 function assertCurrent(id?:string){const current=latest.current;if(!current.active||!current.provider.isCurrent()||id!==current.nodeId)throw Error('原检查对象已变更，请重新读取。');}
 async function currentCapture(signal:AbortSignal,structureOnly=false):Promise<ContextCapture|undefined>{
  const id=latest.current.nodeId;if(!id)return;const original=latest.current.provider;assertCurrent(id);const current=rangeRef.current;const sample=(!liveReader?current.snapshot:undefined)??await latest.current.readSnapshot(id,signal);signal.throwIfAborted();assertCurrent(id);if(original!==latest.current.provider)throw Error('原检查范围已结束。');
  if(structureOnly||current.view==='structure'){if(!current.projection)return;return {snapshot:sample,structure:captureStructure(current.projection,id,{preserveScope:true})};}
  return {snapshot:sample,...(current.projection?{structure:captureStructure(current.projection,id,{preserveScope:true})}:{})};
 }
 useEffect(()=>{if(!active)return;ports.onStudioActions?.({structure:signal=>currentCapture(signal,true),screenshot:async signal=>{const id=latest.current.nodeId;if(!id||!latest.current.captureImage)return;const result=await latest.current.captureImage(id,'selected',signal);signal.throwIfAborted();assertCurrent(id);return result;}});return()=>ports.onStudioActions?.(undefined);},[provider,active,ports.onStudioActions]);
 useEffect(()=>{if(!active||view!=='structure'||!paint||!projection)return;const surface=createStructurePreview({document,select:onSelect,obstacles:()=>{const rect=root.current?.closest('.dv-tool-panels')?.getBoundingClientRect();return rect?[{x:rect.x,y:rect.y,width:rect.width,height:rect.height}]:[];}});surface.update(projection,labels,nodeId);let live=true,frame=0;
  const refresh=()=>{if(frame)return;frame=document.defaultView!.requestAnimationFrame(()=>{frame=0;void provider.readStructure({depth:CONTEXT_MAX_NODES,technical:false}).then(structure=>{if(live&&provider.isCurrent())surface.update(projectStudioStructure(structure,range.rootId,range.depth),labels,nodeId);}).catch(()=>{});});};const window=document.defaultView!;window.addEventListener('scroll',refresh,true);window.addEventListener('resize',refresh);return()=>{live=false;window.cancelAnimationFrame(frame);window.removeEventListener('scroll',refresh,true);window.removeEventListener('resize',refresh);surface.dispose();};
 },[document,provider,active,view,paint,labels,projection,nodeId,range]);
 async function run(action:()=>Promise<void>){setError('');try{await action();}catch(reason){if(latest.current.active)setError(reason instanceof Error?reason.message:String(reason));}}
 function payload(value:ContextCapture){return {kind:'inspection-panel',version:1,origin:{kind:provider.kind,scopeId:provider.scopeId,nodeId,view,...(view==='structure'?{...range,scope:range.rootId?'selected':'page'}:{})},capture:value};}
 async function add(anchor:HTMLElement){await run(async()=>{const value=await currentCapture(new AbortController().signal);if(!value)return;const accepted=ports.onAddResource?await ports.onAddResource(studioResource(document,`inspection-${provider.kind}-${view}.json`,payload(value),value.snapshot.feedbackAnchor,snapshotSourceEvidence(value.snapshot))):await ports.onAddLocal(value);if(!accepted)throw Error('当前草稿未接纳内容，请核对。');copyNotice(anchor,'已加入当前面板内容');});}
 async function copy(anchor:HTMLElement){await run(async()=>{const value=await currentCapture(new AbortController().signal);if(!value)return;const text=formatInspectionPanelCopy(payload(value), value.snapshot.page.url) ?? (view==='structure'&&value.structure?formatContextStructure(value.structure):JSON.stringify(payload(value),null,2));try{await document.defaultView!.navigator.clipboard.writeText(text);copyNotice(anchor,'已复制');}catch{setManual(text);}});}
 async function loadImage(role:ContextVisualRole){const id=nodeId;if(!id||!captureImage)return;imagePending.current?.abort();const abort=new AbortController();imagePending.current=abort;setImageCapture(undefined);setImageRole(role);setImageBusy(true);setError('');try{const value=await captureImage(id,role,abort.signal);assertCurrent(id);if(!abort.signal.aborted)setImageCapture(value);}catch(reason){if(!abort.signal.aborted)setError(reason instanceof Error?reason.message:String(reason));}finally{if(imagePending.current===abort)setImageBusy(false);}}
 const retentionProvider=useMemo<InspectionProvider>(()=>({...provider,capture:async(_id,signal)=>{const value=await currentCapture(signal??new AbortController().signal);if(!value)throw Error('当前面板内容不可用');return value;}}),[provider,nodeId,view,range,revision]);
 const orderedInventory=useMemo(()=>inventory?projectStudioStructure(inventory,undefined,null):undefined,[inventory]);
 const treeLevels=useMemo(()=>projection?levels(projection):new Map(),[projection]), navLevels=useMemo(()=>inventory?levels(inventory):new Map(),[inventory]);
 const canSaveReference = imageRole === 'selected' && imageCapture?.snapshot.kind === 'element' && supportsLocalReferences(document);
 const image=imageCapture?.visual?.find(image=>image.role===imageRole);
 async function choose(id:string,close?:()=>void){
  const original=provider;
  try {
   const result=await onSelect(id);
   if(result===false||!latest.current.active||latest.current.provider!==original||!original.isCurrent())return;
   if(liveReader)setView('state');
   close?.();
  } catch(reason){if(latest.current.active&&latest.current.provider===original)setError(reason instanceof Error?reason.message:String(reason));}
 }
 const navigationTree=(inline:boolean)=><><input {...ids('structure-search')} aria-label="搜索页面结构" value={search} onChange={event=>setSearch(event.target.value)} placeholder="搜索组件…" autoFocus={!inline}/><div {...ids('navigation-tree')} className="dv-studio-tree" onPointerLeave={()=>onHover?.()}>{orderedInventory?.nodes.filter(node=>node.label.toLowerCase().includes(search.toLowerCase())).map(node=><TreeRow key={node.id} {...ids(`navigation-node-${selectorKey(node.id)}`)} level={Math.min(inline?5:12,navLevels.get(node.id)??0)} selected={node.id===nodeId} onPointerEnter={()=>onHover?.(node.id)} onFocus={()=>onHover?.(node.id)} onClick={()=>void choose(node.id,inline?undefined:()=>setNavigation(false))} label={node.label} icon={<Layers/>} trailing={<></>}/>)}</div></>;
 return <div {...ids('inspector')} className="dv-studio-panel hui-tool-column" ref={root} data-ui-block="native-inspector">
  <ToolPanelTools active={active}>{!wide&&<IconButton {...ids('structure-open')} ref={navigator} label="浏览页面结构" aria-expanded={navigation} onClick={()=>setNavigation(true)}><ListTree/></IconButton>}{advanced&&<IconButton {...ids('capabilities')} label="能力" aria-pressed={view==='advanced'} onClick={()=>setView(view==='advanced'?(liveReader?'state':'overview'):'advanced')}><MoreHorizontal/></IconButton>}</ToolPanelTools>
  <div {...ids('subject')} className="dv-studio-subject subject-heading" data-ui-block="selected-subject"><Layers/><strong title={label}>{label??(loading?'读取中…':'选择检查对象')}</strong>{source&&<IconButton {...ids('source-open')} ref={sourceButton} label="源码位置" onClick={()=>setSourceOpen(true)}><FileCode2/></IconButton>}{!!snapshot?.gaps.length&&<IconButton {...ids('gaps-open')} label={`读取范围 · ${snapshot.gaps.length} 项`} onClick={()=>setGapsOpen(true)}><Info/></IconButton>}<IconButton {...ids('refresh')} label="刷新当前检查" onClick={()=>setRevision(value=>value+1)} disabled={loading}><RefreshCw/></IconButton></div>
  <div {...ids('tabs')} className="hui-tool-tabs dv-studio-tabs view-tabs" role="tablist" aria-label="对象详情">{([['overview','概览'],['state',provider.kind==='html'?'属性':'属性与状态'],['structure','结构']] as [View,string][]).map(([id,label])=><button key={id} {...ids(`tab-${id}`)} role="tab" aria-selected={view===id} aria-controls={ids('reader').id} tabIndex={view===id?0:-1} onKeyDown={navigateInspectionTabs} onClick={()=>setView(id)}>{label}</button>)}</div>
  {error&&(wide||!navigation)&&<p className="dv-studio-error" role="alert">{error}</p>}
  <div className="dv-studio-reading-layout">
  {wide&&<aside className="dv-studio-component-tree" aria-label="组件树">{navigationTree(true)}</aside>}
  <div className="dv-studio-reader hui-tool-reader" {...ids('reader')} role="tabpanel" aria-labelledby={view==='advanced'?undefined:ids(`tab-${view}`).id} aria-label={view==='advanced'?'检查能力':undefined} tabIndex={0}>
   {view==='structure'?<><div {...ids('structure-controls')} className="dv-studio-structure-controls"><IconButton {...ids('structure-focus')} label="聚焦所选组件" disabled={!nodeId||range.rootId===nodeId} onClick={()=>setRange({...range,rootId:nodeId})}><Square/></IconButton><IconButton {...ids('structure-reset')} label="返回全局" disabled={!range.rootId} onClick={()=>setRange({depth:range.depth})}><Monitor/></IconButton><small>{projection?.nodes.length??0} 节点</small><StudioDepthControl depth={range.depth} onDepth={depth=>setRange({...range,depth})}/><IconButton {...ids('structure-boundaries')} label="显示结构边界" aria-pressed={paint} onClick={()=>setPaint(!paint)}>{paint?<Eye/>:<EyeOff/>}</IconButton><IconButton {...ids('structure-labels')} label="显示外部名称标签" disabled={!paint} aria-pressed={labels} onClick={()=>setLabels(!labels)}><Tags/></IconButton></div><div className="dv-studio-tree" onPointerLeave={()=>onHover?.()}>{projection?.nodes.map(node=><TreeRow key={node.id} {...ids(`structure-node-${selectorKey(node.id)}`)} level={treeLevels.get(node.id)} selected={node.id===nodeId} onPointerEnter={()=>onHover?.(node.id)} onFocus={()=>onHover?.(node.id)} onBlur={()=>onHover?.()} onClick={()=>void choose(node.id)} label={node.label} icon={<Layers/>} trailing={<>{node.childCount!==undefined&&node.childCount>projection.nodes.filter(child=>child.parentId===node.id).length&&<small>+{node.childCount-projection.nodes.filter(child=>child.parentId===node.id).length}</small>}{node.id===nodeId&&<Check/>}</>}/>)}</div></>:view==='advanced'?advanced:view==='state'&&runtimeValues&&nodeId?runtimeValues(nodeId,active,revision):!snapshot?<div className="dv-studio-empty">{loading?'正在读取真实页面…':'从页面选择，或打开结构导航'}</div>:view==='state'?snapshot.kind==='component'?<><h3>Props</h3><StudioValues value={studioProps(snapshot.props)}/><h3>State</h3><StudioValues value={studioState(snapshot.state)}/></>:<><h3>DOM 与可访问性</h3><StudioValues value={{...snapshot.element,...snapshot.accessibility,rect:snapshot.rect,locators:snapshot.locators}}/></>:<StudioOverview snapshot={snapshot} {...(source?{source:`${source.file}:${source.line}`}:{})} {...(source?{onResource:()=>setSourceOpen(true)}:{})}/>}

  </div>
  </div>
  <footer {...ids('actions')} className="dv-studio-actions hui-tool-actions"><IconButton {...ids('copy')} label="复制当前面板内容" disabled={!canRead} onClick={event=>void copy(event.currentTarget)}><Copy/></IconButton><IconButton {...ids('screenshot-open')} ref={camera} label="截图并预览" disabled={!nodeId||!captureImage} onClick={()=>{setImageOpen(true);void loadImage('selected');}}><Camera/></IconButton>{ports.retain&&<IconButton {...ids('references-open')} label="保存与引用" disabled={!canRead} onClick={()=>setSaveOpen(true)}><Save/></IconButton>}<small>{view==='structure'?`${range.rootId?`聚焦：${focusLabel??range.rootId}`:'全局'} · ${range.depth===null?'全部':`向下 ${range.depth} 层`}`:view==='overview'?'概览':view==='state'?'属性与状态':'当前能力'}</small><IconButton {...ids('add-to-feedback')} variant="primary" label="加入当前面板上下文" disabled={!canRead||view==='advanced'} onClick={event=>void add(event.currentTarget)}><Plus/></IconButton></footer>
  {active&&!wide&&navigation&&<Popover {...ids('structure-popover')} triggerRef={navigator} open={navigation} onOpenChange={setNavigation} className="dv-studio-navigation" label="页面结构导航"><header><strong>页面结构</strong><IconButton {...ids('structure-close')} label="关闭结构导航" onClick={()=>{setNavigation(false);navigator.current?.focus();}}><X/></IconButton></header>{error&&<p className="dv-studio-error" role="alert">{error}</p>}{navigationTree(false)}</Popover>}
  <Dialog {...ids('gaps-dialog')} floating open={gapsOpen} onOpenChange={setGapsOpen} title="读取范围"><div className="dv-studio-reading-notes">{snapshot?.gaps.map((gap,index)=><p key={index}>{gap}</p>)}</div></Dialog>
  {sourceOpen&&<Popover {...ids('source-popover')} triggerRef={sourceButton} open={sourceOpen} onOpenChange={setSourceOpen} label="源码位置" className="dv-studio-source-popover"><strong>源码位置</strong><code className="dv-studio-source">{source?`${source.file}:${source.line}${source.column===undefined?'':':'+source.column}`:''}</code><Button {...ids('source-copy')} variant="quiet" onClick={()=>void run(async()=>{await document.defaultView!.navigator.clipboard.writeText(`${source!.file}:${source!.line}`);})}><Copy size={13}/>复制位置</Button></Popover>}
  <Dialog {...ids('screenshot-dialog')} floating open={imageOpen} onOpenChange={open=>{setImageOpen(open);if(!open)imagePending.current?.abort();}} title="截图" returnFocus={camera.current}><MediaReader className="dv-studio-capture" toolbar={<><nav aria-label="截图范围" className="capture-targets">{(['selected','parent','page'] as const).map(role=><IconButton key={role} {...ids(`screenshot-scope-${role}`)} label={role==='selected'?'当前对象':role==='parent'?'父级':'页面'} aria-pressed={imageRole===role} onClick={()=>void loadImage(role)}>{role==='selected'?<Square/>:role==='parent'?<Layers/>:<Monitor/>}</IconButton>)}</nav><span className="capture-scope-name">{imageRole==='selected'?'当前组件':imageRole==='parent'?'父级组件':'全局页面'}</span></>} footer={<><small>{image?new Date(image.capturedAt).toLocaleTimeString():''}</small><IconButton {...ids('screenshot-copy')} label="复制截图" disabled={!image} onClick={event=>{const anchor=event.currentTarget;void run(async()=>{const window=document.defaultView!,blob=await contextImagePng(document,image!);await window.navigator.clipboard.write([new window.ClipboardItem({'image/png':blob})]);copyNotice(anchor,'图片已复制');});}}><Copy/></IconButton>{image&&<IconLink {...ids('screenshot-download')} label="下载截图" download={`inspection-${imageRole}.${image.mediaType.split('/')[1]}`} href={`data:${image.mediaType};base64,${image.base64}`}><Download size={14}/></IconLink>}{canSaveReference && <Button {...ids('screenshot-save-reference')} aria-label="存为本机参考" data-dai-reference-action="save" variant="quiet" disabled={imageBusy} onClick={event => {
    if (!event.nativeEvent.isTrusted || !imageCapture) return;
    const button = event.currentTarget;
    void run(async () => {if (await saveLocalReference(document, button, imageCapture)) setImageOpen(false);});
  }}>存为本机参考</Button>}<IconButton {...ids("screenshot-add-to-feedback")} label="加入反馈" variant="primary" disabled={!image||imageBusy} onClick={()=>void run(async()=>{if(!image||!imageCapture)return;const accepted=ports.onAddResource?await ports.onAddResource({source:'file',name:`inspection-${imageRole}.${image.mediaType.split('/')[1]}`,mediaType:image.mediaType,base64:image.base64,capturedAt:image.capturedAt,page:imageCapture.snapshot.page,...(imageCapture.snapshot.feedbackAnchor?{feedbackAnchor:imageCapture.snapshot.feedbackAnchor}:{})}):await ports.onAddLocal(imageCapture);if(!accepted)throw Error('截图未加入草稿。');setImageOpen(false);})}><Plus size={13}/></IconButton></>}>{image?<img src={`data:${image.mediaType};base64,${image.base64}`} alt={`${imageRole==='selected'?'当前对象':imageRole==='parent'?'父级':'页面'}截图`}/>:<div className="dv-studio-empty">{imageBusy?'正在截图…':'截图未取得'}{!imageBusy&&<Button onClick={()=>void loadImage(imageRole)}>重试</Button>}</div>}{error&&<p role="alert">{error}</p>}</MediaReader></Dialog>
  {ports.retain&&nodeId&&<Dialog {...ids("references-dialog")} floating open={saveOpen} onOpenChange={setSaveOpen} title="保存当前面板上下文"><ProviderCopyActions retentionOnly provider={retentionProvider} document={document} nodeId={nodeId} enabled={active&&saveOpen} onAddLocal={ports.onAddLocal} retain={ports.retain} onAddRetained={ports.onAddRetained}/></Dialog>}
  <Dialog {...ids("copy-dialog")} floating open={manual!==undefined} onOpenChange={open=>{if(!open)setManual(undefined);}} title="复制内容"><textarea aria-label="可复制的面板内容" readOnly value={manual??''} className="dv-studio-copy-fallback"/></Dialog>
 </div>;
}

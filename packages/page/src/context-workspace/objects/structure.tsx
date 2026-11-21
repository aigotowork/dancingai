import {TreeRow} from '@dancingai/ui';
/** Only explicit same-source contains relations define this optional structure view. */
import {useEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import {Layers,Eye,Tags,Monitor,Square} from 'lucide-react';
import {createStructurePreview} from '@dancingai/inspection/overlay';
import type {ObjectHandle,ObjectLease} from '@dancingai/inspection/objects';
import type {InspectionStructure} from '@dancingai/inspection-contracts/context';
import {StudioTool} from '../studio-controls.js';
import {StudioDepthControl} from '../studio-panel.js';
import type {ObjectWorkspaceAdapter} from './adapter.js';

export interface ObjectStructureRange {depth:number|null;scene:boolean}
export function readObjectStructure(adapter:ObjectWorkspaceAdapter,handle:ObjectHandle,range:ObjectStructureRange) {
  const listed=adapter.list(handle.source,2000),items=new Map(listed.items.map(item=>[item.id,item]));
  const values=new Map(listed.items.map(item=>[item.id,adapter.inspect(item.handle)]));
  const parents=new Map<string,string>();
  for(const value of values.values())for(const relation of value.relations)if(relation.type==='contains'&&relation.target.source===handle.source&&items.has(relation.target.id)&&!parents.has(relation.target.id))parents.set(relation.target.id,value.id);
  const roots=range.scene?listed.items.filter(item=>!parents.has(item.id)):[items.get(handle.id)].filter(item=>!!item);
  const nodes:InspectionStructure['nodes']=[],levels=new Map<string,number>(),seen=new Set<string>();
  const visit=(id:string,depth:number)=>{
    if(seen.has(id)||range.depth!==null&&depth>range.depth)return;seen.add(id);const value=values.get(id);if(!value)return;
    const box=value.capabilities.bounds?adapter.bounds(value.handle):undefined;
    const parentId=parents.get(id);nodes.push({id,label:value.label,provenance:'runtime',semantic:true,...(parentId?{parentId}:{}),...(box?{box:{...box}}:{})});levels.set(id,depth);
    for(const [child,parent] of parents)if(parent===id)visit(child,depth+1);
  };
  for(const root of roots)visit(root!.id,0);
  return {structure:{basis:'runtime' as const,capturedAt:new Date().toISOString(),nodes,truncated:listed.truncated,gaps:listed.truncated?['Source list truncated; structure may be incomplete.']:[]},levels};
}
export function objectStructureMaterial(adapter:ObjectWorkspaceAdapter,handle:ObjectHandle,range:ObjectStructureRange,observed?:InspectionStructure) {
  const structure=observed??readObjectStructure(adapter,handle,range).structure;
  return {...adapter.context(handle),view:'structure',range:{...range},structure};
}
export function ObjectStructurePanel({document,adapter,handle,active,range,onRange,onObserve,select}:{document:Document;adapter:ObjectWorkspaceAdapter;handle:ObjectHandle;active:boolean;range:ObjectStructureRange;onRange(range:ObjectStructureRange):void;onObserve(structure:InspectionStructure|undefined):void;select(handle:ObjectHandle):void}) {
  const [paint,setPaint]=useState(false),[labels,setLabels]=useState(false),[revision,setRevision]=useState(0),[error,setError]=useState('');
  const root=useRef<HTMLDivElement>(null),highlight=useRef<ObjectLease|undefined>(undefined);
  function preview(id?:string){highlight.current?.dispose();highlight.current=undefined;if(id)try{const target=adapter.reference(handle.source,id);if(adapter.inspect(target).capabilities.highlight)highlight.current=adapter.highlight(target);}catch(reason){setError(String(reason));}}
  useEffect(()=>()=>{highlight.current?.dispose();highlight.current=undefined;},[adapter,handle,active]);
  const projection=useMemo(()=>{try{return readObjectStructure(adapter,handle,range);}catch{return undefined;}},[adapter,handle,range,revision]);
  useEffect(()=>{onObserve(projection?.structure);return()=>onObserve(undefined);},[projection,onObserve]);
  useEffect(()=>{if(!active)return;const update=()=>setRevision(value=>value+1),view=document.defaultView!;view.addEventListener('scroll',update,true);view.addEventListener('resize',update);return()=>{view.removeEventListener('scroll',update,true);view.removeEventListener('resize',update);};},[document,active]);
  useEffect(()=>{
    if(!active||!paint||!projection)return;
    if(adapter.previewStructure){const lease=adapter.previewStructure(projection.structure,labels,handle.id,select);return()=>lease.dispose();}
    const layer=createStructurePreview({document,select:id=>{try{select(adapter.reference(handle.source,id));}catch(reason){setError(String(reason));}},obstacles:()=>{const rect=root.current?.closest('.dv-tool-panels')?.getBoundingClientRect();return rect?[{x:rect.x,y:rect.y,width:rect.width,height:rect.height}]:[];}});
    layer.update(projection.structure,labels,handle.id);return()=>layer.dispose();
  },[document,adapter,handle,active,paint,labels,projection]);
  return <div ref={root}><div className="dv-studio-structure-controls"><StudioTool label="当前对象结构" aria-pressed={!range.scene} onClick={()=>onRange({...range,scene:false})}><Square/></StudioTool><StudioTool label="整个场景结构" aria-pressed={range.scene} onClick={()=>onRange({...range,scene:true})}><Monitor/></StudioTool><small>{projection?.structure.nodes.length??0} 节点</small><StudioDepthControl depth={range.depth} onDepth={depth=>onRange({...range,depth})}/><StudioTool label="显示结构边界" aria-pressed={paint} onClick={()=>setPaint(!paint)}><Eye/></StudioTool><StudioTool label="显示外部名称标签" disabled={!paint} aria-pressed={labels} onClick={()=>setLabels(!labels)}><Tags/></StudioTool></div>{error&&<p role="alert">{error}</p>}<div className="dv-studio-tree" onPointerLeave={()=>preview()}>{projection?.structure.nodes.map(node=><TreeRow key={node.id} level={projection.levels.get(node.id)} selected={node.id===handle.id} onPointerEnter={()=>preview(node.id)} onFocus={()=>preview(node.id)} onBlur={()=>preview()} onClick={()=>{try{select(adapter.reference(handle.source,node.id));}catch(reason){setError(String(reason));}}} label={node.label} icon={<Layers/>} trailing={<></>}/>)}</div></div>;
}

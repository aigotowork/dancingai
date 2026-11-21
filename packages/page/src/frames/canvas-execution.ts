/** Execute Canvas observations and reversible presentation in the admitted child Document. */
import {createStructurePreview} from '@dancingai/inspection/overlay';
import {canvasScenes} from '@dancingai/inspection/browser';
import type {ObjectHandle,ObjectLease} from '@dancingai/inspection/objects';
import type {InspectionStructure} from '@dancingai/inspection-contracts/context';
import {createObjectWorkspaceAdapter,type ObjectWorkspaceCaptureKind} from '../context-workspace/objects/adapter.js';
import {record} from './protocol.js';
import {readFrameContext} from './context.js';

export function createFrameCanvasExecution(document:Document) {
 let adapter:ReturnType<typeof createObjectWorkspaceAdapter>|undefined;
 const leases=new Map<string,ObjectLease>();
 const selections=new Map<string,string>();
 const core=()=>adapter??=createObjectWorkspaceAdapter(document);
 function source(id:string){return core().getSnapshot().sources.find(item=>item.id===id);}
 function handle(value:unknown):ObjectHandle {
  if(!record(value)||typeof value.source!=='string'||!source(value.source))return invalid();
  // The formal core validates scope, generation and object lifetime before every operation.
  const reference=value as unknown as ObjectHandle;core().inspect(reference);return reference;
 }
 function invalid():never{throw Error('原Canvas对象或来源已结束。');}
 function release(id:string){leases.get(id)?.dispose();leases.delete(id);selections.delete(id);}
 return {
  async execute(input:unknown):Promise<unknown> {
   if(!record(input))throw Error('无效Canvas检查请求。');
   const command=String(input.command),sourceId=String(input.source??'');
   core().refresh();
   if(command==='release'){release(String(input.lease));return null;}
   // Only registered Canvas providers enter this private presentation route.
   if(!canvasScenes(document).some(scene=>scene.id===sourceId&&scene.isCurrent()))return invalid();
   if(command==='observe') {
    const listed=core().list(sourceId,2000),objects=listed.items.map(item=>core().inspect(item.handle));
    return {source:source(sourceId),objects,truncated:listed.truncated,page:{url:document.location.href,title:document.title,frame:readFrameContext(document)},bounds:objects.flatMap(item=>{const box=core().bounds(item.handle);return box?[{id:item.id,box}]:[];})};
   }
   const ref=handle(input.handle);if(ref.source!==sourceId)throw Error('Canvas来源不匹配。');
   if(command==='capture') {
    const kind=input.kind;if(kind!=='capture'&&kind!=='captureScene'&&kind!=='exportObject')throw Error('不支持此图片范围。');
    return core().capture(ref,kind as ObjectWorkspaceCaptureKind);
   }
   if(typeof input.lease!=='string'||!input.lease||input.lease.length>160)throw Error('无效Canvas呈现租约。');
   if(command==='selection'){const id=selections.get(input.lease);selections.delete(input.lease);return {id:id??null};}
   release(input.lease);if(leases.size>=16)throw Error('Canvas呈现租约已达上限。');
   if(command==='highlight'){leases.set(input.lease,core().highlight(ref));return null;}
   if(command==='structure') {
    if(!Array.isArray(input.ids)||input.ids.length>2000||!input.ids.every(id=>typeof id==='string'))throw Error('无效结构范围。');
    const parents=new Map<string,string>();for(const item of core().list(sourceId,2000).items)for(const relation of core().inspect(item.handle).relations)if(relation.type==='contains'&&relation.target.source===sourceId)parents.set(relation.target.id,item.id);
    const ids=input.ids as string[],leaseId=input.lease;
    const layer=createStructurePreview({document,select:id=>{selections.set(leaseId,id);}});
    const update=()=>{try{const nodes:InspectionStructure['nodes']=ids.map(id=>{const node=core().inspect(core().reference(sourceId,id)),box=core().bounds(node.handle),parentId=parents.get(id);return{id:node.id,label:node.label,semantic:true,provenance:'runtime' as const,...(parentId?{parentId}:{}),...(box?{box:{...box}}:{})};});layer.update({basis:'runtime',capturedAt:new Date().toISOString(),nodes,truncated:false,gaps:[]},input.labels===true,ref.id);}catch{release(leaseId);}};
    const view=document.defaultView!;leases.set(leaseId,{dispose(){view.removeEventListener('scroll',update,true);view.removeEventListener('resize',update);layer.dispose();}});view.addEventListener('scroll',update,true);view.addEventListener('resize',update);update();return null;
   }
   throw Error('不支持此Canvas检查操作。');
  },
  release(){for(const lease of leases.values())lease.dispose();leases.clear();selections.clear();},
  dispose(){this.release();adapter?.dispose();adapter=undefined;},
 };
}

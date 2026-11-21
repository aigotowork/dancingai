/** Cache bounded observations; execute all visual capabilities in their original child Document. */
import {ObjectInspectionError,type ObjectBounds,type ObjectHandle,type ObjectImage,type ObjectLease} from '@dancingai/inspection/objects';
import type {FrameTarget} from './target.js';
import type {PromptResourceInput} from '../feedback-ui/context-composer/contracts.js';
import {pageSessionId} from '../feedback-session/identity.js';
import type {ObjectWorkspaceAdapter,ObjectWorkspaceObject,ObjectWorkspaceSource,ObjectWorkspaceSnapshot} from '../context-workspace/objects/adapter.js';
interface Observation {source:ObjectWorkspaceSource;objects:ObjectWorkspaceObject[];bounds:{id:string;box:ObjectBounds}[];truncated:boolean;page:NonNullable<PromptResourceInput['page']>}
export function createFrameCanvasAdapter(document:Document,target:FrameTarget,sourceId:string):ObjectWorkspaceAdapter {
 let disposed=false,epoch=0,observation:Observation|undefined,pending:Promise<void>|undefined;
 let snapshot:ObjectWorkspaceSnapshot={sources:[],selection:null,error:null};
 const listeners=new Set<()=>void>(),leases=new Set<ObjectLease>();
 function notify(){for(const listener of listeners)listener();}
 function current(){if(disposed||!target.isCurrent())throw new ObjectInspectionError('STALE','原iframe检查范围已结束。');}
 function inspect(handle:ObjectHandle){current();const value=observation?.objects.find(item=>item.id===handle.id&&item.handle.source===handle.source&&item.handle.scope===handle.scope&&item.handle.generation===handle.generation);if(!value)throw new ObjectInspectionError('STALE','原Canvas对象或观察已失效，请刷新。');return value;}
 function reference(source:string,id:string){current();const value=observation?.objects.find(item=>item.id===id&&item.handle.source===source);if(!value)throw new ObjectInspectionError('NOT_FOUND','原对象不可用。');return value.handle;}
 function lease(command:string,handle:ObjectHandle,extra:Record<string,unknown>={},onSelect?:(handle:ObjectHandle)=>void):ObjectLease {
  inspect(handle);const id=pageSessionId(document);let ended=false;
  let timer:ReturnType<typeof setInterval>|undefined,reading=false;
  const owned={dispose(){if(ended)return;ended=true;clearInterval(timer);leases.delete(owned);void target.call('canvas-workspace',{command:'release',lease:id}).catch(()=>{});}};
  if(onSelect)timer=setInterval(()=>{if(ended||reading)return;reading=true;void target.call<{id:string|null}>('canvas-workspace',{command:'selection',source:sourceId,handle,lease:id}).then(value=>{if(!ended&&value.id)onSelect(reference(sourceId,value.id));}).catch(()=>owned.dispose()).finally(()=>{reading=false;});},250);
  leases.add(owned);void target.call('canvas-workspace',{command,source:sourceId,handle,lease:id,...extra}).then(()=>{if(ended)void target.call('canvas-workspace',{command:'release',lease:id}).catch(()=>{});}).catch(error=>{if(!ended&&!disposed){snapshot={...snapshot,error:{code:'UNAVAILABLE',message:String(error)}};notify();}});return owned;
 }
 function invalidate(){epoch++;for(const lease of [...leases])lease.dispose();}
 async function refresh(){
  current();if(pending)return pending;const ticket=epoch;
  pending=(async()=>{try{const value=await target.call<Observation>('canvas-workspace',{command:'observe',source:sourceId});current();if(ticket!==epoch)return;observation=value;let selection=snapshot.selection;if(selection)try{inspect(selection);}catch{invalidate();selection=null;}snapshot={sources:[value.source],selection,error:null};}catch(error){if(disposed)return;invalidate();observation=undefined;snapshot={sources:[],selection:null,error:{code:'UNAVAILABLE',message:String(error)}};}finally{pending=undefined;if(!disposed)notify();}})();return pending;
 }
 return {
  getSnapshot:()=>snapshot,subscribe(listener){listeners.add(listener);return()=>{listeners.delete(listener);};},refresh,inspect,reference,
  list(source,limit=2000){current();return{items:(observation?.objects??[]).filter(item=>item.handle.source===source).slice(0,limit).map(item=>({id:item.id,label:item.label,type:item.type,handle:item.handle})),truncated:!!observation?.truncated||(observation?.objects.length??0)>limit};},
  select(handle){const value=handle?inspect(handle):null;invalidate();snapshot={...snapshot,selection:handle,error:null};notify();return value;},
  bounds(handle){inspect(handle);return observation?.bounds.find(item=>item.id===handle.id)?.box;},
  highlight:handle=>lease('highlight',handle),
  previewStructure(structure,labels,selected,onSelect){return lease('structure',reference(sourceId,selected),{ids:structure.nodes.map(node=>node.id),labels},onSelect);},
  async capture(handle,kind='capture'){inspect(handle);const ticket=epoch;const image=await target.call<ObjectImage>('canvas-workspace',{command:'capture',source:sourceId,handle,kind});current();if(ticket!==epoch)throw new ObjectInspectionError('STALE','原截图已被替换。');inspect(handle);return image;},
  context(handle){const object=inspect(handle);return structuredClone({kind:'object-inspection',capturedAt:new Date().toISOString(),pageUrl:observation!.page.url,page:observation!.page,source:observation!.source,object});},
  getNative(){throw new ObjectInspectionError('UNAVAILABLE','原生对象只在所属iframe中可用。');},
  dispose(){if(disposed)return;disposed=true;invalidate();observation=undefined;listeners.clear();},
 };
}

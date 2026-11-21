/** @aiPurpose Borrow a target's original Runtime controller while rendering its full inspector outside the frame. */
import {useEffect,useState} from 'react';
import {createPageInspectionController,type PageInspectionHostSnapshot,type PageInspectionConnection,type PageInspectionHostBridge,type PageInspectionTransport} from '../inspection-ui/control/index.js';
import {createPageControlSnapshotAdapter} from '../inspection-ui/presentation/index.js';
import {createPageSession} from '../v2/session.js';
import type {RpcEvent} from '@dancingai/inspection-contracts/protocol';
import type {FrameTarget} from './target.js';
interface NativeState {snapshot:PageInspectionHostSnapshot;connection:PageInspectionConnection;events:{id:number;value:RpcEvent}[];cursor:number;}
export function createFrameRuntime(target:FrameTarget) {
  let disposed=false,cursor=0,polling=false;
  let state:NativeState={snapshot:{status:'waiting',sessionEpoch:0},connection:{status:'disconnected',failure:null},events:[],cursor:0};
  const bridges=new Set<(value:PageInspectionHostSnapshot)=>void>(),connections=new Set<(value:PageInspectionConnection)=>void>(),listeners=new Set<(value:RpcEvent)=>void>();
  async function refresh(){if(disposed||polling)return;polling=true;try{const next=await target.call<NativeState>('native',{method:'state',after:cursor});if(disposed)return;const old=state;state=next;cursor=next.cursor;if(JSON.stringify(old.snapshot)!==JSON.stringify(next.snapshot))for(const listener of bridges)listener(next.snapshot);if(JSON.stringify(old.connection)!==JSON.stringify(next.connection))for(const listener of connections)listener(next.connection);for(const event of next.events)for(const listener of listeners)listener(event.value);}catch{if(!disposed&&!target.isCurrent()){state={...state,snapshot:{status:'disposed',sessionEpoch:state.snapshot.sessionEpoch+1},connection:{status:'disconnected',failure:{message:'原目标页面已结束。'}}};for(const listener of bridges)listener(state.snapshot);for(const listener of connections)listener(state.connection);}}finally{polling=false;}}
  const bridge:PageInspectionHostBridge={getSnapshot:()=>state.snapshot,subscribe(listener){bridges.add(listener);return()=>{bridges.delete(listener);};},
    acquireInteractionControl:id=>target.call('native',{method:'acquire',id}),releaseInteractionControl:id=>target.call('native',{method:'release',id})};
  const transport:PageInspectionTransport={getConnectionSnapshot:()=>state.connection,async connect(){await target.call('native',{method:'connect'});await refresh();},async disconnect(){},request:request=>target.call('native',{method:'request',request}),subscribeConnection(listener){connections.add(listener);return()=>{connections.delete(listener);};},subscribeEvents(listener){listeners.add(listener);return()=>{listeners.delete(listener);};}};
  const controller=createPageInspectionController(bridge,transport,{reconnectOnDisconnect:true}),adapter=createPageControlSnapshotAdapter(controller),session=createPageSession(bridge,transport);
  const originalRead=session.getSnapshot;let previous:ReturnType<typeof originalRead>|undefined,projected:ReturnType<typeof originalRead>;
  const remoteSession={...session,getSnapshot(){const value=originalRead();if(value!==previous){previous=value;projected={...value,scope:value.scope?{...value.scope,frameTarget:target,isCurrent:()=>target.isCurrent()&&value.scope!.isCurrent(),acquireComponentPresentation(){return {async highlightComponent(id:string){await target.call('paint-component',{id});},dispose(){void target.call('clear-paint').catch(()=>{});}};}}:null};}return projected;}};
  const interval=setInterval(()=>{void refresh();},100);void refresh();
  return {controller,adapter,session:remoteSession,dispose(){disposed=true;clearInterval(interval);controller.dispose();adapter.dispose();session.dispose();bridges.clear();connections.clear();listeners.clear();}};
}
export function useFrameRuntime(target:FrameTarget|null) {
  const [binding,setBinding]=useState<{id:string;value:ReturnType<typeof createFrameRuntime>}>();
  useEffect(()=>{if(!target?.runtime){setBinding(undefined);return;}const value=createFrameRuntime(target);setBinding({id:target.id,value});return()=>value.dispose();},[target]);
  return binding?.id===target?.id?binding?.value:undefined;
}

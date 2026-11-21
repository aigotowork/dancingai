/** Window-local Context disclosure preferences shared by the rail and catalogue, never domain results. */
import {createDraftMemory} from '../recovery/drafts';
import type {ContextClientPort,ContextLane,ContextSource} from './context-view.contract';
const sourceIds=new WeakMap<ContextClientPort,number>();
let sequence=0;
export function contextViewKey(source:ContextSource,spaceId:string,kind:string,resource=''){
 let id=sourceIds.get(source.client);if(id===undefined){id=++sequence;sourceIds.set(source.client,id);}
 return JSON.stringify([source.namespace??id,source.generation,spaceId,kind,resource]);
}
export const contextCatalogueViews=createDraftMemory<{search:string;pane:'list'|'detail'}>();
export const contextLaneViews=createDraftMemory<ContextLane>();
export const contextEvidenceViews=createDraftMemory<{selected:string;view:'context'|'attachments'}>();

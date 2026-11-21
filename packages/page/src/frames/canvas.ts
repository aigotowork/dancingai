/** Supply the same object Inspector for an admitted remote Canvas source. */
import {useMemo} from 'react';
import type {CanvasObjectSource} from '../canvas/panel.js';
import type {ObjectSource} from '../client/objects/contract.js';
import type {FrameTarget} from './target.js';
import {createFrameCanvasAdapter} from './canvas-adapter.js';
export function useFrameCanvas(target:FrameTarget|null,sources:readonly ObjectSource[],document:Document) {
  return useMemo<CanvasObjectSource[]>(()=>target?sources.filter(item=>item.source.kind==='canvas-object').map(item=>({
    id:item.source.sourceId,label:item.label,document,
    createWorkspace:()=>createFrameCanvasAdapter(document,target,item.source.sourceId),
    pick(selected,cancel){let active=true;void target.call<{id:string}|null>('pick',{kind:`canvas:${item.source.sourceId}`}).then(value=>{if(active){if(value)selected(value.id);else cancel();}}).catch(()=>{if(active)cancel();});return {dispose(){active=false;void target.call('cancel').catch(()=>{});}};},
  })):[],[target,sources,document]);
}

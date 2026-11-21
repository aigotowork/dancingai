/** @aiPurpose Observe actual target sources without inspecting the outer tool's own React tree. */
import {useEffect,useState} from 'react';
import type {ObjectSource} from '../client/objects/contract.js';
import type {FrameTarget} from './target.js';
export function useFrameSources(target:FrameTarget|null) {
  const [value,setValue]=useState<{id:string;items:ObjectSource[]}>();
  useEffect(()=>{if(!target){setValue(undefined);return;}let active=true,pending=false;
    const refresh=async()=>{if(pending)return;pending=true;try{const result=await target.invoke<{items:ObjectSource[]}>('objects.listSources');if(active)setValue(previous=>previous?.id===target.id&&JSON.stringify(previous.items)===JSON.stringify(result.items)?previous:{id:target.id,items:result.items});}catch{}finally{pending=false;}};
    void refresh();const timer=setInterval(()=>{void refresh();},1000);return()=>{active=false;clearInterval(timer);};
  },[target]);
  return value?.id===target?.id?value?.items??[]:[];
}

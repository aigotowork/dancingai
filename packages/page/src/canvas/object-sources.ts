/** @aiPurpose Admit custom object providers to the existing Runtime workspace without duplicating their data. */
import {useEffect,useMemo,useState} from 'react';
import type {CanvasScene} from '@dancingai/inspection/browser';
import type {CanvasObjectSource} from './panel.js';
import {createObjectWorkspaceAdapter} from '../context-workspace/objects/adapter.js';
import {pickObjectSource} from './picker.js';

/** @aiPurpose Discover registered application adapters alongside built-in Canvas sources. @aiUsage Pass false while inspecting another Document; registration changes retire the original source entries. */
export function useObjectRuntimeSources(document:Document,scenes:readonly CanvasScene[],enabled:boolean) {
 const [sources,setSources]=useState<{id:string;label:string;generation:number;canPick?:boolean}[]>([]);
 useEffect(()=>{
  if(!enabled){setSources([]);return;}
  let facade=document.defaultView?.dancingai?.inspection,stop:(()=>void)|undefined;
  function refresh(){
   const next=document.defaultView?.dancingai?.inspection;
   if(next!==facade||!stop){stop?.();facade=next;stop=facade?.subscribe(refresh);}
   const builtin=new Set(['dom','react','public-apis',...scenes.map(scene=>scene.id)]);
   try{const values=facade?.sources().filter(item=>!builtin.has(item.id))??[];setSources(previous=>JSON.stringify(previous)===JSON.stringify(values)?previous:values);}catch{setSources([]);}
  }
  refresh();const timer=document.defaultView!.setInterval(refresh,1000);
  return()=>{stop?.();document.defaultView!.clearInterval(timer);};
 },[document,scenes,enabled]);
 return useMemo<CanvasObjectSource[]>(()=>sources.map(source=>({id:source.id,label:source.label,document,
  createWorkspace:()=>createObjectWorkspaceAdapter(document),
  ...(source.canPick?{pick:(select:(id:string)=>void,cancel:()=>void)=>pickObjectSource(document,source.id,select,cancel)}:{}),
 })),[document,sources]);
}

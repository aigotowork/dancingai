/** @aiPurpose Own one cancelable local capture request with separate preview and direct-attachment entry intents. */
import {useEffect,useRef,useState} from 'react';
import {captureTarget,type SubjectId,type CaptureScope,type Material} from './fixtures';
import {createCaptureSample} from './disclosures';

type CaptureRequest={id:number;subject:SubjectId;scope:CaptureScope;delivery:'preview'|'attach';phase:'pending'|'ready'|'failed';image:string;fail:boolean};
function captureMaterial(request:CaptureRequest,image:string):Material{const target=captureTarget(request.subject,request.scope);return {id:`capture-${request.id}`,kind:'image',subject:request.subject,name:request.scope==='page'?'页面截图.png':`${target.name}${request.scope==='parent'?'-父组件':''}.png`,detail:`${request.scope==='component'?'组件本身':request.scope==='parent'?'上一级父组件':'全局页面'} · ${target.name} · PNG · 原型示意`,content:image};}
/** @aiPurpose Capture only the requested scope; attach once for composer intent and keep inspector intent in preview. @aiUsage Cancel, replacement, reset and unmount revoke pending timers; no external capture service is called. */
export function usePrototypeCapture({fail,onAttach}:{fail:boolean;onAttach:(material:Material)=>void}){
 const [request,setRequest]=useState<CaptureRequest|null>(null),sequence=useRef(0),attach=useRef(onAttach);attach.current=onAttach;
 useEffect(()=>{if(!request||request.phase!=='pending')return;let active=true;const timer=setTimeout(()=>{if(!active)return;if(request.fail){setRequest({...request,phase:'failed'});return;}try{const image=createCaptureSample(request.subject,request.scope);if(request.delivery==='attach'){attach.current(captureMaterial(request,image));setRequest(null);}else setRequest({...request,phase:'ready',image});}catch{setRequest({...request,phase:'failed'});}},620);return()=>{active=false;clearTimeout(timer);};},[request]);
 function start(subject:SubjectId,scope:CaptureScope='component',delivery:'preview'|'attach'='preview'){setRequest({id:++sequence.current,subject,scope,delivery,phase:'pending',image:'',fail});}
 function changeScope(scope:CaptureScope){setRequest(previous=>previous?(previous.scope===scope?previous:{...previous,id:++sequence.current,scope,phase:'pending',image:''}):null);}
 function retry(){setRequest(previous=>previous?{...previous,id:++sequence.current,phase:'pending',image:'',fail:false}:null);}
 function addPreview(){if(!request||request.phase!=='ready')return;attach.current(captureMaterial(request,request.image));setRequest(null);}
 return {preview:request?.delivery==='preview'?request:null,inline:request?.delivery==='attach'?request:null,start,changeScope,retry,addPreview,cancel:()=>setRequest(null)};
}

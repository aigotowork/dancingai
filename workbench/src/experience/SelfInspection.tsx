/** Mount the canonical tools on this Document; only its own public inspection bootstrap admits service submission. */
import {createContext,useContext,useState,type ReactNode} from 'react';
import {DancingAI} from '@dancingai/inspection-page/react';
import {Button} from '@dancingai/ui';
import {ScanLine} from 'lucide-react';
import {readMountedWorkbenchBootstrap} from '../service-feedback/connection/bootstrap';
const InspectionContext=createContext<{enabled:boolean;ready:boolean;error:string;remote:boolean;toggle():void}|undefined>(undefined);
export function SelfInspection({children,localOnly=false}:{children:ReactNode;localOnly?:boolean}) {
  const [configuration]=useState(()=>{
    const bootstrap=localOnly?undefined:readMountedWorkbenchBootstrap(document,window.location);
    return bootstrap?.state==='ready'&&bootstrap.value.profile==='inspection'&&bootstrap.value.access.mode==='public'?{endpoint:bootstrap.value.endpoint}:undefined;
  });
  const [enabled,setEnabled]=useState(true),[ready,setReady]=useState(false),[error,setError]=useState('');
  return <InspectionContext.Provider value={{enabled,ready,error,remote:!!configuration,toggle:()=>{setReady(false);setError('');setEnabled(value=>!value);}}}>
    {children}
    {enabled&&<DancingAI {...(configuration?{endpoint:configuration.endpoint}:{service:false as const})} onReady={()=>{setReady(true);setError('');}} onError={cause=>{setReady(false);setError(cause instanceof Error?cause.message:String(cause));}}/>}
  </InspectionContext.Provider>;
}
export function SelfInspectionControl() {
  const inspection=useContext(InspectionContext);
  if(!inspection)return null;
  const state=inspection.error?`接入失败：${inspection.error}`:!inspection.enabled?'已关闭':inspection.ready?inspection.remote?'当前工作台检查与反馈已就绪':'当前页面本地检查已就绪':'正在准备当前页面工具';
  return <Button variant="quiet" aria-label={inspection.enabled?'关闭此工作台检查':'检查此工作台'} aria-pressed={inspection.enabled} onClick={inspection.toggle} title={state}><ScanLine size={16} aria-hidden="true"/><span className="experience-sr-only">{state}</span></Button>;
}

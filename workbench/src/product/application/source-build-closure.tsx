/** @aiPurpose Confirm one build closure and preserve its original request for recovery. */
import {useRef, useState} from 'react';
import {Dialog} from '@dancingai/ui';
import {createCompactId} from '@dancingai/ui/dom';
import {feedbackServiceContract, type CloseSourceBuildFeedbackInput, type CloseSourceBuildFeedbackResult, type SourceBuild} from '@dancingai/api/feedback';
import type {ServiceAdmission} from '../../service-feedback/admission';
import {recoverBuildClosure} from '../../service-feedback/recovery/results';
import {Button} from '../presentation/ui';
import {useNotify} from '../presentation/notifications';

type Selection = {build: SourceBuild; count: number; basis: string};
/** @aiPurpose Compose the source build action, one confirmation and a read-only retry for a missing receipt. @aiUsage Mount once per authoritative space; reserve a source build row trigger when select is available. */
export function useSourceBuildClosure({admission,spaceId,changed}:{admission:ServiceAdmission;spaceId:string;changed():void}) {
  const storageKey=JSON.stringify(['dancingai:source-build-closure',admission.namespace,spaceId]);
  const [request,setRequest]=useState<CloseSourceBuildFeedbackInput|undefined>(()=>{
    try {
      const input=feedbackServiceContract.closeSourceBuildFeedback['~orpc'].inputSchema!.safeParse(JSON.parse(sessionStorage.getItem(storageKey)??'null'));
      return input.success && input.data.spaceId===spaceId ? input.data : undefined;
    } catch {return undefined;}
  });
  const [receipt,setReceipt]=useState<CloseSourceBuildFeedbackResult | undefined>(() => {
    if (!request) return;
    try {return recoverBuildClosure(request, JSON.parse(sessionStorage.getItem(storageKey + ':receipt') ?? 'null'), admission.client.discovery.server.id);}
    catch {return undefined;}
  });
  const notify=useNotify(), running=useRef(false);
  const [busy,setBusy]=useState(false), [open,setOpen]=useState(false), [selection,setSelection]=useState<Selection>();
  const serverId=admission.client.discovery.server.id;
  const writable=admission.client.discovery.spaces.find(space=>space.id===spaceId)?.capabilities.setStatus;
  function store(input:CloseSourceBuildFeedbackInput|undefined) {
    if(input)sessionStorage.setItem(storageKey,JSON.stringify(input));
    else {sessionStorage.removeItem(storageKey); sessionStorage.removeItem(storageKey + ':receipt');}
    setRequest(input);
  }
  function report(result:CloseSourceBuildFeedbackResult|undefined) {
    if(!admission.isCurrent())return;
    changed();
    if (result) {
      const retained = receipt?.state === 'partial' && (result.state === 'unknown' || result.state === 'partial' && result.closed < receipt.closed) ? receipt : result;
      result = retained;
      setReceipt(retained);
      try {sessionStorage.setItem(storageKey + ':receipt', JSON.stringify(retained));} catch { /* The in-memory receipt remains visible. */ }
    }
    if(!result||result.state==='unknown'||result.state==='partial'&&result.unconfirmed>0){
      notify('关闭结果待核对',{tone:'error'});
      return;
    }
    try {store(undefined);} catch {setRequest(undefined);}
    setOpen(false);setSelection(undefined);
    if(result.state==='complete')notify(`已关闭 ${result.closed} 条反馈`);
    else if(result.state==='partial')notify(`已关闭 ${result.closed} 条，${result.remaining} 条未关闭${result.unconfirmed?`，${result.unconfirmed} 条待核对`:''}`,{tone:'error'});
    else notify(result.reason==='request-conflict'?'原关闭请求已被占用':result.reason==='incomplete'?'反馈读取不完整，未关闭':'反馈范围已变化，请查看更新后的进度',{tone:'error'});
  }
  async function send() {
    if(!selection||request||!writable||running.current||!admission.isCurrent())return;
    const input={...selection,spaceId,requestId:createCompactId()};
    setReceipt(undefined);
    try {store(input);} catch {notify('无法保留原请求，未关闭反馈',{tone:'error'});return;}
    running.current=true;setBusy(true);
    try {report(await admission.client.closeSourceBuildFeedback(input));}
    catch {report(undefined);}
    finally {running.current=false;setBusy(false);}
  }
  async function lookup() {
    if(!request||running.current||!admission.isCurrent())return;
    running.current=true;setBusy(true);
    try{
      const found=await admission.client.lookupRequest({spaceId,requestId:request.requestId});
      report(found.state==='found'?recoverBuildClosure(request,found.result,serverId):undefined);
    }catch{report(undefined);}
    finally{running.current=false;setBusy(false);}
  }
  const target=request??selection;
  return {
    select:writable&&!request ? (next:Selection)=>{setSelection(next);setOpen(true);} : undefined,
    recovery:request&&<Button onClick={()=>setOpen(true)}>核对关闭结果</Button>,
    dialog:<Dialog open={open&&!!target} onOpenChange={next=>{if(!busy)setOpen(next);}}
      title={request&&!busy?'核对关闭结果':'批量关闭反馈'}
      description={target&&<><code>{target.build.buildId}</code> · {target.count} 条反馈{request && <> · <code>{request.requestId}</code></>}</>}
      footer={request?<Button disabled={busy} onClick={()=>void lookup()}>核对原请求</Button>:
        <><Button variant="quiet" onClick={()=>setOpen(false)}>取消</Button><Button variant="primary" disabled={busy} onClick={()=>void send()}>确认关闭</Button></>}>
      {request?<p role="status">{busy?'正在处理…':receipt?.state==='partial'? `已关闭 ${receipt.closed} 条，${receipt.unconfirmed} 条待核对，${receipt.remaining} 条未关闭。`:'关闭结果未确认，请核对原请求。'}</p>:
        <p>待处理和待核对的反馈将标为「已关闭」。之后仍可在反馈详情中重新打开。</p>}
    </Dialog>,
  };
}

/** @aiPurpose Execute admitted inspection against the original Document; never submit or mutate Notes remotely. */
import {getDancingaiPageClient} from '../client/publication.js';
import {createHtmlHighlight, pickHtmlElement} from '../context-workspace/html/picker.js';
import {canvasScenes} from '@dancingai/inspection/browser';
import {pickCanvas} from '../canvas/picker.js';
import {captureRuntimeContext, captureRuntimeVisuals, captureRuntimePageContext, captureRuntimeComponentStructureContext} from '../context-workspace/capture.js';
import type {FrameWorkspacePort} from './workspace.js';
import {frameDocumentId, type FrameDescription} from './target.js';
import {record} from './protocol.js';
import type {PageInspectionRequest} from '../inspection-ui/control/contracts.js';
import {pageRuntimeContract} from '../client/contract.js';
import {createFrameCanvasExecution} from './canvas-execution.js';

export function createFrameExecution(document: Document, port: FrameWorkspacePort) {
  const view=document.defaultView!, documentId=frameDocumentId(document);
  const canvasWorkspace=createFrameCanvasExecution(document);
  let disposed=false, cancelPick: (()=>void)|undefined, highlight: ReturnType<typeof createHtmlHighlight>|undefined;
  let native: ReturnType<NonNullable<FrameWorkspacePort['runtime']>['createTransport']>|undefined;
  let componentPresentation:ReturnType<NonNullable<import('../v2/contracts.js').PageV2Scope['acquireComponentPresentation']>>;
  const previews=new Map<string,string>();let leaseId:string|undefined,acquiring=false,authorityEpoch=0;
  async function release(){
    authorityEpoch++;
    canvasWorkspace.release();
    componentPresentation?.dispose();componentPresentation=undefined;
    clearInterval(boxTimer);boxRead=undefined;boxOverlay?.remove();boxOverlay=undefined;
    cancelPick?.();highlight?.dispose();highlight=undefined;
    const client=getDancingaiPageClient(view),owned=leaseId;leaseId=undefined;
    const tasks:Promise<unknown>[]=[client?.panels.highlight({target:null})??Promise.resolve()];
    if(owned&&port.runtime)tasks.push(Promise.resolve(port.runtime.bridge.releaseInteractionControl(owned)));
    for(const [id,kind]of previews){previews.delete(id);if(client)tasks.push(client.invoke({method:`css.${kind}.release`,input:{previewId:id}}));}
    await Promise.allSettled(tasks);
  }
  const events: {id:number;value:unknown}[]=[];let serial=0;
  let unsubscribe: (()=>void)|undefined;
  const assert=()=>{if(disposed||view.document!==document)throw Error('原目标文档已结束。');};
  async function api() {assert();await port.ready; const client=getDancingaiPageClient(view);if(!client)throw Error('目标Page能力尚未就绪。');return client;}
  async function description(): Promise<FrameDescription> {
    const client=await api(),status=client.getStatus();
    return {id:documentId,path:[],label:document.title||status.url,url:status.url,title:document.title,runtime:status.runtime==='available'};
  }
  function transport() {
    if(!port.runtime)throw Error('目标没有增强Runtime。');
    if(!native){native=port.runtime.createTransport();unsubscribe=native.subscribeEvents(value=>{if(value.sessionId!==port.runtime?.bridge.getSnapshot().sessionId)return;events.push({id:++serial,value});if(events.length>128)events.shift();});}
    return native;
  }
  async function execute(action: string, input: unknown = {}) {
    assert();const value=record(input)?input:{};
    if(action==='canvas-workspace'){await api();const epoch=authorityEpoch,result=await canvasWorkspace.execute(input);assert();if(epoch!==authorityEpoch)throw Error('原Canvas检查范围已结束。');return result;}
    if(action==='invoke') {
      const client=await api(),method=String(value.method??'');
      const allowed=/^(?:html\.|runtime\.|objects\.(?:listSources|query|describe|read|capture|captureImage|getAtPoint|getOperations)$|css\.|resources\.captureConsole$|panels\.highlight$|discovery\.getStatus$)/.test(method);
      if(!allowed||method.startsWith('runtime.rpc.'))throw Error('该操作不属于iframe检查通道。');
      const epoch=authorityEpoch;
      if(/^css\.(preview|theme)\.(apply|read|reset|release)$/.test(method)&&(!record(value.input)||!previews.has(String(value.input.previewId))))throw Error('原CSS预览不属于此检查通道。');
      const result=await client.invoke({method,input:value.input??{}});if(/^css\.(preview|theme)\.create$/.test(method)&&record(result)&&typeof result.previewId==='string'){if(disposed||epoch!==authorityEpoch){await client.invoke({method:method.replace(/create$/,'release'),input:{previewId:result.previewId}});throw Error('原CSS预览范围已结束。');}previews.set(result.previewId,method.split('.')[1]!);}if(/^css\.(preview|theme)\.release$/.test(method)&&record(value.input))previews.delete(String(value.input.previewId));assert();return result;
    }
    if(action==='pick') {
      cancelPick?.();const client=await api();const kind=String(value.kind??'html');
      const scene=kind.startsWith('canvas:')?canvasScenes(document).find(scene=>scene.id===kind.slice(7)):undefined;if(kind.startsWith('canvas:')&&!scene)throw Error('原画布已结束。');
      return new Promise<unknown>((resolve,reject)=>{
        let ended=false;const finish=(result:unknown,error?:unknown)=>{if(ended)return;ended=true;cancelPick=undefined;inputPicker.dispose();highlight?.dispose();highlight=undefined;if(error)reject(error);else resolve(result);};
        const inputPicker=kind.startsWith('canvas:')?pickCanvas(scene!, id=>finish({id,kind}),()=>finish(null)):
          pickHtmlElement(document,{kind,announce:false,onHover:element=>highlight?.show(element),onCancel:()=>finish(null),onSelect:(element,event)=>{
            void (async()=>{try {
              if(kind==='html'){const found=await client.html.getTargetAtPoint({x:event.clientX,y:event.clientY});finish(found.target?{id:found.target.id,kind}:null);}
              else if(kind==='component'){const {sessionId}=await client.runtime.getInfo({});const found=await client.runtime.rpc.get_component_at_point({sessionId,params:{x:event.clientX,y:event.clientY}});finish(found.componentId?{id:found.componentId,kind}:null);}
              else {const found=await client.runtime.local.getAtPoint({x:event.clientX,y:event.clientY});finish(found.id?{id:found.id,kind}:null);}
            } catch(error){finish(null,error);}})();
          }});
        highlight=createHtmlHighlight(document);cancelPick=()=>finish(null);
      });
    }
    if(action==='release'){await release();return null;}
    if(action==='paint-component'){componentPresentation?.dispose();const scope=port.scope?.();if(!scope?.isCurrent())throw Error('原组件范围已结束。');componentPresentation=scope.acquireComponentPresentation?.();if(!componentPresentation)throw Error('原Runtime无法取得可撤销高亮。');await componentPresentation.highlightComponent(String(value.id));return null;}
    if(action==='clear-paint'||action==='cancel') {
      componentPresentation?.dispose();componentPresentation=undefined;
      clearInterval(boxTimer);boxRead=undefined;boxOverlay?.remove();boxOverlay=undefined;
      if(action==='cancel'){cancelPick?.();highlight?.dispose();highlight=undefined;}
      await (await api()).panels.highlight({target:null});return null;
    }
    if(action==='paint') {
      highlight?.dispose();highlight=undefined;
      const kind=String(value.kind),id=String(value.id);
      if(kind==='html') {const client=await api();const sources=await client.objects.listSources({});const source=sources.items.find(item=>item.source.kind==='html');if(!source)throw Error('HTML范围已结束。');return client.panels.highlight({target:{kind:'html',id,scopeId:source.source.scopeId}});}
      if(kind==='react-local') {const client=await api();const local=await client.runtime.local.list({});trackBox(async()=>{const result=await client.runtime.local.readBox({scopeId:local.scopeId,id});return result.box??undefined;});return null;}
      if(kind.startsWith('canvas:')) {const scene=canvasScenes(document).find(scene=>scene.id===kind.slice(7));trackBox(async()=>scene?.isCurrent()?scene.adapter.read(id)?.node.box:undefined);return null;}
    }
    if(action==='native') {
      if(!port.runtime)throw Error('目标没有增强Runtime。');
      const runtime=port.runtime;
      if(value.method==='state')return {snapshot:runtime.bridge.getSnapshot(),connection:{status:transport().getConnectionSnapshot().status,failure:transport().getConnectionSnapshot().failure},events:events.filter(event=>event.id>Number(value.after??0)),cursor:serial};
      if(value.method==='connect'){await transport().connect();return null;}
      if(value.method==='disconnect'){await release();return null;}
      if(value.method==='acquire'){if(acquiring||leaseId||typeof value.id!=='string'||!value.id||value.id.length>256)throw Error('无效或重复的选择租约。');acquiring=true;const epoch=authorityEpoch;try{const result=await runtime.bridge.acquireInteractionControl(value.id);if(result.status==='acquired'){if(disposed||epoch!==authorityEpoch){await runtime.bridge.releaseInteractionControl(result.leaseId);throw Error('原文档已结束。');}leaseId=result.leaseId;}return result;}finally{acquiring=false;}}
      if(value.method==='release'){if(!leaseId||value.id!==leaseId)throw Error('原选择租约已结束。');const owned=leaseId;leaseId=undefined;return runtime.bridge.releaseInteractionControl(owned);}
      if(value.method==='request'&&record(value.request)) {
        const request=value.request as unknown as PageInspectionRequest;
        const params:Record<string,unknown>=record(request.params)?request.params:{};
        const snapshot=runtime.bridge.getSnapshot();if(snapshot.status!=='ready')throw Error('目标Runtime已结束。');
        const scope=port.scope?.();
        if(request.method==='server.list_sessions'){if(request.params!==undefined||request.sessionId!==undefined||!scope?.isCurrent())throw Error('原Runtime范围不可用。');return {sessions:[scope.session]};}
        if(request.method==='server.set_event_association'){if(!record(request.params)||params.action!=='set'||params.sessionId!==snapshot.sessionId)throw Error('目标Runtime关联不一致。');return transport().request(request);}
        const procedure=Reflect.get(pageRuntimeContract,request.method);
        if(!procedure||request.sessionId!==snapshot.sessionId)throw Error('不支持此Runtime操作或会话已变化。');
        if(procedure['~orpc'].meta.effect!=='read'&&!['overlay.set_inspect_mode','overlay.highlight_component'].includes(request.method))throw Error('此通道仅允许Runtime检查。');
        procedure['~orpc'].inputSchema.parse({sessionId:request.sessionId,...(request.params===undefined?{}:{params:request.params})});
        if(request.method==='overlay.set_inspect_mode'&&(!leaseId||!record(request.params)||params.interactionLeaseId!==leaseId))throw Error('没有当前选择租约。');
        const result=await transport().request(request);assert();if(runtime.bridge.getSnapshot().sessionId!==snapshot.sessionId)throw Error('原Runtime会话已结束。');return result;
      }
    }
    if(action==='capture-runtime') {
      const scope=port.scope?.();if(!scope?.isCurrent())throw Error('目标Runtime范围已结束。');
      const signal=new AbortController().signal;
      if(value.kind==='snapshot')return captureRuntimeContext(scope,document,String(value.id),signal);
      if(value.kind==='visual')return captureRuntimeVisuals(scope,document,value.target as never,signal,value.roles as never);
      if(value.kind==='component-structure')return captureRuntimeComponentStructureContext(scope,document,String(value.id),signal);
      return captureRuntimePageContext(scope,document,value.kind as 'structure'|'screenshot',signal);
    }
    throw Error('不支持此iframe检查操作。');
  }
  let boxOverlay: HTMLElement|undefined,boxRead:(()=>Promise<{x:number;y:number;width:number;height:number}|undefined>)|undefined,boxTimer:ReturnType<typeof setInterval>|undefined;
  function trackBox(read:NonNullable<typeof boxRead>){clearInterval(boxTimer);boxRead=read;const refresh=async()=>{try{const box=await read();if(!disposed&&boxRead===read){if(box)paintBox(box);else{boxOverlay?.remove();boxOverlay=undefined;}}}catch{}};void refresh();boxTimer=setInterval(()=>{void refresh();},250);}
  function paintBox(box:{x:number;y:number;width:number;height:number}) {boxOverlay?.remove();boxOverlay=document.createElement('div');boxOverlay.setAttribute('data-dancingai-overlay-root','frame-target');boxOverlay.style.cssText=`position:fixed;pointer-events:none;z-index:2147483000;border:2px solid #3b82f6;left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px`;document.documentElement.append(boxOverlay);}
  return {description,execute,dispose(){disposed=true;canvasWorkspace.dispose();clearInterval(boxTimer);boxRead=undefined;componentPresentation?.dispose();cancelPick?.();highlight?.dispose();boxOverlay?.remove();unsubscribe?.();native?.dispose();void release().catch(()=>{});}};
}

/** @aiPurpose Keep one outer presentation while routing checks to revocable nested Documents. */
import {createFrameChannel} from './channel.js';
import {origins, record, type InspectionFrameOptions} from './protocol.js';
import {discoverFrames} from './discovery.js';
import {frameParentContext, setFrameParentContext} from './context.js';
import {isHtmlTool} from '../context-workspace/html/targets.js';
import {createFrameExecution} from './execution.js';
import {frameTargetStore, type FrameDescription, type FrameTarget} from './target.js';
import type {PageInspectionHostBridge, PageInspectionTransport} from '../inspection-ui/control/index.js';
import type {PageV2Scope} from '../v2/contracts.js';
import type {PageTarget} from '../client/contract.js';
import {createFrameNavigation} from './navigation.js';
const protocol='@dancingai/frame-targets/2',slot=Symbol.for(protocol);
export interface FrameWorkspacePort {
  ready: Promise<void>;reveal?():void;open():void;pick():void;suspend():void;
  scope?():PageV2Scope|null;
  htmlTarget?(element: Element): PageTarget;
  runtime?:{bridge:PageInspectionHostBridge;createTransport():PageInspectionTransport&{dispose():void}};
}
type Channel=ReturnType<typeof createFrameChannel>;
interface Peer {list():Promise<FrameDescription[]>;request(path:readonly string[],action:string,value?:unknown):Promise<unknown>;attach():void;detach():void;allowOrigins(values:readonly string[]):void;}
interface Child {frame:HTMLIFrameElement;key:string;generation:number;peer?:Peer;channel?:Channel;lease?:{dispose():void};candidates:Set<Channel>;reason:string;load():void;}
export function mountFrameWorkspace(document:Document,port:FrameWorkspacePort,options:false|InspectionFrameOptions={},install?:(document:Document)=>Promise<{ready:Promise<void>;dispose():void}>) {
  if(options===false)return {dispose(){}};
  const view=document.defaultView!,existing=Reflect.get(document,slot) as Peer|undefined;
  if(existing)return {dispose(){}};
  const parents=origins(view.origin,options.allowedParentOrigins),children=origins(view.origin,options.allowedChildOrigins);
  const store=frameTargetStore(document),execution=createFrameExecution(document,port),entries=new Map<HTMLIFrameElement,Child>();
  const events=new view.AbortController();let disposed=false,serial=0,parentChannel:Channel|undefined,parentPeer=false,refreshing=false,selected='local',catalog:FrameDescription[]=[];
  let intentEpoch=0,containerAttempt:number|undefined,message='';
  const navigation=createFrameNavigation(document,{choose(id){void choose(id);},selectContainer(id){void selectContainer(id);}}),host=navigation.element;
  const key=(entry:Child)=>`${entry.key}:${entry.generation}`;
  const current=(entry:Child,original:string)=>!disposed&&entries.get(entry.frame)===entry&&entry.frame.isConnected&&key(entry)===original;
  async function list():Promise<FrameDescription[]> {
    if(disposed)return [];
    const own=await execution.description(),nested=await Promise.all([...entries.values()].map(async entry=>{
      const original=key(entry);
      try {
        const values=entry.peer?await entry.peer.list():entry.channel?await entry.channel.call('list') as FrameDescription[]:null;
        if(!current(entry,original))return [];
        if(values)return values.slice(0,64).map(item=>({...item,id:`${original}/${item.id}`,path:[original,...item.path],label:[entry.frame.title||entry.frame.name||`iframe ${entry.key}`,...(item.path.length?[item.label]:[])].join(' > ')}));
      }catch{}
      return [{id:original,path:[original],label:entry.frame.title||entry.frame.name||`iframe ${entry.key}`,url:'',title:'',runtime:false,reason:entry.reason||'内部未接入或未允许此来源协作'}];
    }));
    return [own,...nested.flat()].slice(0,128);
  }
  async function request(path:readonly string[],action:string,value?:unknown):Promise<unknown> {
    if(disposed)throw Error('原页面已结束。');
    if(!path.length){
      if(action==='frame-element'){
        const entry=record(value)&&typeof value.key==='string'?[...entries.values()].find(item=>key(item)===value.key):undefined;
        if(!entry)throw Error('原iframe已导航或移除。');
        const original=key(entry);await port.ready;
        if(!current(entry,original)||!port.htmlTarget)throw Error('原iframe容器范围已结束。');
        return structuredClone(port.htmlTarget(entry.frame));
      }
      if(action==='release')await Promise.allSettled([...entries.values()].map(entry=>entry.peer?entry.peer.request([],'release'):entry.channel?entry.channel.call('execute',{path:[],action:'release'}):Promise.resolve()));return execution.execute(action,value===undefined?undefined:structuredClone(value));
    }
    const entry=[...entries.values()].find(item=>key(item)===path[0]);if(!entry)throw Error('原iframe已导航或移除。');const original=key(entry);
    const result=entry.peer?await entry.peer.request(path.slice(1),action,value):entry.channel?await entry.channel.call('execute',{path:path.slice(1),action,value},action==='pick'?300_000:15_000):Promise.reject(Error(entry.reason));
    if(!current(entry,original))throw Error('原iframe已导航或移除。');return structuredClone(result);
  }
  function attach(){if(disposed)return;parentPeer=true;port.suspend();host.hidden=true;void execution.execute('cancel').catch(()=>{});}
  function detach(){parentPeer=false;void request([],'release').catch(()=>{});if(!disposed){host.hidden=false;port.reveal?.();void refresh();}}
  const peer:Peer={list,request,attach,detach,allowOrigins(values){const allowed=origins(view.origin,values);if(new Set([...parents,...allowed]).size>32||new Set([...children,...allowed]).size>32)throw Error('At most 32 frame origins');for(const origin of allowed){if(!parents.includes(origin))(parents as string[]).push(origin);if(!children.includes(origin))(children as string[]).push(origin);}for(const entry of entries.values())if(!entry.peer&&!entry.channel)offer(entry);announce();}};
  Reflect.set(document,slot,peer);
  function render() {
    selected=store.read().target?.id??'local';
    navigation.render({targets:catalog,selected,hidden:parentPeer||catalog.length<2,pending:containerAttempt!==undefined,message});
  }
  function choose(id:string,pick=false) {
    intentEpoch++;containerAttempt=undefined;message='';
    const previous=store.read().target;
    if(previous){void previous.call('cancel').catch(()=>{});void previous.call('release').catch(()=>{});}
    selected=id;
    if(id==='local')store.update({target:null,selectedId:undefined,selectedKind:undefined,selection:undefined});
    else {
      const item=catalog.find(item=>item.id===id);if(!item||item.reason){message=item?.reason||'目标页面不可用';render();return;}
      const target:FrameTarget={...item,isCurrent:()=>!disposed&&catalog.some(value=>value.id===item.id&&!value.reason)&&[...entries.values()].some(entry=>key(entry)===item.path[0]&&entry.frame.isConnected&&!!(entry.peer||entry.channel)),
        async call<T>(action:string,input?:unknown):Promise<T>{if(!target.isCurrent())throw Error('原目标页面已结束。');const value=await request(item.path,action,input);if(!target.isCurrent())throw Error('原目标页面已结束。');return value as T;},
        invoke<T>(method:string,input:unknown={}){return target.call<T>('invoke',{method,input});}};
      store.update({target,selection:undefined,selectedId:undefined,selectedKind:undefined});
    }
    render();port.reveal?.();if(pick)queueMicrotask(()=>port.pick());
  }
  async function selectContainer(id:string){
    if(disposed||containerAttempt!==undefined)return;
    const item=catalog.find(item=>item.id===id&&item.path.length);if(!item)return;
    const parentPath=item.path.slice(0,-1),parent=catalog.find(value=>JSON.stringify(value.path)===JSON.stringify(parentPath));
    if(!parent||parent.reason){message='iframe所在的父页面不可检查。';render();return;}
    const epoch=++intentEpoch;containerAttempt=epoch;message='';render();
    try{
      const target=await request(parentPath,'frame-element',{key:item.path.at(-1)}) as PageTarget;
      if(disposed||epoch!==intentEpoch)return;
      stopAcross();choose(parentPath.length?parent.id:'local');
      store.update({selection:{kind:'html',id:target.id,open:true},selectedId:target.id,selectedKind:'html'});
      message=`已选中 iframe 容器：${item.label}`;
    }catch(error){if(!disposed&&epoch===intentEpoch)message=error instanceof Error?error.message:String(error);}
    finally{if(containerAttempt===epoch)containerAttempt=undefined;if(!disposed)render();}
  }
  async function refresh(){if(disposed||refreshing)return;refreshing=true;try{const next=await list();if(!disposed){catalog=next;const previous=store.read();if(JSON.stringify(previous.targets)!==JSON.stringify(next))store.update({targets:next});render();}}catch(error){message=String(error);render();}finally{refreshing=false;}}
  function withdraw(entry:Child){entry.generation++;entry.peer?.detach();entry.peer=undefined;const channel=entry.channel;entry.channel=undefined;channel?.close();for(const candidate of entry.candidates)candidate.close();entry.candidates.clear();entry.lease?.dispose();entry.lease=undefined;}
  function offer(entry:Child) {
    if(!entry.frame.contentWindow||view.origin==='null'||entry.channel||entry.candidates.size)return;
    const original=key(entry);
    for(const origin of children){const pair=new MessageChannel();let timer:ReturnType<typeof setTimeout>;
      const channel=createFrameChannel(pair.port1,data=>{if(data.ready===true&&current(entry,original)){entry.channel=channel;entry.reason='';entry.candidates.delete(channel);clearTimeout(timer);for(const other of entry.candidates)other.close();entry.candidates.clear();channel.send({kind:'notice',parent:frameParentContext(entry.frame)});void channel.call('attach').then(refresh).catch(()=>{});}},undefined,()=>{entry.candidates.delete(channel);if(entry.channel===channel){entry.channel=undefined;entry.generation++;entry.reason='原检查连接已结束，正在重新接入';void refresh();}},32*1024*1024);
      entry.candidates.add(channel);timer=setTimeout(()=>{if(entry.channel!==channel)channel.close();},5000);
      entry.frame.contentWindow.postMessage({protocol,kind:'offer'},origin,[pair.port2]);
    }
  }
  async function connect(entry:Child){const original=key(entry);let child:Document|null=null;try{child=entry.frame.contentDocument;}catch{}
    try{
      if(child?.defaultView){
        if(child.readyState!=='complete'){entry.reason='等待业务页面加载';return;}
        await new Promise<void>(resolve=>setTimeout(resolve,0));if(!current(entry,original))return;

        let candidate=Reflect.get(child,slot) as Peer|undefined;
        if(!candidate&&Reflect.get(child.defaultView,Symbol.for('@dancingai/component-runtime/v1'))){for(let attempt=0;attempt<30&&!candidate;attempt++){await new Promise<void>(resolve=>setTimeout(resolve,100));if(!current(entry,original))return;candidate=Reflect.get(child,slot) as Peer|undefined;}}
        if(!candidate&&install){const lease=await install(child);if(!current(entry,original)){lease.dispose();return;}entry.lease=lease;await lease.ready;candidate=Reflect.get(child,slot) as Peer|undefined;}
        if(current(entry,original)&&candidate){entry.peer=candidate;setFrameParentContext(child,frameParentContext(entry.frame));candidate.attach();entry.reason='';void refresh();return;}
      }
      entry.reason=entry.frame.hasAttribute('sandbox')&&!entry.frame.getAttribute('sandbox')!.split(/\s+/).includes('allow-scripts')?'sandbox 禁止脚本且父页无法访问内部文档':'内部未接入或未允许此来源协作';offer(entry);
    }catch(error){entry.reason=String(error);}void refresh();
  }
  function scan(){if(disposed)return;const discovered=discoverFrames(document);observer.disconnect();for(const root of discovered.roots)observer.observe(root,{childList:true,subtree:true});
    for(const [frame,entry]of entries)if(!frame.isConnected){entries.delete(frame);withdraw(entry);frame.removeEventListener('load',entry.load);}
    for(const frame of discovered.frames){const prior=entries.get(frame);if(prior?.peer){try{if(Reflect.get(frame.contentDocument!,slot)!==prior.peer){withdraw(prior);queueMicrotask(()=>{void connect(prior);});}}catch{}}if(prior&&!prior.peer&&!prior.channel)offer(prior);if(entries.has(frame)||isHtmlTool(frame)||entries.size>=64)continue;const entry:Child={frame,key:String(++serial),generation:0,candidates:new Set(),reason:'正在接入',load(){withdraw(entry);queueMicrotask(()=>{if(entries.get(frame)===entry)void connect(entry);});}};entries.set(frame,entry);frame.addEventListener('load',entry.load);void connect(entry);}void refresh();}
  function announce(){if(view.parent!==view&&view.origin!=='null')for(const origin of parents)view.parent.postMessage({protocol,kind:'announce'},origin);}
  function receiveMessage(event:MessageEvent){if(disposed||!record(event.data)||event.data.protocol!==protocol)return;
    if(event.data.kind==='offer'&&event.source===view.parent&&view.parent!==view&&event.origin!=='null'&&parents.includes(event.origin)&&event.ports.length===1){parentChannel?.close();const channel=createFrameChannel(event.ports[0]!,data=>{if(record(data.parent))setFrameParentContext(document,data.parent);},async(action,value)=>{if(action==='list')return list();if(action==='attach'){attach();return null;}if(action==='execute'&&record(value)&&Array.isArray(value.path)&&value.path.length<=32&&value.path.every(item=>typeof item==='string')&&typeof value.action==='string')return request(value.path,value.action,value.value);throw Error('不支持此iframe命令。');},()=>{if(parentChannel===channel){parentChannel=undefined;detach();}},32*1024*1024);parentChannel=channel;channel.send({kind:'notice',ready:true});}
    else if(event.data.kind==='announce'&&event.origin!=='null'&&children.includes(event.origin)){const entry=[...entries.values()].find(item=>item.frame.contentWindow===event.source);if(entry&&!entry.peer&&!entry.channel){for(const candidate of entry.candidates)candidate.close();entry.candidates.clear();offer(entry);}}
  }
  let pickEpoch=0,armed=false,winning=false;
  let armedPaths:string[][]=[];
  function stopAcross(){pickEpoch++;armed=false;const paths=armedPaths;armedPaths=[];for(const path of paths)void request(path,'cancel').catch(()=>{});}
  function pickState(event:Event){
    const detail=(event as CustomEvent).detail;
    if(parentPeer||!record(detail)||!['html','react-local','component'].includes(String(detail.kind)))return;
    if(!detail.active){if(!winning)stopAcross();return;}
    if(armed)return;
    armed=true;const epoch=++pickEpoch,currentPath=store.read().target?.path??[];
    const candidates=catalog.filter(item=>!item.reason&&JSON.stringify(item.path)!==JSON.stringify(currentPath));
    armedPaths=candidates.map(item=>item.path);
    for(const item of candidates)void request(item.path,'pick',{kind:detail.kind==='component'&&!item.runtime?'react-local':detail.kind}).then(async result=>{
      if(!armed||epoch!==pickEpoch)return;
      if(!record(result)||typeof result.id!=='string'){stopAcross();store.update({selection:{kind:'cancel',id:''}});return;}
      winning=true;stopAcross();
      choose(item.path.length?item.id:'local');
      store.update({selection:{kind:String(result.kind),id:result.id},selectedId:result.id,selectedKind:String(result.kind)});
      queueMicrotask(()=>{winning=false;});
    }).catch(()=>{});
  }
  document.addEventListener('dancingai:pick-state',pickState,{signal:events.signal});
  const observer=new view.MutationObserver(records=>{if(records.some(change=>{const element=change.target.nodeType===1?change.target as Element:change.target instanceof view.ShadowRoot?change.target.host:change.target.parentElement;return !element||!isHtmlTool(element);}))queueMicrotask(scan);});
  view.addEventListener('message',receiveMessage,{signal:events.signal});
  const interval=view.setInterval(()=>{scan();},1000);scan();announce();
  // A child-only same-origin installation can supply its own outer host.
  let outerLease:{dispose():void}|undefined;
  if(view.parent!==view&&install)queueMicrotask(()=>{try{let top:Window=view;while(top.parent!==top){try{void top.parent.document.documentElement;top=top.parent;}catch{break;}}if(top!==view&&!Reflect.get(top.document,slot))void install(top.document).then(lease=>{if(disposed)lease.dispose();else outerLease=lease;}).catch(()=>{});}catch{}});
  return {dispose(){if(disposed)return;disposed=true;clearInterval(interval);stopAcross();events.abort();observer.disconnect();parentChannel?.close();for(const entry of entries.values()){withdraw(entry);entry.frame.removeEventListener('load',entry.load);}execution.dispose();outerLease?.dispose();store.update({targets:[],target:null});navigation.dispose();if(Reflect.get(document,slot)===peer)Reflect.deleteProperty(document,slot);}};
}

/** @aiPurpose Configure exact cooperating frame origins. @aiUsage Call for an installed workspace; validates origins before updating its active peer. */
export function allowFrameOrigins(document: Document, values: readonly string[]): void {
  origins(document.defaultView!.origin, values);
  const peer = Reflect.get(document, slot) as Peer | undefined;
  if (!peer) throw Error('当前文档没有启用 iframe 协作。');
  peer.allowOrigins(values);
}

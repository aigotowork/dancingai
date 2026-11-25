import {readElementFeedbackAnchor} from '@icomment/sources/browser/context';
import {resolveClassHandle, resolveObjectRefHandle} from "../operation/PublicObjectHandle.js";
/** Read-only, bounded Fiber observation without build-time identities or a transport. */
import {readObjectSources} from '../../objects/sources.js';
import type {ObjectSourceLocation} from '../../objects/contracts.js';
import type {SerializedValue} from '@dancingai/inspection-contracts/values';
import {installReactCommitBridge, type ReactCommitRootSignal, type ReactRendererEvidence} from '../compatibility/react-19-1-1/bridge.js';
import {isCredibleFiberLike, isObjectLike, validFiberLinks, type FiberLike, MAX_FIBER_NODES} from '../compatibility/react-19-1-1/FiberLayout.js';
import {ReactRootDiscovery} from '../component/ReactRootDiscovery.js';
import {serializeComponentProps} from '../component/component-props.js';
import {isInspectionToolNode, inspectionParent} from '../dom/InspectionRoots.js';
import {readHookList} from '../state/React19HookRuntimeDriver.js';

/** IDs are live observer-local handles, never source identities or persisted locators. */
export interface BrowserReactComponent {
  readonly id: string;
  readonly parentId?: string;
  readonly displayName: string;
  readonly source?: ObjectSourceLocation;
}
export interface BrowserReactSnapshot {
  readonly status: 'ready' | 'empty' | 'unsupported' | 'disposed';
  readonly verification: 'renderer' | 'layout';
  readonly components: readonly BrowserReactComponent[];
  readonly reason?: string;
}
export interface BrowserReactDetail {
  readonly component: BrowserReactComponent;
  readonly feedbackAnchor?: ReturnType<typeof readElementFeedbackAnchor>;
  readonly props: SerializedValue;
  readonly state?: SerializedValue;
  /** Slot order is not a source variable name or a count of source Hook calls. */
  readonly slots: readonly {index: number; preview: SerializedValue}[];
  readonly gaps: readonly string[];
}

/** Reads committed roots afresh; never mutates Fiber, synthesizes source markers or invokes application code. */
export function createBrowserReactObserver(document: Document, options: {
  excludeRoot?(container: Element): boolean;
  onRendererCommit?(signal: ReactCommitRootSignal, renderer: ReactRendererEvidence): void;
} = {}) {
  let disposed=false, sequence=0;
  const ids=new WeakMap<object,string>();
  let fibers=new Map<string,FiberLike>(), components=new Map<string,BrowserReactComponent>();
  let hosts=new Map<Element,string>();
  const bridge=installReactCommitBridge(signal=>{
    discovery.recordCommit(signal);
    if (!signal || !options.onRendererCommit) return;
    const renderer = bridge.evidence.find(entry => String(entry.rendererId) === String(signal.rendererId));
    if (renderer) options.onRendererCommit(signal, renderer);
  },()=>{},document);
  const discovery=new ReactRootDiscovery(bridge);
  function idFor(fiber: FiberLike) {
    let id=ids.get(fiber)??(isObjectLike(fiber.alternate)?ids.get(fiber.alternate):undefined);
    if (!id) id=`browser-react-${++sequence}`;
    ids.set(fiber,id);if (isObjectLike(fiber.alternate)) ids.set(fiber.alternate,id);return id;
  }
  function refresh(): BrowserReactSnapshot {
    const verification=bridge.hasSupportedRenderer?'renderer':'layout';
    fibers=new Map();components=new Map();hosts=new Map();
    if (disposed) return {status:'disposed',verification,components:[]};
    try {
      const result=discovery.discover(document);
      if (result.failure) return {status:'unsupported',verification,components:[],reason:result.detail??result.failure};
      if (result.sawMarker&&!result.roots.length) return {status:'unsupported',verification,components:[],reason:'unreadable-react-root'};
      const seen=new Set<object>();let count=0;
      for (const root of result.roots) {
        if (excludedRoot(root.container)) continue;
        const stack: {fiber: FiberLike;parentId: string | undefined}[]=[];
        if (isCredibleFiberLike(root.current.child)) stack.push({fiber:root.current.child,parentId:undefined});
        while (stack.length) {
          const {fiber,parentId}=stack.pop()!;
          if (++count>MAX_FIBER_NODES||seen.has(fiber)||!isCredibleFiberLike(fiber)||!validFiberLinks(fiber)) throw Error('unsupported-fiber-layout');
          seen.add(fiber);
          if (isCredibleFiberLike(fiber.sibling)) stack.push({fiber:fiber.sibling,parentId});
          const node=data(fiber,'stateNode');
          const portal=data(node,'containerInfo');
          if (toolNode(node)||toolNode(portal)||excludedRoot(portal)||data(data(fiber,'type'),Symbol.for('@dancingai/tool-component/v1'))===true) continue;
          const name=componentName(fiber);
          let ancestor=parentId;
          if (name) {
            if (components.size>=1000) throw Error('component-limit-exceeded');
            const id=idFor(fiber), source=componentSource(fiber), entry={id,displayName:source?.name ?? name,...(source?{source}:{}),...(parentId?{parentId}:{})};
            components.set(id,entry);fibers.set(id,fiber);ancestor=id;
          }
          if (ancestor&&isObjectLike(node)&&'nodeType'in node&&node.nodeType===1) hosts.set(node as Element,ancestor);
          if (isCredibleFiberLike(fiber.child)) stack.push({fiber:fiber.child,parentId:ancestor});
        }
        if (root.root.current!==root.current) throw Error('refresh-invalidated');
      }
      return {status:components.size?'ready':'empty',verification,components:[...components.values()]};
    } catch (error) {
      fibers.clear();components.clear();hosts.clear();
      return {status:'unsupported',verification,components:[],reason:error instanceof Error?error.message:'observation-failed'};
    }
  }
  function excludedRoot(value: unknown): boolean {
    return isObjectLike(value) && 'nodeType' in value && value.nodeType === 1 && options.excludeRoot?.(value as Element) === true;
  }
  function read(id: string): BrowserReactDetail | undefined {
    const snapshot=refresh();if (snapshot.status!=='ready') return;
    const component=components.get(id), fiber=fibers.get(id);if (!component||!fiber) return;
    const gaps=[component.source
      ? '组件定义位置由构建提供；只读 React 观察不提供 Hook 变量名或稳定源码定位。'
      : '当前组件没有构建提供的定义位置；只读 React 观察不提供 Hook 变量名或稳定源码定位。'];
    if (snapshot.verification==='layout') gaps.push('未取得 renderer 版本证据；当前仅通过 Fiber 结构探测，状态按槽位展示。');
    const hooks=[0,11,14,15].includes(Number(fiber.tag))?readHookList(data(fiber,'memoizedState'),100):undefined;
    if (hooks&&hooks.status!=='ok') gaps.push('当前状态槽位结构不可读取。');
    const roots = [...hosts].filter(([element, owner]) => owner === id && (!element.parentElement || hosts.get(element.parentElement) !== id)).map(([element]) => element);
    const feedbackAnchor = roots.length === 1 ? readElementFeedbackAnchor(roots[0]!, document) : undefined;
    return {...(feedbackAnchor ? {feedbackAnchor} : {}), component,props:serializeComponentProps(data(fiber,'memoizedProps')),
      ...(fiber.tag===1?{state:serializeComponentProps(data(fiber,'memoizedState'))}:{}),
      slots:hooks?.status==='ok'?hooks.value.map(({index,preview})=>({index,preview})):[],gaps};
  }
  function resolveElement(element: Element): string | undefined {
    if (element.ownerDocument!==document||!element.isConnected||isInspectionToolNode(element)) return;
    if (refresh().status!=='ready') return;
    let current: Element | null=element;
    for(let depth=0;current&&depth<512;depth++,current=inspectionParent(current)) {
      const id=hosts.get(current);if(id)return id;
    }
    return;
  }
  /** Neutral explorer facts: no source IDs or transport capability is fabricated. */
  function explore() {
    const snapshot=refresh();
    const boxes=new Map<string,{x:number;y:number;width:number;height:number}>();
    if(snapshot.status==='ready') for(const [element,owner] of hosts) {
      if(!element.isConnected)continue;
      const rect=element.getBoundingClientRect();
      if(![rect.x,rect.y,rect.width,rect.height].every(Number.isFinite)||rect.width<=0||rect.height<=0)continue;
      let id: string | undefined=owner;
      for(let depth=0;id&&depth<1000;depth++,id=components.get(id)?.parentId) {
        const previous=boxes.get(id);
        const x=previous?Math.min(previous.x,rect.x):rect.x,y=previous?Math.min(previous.y,rect.y):rect.y;
        boxes.set(id,{x,y,width:Math.max(previous?previous.x+previous.width:rect.right,rect.right)-x,height:Math.max(previous?previous.y+previous.height:rect.bottom,rect.bottom)-y});
      }
    }
    return {...snapshot,boxes:[...boxes].map(([componentId,box])=>({componentId,box,basis:'descendant-dom' as const}))};
  }
  /** Reuse the enhanced runtime public-ref rules; function components need an imperative object ref. */
  function getObject(id: string): object | undefined {
    if (refresh().status !== 'ready') return;
    const fiber = fibers.get(id); if (!fiber) return;
    const result = fiber.tag === 1 ? resolveClassHandle(fiber) : resolveObjectRefHandle(fiber);
    return result.status === 'resolved' ? result.handle : undefined;
  }
  return {refresh,read,resolveElement,explore,getObject,dispose() {if(disposed)return;disposed=true;fibers.clear();components.clear();hosts.clear();bridge.dispose();}};
}
function data(value: unknown,key: PropertyKey): unknown {
  if ((typeof value!=='object'||value===null)&&typeof value!=='function') return undefined;
  const descriptor=Object.getOwnPropertyDescriptor(value,key);return descriptor&&'value'in descriptor?descriptor.value:undefined;
}
function toolNode(value: unknown): boolean {
  return isObjectLike(value)&&typeof data(value,'nodeType')==='number'
    ?isInspectionToolNode(value as Node)
    :isObjectLike(value)&&'nodeType'in value&&isInspectionToolNode(value as Node);
}
export function componentName(fiber: FiberLike): string | undefined {
  if (![0,1,11,14,15].includes(Number(fiber.tag))) return;
  let type=data(fiber,'type');
  for (let depth=0;depth<4;depth++) {
    const name=data(type,'displayName')??data(type,'name');
    if (typeof name==='string'&&name.trim()) return name.slice(0,200);
    const inner=data(type,'render')??data(type,'type');if (!inner) break;type=inner;
  }
  return 'Anonymous';
}

/** Read only explicit build metadata from the actual component type or memo/forwardRef wrapper. */
export function componentSource(fiber: FiberLike): ObjectSourceLocation | undefined {
 for(const candidate of [data(fiber,'type'),data(fiber,'elementType')]) {
  let type=candidate;
  for(let depth=0;depth<4;depth++) {
   if ((typeof type !== 'object' || type === null) && typeof type !== 'function') break;
   const source=readObjectSources(type as object).find(item=>item.kind==='definition');
   if(source)return source;
   type=data(type,'render')??data(type,'type');
  }
 }
}

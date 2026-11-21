import {frameCssTarget} from './css.js';
import type {CssWorkspaceTarget} from '@dancingai/inspection/overlay';
/** @aiPurpose Adapt one remote HTML scope to the existing exploration and copy components. */
import type {HtmlInspectionProvider} from '@icomment/sources/browser/context';
import type {ElementContext, InspectionStructure, ContextCapture, ContextVisualRole} from '@dancingai/inspection-contracts/context';
import type {FrameTarget} from './target.js';
import type {PageTarget} from '../client/contract.js';
export interface FrameHtmlProvider extends HtmlInspectionProvider {
  readonly frameTarget:FrameTarget;
  cssTarget(id:string):CssWorkspaceTarget;
  readContext(id:string):Promise<ElementContext>;
  pick(signal:AbortSignal):Promise<string|undefined>;
  highlight(id?:string):void;
  captureScreenshot(id:string,role:ContextVisualRole,signal?:AbortSignal):Promise<ContextCapture>;
  capturePage(kind:'structure'|'screenshot',signal:AbortSignal):Promise<ContextCapture>;
}
export function isFrameHtml(provider:HtmlInspectionProvider):provider is FrameHtmlProvider {return 'frameTarget' in provider;}
export function createFrameHtmlProvider(target:FrameTarget):FrameHtmlProvider {
  let scopeId='',disposed=false;
  const current=()=>!disposed&&target.isCurrent();
  async function ref(id:string):Promise<PageTarget>{if(!current())throw Error('原iframe范围已结束。');if(!scopeId){const value=await target.invoke<{items:{source:{kind:string;scopeId:string}}[]}>('objects.listSources');scopeId=value.items.find(item=>item.source.kind==='html')?.source.scopeId??'';}if(!scopeId)throw Error('原HTML范围不可用。');return {id,kind:'html',scopeId};}
  const provider:FrameHtmlProvider={kind:'html',scopeId:`frame:${target.id}`,frameTarget:target,isCurrent:current,
    cssTarget:id=>frameCssTarget(target,id,()=>ref(id)),
    registerElement(){throw Error('远端文档必须使用原目标句柄。');},resolveElement(){return undefined;},
    async readStructure(input){const value=await target.invoke<InspectionStructure>('html.readStructure',{depth:input.depth,technical:input.technical,...(input.rootId?{root:await ref(input.rootId)}:{})});return {...value,nodes:value.nodes.map(({box,...node})=>node)};},
    async captureScreenshot(id,role,signal){signal?.throwIfAborted();const value=await target.invoke<ContextCapture>('html.capture',{target:await ref(id),screenshotRole:role});signal?.throwIfAborted();if(!current())throw Error('原iframe范围已结束。');return value;},
    async capture(id,signal){signal?.throwIfAborted();const value=await target.invoke<ContextCapture>('html.capture',{target:await ref(id)});signal?.throwIfAborted();return value;},
    async readContext(id){return target.invoke<ElementContext>('html.readTarget',{target:await ref(id)});},
    async pick(signal){const cancel=()=>{void target.call('cancel').catch(()=>{});};signal.addEventListener('abort',cancel,{once:true});try{const value=await target.call<{id:string}|null>('pick',{kind:'html'});signal.throwIfAborted();return value?.id;}finally{signal.removeEventListener('abort',cancel);}},
    highlight(id){void (id?target.call('paint',{kind:'html',id}):target.call('clear-paint')).catch(()=>{});},
    async capturePage(kind,signal){signal.throwIfAborted();const value=await target.invoke<ContextCapture>('html.capturePage',{kind});signal.throwIfAborted();return value;},
    dispose(){disposed=true;void target.call('cancel').catch(()=>{});}};
  return provider;
}

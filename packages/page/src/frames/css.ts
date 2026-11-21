/** Keep original CSS leases in the inspected document and await their actual outcomes. */
import type {CssWorkspacePreview,CssWorkspaceThemePreview,CssWorkspaceTarget} from '@dancingai/inspection/overlay';
type CssWorkspacePreviewResult=Awaited<ReturnType<CssWorkspacePreview['reset']>>;
import type {CssElementStyles,CssPageTokens} from '@icomment/sources/browser';
import type {FrameTarget} from './target.js';
import type {PageTarget} from '../client/contract.js';
import {pageCssObservation,elementCssObservation} from '../context-workspace/css/observations.js';
export function frameCssPreview(target:FrameTarget,kind:'preview'|'theme',reference?:()=>Promise<PageTarget>) {
  let creation:Promise<{previewId:string}>|undefined,ended=false;
  let queue:Promise<unknown>=Promise.resolve();
  function run(method:string,input:unknown={},release=false):Promise<CssWorkspacePreviewResult> {
    if(ended&&!release)return Promise.reject(Error('原CSS预览已结束。'));
    const result=queue.then(async()=>{
      if(!creation&&release)return {changed:[],preserved:[]};
      creation??=Promise.resolve().then(async()=>target.invoke<{previewId:string}>(`css.${kind}.create`,reference?{target:await reference()}:{}));
      const {previewId}=await creation;
      return target.invoke<CssWorkspacePreviewResult>(`css.${kind}.${method}`,{...(input as object),previewId});
    });
    queue=result.catch(()=>{});return result;
  }
  const common={reset:()=>run('reset'),dispose(){if(ended)return Promise.resolve({changed:[],preserved:[]});ended=true;return run('release',{},true);}};
  if(kind==='theme')return {...common,apply:(id:string,value:string)=>run('apply',{id,value})} as CssWorkspaceThemePreview;
  return {...common,apply:(values:Parameters<CssWorkspacePreview['apply']>[0])=>run('apply',{values})} as CssWorkspacePreview;
}
export const readFramePageCss=async(target:FrameTarget)=>pageCssObservation(await target.invoke<CssPageTokens>('css.readPage'));
export function frameCssTarget(target:FrameTarget,id:string,reference:()=>Promise<PageTarget>):CssWorkspaceTarget {
  return {key:`${target.id}:${id}`,label:'HTML · iframe',isCurrent:target.isCurrent,
    read:async()=>elementCssObservation(await target.invoke<CssElementStyles>('css.readTarget',{target:await reference()})),
    createPreview:()=>frameCssPreview(target,'preview',reference) as CssWorkspacePreview};
}

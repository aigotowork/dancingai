/** Local CSS specimens: declared values are applied only to bounded, owned tool DOM. */
import {Play,createElement} from 'lucide';
import type {CssWorkspaceRow} from '../contracts.js';
import {scalar} from '../values.js';

export type CssSampleKind='font'|'radius'|'border'|'spacing'|'layout'|'motion';
export interface CssValueSample {element:HTMLElement;update(value:string):void;dispose():void}
export interface CssValueSampleOptions {presentation?:'compact'|'preview'}
const fontProperties=['font-family','font-size','font-weight','font-style','line-height','letter-spacing','text-align','color'];
const borderProperties=['border',...['top','right','bottom','left'].flatMap(side=>['width','style','color'].map(part=>`border-${side}-${part}`))];
const radiusProperties=['border-radius',...['top-left','top-right','bottom-right','bottom-left'].map(corner=>`border-${corner}-radius`)];
const layoutProperties=['display','flex-direction','flex-wrap','align-items','align-content','justify-content','justify-items','grid-template-columns','grid-template-rows','grid-auto-flow','row-gap','column-gap'];
const boxProperties=['padding',...['top','right','bottom','left'].map(side=>`padding-${side}`)];
const unresolved=(value:string)=>/\bvar\(/.test(value)||['inherit','initial','unset','revert','revert-layer'].includes(value.trim().toLowerCase());

export function createVisualSample(document:Document,row:CssWorkspaceRow,kind:CssSampleKind,property:string,context:()=>readonly CssWorkspaceRow[],options:CssValueSampleOptions):CssValueSample {
  const preview=options.presentation==='preview',view=document.defaultView!;
  const root=document.createElement(kind==='motion'||!preview?'button':'span');
  root.className=`css-value-sample css-sample-${kind}${preview?' css-value-preview':''}`;root.dataset.cssSample=kind;
  if(root instanceof view.HTMLButtonElement)root.type='button';
  const label=({font:'字体示意',radius:'圆角示意',border:'边框示意',spacing:'间距示意',layout:'布局示意',motion:'播放位移示例'})[kind];
  const scaled=!preview||['spacing','layout','motion'].includes(kind);
  root.setAttribute('aria-label',`${label} ${row.name}${scaled?'（缩放）':''}`);
  const subject=document.createElement('span');subject.className='css-sample-subject';root.append(subject);
  if(kind==='font')subject.textContent=preview?'Aa 字体\nThe quick brown fox':'Aa';
  if(preview&&['border','radius','spacing'].includes(kind))subject.textContent='Aa';
  if(kind==='layout')for(let index=0;index<3;index++){const child=document.createElement('i');if(preview)child.textContent=String(index+1);subject.append(child);}
  let value=row.value,disposed=false,animation:Animation|undefined;
  const reduced=kind==='motion'?view.matchMedia('(prefers-reduced-motion: reduce)'):undefined;
  function stop(){animation?.cancel();animation=undefined;}
  function rows(){return context().map(item=>item.name===row.name?{...item,value}:item);}
  function paint(properties:readonly string[],siblings:readonly CssWorkspaceRow[]){
    for(const name of properties){const next=name===property?value:siblings.find(item=>item.name===name)?.value;if(next!==undefined&&!unresolved(next))subject.style.setProperty(name,next);}
  }
  function play(){
    stop();if(disposed)return;
    if(reduced?.matches){root.dataset.sampleState='reduced-motion';return;}
    const siblings=rows(),prefix=property.startsWith('animation')?'animation':'transition';
    const get=(suffix:string,fallback:string)=>property===`${prefix}-${suffix}`?value:siblings.find(item=>item.name===`${prefix}-${suffix}`)?.value??fallback;
    const time=(raw:string,fallback:number)=>{const parsed=scalar(raw);return parsed&&['s','ms'].includes(parsed.unit)?Number(parsed.number)*(parsed.unit==='s'?1000:1):fallback;};
    const duration=Math.max(100,Math.min(3000,time(get('duration','600ms'),600))),easing=get('timing-function','ease');
    const iterations=prefix==='animation'?Math.max(1,Math.min(2,Number(get('iteration-count','1'))||1)):1;
    root.dataset.sampleState='playing';
    try{
      animation=subject.animate([{transform:'translateX(0)'},{transform:'translateX(var(--css-sample-travel))'}],{duration,easing,iterations,direction:prefix==='animation'&&['normal','reverse','alternate','alternate-reverse'].includes(get('direction','normal'))?get('direction','normal') as PlaybackDirection:'normal'});
      animation.onfinish=()=>{if(!disposed)root.dataset.sampleState='finished';};
    }catch{root.dataset.sampleState='unavailable';}
  }
  const reduce=()=>{if(reduced?.matches){stop();root.dataset.sampleState='reduced-motion';}};
  if(kind==='motion'){
    const icon=document.importNode(createElement(Play,{width:12,height:12}),true);icon.setAttribute('aria-hidden','true');root.prepend(icon);
    root.addEventListener('click',play);reduced?.addEventListener('change',reduce);
  }
  function update(next:string){
    if(disposed)return;stop();value=next;subject.removeAttribute('style');root.dataset.sampleValue=next;
    root.style.removeProperty('--css-preview-space');
    root.dataset.sampleState=unresolved(next)?'expression':'ready';
    const siblings=rows();
    if(preview){
      if(['font','border','radius','spacing'].includes(kind))paint(fontProperties,siblings);
      if(['border','radius','spacing'].includes(kind))paint([...borderProperties,...radiusProperties],siblings);
      if(kind==='spacing')paint(boxProperties,siblings);
    }
    if(kind==='font'){
      if(preview)paint(fontProperties,siblings);
      else if(!unresolved(next)){if(property==='font-size')subject.style.fontSize=`clamp(var(--css-sample-font-min), ${next}, var(--css-sample-font-max))`;else subject.style.setProperty(property,next);}
    }else if(kind==='border'||kind==='radius'){
      if(!unresolved(next))subject.style.setProperty(property,next);
    }else if(kind==='spacing'){
      const parsed=scalar(next);
      if(preview){
        if(!unresolved(next)&&property.startsWith('padding'))subject.style.setProperty(property,next);
        // Margin/gap are expressed as owned inset space, never outside the preview viewport.
        if(parsed&&!property.startsWith('padding'))root.style.setProperty('--css-preview-space',`clamp(var(--css-preview-space-min), ${Math.abs(Number(parsed.number))}${parsed.unit||'px'}, var(--css-preview-space-max))`);
      }else if(parsed)subject.style.width=`clamp(var(--css-sample-rule),calc(var(--css-sample-unit) * ${Math.abs(Number(parsed.number))}),var(--css-sample-width))`;
    }else if(kind==='layout'){
      paint(layoutProperties,siblings);
      // The edited template is meaningful even when the subject currently uses flex.
      if(property.startsWith('grid-template-'))subject.style.display='grid';
      else if(property.startsWith('flex-')&&!siblings.some(item=>item.name==='display'))subject.style.display='flex';
      if(!unresolved(next))subject.style.setProperty(property,next);
    }
  }
  update(value);
  return {element:root,update,dispose(){if(disposed)return;disposed=true;stop();root.removeEventListener('click',play);reduced?.removeEventListener('change',reduce);}};
}

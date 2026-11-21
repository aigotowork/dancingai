/** Compact supplied-value rows. Raw values are never used as unbounded list content. */
import {bindAnchoredPopover,createIconButton,type AnchoredPopover} from '@dancingai/ui/dom';
import {FileText,Image as ImageIcon,X,createElement} from 'lucide';
import type {CssWorkspaceRow} from './contracts.js';
import {createValueSample} from './samples.js';
import {singleImage} from './images.js';
/** A passive native open keeps focus; the shared binding still owns placement and dismissal. */
function valuePreview(document:Document,root:HTMLElement,row:CssWorkspaceRow,trigger:HTMLElement,isCurrent:()=>boolean,context?:()=>readonly CssWorkspaceRow[]) {
  const view=document.defaultView!,scope=root.getRootNode() as Document|ShadowRoot;
  let panel:HTMLElement|undefined,binding:AnchoredPopover|undefined,large:ReturnType<typeof createValueSample>,closeButton:HTMLButtonElement|undefined;
  let pinned=false,disposed=false,observing=false,timer:number|undefined;
  function observe(next:boolean){
    if(observing===next)return;observing=next;
    const method=next?'addEventListener':'removeEventListener';
    scope[method]('pointerdown',outside,true);scope[method]('keydown',keys,true);scope[method]('beforetoggle',otherPopover,true);
    if(scope!==document){document[method]('pointerdown',documentOutside,true);document[method]('keydown',keys,true);}
  }
  function clearTimer(){view.clearTimeout(timer);timer=undefined;}
  function setPinned(next:boolean){pinned=next;trigger.setAttribute('aria-pressed',String(next));if(panel)panel.dataset.pinned=String(next);if(closeButton)closeButton.hidden=!next;if(large?.element instanceof view.HTMLButtonElement)large.element.tabIndex=next?0:-1;}
  function close(){clearTimer();observe(false);binding?.close();if(panel?.matches(':popover-open'))panel.hidePopover();setPinned(false);large?.update(row.value);}
  function ensure(){
    if(panel)return;
    large=createValueSample(document,row,context,{presentation:'preview'});if(!large)return;
    panel=document.createElement('section');panel.className='css-sample-popover';panel.setAttribute('aria-label',`视觉预览 ${row.name}`);
    const header=document.createElement('header'),heading=document.createElement('h4');heading.textContent=row.name;
    closeButton=createIconButton(document,{label:`关闭预览 ${row.name}`,variant:'quiet',icon:document.importNode(createElement(X,{width:14,height:14}),true),onClick:close});closeButton.classList.add('css-preview-close');closeButton.hidden=true;
    const exact=document.createElement('code');exact.className='css-preview-value';exact.textContent=row.value;
    const caption=document.createElement('small');caption.className='css-preview-caption';caption.textContent=large.element.dataset.cssSample==='motion'?'局部位移 · 时长 0.1–3s · 最多 2 次':['spacing','layout'].includes(large.element.dataset.cssSample!)?'工具内缩放示意':'工具内示意 · 超出区域裁切';
    header.append(heading,closeButton);panel.append(header,large.element,exact,caption);root.append(panel);
    binding=bindAnchoredPopover(trigger,panel,{placement:'bottom-end',onOpenChange:open=>{if(!open){clearTimer();observe(false);setPinned(false);large?.update(row.value);}}});
    // Auto light-dismiss treats a hover-opened trigger as outside the panel on pointerup.
    // Manual mode keeps that click available for pinning; owned listeners provide dismissal.
    panel.setAttribute('popover','manual');
    panel.addEventListener('pointerenter',clearTimer);panel.addEventListener('pointerleave',leave);
    panel.addEventListener('focusin',clearTimer);
    panel.addEventListener('click',()=>{if(panel?.matches(':popover-open'))setPinned(true);});setPinned(false);
  }
  function open(explicit=false){
    clearTimer();if(disposed||!isCurrent()||!trigger.isConnected)return;
    // Hover/focus never displaces an editor, image, source details or another pinned sample.
    if(!explicit&&Array.from(scope.querySelectorAll(':popover-open')).some(other=>other!==panel))return;
    ensure();if(!panel)return;observe(true);large?.update(row.value);
    if(explicit){setPinned(true);if(!panel.matches(':popover-open'))binding?.open();}
    else if(!panel.matches(':popover-open'))panel.showPopover();
  }
  function enter(event:PointerEvent){if(event.pointerType!=='touch')open();}
  function leave(){clearTimer();if(!pinned)timer=view.setTimeout(()=>{const active=scope instanceof view.ShadowRoot?scope.activeElement:document.activeElement;if(active!==trigger&&(!active||!panel?.contains(active)))close();},140);}
  function focus(){open();}
  function click(event:MouseEvent){event.preventDefault();event.stopImmediatePropagation();if(pinned)close();else open(true);}
  function outside(event:Event){if(panel?.matches(':popover-open')&&!event.composedPath().includes(trigger)&&!event.composedPath().includes(panel))close();}
  function documentOutside(event:Event){if(scope instanceof view.ShadowRoot&&event.composedPath().includes(scope.host))return;outside(event);}
  function otherPopover(event:Event){if((event as ToggleEvent).newState==='open'&&event.target!==panel)close();}
  function keys(event:Event){const key=event as KeyboardEvent;if(key.key==='Escape'&&panel?.matches(':popover-open')){key.preventDefault();key.stopPropagation();close();}}
  // Capture precedes the shared binding's click toggle, making a hovered preview pinnable.
  trigger.addEventListener('click',click,true);trigger.addEventListener('pointerenter',enter);trigger.addEventListener('pointerleave',leave);trigger.addEventListener('focusin',focus);
  return {dispose(){if(disposed)return;disposed=true;close();binding?.dispose();large?.dispose();panel?.remove();trigger.removeEventListener('click',click,true);trigger.removeEventListener('pointerenter',enter);trigger.removeEventListener('pointerleave',leave);trigger.removeEventListener('focusin',focus);trigger.removeAttribute('aria-pressed');}};
}
export function literalImage(value:string):string|undefined {
  const literal=singleImage(value)??value.trim();
  try{const url=new URL(literal);if(['https:','http:','blob:'].includes(url.protocol)||url.protocol==='data:'&&/^data:image\//i.test(literal))return literal;}catch{}
  return;
}
function summary(value:string):string {
  const url=literalImage(value);
  if(url?.startsWith('data:'))return `${url.slice(0,url.indexOf(';')>0?url.indexOf(';'):url.indexOf(','))} · 内嵌图片`;
  if(url?.startsWith('blob:'))return '会话临时图片';
  if(url){const parsed=new URL(url);return `${parsed.host}${parsed.pathname.slice(0,90)}`;}
  // Data URI in gradients/layers or arbitrary token strings must not spill into the list either.
  if(/data:[^,\s]*[;,]/i.test(value))return '内嵌数据 · 查看原值';
  return value.length>100?`${value.slice(0,97)}…`:value;
}
export function createCssRowPresentation(document:Document,root:HTMLElement,row:CssWorkspaceRow,isCurrent:()=>boolean,edit?: (trigger:HTMLElement)=>void,context?:()=>readonly CssWorkspaceRow[]):{value:HTMLElement;source?:HTMLElement;mount():void;dispose():void} {
  const value=document.createElement('code');value.className='css-row-value';const shown=document.createElement(edit?'button':'span');shown.textContent=summary(row.value);if(edit){shown.className='css-value-edit';shown.setAttribute('aria-label',`编辑值 ${row.name}`);shown.addEventListener('click',()=>{if(isCurrent())edit(shown);});}value.append(shown);
  const sample=createValueSample(document,row,context);if(sample){sample.element.setAttribute('aria-label',`视觉预览 ${row.name}`);value.prepend(sample.element);}
  const view=document.defaultView!,bindings:AnchoredPopover[]=[],panels:HTMLElement[]=[],pending:Array<{trigger:HTMLElement;panel:HTMLElement}>=[],toggles=new Map<HTMLElement,(open:boolean)=>void>();let disposed=false,preview:ReturnType<typeof valuePreview>|undefined;
  const icon=(glyph:typeof FileText)=>document.importNode(createElement(glyph,{width:14,height:14}),true);
  function panelFor(trigger:HTMLElement,label:string):HTMLElement {
    const panel=document.createElement('section');panel.className='css-row-popover';panel.setAttribute('aria-label',label);root.append(panel);panels.push(panel);
    pending.push({trigger,panel});return panel;
  }
  if(!/\bvar\(/.test(row.value)&&!['currentcolor','inherit','initial','unset','revert','revert-layer'].includes(row.value.toLowerCase())&&view.CSS.supports('color',row.value)) {
    const swatch=document.createElement('span');swatch.className='css-color-swatch';swatch.style.background=row.value;swatch.setAttribute('aria-label','颜色样本');value.prepend(swatch);
  }
  const imageUrl=literalImage(row.value);
  if(imageUrl) {
    const trigger=createIconButton(document,{label:`预览图片 ${row.name}`,variant:'quiet',icon:icon(ImageIcon)});trigger.classList.add('css-image-preview-button');value.prepend(trigger);
    const panel=panelFor(trigger,`图片预览 ${row.name}`);const image=document.createElement('img');image.alt=`${row.name} 图片`;image.className='css-row-image';const status=document.createElement('p');status.setAttribute('role','status');panel.append(image,status);
    // Fetch/decode begins only after an explicit preview action, never during row listing.
    toggles.set(panel,open=>{if(!open){image.onload=image.onerror=null;image.removeAttribute('src');return;}if(disposed||!isCurrent())return;status.textContent='正在读取图片…';image.onload=()=>{if(!disposed)status.textContent='';};image.onerror=()=>{if(!disposed)status.textContent='图片加载失败，请检查 URL 或页面 CSP';};image.src=imageUrl;});
  }
  let source:HTMLElement|undefined;
  if(row.details?.length||row.declarations?.length||row.usedBy!==undefined) {
    const count=row.declarations?.length??row.details?.length??0;
    const usages=row.name.startsWith('--')&&row.usedBy!==undefined?[...new Set(row.usedBy)]:undefined;
    const trigger=createIconButton(document,{label:usages?`引用详情 ${row.name} · ${usages.length} 种已观察属性用法`:`声明详情 ${row.name} · ${count} 条声明`,variant:'quiet',icon:icon(FileText)});trigger.classList.add('css-source-button');
    const badge=document.createElement('span');badge.className='css-source-count';badge.textContent=String(usages?.length??count);trigger.append(badge);source=trigger;
    const panel=panelFor(trigger,`${row.name} 声明详情`),heading=document.createElement('h4');heading.textContent=`${count} 条声明候选`;const raw=document.createElement('pre');raw.className='css-provenance';raw.textContent=`${row.name}: ${row.value};\n\n${(row.details??row.declarations?.map(item=>`${item.source}: ${item.value}${item.priority?' !important':''}`)??[]).join('\n\n')}`;panel.append(heading,raw);
    if(row.usedBy?.length){const usages=document.createElement('p');usages.textContent=`观察到的属性用法（未判定活动或级联）：${[...new Set(row.usedBy)].join(', ')}`;panel.append(usages);}
  }
  return {value,...source?{source}:{},mount(){if(disposed)return;if(sample&&!preview)preview=valuePreview(document,root,row,sample.element,isCurrent,context);for(const {trigger,panel} of pending)bindings.push(bindAnchoredPopover(trigger,panel,{placement:'bottom-end',onOpenChange:open=>toggles.get(panel)?.(open)}));pending.length=0;},dispose(){if(disposed)return;disposed=true;preview?.dispose();sample?.dispose();for(const binding of bindings)binding.dispose();for(const panel of panels){for(const image of panel.querySelectorAll('img')){image.onload=image.onerror=null;image.removeAttribute('src');}panel.remove();}}};
}

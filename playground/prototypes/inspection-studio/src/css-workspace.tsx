/** @aiPurpose Demonstrate extracted local tokens, visual value controls and explicitly mapped style impact. */
import {useEffect,useState,type CSSProperties} from 'react';
import {Columns2,Rows3,Crosshair,Palette,RefreshCw,RotateCcw,Search,Type,Code2,SlidersHorizontal,Check,ListFilter} from 'lucide-react';
import {Button,Tool,ViewTabs} from './controls';
import type {CssViewState} from './fixtures';

export type CssValues=Record<string,string>;
export type CssImpact={id:string;selector:string;label:string}|null;
type Token={id:string;label:string;kind:'color'|'spacing'|'size'|'font'|'layout';value:string;selector:string;min?:number;max?:number};
export const pageTokens:Token[]=[
 {id:'--room-ink',label:'主要文字',kind:'color',value:'#2f4738',selector:'.reading-brand,.reading-intro h1,.essay-shelf h2,.shelf-item strong,.article-heading h2,.note-sample>span:first-of-type,.reading-footer b'},
 {id:'--room-muted',label:'辅助文字',kind:'color',value:'#7a856d',selector:'.reading-brand small,.reading-eyebrow,.reading-intro p,.shelf-item small,.article-kicker,.reading-footer'},
 {id:'--room-bg',label:'页面背景',kind:'color',value:'#f9f9f2',selector:'.reading-room'},
 {id:'--room-reader-pad',label:'文章内边距',kind:'spacing',value:'30px',selector:'.essay-reader',min:12,max:56},
 {id:'--room-article-gap',label:'段落间距',kind:'spacing',value:'18px',selector:'.article-body p',min:4,max:40},
 {id:'--room-body-size',label:'正文字号',kind:'size',value:'14px',selector:'.article-body p',min:12,max:24},
 {id:'--room-title-size',label:'标题字号',kind:'size',value:'48px',selector:'.article-heading h2',min:24,max:64},
 {id:'--room-serif',label:'阅读字体',kind:'font',value:'Georgia, serif',selector:'.reading-intro h1,.essay-shelf h2,.shelf-item strong,.article-heading h2,.article-description,.article-body p,.note-sample>span:first-of-type'},
 {id:'--room-content-columns',label:'阅读布局',kind:'layout',value:'26% minmax(0,1fr)',selector:'.reading-content'},
];
export const initialCssValues:CssValues=Object.fromEntries(pageTokens.map(token=>[token.id,token.value]));
const styleClasses=[{id:'.essay-reader',label:'文章容器'},{id:'.article-heading',label:'标题与导语'},{id:'.article-body p',label:'文章段落'},{id:'.note-sample',label:'笔记编辑器'},{id:'.note-placeholder',label:'笔记输入区'}];
const swatches=['#2f4738','#444b64','#5944a0','#884a49','#f9f9f2'];

/** @aiPurpose Share the visible search/change scope with context attachment. @aiUsage Empty result sets disable adding the current view. */
export function cssSelection(values:CssValues,search:string,modifiedOnly:boolean){const query=search.trim().toLowerCase();return {tokens:pageTokens.filter(token=>`${token.label} ${token.id}`.toLowerCase().includes(query)&&(!modifiedOnly||(values[token.id]??token.value)!==token.value)),classes:styleClasses.filter(item=>`${item.id} ${item.label}`.toLowerCase().includes(query))};}

/** @aiPurpose Edit tokens through typed selectors while making their local consumers visible. @aiUsage Extract only the sample's supported token definitions from computed style; impact maps are fixture references, not an arbitrary CSS dependency analyzer. */
export function CssWorkbench({values,onValues,onImpact,state,onState}:{values:CssValues;onValues:(values:CssValues)=>void;onImpact:(impact:CssImpact)=>void;state:CssViewState;onState:(state:CssViewState)=>void}){
 const {view,search,modifiedOnly}=state;const [pinned,setPinned]=useState<CssImpact>(null);
 function extract(){const root=document.querySelector('.reading-room');if(!root)return;const computed=getComputedStyle(root);const discovered=new Set(Array.from(computed).filter(name=>name.startsWith('--room-')));onValues(Object.fromEntries(pageTokens.filter(token=>discovered.has(token.id)).map(token=>[token.id,computed.getPropertyValue(token.id).trim()||token.value])));}
 useEffect(()=>{extract();return()=>onImpact(null);},[]);
 function impact(id:string,selector:string,label:string){onImpact({id,selector,label});}
 function leave(){onImpact(pinned);}
 function pin(id:string,selector:string,label:string){const next=pinned?.id===id?null:{id,selector,label};setPinned(next);onImpact(next);}
 const filtered=cssSelection(values,search,modifiedOnly);const changed=pageTokens.filter(token=>(values[token.id]??token.value)!==token.value).length;
 return <section className="css-token-workspace" data-ui-block="css-token-workspace"><div className="css-sticky-controls"><div className="css-workspace-toolbar"><div className="css-local-scope"><span className="live-dot"/>Reading Room</div><Tool label="只看已修改的 Tokens" aria-pressed={modifiedOnly} onClick={()=>onState({...state,modifiedOnly:!modifiedOnly})}><ListFilter/>{changed>0&&<b className="tool-count">{changed}</b>}</Tool><Tool label="重新提取页面 Tokens" onClick={extract}><RefreshCw/></Tool><Tool label="还原所有 Token 修改" disabled={!changed} onClick={()=>onValues(initialCssValues)}><RotateCcw/></Tool></div><div className="css-view-controls"><ViewTabs label="CSS 检查侧面" items={[{id:'tokens',label:'Tokens',count:pageTokens.length},{id:'classes',label:'样式类'}]} value={view} onChange={view=>onState({...state,view:view as CssViewState['view']})}/><label className="css-token-search"><Search/><input aria-label="搜索 CSS Tokens 或类" placeholder="搜索…" value={search} onChange={event=>onState({...state,search:event.target.value})}/></label></div></div><div role="tabpanel" id="CSS-检查侧面-panel" aria-labelledby={`CSS-检查侧面-tab-${view}`}>
 {view==='tokens'?filtered.tokens.map(token=>{const value=values[token.id]??token.value;const Icon=token.kind==='color'?Palette:token.kind==='size'||token.kind==='font'?Type:token.kind==='layout'?Columns2:SlidersHorizontal;return <section className="css-token-row" key={token.id} data-css-token={token.id} data-modified={value!==token.value} onPointerEnter={()=>impact(token.id,token.selector,token.label)} onPointerLeave={leave} onFocusCapture={()=>impact(token.id,token.selector,token.label)} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))leave();}}><div className="css-token-heading"><Icon/><span><strong>{token.label}</strong><code>{token.id}</code></span><Tool label={`高亮 ${token.label} 的影响范围`} aria-pressed={pinned?.id===token.id} onClick={()=>pin(token.id,token.selector,token.label)}><Crosshair/></Tool>{value!==token.value&&<Tool label={`还原 ${token.label}`} onClick={()=>onValues({...values,[token.id]:token.value})}><RotateCcw/></Tool>}</div><TokenControl token={token} value={value} onChange={value=>onValues({...values,[token.id]:value})}/></section>;}):filtered.classes.map(item=><button key={item.id} className="css-class-row" aria-pressed={pinned?.id===item.id} onPointerEnter={()=>impact(item.id,item.id,item.id)} onPointerLeave={leave} onFocus={()=>impact(item.id,item.id,item.id)} onBlur={leave} onClick={()=>pin(item.id,item.id,item.id)}><Code2/><span><code>{item.id}</code><small>{item.label}</small></span><Crosshair/></button>)}
 {!(view==='tokens'?filtered.tokens:filtered.classes).length&&<div className="small-empty">{modifiedOnly&&view==='tokens'?'没有匹配的修改':'没有匹配项'}</div>}
 </div></section>;
}
function TokenControl({token,value,onChange}:{token:Token;value:string;onChange:(value:string)=>void}){
 if(token.kind==='color')return <div className="token-color-control"><label className="token-native-color"><input type="color" aria-label={`${token.label}颜色`} value={/^#[0-9a-f]{6}$/i.test(value)?value:token.value} onChange={event=>onChange(event.target.value)}/></label><output>{value}</output><div className="token-swatches">{swatches.map(color=><button key={color} aria-label={`${token.label}预设 ${color}`} aria-pressed={value.toLowerCase()===color} className="token-swatch" style={{'--swatch-color':color} as CSSProperties} onClick={()=>onChange(color)}>{value.toLowerCase()===color&&<Check/>}</button>)}</div></div>;
 if(token.kind==='font')return <select aria-label="阅读字体" className="token-font-select" value={value} onChange={event=>onChange(event.target.value)}><option value="Georgia, serif">Georgia · 衬线</option><option value="'Times New Roman', serif">Times New Roman · 衬线</option><option value="Arial, sans-serif">Arial · 无衬线</option><option value="system-ui, sans-serif">系统字体 · 无衬线</option></select>;
 if(token.kind==='layout')return <div className="token-layout-control" role="group" aria-label="阅读布局"><Tool label="目录与文章并排" aria-pressed={value!=='minmax(0,1fr)'} onClick={()=>onChange('26% minmax(0,1fr)')}><Columns2/></Tool><Tool label="目录与文章上下排列" aria-pressed={value==='minmax(0,1fr)'} onClick={()=>onChange('minmax(0,1fr)')}><Rows3/></Tool></div>;
 const amount=parseFloat(value)||parseFloat(token.value);return <div className="token-range-control">{token.kind==='spacing'?<span className="spacing-glyph" style={{'--spacing-preview':`${Math.min(12,amount/4)}px`} as CSSProperties}><i/></span>:<span className="font-size-glyph">Aa</span>}<input type="range" aria-label={token.label} min={token.min} max={token.max} step={token.kind==='size'?1:2} value={amount} onChange={event=>onChange(`${event.target.value}px`)}/><select aria-label={`${token.label}预设`} value={amount} onChange={event=>onChange(`${event.target.value}px`)}>{[...new Set([token.min!,token.max!,amount,...(token.kind==='size'?[12,14,16,18,20,24,28,32,40,48,56,64]:[4,8,12,16,18,24,30,32,40,48,56])])].filter(number=>number>=token.min!&&number<=token.max!).sort((a,b)=>a-b).map(number=><option key={number} value={number}>{number}px</option>)}</select></div>;
}

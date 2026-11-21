/** Saved material directory and reader extracted from the accepted prototype. */
import {useState,type ReactNode} from 'react';
import {ChoiceGroup, CodeBlock, MediaFrame, ImagePreview} from '@dancingai/ui';
import type {ContextLane} from '../model/contexts';
import { Layers, Image, GitBranch, Braces, FileCode2, List } from 'lucide-react';
import { Panel, SearchField, PageHeading } from './ui';
import {OriginalActions} from './original-actions';
export function ContextLayout({directory,reader,heading,actions,mobilePane}:{directory:ReactNode;reader:ReactNode;heading?:ReactNode;actions?:ReactNode;mobilePane?:'directory'|'reader'}){
 return <div className="area-page context-page">{heading??<PageHeading title="现场材料" actions={actions}/>}<div className="context-layout" data-ui-layout="contexts-workspace" data-context-pane={mobilePane}>{directory}{reader}</div></div>;
}
export function ContextDirectory({count,query,onQueryChange,children,footer}:{count?:number;query:string;onQueryChange:(value:string)=>void;children:ReactNode;footer?:ReactNode}){return <Panel title="材料目录" meta={count===undefined?undefined:String(count)} data-ui-block="context-directory"><div className="panel-search"><SearchField value={query} onChange={onQueryChange} placeholder="搜索材料或组件" label="搜索材料"/></div>{children}{footer}</Panel>}
export function ContextRow({id,title,meta,sides,selected,onSelect}:{id:string;title:string;meta?:string;sides?:number;selected?:boolean;onSelect:()=>void}){return <button type="button" className={`material-row ${selected?'active':''}`} data-context-address={id} aria-current={selected?'true':undefined} onClick={onSelect}><span className="type-glyph"><Layers aria-hidden="true"/></span><span><strong>{title}</strong><small title={id}>{meta??id}</small></span>{sides!==undefined&&<span className="material-count">{sides} 个侧面</span>}</button>}
const lanes=[['visual','图像',Image],['structure','结构',GitBranch],['state','状态',Braces],['source','源码',FileCode2],['snapshot','快照',Layers],['summary','摘要',List]] as const;
export function ContextReader({title,id,meta,lane,onLaneChange,children,actions,footer,available}:{title:string;id:string;meta?:ReactNode;lane:ContextLane;onLaneChange:(lane:ContextLane)=>void;children:ReactNode;actions?:ReactNode;footer?:ReactNode;available?:readonly string[]}){return <Panel title={title} meta={id} action={actions} data-ui-block="context-reader"><div className="context-meta">{meta}</div><ChoiceGroup className="detail-tabs" label="材料侧面" value={lane} onValueChange={onLaneChange} choices={lanes.map(([value,label,Icon])=>({value,label:<><Icon/>{label}{available&&!available.includes(value)&&<span className="sr-only">未提供</span>}</>}))}/><div className="context-reader">{children}</div><footer className="context-footer">{footer}</footer></Panel>}
export function CodeReading({title,value,meta='只读',actions=<OriginalActions text={value} label={title} downloadName={`${title}.txt`}/>}:{title:string;value:string;meta?:string;actions?:ReactNode}){return <CodeBlock className="code-reading" label={title} value={value} meta={meta} actions={actions}/>}
/** Actual media only; no reconstruction or asset is synthesized by the reader. */
export function ContextMedia({src,alt,caption,downloadName}:{src:string;alt:string;caption?:ReactNode;downloadName?:string}){
 const [expanded,setExpanded]=useState(false);
 return <><MediaFrame className="context-media" caption={caption} actions={<a href={src} download={downloadName??'context-image'}>下载原图片</a>}><button className="context-media-open" aria-label="放大原现场图片" onClick={()=>setExpanded(true)}><img src={src} alt={alt}/></button></MediaFrame><ImagePreview open={expanded} onOpenChange={setExpanded} title={alt} src={src} alt={alt} className="context-image-dialog" footer={<a href={src} download={downloadName??'context-image'}>下载原图片</a>}/></>;
}

/** @aiPurpose Preserve the accepted prototype composition while reading the corrected native fixture through its owned Mock. */
import {useEffect,useRef,useState,type ReactNode,type RefObject} from 'react';
import {ArrowLeft,ArrowUpRight,Layers,Image,GitBranch,Braces,FileCode2,AlignLeft,AlertCircle,Maximize2,RefreshCw,Code2} from 'lucide-react';
import {Dialog} from '@dancingai/ui';
import {Panel,Button,SearchField,Fact} from '../prototype/src/ui';
import {CodeReading} from '../prototype/src/resources';
import {useServiceRead} from '../src/service-feedback/use-service-read';
import {serviceHref,type ServiceLocation} from '../src/service-feedback/navigation';
import type {ContextMock} from '../src/service-feedback/contexts/context-mock';
import type {ContextBrowserInitialView,ContextCatalogue,ContextLane,ContextReadResult} from '../src/service-feedback/contexts/context-view.contract';
import './reference.css';

const lanes=[['visual','图像',Image],['structure','结构',GitBranch],['state','状态',Braces],['source','源码',FileCode2],['snapshot','快照',Layers],['summary','摘要',AlignLeft]] as const;
type ReferenceProps={source:ContextMock;location:ServiceLocation;initialView:ContextBrowserInitialView};

/** @aiPurpose Render the original directory/reader design with native-v2 corrections applied to both sides. @aiUsage Supply the same factory-owned source, location and initial UI state as the actual ContextBrowser; the existing 6198 reference is never mutated. */
export function ContextReference({source,location,initialView}:ReferenceProps){
 const catalogue=useServiceRead(`${source.generation}:${location.spaceId}`,()=>source.client.listContexts({spaceId:location.spaceId}),true);
 const [search,setSearch]=useState(initialView.search??''),[pane,setPane]=useState(initialView.pane??'detail');
 const workspace=useRef<HTMLDivElement>(null),heading=useRef<HTMLHeadingElement>(null),directory=useRef<HTMLDivElement>(null),previousResource=useRef(location.resource),initialFocus=useRef(false);
 const selected=catalogue.value?.items.find(item=>item.resourceAddress===location.resource)??(!location.resource?catalogue.value?.items[0]:undefined),resource=location.resource||selected?.resourceAddress;
 useEffect(()=>{heading.current=workspace.current?.querySelector<HTMLHeadingElement>('[data-ui-block="context-reader"] .panel-heading h2')??null;if(heading.current)heading.current.tabIndex=-1;if(!initialFocus.current&&catalogue.value){initialFocus.current=true;if(pane==='detail')heading.current?.focus();}},[catalogue.value,pane,resource]);
 useEffect(()=>{if(location.resource!==previousResource.current){setPane('detail');requestAnimationFrame(()=>heading.current?.focus());}previousResource.current=location.resource;},[location.resource]);
 function returnDirectory(){setPane('list');requestAnimationFrame(()=>directory.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus());}
 function choose(address:string){window.location.hash=serviceHref(location,{resource:address});setPane('detail');requestAnimationFrame(()=>heading.current?.focus());}
 return <div ref={workspace} className="context-layout context-reference" data-ui-layout="contexts-workspace" data-pane={pane}>
  <ReferenceDirectory catalogue={catalogue.value} error={catalogue.error} refresh={catalogue.refresh} search={search} onSearch={setSearch} resource={resource} onChoose={choose} rows={directory}/>
  <ReferenceReader key={resource} source={source} location={location} resource={resource} selected={selected} initialView={initialView} onDirectory={returnDirectory}/>
 </div>;
}

type DirectoryProps={catalogue?:ContextCatalogue;error?:string;refresh():void;search:string;onSearch(value:string):void;resource?:string;onChoose(address:string):void;rows:RefObject<HTMLDivElement|null>};
function ReferenceDirectory({catalogue,error,refresh,search,onSearch,resource,onChoose,rows}:DirectoryProps){
 const filtered=catalogue?.items.filter(item=>`${item.summary.label} ${item.resourceAddress} ${item.summary.page.title}`.toLowerCase().includes(search.toLowerCase()));
 return <Panel className="context-reference-directory" title="材料目录" meta={catalogue?`${catalogue.items.length}`:undefined} data-ui-block="context-directory" action={<Button variant="quiet" aria-label="刷新材料" onClick={refresh}><RefreshCw size={14}/></Button>}>
  <div className="panel-search" data-ui-component="context-search"><SearchField value={search} onChange={onSearch} placeholder="搜索材料或页面…" label="搜索保存的材料"/></div>
  <div className="context-reference-rows" ref={rows}>{error?<ReferenceUnavailable title="材料目录读取失败">{error}</ReferenceUnavailable>:!catalogue?<p role="status">正在读取材料目录…</p>:filtered?.map((item,index)=><button data-ui-component="context-material-row" key={item.resourceAddress} className={`material-row ${resource===item.resourceAddress?'active':''}`} aria-current={resource===item.resourceAddress?'true':undefined} onClick={()=>onChoose(item.resourceAddress)}>
   <span className={`type-glyph ${index%2?'sage':''}`}><Layers/></span><span><strong>{item.summary.label}</strong><small>{item.resourceAddress} · {item.summary.kind==='component'?'组件':'元素'}现场</small></span><span className="material-count">{item.summary.lanes.length} 侧面</span>
  </button>)}</div>
  {catalogue&&!filtered?.length&&<ReferenceUnavailable title={search?'没有匹配材料':'本次读取没有保存的材料'}>{search&&<Button onClick={()=>onSearch('')}>清除搜索</Button>}</ReferenceUnavailable>}
  {catalogue&&<div className="context-footer">本次{catalogue.items.length}份{!catalogue.complete?' · 未完整载入':''}{catalogue.unavailable?` · ${catalogue.unavailable}份不可用`:''}</div>}
 </Panel>;
}

type ReaderProps=ReferenceProps & {resource?:string;selected?:ContextCatalogue['items'][number];onDirectory():void};
function ReferenceReader({source,location,resource,selected,initialView,onDirectory}:ReaderProps){
 const [lane,setLane]=useState<ContextLane>(initialView.lane??source.fixture.initialLane);
 const reading=useServiceRead(JSON.stringify([source.generation,location.spaceId,resource,lane]),()=>source.client.readContext({spaceId:location.spaceId,resourceAddress:resource??'',lane}));
 const back=location.returnFeedbackId?serviceHref(location,{area:'feedback',feedbackId:location.returnFeedbackId,returnFeedbackId:''}):undefined;
 return <Panel className="context-reference-reader" title={selected?.summary.label??'原材料'} meta={resource} data-ui-block="context-reader" action={<Button data-ui-component="context-directory-return" className="context-reference-directory-return" variant="quiet" onClick={onDirectory}><ArrowLeft/>材料目录</Button>}>
  <div className="context-meta" data-ui-component="context-object-header"><span className="tag">固定现场</span><span>{selected?.summary.capturedAt}</span><span className="mono">{selected?.summary.page.title??resource}</span>{back&&<a data-ui-component="context-feedback-return" href={back}><ArrowLeft size={14}/>返回原反馈</a>}</div>
  <section className="context-reference-reading" data-ui-block="context-reading" data-reference-ready={reading.value?'true':undefined}>
   <div className="detail-tabs" role="group" aria-label="材料侧面" data-ui-component="context-lane-tabs">{lanes.map(([value,label,Icon])=><button className={value===lane?'active':''} key={value} aria-pressed={value===lane} onClick={()=>setLane(value)}><Icon/>{label}</button>)}<Button variant="quiet" aria-label="刷新原材料" onClick={reading.refresh}><RefreshCw size={14}/></Button></div>
   <div className="context-reader"><ReferenceContent value={reading.value} error={reading.error} lane={lane} imageOpen={initialView.imageOpen}/></div>
  </section>
  <footer className="context-footer"><span>保存的材料只读 · 不授予当前 Runtime 权限</span>{back&&<a href={back}>返回原反馈<ArrowUpRight size={14}/></a>}</footer>
 </Panel>;
}

function ReferenceUnavailable({title,children}:{title:string;children?:ReactNode}){return <div className="empty-result"><AlertCircle/><strong>{title}</strong>{children&&<div>{children}</div>}</div>;}

function ReferenceContent({value,error,lane,imageOpen}:{value?:ContextReadResult;error?:string;lane:ContextLane;imageOpen?:boolean}){
 if(error)return <ReferenceUnavailable title="原材料读取失败">{error}</ReferenceUnavailable>;
 if(!value)return <p role="status">正在读取原内容…</p>;
 if(value.state!=='available')return <ReferenceUnavailable title={`${lanes.find(item=>item[0]===lane)?.[1]}未保存或不可读取`}><p>{value.state} · {value.message}</p><p>其他已保存侧面仍可独立阅读；当前缺项不授予在线检查权限。</p></ReferenceUnavailable>;
 if(value.lane==='summary')return <dl className="snapshot-facts" data-ui-component="context-summary"><Fact label="现场">{value.value.label}</Fact><Fact label="页面">{value.value.page.title}</Fact><Fact label="采集依据">{value.value.basis}</Fact><Fact label="采集时间">{value.value.capturedAt}</Fact><Fact label="页面地址">{value.value.page.url}</Fact><Fact label="已保存侧面">{value.value.lanes.join(' · ')}</Fact></dl>;
 if(value.lane==='visual'&&Array.isArray(value.value))return value.value.map((entry,index)=><ReferenceVisual key={index} entry={entry} imageOpen={imageOpen}/>);
 if(value.lane==='structure')return <ReferenceStructure value={value.value}/>;
 return <CodeReading title={`${lanes.find(item=>item[0]===lane)?.[1]} · 保存的原始数据`} value={JSON.stringify(value.value,null,2)}/>;
}

const isObject=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
function ReferenceStructure({value}:{value:unknown}){
 if(!isObject(value)||!Array.isArray(value.nodes))return <CodeReading title="结构 · 保存的原始数据" value={JSON.stringify(value,null,2)}/>;
 const nodes=value.nodes.filter(isObject),parents=new Map(nodes.map(node=>[node.id,node.parentId]));
 function depth(node:Record<string,unknown>){let parent=node.parentId,level=0;const visited=new Set<unknown>();while(parent&&level<3&&!visited.has(parent)){visited.add(parent);level++;parent=parents.get(parent);}return ['','tree-level-one','tree-level-two','tree-level-three'][level];}
 return <div className="structure-tree">{nodes.map((node,index)=><div key={typeof node.id==='string'?node.id:index} className={`${depth(node)} ${node.id===value.selectedId?'selected':''}`}><Code2/>{String(node.label??node.id??'未命名节点')}{node.id===value.selectedId&&<span>选中</span>}</div>)}</div>;
}

function ReferenceVisual({entry,imageOpen=false}:{entry:unknown;imageOpen?:boolean}){
 const [open,setOpen]=useState(imageOpen);
 if(!isObject(entry)||typeof entry.base64!=='string'||typeof entry.mediaType!=='string'||!/^image\/(png|jpeg|webp)$/.test(entry.mediaType))return <ReferenceUnavailable title="原图片数据不可用"/>;
 const src=`data:${entry.mediaType};base64,${entry.base64}`,label=typeof entry.description==='string'?entry.description:'原材料截图';
 return <figure className="context-reference-media" data-ui-component="context-visual"><img src={src} alt={label}/><figcaption><span>{label}</span><Button variant="quiet" aria-haspopup="dialog" onClick={()=>setOpen(true)}><Maximize2 size={14}/>放大原图</Button><a href={src} download="context-reference.png">下载原截图</a></figcaption><Dialog data-ui-block="context-image-dialog" open={open} onOpenChange={setOpen} title={label} className="context-image-dialog"><img data-ui-component="context-enlarged-image" src={src} alt={label}/></Dialog></figure>;
}

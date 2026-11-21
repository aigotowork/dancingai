/** Saved Context catalogue: route identity and authority remain owned by the original service. */
import {useEffect,useRef} from 'react';
import {Button,Panel,PanelBody,ListDetail,CollectionRow,SearchField,ObjectHeader,StatusIndicator,Notice,Empty} from '@dancingai/ui';
import {Search,RefreshCw,Layers,ArrowLeft} from 'lucide-react';
import type {ContextSource,ContextCatalogueLayoutProps,ContextBrowserInitialView,ContextDirectoryProps,ContextReaderViewProps} from './contexts/context-view.contract';
import {serviceHref,type ServiceLocation} from './navigation';
import {useServiceRead} from './use-service-read';
import {ContextReading} from './contexts/ContextReading';
import {contextCatalogueViews,contextViewKey} from './contexts/view-memory';
export function ContextBrowser({admission,location,initialView={}}:{admission:ContextSource;location:ServiceLocation;initialView?:ContextBrowserInitialView}){
 const {value,error,refresh}=useServiceRead(`${admission.generation}:${location.spaceId}`,()=>admission.client.listContexts({spaceId:location.spaceId}),true);
 const viewKey=contextViewKey(admission,location.spaceId,'catalogue');
 const {search,pane}=contextCatalogueViews.use(viewKey,()=>({search:initialView.search??'',pane:initialView.pane??(location.resource?'detail':'list')}));
 const setSearch=(search:string)=>contextCatalogueViews.set(viewKey,{...contextCatalogueViews.get(viewKey),search});
 const setPane=(pane:'list'|'detail')=>contextCatalogueViews.set(viewKey,{...contextCatalogueViews.get(viewKey),pane});
 const heading=useRef<HTMLHeadingElement>(null),rows=useRef<HTMLDivElement>(null);
 const selected=value?.items.find(item=>item.resourceAddress===location.resource)||(!location.resource?value?.items[0]:undefined),resource=location.resource||selected?.resourceAddress;
 const previousResource=useRef<string|undefined>(initialView.pane==='list'?location.resource:undefined);
 useEffect(()=>{if(location.resource&&location.resource!==previousResource.current){setPane('detail');requestAnimationFrame(()=>heading.current?.focus());}previousResource.current=location.resource;},[location.resource]);
 function directory(){setPane('list');requestAnimationFrame(()=>rows.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus());}
 function choose(){setPane('detail');requestAnimationFrame(()=>heading.current?.focus());}
 return <ContextCatalogueLayout pane={pane} directory={<ContextDirectory catalogue={value} error={error} refresh={refresh} search={search} onSearch={setSearch} hrefForResource={address=>serviceHref(location,{resource:address})} resource={resource} rows={rows} onChoose={choose}/>} reader={<ContextReader resource={resource} selected={selected} catalogueReady={!!value||!!error} heading={heading} onDirectory={directory} returnFeedbackHref={location.returnFeedbackId?serviceHref(location,{area:'feedback',feedbackId:location.returnFeedbackId,returnFeedbackId:''}):undefined} reading={resource&&<ContextReading key={resource} admission={admission} spaceId={location.spaceId} resource={resource} initialLane={initialView.lane??(selected?.summary.lanes.includes('visual')?'visual':'summary')} initialImageOpen={initialView.imageOpen} presentation="workspace"/>}/>}/>;
}

/** Two persistent panels own the spatial relation; business blocks own their task and facts. */
export function ContextCatalogueLayout({pane,directory,reader}:ContextCatalogueLayoutProps){
 return <ListDetail data-ui-layout="contexts-workspace" variant="panels" className="product-context-browser" activePane={pane} listLabel="材料目录" detailLabel="保存的现场阅读" list={directory} detail={reader}/>;
}

export function ContextDirectory({catalogue,error,refresh,search,onSearch,hrefForResource,resource,rows,onChoose}:ContextDirectoryProps){
 const filtered=catalogue?.items.filter(item=>`${item.summary.label} ${item.resourceAddress} ${item.summary.page.title}`.toLowerCase().includes(search.toLowerCase()));
 return <Panel data-ui-block="context-directory" fit="container" title="材料目录" meta={catalogue?`${catalogue.items.length}份`:undefined} actions={<Button variant="quiet" onClick={refresh} aria-label="刷新材料"><RefreshCw size={14}/></Button>}>
  <div className="product-collection-tools"><SearchField data-ui-component="context-search" icon={<Search size={15}/>} label="搜索保存的材料" placeholder="搜索材料或页面…" value={search} onValueChange={onSearch}/></div>
  <div className="product-collection-rows" ref={rows}>{error?<PanelBody><Notice title="材料目录读取失败" tone="warning" role="alert">{error}</Notice></PanelBody>:!catalogue?<PanelBody><p role="status">正在读取材料目录…</p></PanelBody>:<>{filtered?.map(item=><CollectionRow data-ui-component="context-material-row" key={item.resourceAddress} onClick={()=>onChoose(item.resourceAddress)} href={hrefForResource(item.resourceAddress)} selected={resource===item.resourceAddress} leading={<Layers size={17}/>} title={item.summary.label} description={`${item.resourceAddress} · ${item.summary.kind==='component'?'组件':'元素'}现场`} trailing={<span>{item.summary.lanes.length} 侧面</span>}/>)}{!filtered?.length&&<Empty title={search?'没有匹配材料':'本次读取没有保存的材料'}>{search&&<Button onClick={()=>onSearch('')}>清除搜索</Button>}</Empty>}</>}</div>
  {catalogue&&<div className="product-collection-footer">本次{catalogue.items.length}份{!catalogue.complete?' · 未完整载入':''}{catalogue.unavailable?` · ${catalogue.unavailable}份不可用`:''}</div>}
 </Panel>;
}

export function ContextReader({resource,selected,catalogueReady,heading,onDirectory,returnFeedbackHref,reading}:ContextReaderViewProps){
 const back=returnFeedbackHref&&<a data-ui-component="context-feedback-return" className="product-return-link" href={returnFeedbackHref}><ArrowLeft size={14}/>返回原反馈</a>;
 const actions=<><Button data-ui-component="context-directory-return" className="product-directory-button" variant="quiet" onClick={onDirectory}><ArrowLeft size={14}/>材料目录</Button>{back}</>;
 return <Panel data-ui-block="context-reader" fit="container" title="现场阅读" aria-label="保存的现场阅读" showHeading={false}>
  {resource?<><ObjectHeader data-ui-component="context-object-header" variant="panel" headingRef={heading} title={selected?.summary.label??'原材料'} description={selected?.summary.page.title??resource} status={<StatusIndicator label="固定材料"/>} actions={actions}/><div className="product-object-meta product-context-identity"><code>{resource}</code>{selected&&<><span>{selected.summary.basis}</span><time>{selected.summary.capturedAt}</time></>}</div>
  {catalogueReady?reading:<PanelBody><p role="status">正在核对原材料目录…</p></PanelBody>}
  <div className="product-object-footer"><span>只读原采集 · 不代表当前页面或Runtime权限</span></div></>:<PanelBody><Empty title="选择保存的现场">材料各侧面独立读取；原反馈只通过显式返回关系关联。</Empty></PanelBody>}
 </Panel>;
}

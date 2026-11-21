/** Read original retained materials into the prototype-derived directory and reader. */
import {useLayoutEffect,useRef,type ReactNode} from 'react';
import {ArrowLeft} from 'lucide-react';
import type {ServiceAdmission} from '../../service-feedback/admission';
import {serviceHref,type ServiceLocation} from '../../service-feedback/navigation';
import {useServiceRead} from '../../service-feedback/use-service-read';
import type {ContextLane} from '../model/contexts';
import {contextItemView} from '../model/contexts';
import {ContextLayout,ContextDirectory,ContextRow,ContextReader,CodeReading,ContextMedia} from '../presentation/contexts';
import {OriginalActions} from '../presentation/original-actions';
import {Button,Fact} from '../presentation/ui';
import {contextCatalogueViews,contextLaneViews,contextViewKey} from '../../service-feedback/contexts/view-memory';
export function ProductContexts({admission,location}:{admission:ServiceAdmission;location:ServiceLocation}){
 const read=useServiceRead(`${admission.generation}:${location.spaceId}`,signal=>admission.client.listContexts({spaceId:location.spaceId},{signal}));
 const key=contextViewKey(admission,location.spaceId,'catalogue'),{search}=contextCatalogueViews.use(key,()=>({search:'',pane:'list' as const}));
 const selected=read.value?.items.find(i=>i.resourceAddress===location.resource)??(!location.resource?read.value?.items[0]:undefined),address=location.resource||selected?.resourceAddress;
 const back=useRef<HTMLButtonElement>(null),directory=useRef<HTMLDivElement>(null),previous=useRef('');
 useLayoutEffect(()=>{
  const old=previous.current;previous.current=location.resource;
  const node=back.current;
  if(location.resource&&node?.getClientRects().length)node.focus({preventScroll:true});
  else if(old&&!location.resource&&directory.current?.getClientRects().length){
   const row=[...directory.current.querySelectorAll<HTMLButtonElement>('[data-context-address]')].find(button=>button.dataset.contextAddress===old);
   (row??directory.current.parentElement?.querySelector('input'))?.focus({preventScroll:true});
  }
 },[location.resource]);
 const go=(address:string)=>{window.location.hash=serviceHref(location,{resource:address});};
 const changeSearch=(search:string)=>contextCatalogueViews.set(key,{...contextCatalogueViews.get(key),search});
 const filtered=read.value?.items.filter(item=>`${item.summary.label} ${item.resourceAddress}`.toLowerCase().includes(search.trim().toLowerCase()));
 return <ContextLayout mobilePane={location.resource?'reader':'directory'} directory={<ContextDirectory count={filtered?.length} query={search} onQueryChange={changeSearch}
   footer={read.value&&!read.value.complete?<p className="workbench-inline-state">目录未完整载入</p>:undefined}>
   <div ref={directory}>
    {read.error?<div className="workbench-inline-state" role="alert"><p>{read.error}</p><Button onClick={read.refresh}>重试</Button></div>
     :!filtered?<p className="workbench-inline-state" role="status">正在读取材料目录…</p>
     :filtered.length?filtered.map(item=>{const v=contextItemView(item);return <ContextRow key={v.resourceAddress} id={v.resourceAddress} title={v.label}
       meta={v.resourceAddress} sides={v.lanes.length} selected={selected?.resourceAddress===v.resourceAddress} onSelect={()=>go(v.resourceAddress)}/>;})
     :<div className="workbench-inline-state" role="status"><p>{search.trim()?'没有匹配的材料':read.value?.complete?'此范围没有保存的现场。':'已载入范围内没有材料。'}</p>
       {search.trim()&&<Button onClick={()=>changeSearch('')}>清除搜索</Button>}</div>}
   </div>
 </ContextDirectory>} reader={address?<ProductContextReader key={address} admission={admission} location={location} address={address}
    title={selected?.summary.label??'原材料'} available={selected?.summary.lanes}
    directoryAction={<Button ref={back} className="context-mobile-back" variant="quiet" onClick={()=>go('')}><ArrowLeft aria-hidden="true"/>材料目录</Button>}/>
   :<div className="context-reader-idle"><p>{read.value?'尚无可阅读的现场':'选择保存的现场'}</p></div>}/>;
}
export function ProductContextReader({admission,location,address,title='原材料',available,directoryAction}:{admission:ServiceAdmission;location:ServiceLocation;address:string;title?:string;available?:readonly string[];directoryAction?:ReactNode}){
 const key=contextViewKey(admission,location.spaceId,'lane',address),lane=contextLaneViews.use(key,()=>available?.includes('visual')?'visual':'summary');
 const read=useServiceRead(`${admission.generation}:${location.spaceId}:${address}:${lane}`,signal=>admission.client.readContext({spaceId:location.spaceId,resourceAddress:address,lane},{signal}));
 const back=location.returnFeedbackId?serviceHref(location,{area:'feedback',feedbackId:location.returnFeedbackId,returnFeedbackId:'',collection:location.conversationId?'conversations':'annotations'}):undefined;
 return <ContextReader title={title} id={address} available={available} lane={lane} onLaneChange={lane=>contextLaneViews.set(key,lane)} meta={<><span className="tag">固定现场</span><code>{address}</code><OriginalActions text={address} label="现场地址"/></>} actions={directoryAction??(back&&<Button onClick={()=>{window.location.hash=back;}}>返回原反馈</Button>)}><ContextLaneContent value={read.value} error={read.error}/>{read.error&&<Button onClick={read.refresh}>重试</Button>}</ContextReader>;
}
export function ContextLaneContent({value,error}:{value?:Awaited<ReturnType<ServiceAdmission['client']['readContext']>>;error?:string}){
 if(error)return <p role="alert">{error}</p>;
 if(!value)return <p role="status">正在读取原侧面…</p>;
 if(value.state!=='available')return <div className="empty-result"><strong>此侧面未保存或不可读取</strong><p>{value.state} · {value.message}</p></div>;
 if(value.lane==='visual'&&Array.isArray(value.value))return <>{value.value.map((v,i)=>{if(!v||typeof v!=='object'||!('base64'in v)||!('mediaType'in v)||typeof v.base64!=='string'||typeof v.mediaType!=='string')return <p key={i}>原图片不可读取</p>;const src=`data:${v.mediaType};base64,${v.base64}`;return <ContextMedia key={i} src={src} alt={`原现场图片 ${i+1}`} downloadName={`context-${i+1}.${v.mediaType.split('/')[1]}`}/>;})}</>;
 if(value.lane==='summary')return <dl className="snapshot-facts"><Fact label="现场">{value.value.label}</Fact><Fact label="页面">{value.value.page.title}</Fact><Fact label="页面地址">{value.value.page.url}<OriginalActions text={value.value.page.url} label="原页面URL"/></Fact><Fact label="采集依据">{value.value.basis}</Fact><Fact label="采集时间">{value.value.capturedAt}</Fact><Fact label="已保存侧面">{value.value.lanes.join(' · ')}</Fact></dl>;
 return <CodeReading title={`${value.lane} · 保存的原始数据`} value={JSON.stringify(value.value,null,2)}/>;
}

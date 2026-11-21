/** Read one retained Context through the admitted client; presentation never changes authority. */
import {useState,type ReactNode} from 'react';
import {Button,Field,Select,Fact,Notice,Tabs,TabsList,TabsTrigger,TabsContent,ReaderSurface,CodeBlock,MediaFrame} from '@dancingai/ui';
import {RefreshCw,Maximize2,Image,GitBranch,FileCode2,Braces,Layers,AlignLeft} from 'lucide-react';
import type {ContextSource,ContextLane,ContextReadingViewProps} from './context-view.contract';
import {useServiceRead} from '../use-service-read';
import {WorkspaceDialog} from '../../experience/WorkspaceDialog';
import {contextLaneViews,contextViewKey} from './view-memory';
const lanes=[{value:'visual',label:'图像',Icon:Image},{value:'structure',label:'结构',Icon:GitBranch},{value:'state',label:'状态',Icon:Braces},{value:'source',label:'源码',Icon:FileCode2},{value:'snapshot',label:'快照',Icon:Layers},{value:'summary',label:'摘要',Icon:AlignLeft}] as const;
/** Rail retains its compact selector/default/lifetime; the catalogue explicitly selects workspace presentation. */
export function ContextReading({admission,spaceId,resource,initialLane='summary',presentation='rail',initialImageOpen=false}:{initialImageOpen?:boolean;initialLane?:ContextLane;presentation?:'workspace'|'rail';admission:ContextSource;spaceId:string;resource:string}){
 const viewKey=contextViewKey(admission,spaceId,'lane',resource),lane=contextLaneViews.use(viewKey,()=>initialLane);
 const setLane=(lane:ContextLane)=>contextLaneViews.set(viewKey,lane);
 const {value,error,refresh}=useServiceRead(JSON.stringify([admission.generation,spaceId,resource,lane]),()=>admission.client.readContext({spaceId,resourceAddress:resource,lane}));
 return <ContextReadingView lane={lane} onLaneChange={setLane} value={value} error={error} refresh={refresh} presentation={presentation} imageOpen={initialImageOpen}/>;
}

/** Pure retained-content presentation, shared by the admitted adapter and fixture preview. */
export function ContextReadingView({lane,onLaneChange:setLane,value,error,refresh,presentation='rail',imageOpen=false}:ContextReadingViewProps){
 const [enlarged,setEnlarged]=useState<{src:string;label:string}>(),[initialImageClosed,setInitialImageClosed]=useState(false);
 const initialImage=value?.state==='available'&&value.lane==='visual'&&Array.isArray(value.value)?value.value[0]:undefined;
 const initialSrc=initialImage&&typeof initialImage==='object'&&'base64'in initialImage&&'mediaType'in initialImage&&typeof initialImage.base64==='string'&&typeof initialImage.mediaType==='string'&&/^image\/(png|jpeg|webp)$/.test(initialImage.mediaType)?`data:${initialImage.mediaType};base64,${initialImage.base64}`:undefined;
 const shownImage=enlarged??(imageOpen&&!initialImageClosed&&initialSrc?{src:initialSrc,label:initialImage&&typeof initialImage==='object'&&'description'in initialImage&&typeof initialImage.description==='string'?initialImage.description:'原材料截图 1'}:undefined);
 let content:ReactNode;
 if(error)content=<Notice title="原材料读取失败" tone="warning" role="alert">{error}</Notice>;
 else if(!value)content=<div className="product-reader-state" role="status">正在读取原内容…</div>;
 else if(value.state!=='available')content=<Notice title={`${lanes.find(l=>l.value===lane)?.label}未保存或不可读取`} tone="warning"><p>{value.state} · {value.message}</p><p>其他已保存侧面仍可独立阅读；当前缺项不授予在线检查权限。</p></Notice>;
 else if(value.lane==='summary')content=<dl data-ui-component="context-summary" className="product-facts"><Fact label="现场">{value.value.label}</Fact><Fact label="页面">{value.value.page.title}</Fact><Fact label="采集依据">{value.value.basis}</Fact><Fact label="采集时间">{value.value.capturedAt}</Fact><Fact label="页面地址">{value.value.page.url}</Fact><Fact label="已保存侧面">{value.value.lanes.join(' · ')}</Fact></dl>;
 else if(lane==='visual'&&Array.isArray(value.value))content=value.value.map((item,index)=>{
  if(typeof item!=='object'||!item||!('base64'in item)||typeof item.base64!=='string'||!('mediaType'in item)||typeof item.mediaType!=='string'||!/^image\/(png|jpeg|webp)$/.test(item.mediaType))return <Notice key={index} title="原图片数据不可用" tone="warning"/>;
  const src=`data:${item.mediaType};base64,${item.base64}`,label='description'in item&&typeof item.description==='string'?item.description:`原材料截图 ${index+1}`;
  return <MediaFrame key={index} caption={label} actions={<><Button variant="quiet" aria-haspopup="dialog" onClick={()=>setEnlarged({src,label})}><Maximize2 size={14} aria-hidden="true"/>放大原图</Button><a href={src} download={`context-${index+1}.${item.mediaType.split('/')[1]}`}>下载原截图</a></>}><img data-ui-component="context-visual" className="service-attachment-image" alt={label} src={src}/></MediaFrame>;
 });
 else content=<CodeBlock label={`${lanes.find(l=>l.value===lane)?.label} · 保存的原始数据`} value={JSON.stringify(value.value,null,2)}/>;
 const refreshButton=<Button variant="quiet" aria-label="刷新原材料" title="刷新原材料" onClick={refresh}><RefreshCw size={14} aria-hidden="true"/></Button>;
 return <section className={`service-context-reading product-context-${presentation}`} data-ui-block={presentation==='workspace'?'context-reading':undefined} data-context-state={error?'error':value?.state??'pending'} data-context-lane={lane} aria-label="保存的 Context 内容">
  {presentation==='workspace'?<Tabs fit="container" value={lane} onValueChange={value=>setLane(value as ContextLane)}><ReaderSurface label="原采集侧面" toolbar={<div className="product-context-lanes" data-ui-component="context-lane-tabs"><TabsList aria-label="原材料内容">{lanes.map(({value,label,Icon})=><TabsTrigger key={value} value={value}><Icon size={15} aria-hidden="true"/>{label}</TabsTrigger>)}</TabsList>{refreshButton}</div>}>{lanes.map(item=><TabsContent key={item.value} value={item.value}>{item.value===lane&&content}</TabsContent>)}</ReaderSurface></Tabs>:<><div className="service-status-form"><Field label="原材料内容">{p=><Select {...p} value={lane} onChange={e=>setLane(e.target.value as ContextLane)}>{lanes.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</Select>}</Field>{refreshButton}</div>{content}</>}
  {presentation==='rail'&&<p className="service-read-note">保存的观察，不代表当前页面或 Runtime 权限。</p>}
  <WorkspaceDialog data-ui-block="context-image-dialog" open={!!shownImage} onOpenChange={open=>{if(!open){setEnlarged(undefined);setInitialImageClosed(true);}}} title={shownImage?.label??'原材料截图'} className="context-image-dialog">{shownImage&&<img data-ui-component="context-enlarged-image" src={shownImage.src} alt={shownImage.label}/>}</WorkspaceDialog>
 </section>;
}

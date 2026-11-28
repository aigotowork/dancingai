import {navigateInspectionTabs} from '../tab-keyboard.js';
import {usePageIds, selectorKey} from '../../automation.js';
import {MediaReader} from '@dancingai/ui';
import {IconLink} from '@dancingai/ui';
/** Browse sources, native observations and typed relationships without inventing a hierarchy. */
import {useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import type {InspectionStructure} from '@dancingai/inspection-contracts/context';
import {Button,Dialog} from '@dancingai/ui';
import {StudioTool as IconButton} from '../studio-controls.js';
import {ArrowLeft,Box,Camera,Copy,Download,Eye,Link2,Plus,RefreshCw,Crosshair,Activity,Pause} from 'lucide-react';
import type {ObjectHandle,ObjectImage,ObjectLease,ObjectRelation} from '@dancingai/inspection/objects';
import {createObjectWorkspaceAdapter,type ObjectWorkspaceAdapter,type ObjectWorkspaceCaptureKind,type ObjectWorkspaceObject} from './adapter.js';
import type {PromptResourceInput} from '../../feedback-ui/context-composer/contracts.js';
import {StudioValues,studioResource} from '../studio-panel.js';
import {formatInspectionPanelCopy} from '../../feedback-ui/context-composer/inspection-summary.js';
import {contextImagePng} from '../copy-actions.js';
import {useCopyNotice} from '../interaction.js';
import {ObjectStructurePanel, objectStructureMaterial, type ObjectStructureRange} from './structure.js';
import {ToolPanelTools,useToolPanelSubject} from '../../v2/layouts/studio-layout.js';
import {NativeObjectMethods} from './methods.js';

/** Resource captures preserve object meaning instead of fabricating a React/DOM ContextSnapshot. */
export interface ObjectPanelActions {
 structure(signal:AbortSignal):Promise<PromptResourceInput|undefined>;
 screenshot(signal:AbortSignal):Promise<PromptResourceInput|undefined>;
}
function imageResource(document:Document,image:ObjectImage,page?:PromptResourceInput['page']):PromptResourceInput {
 const data=/^data:([^;,]+);base64,(.+)$/.exec(image.dataUrl);if(!data)throw Error('图片字节不可用');
 const extension=data[1]==='image/jpeg'?'jpg':data[1]==='image/svg+xml'?'svg':data[1]!.split('/')[1];
 return {source:'file',name:`inspection-${image.scope}.${extension}`,mediaType:data[1]!,base64:data[2]!,capturedAt:image.capturedAt,gaps:image.gaps,page:page??{url:document.location.href,title:document.title}};
}

/** The same object can have data and visual capabilities; unavailable visual actions do not hide its data. */
export function ObjectInspectionPanel({document,active,onAddResource,sourceFilter,pick,onPicking,onStudioActions,workspace, automationArea = 'objects'}:{automationArea?: 'objects' | 'canvas';document:Document;active:boolean;workspace?:ObjectWorkspaceAdapter;onAddResource(resource:PromptResourceInput):Promise<boolean>;sourceFilter?:string;onPicking?(active:boolean):void;onStudioActions?(actions:ObjectPanelActions|undefined):void;pick?(selected:(id:string)=>void,cancel:()=>void):{dispose():void}}){
 const adapter=useMemo(()=>workspace??createObjectWorkspaceAdapter(document),[document,workspace]),snapshot=useSyncExternalStore(adapter.subscribe,adapter.getSnapshot,adapter.getSnapshot);
 const [source,setSource]=useState(''),[list,setList]=useState<ReturnType<typeof adapter.list>>(),[detail,setDetail]=useState<ObjectWorkspaceObject>(),[tab,setTab]=useState<'overview'|'data'|'relations'|'structure'|'capabilities'>('overview'),[search,setSearch]=useState(''),[error,setError]=useState(''),[image,setImage]=useState<ObjectImage>(),[captureOpen,setCaptureOpen]=useState(false),[busy,setBusy]=useState(false),[kind,setKind]=useState<ObjectWorkspaceCaptureKind>('capture');
 const [live,setLive]=useState(false),[relationOrigin,setRelationOrigin]=useState<{handle:ObjectHandle;tab:typeof tab}>();
 const [structureRange,setStructureRange]=useState<ObjectStructureRange>({depth:2,scene:false});
 const structureObservation=useRef<InspectionStructure|undefined>(undefined),observeStructure=useCallback((value:InspectionStructure|undefined)=>{structureObservation.current=value;},[]);
 const picker=useRef<{dispose():void}|undefined>(undefined),[picking,setPicking]=useState(false),setSubject=useToolPanelSubject();
 useEffect(()=>{onPicking?.(picking);return()=>onPicking?.(false);},[picking,onPicking]);
 const lease=useRef<ObjectLease | undefined>(undefined),epoch=useRef(0),observedAt=useRef(''),current=useRef(active),camera=useRef<HTMLButtonElement>(null),copyNotice=useCopyNotice();current.current=active;
 const latest=useRef({detail,structureRange});latest.current={detail,structureRange};
 useEffect(()=>{
  if(!active)return;
  function selected(signal:AbortSignal){signal.throwIfAborted();const value=latest.current.detail;if(!current.current||!value)return;const selection=adapter.getSnapshot().selection;if(!selection||selection.source!==value.handle.source||selection.id!==value.handle.id||selection.generation!==value.handle.generation)return;adapter.inspect(value.handle);return value;}
  onStudioActions?.({async structure(signal){const value=selected(signal);if(!value)return;const material=objectStructureMaterial(adapter,value.handle,latest.current.structureRange,structureObservation.current);signal.throwIfAborted();return {...studioResource(document,'inspection-object-structure.json',material),...(adapter.context(value.handle).page?{page:adapter.context(value.handle).page}:{})};},async screenshot(signal){const value=selected(signal);if(!value)return;const ticket=++epoch.current;const kind=value.capabilities.capture?'capture':value.capabilities.captureScene?'captureScene':value.capabilities.exportObject?'exportObject':undefined;if(!kind)throw Error('此对象未提供图像能力。');const image=await adapter.capture(value.handle,kind);signal.throwIfAborted();if(!current.current||ticket!==epoch.current||selected(signal)?.handle.id!==value.handle.id)throw Error('原检查对象已变更，请重新采集。');return imageResource(document,image,adapter.context(value.handle).page);}});
  return()=>onStudioActions?.(undefined);
 },[adapter,document,active,onStudioActions]);
 useEffect(()=>()=>{picker.current?.dispose();adapter.dispose();},[adapter]);
 useEffect(()=>{setSubject?.(detail?.label??sourceFilter??'对象与数据');},[detail?.label,sourceFilter,setSubject]);
 useEffect(()=>{if(active)void Promise.resolve(adapter.refresh()).catch(failed);else{epoch.current++;picker.current?.dispose();picker.current=undefined;setPicking(false);lease.current?.dispose();lease.current=undefined;setCaptureOpen(false);}},[adapter,active]);
 useEffect(()=>{if(!snapshot.selection){setDetail(undefined);setImage(undefined);setRelationOrigin(undefined);}},[snapshot.selection]);
 const visibleSources=snapshot.sources.filter(item=>!sourceFilter||item.id===sourceFilter);
 const sourceId=visibleSources.some(item=>item.id===source)?source:visibleSources[0]?.id??'';
 function failed(reason:unknown){setError(reason instanceof Error?reason.message:String(reason));}
 function refreshList(){if(!sourceId){setList(undefined);return;}try{setList(adapter.list(sourceId,2000));setError('');}catch(reason){failed(reason);}}
 useEffect(()=>{if(active)refreshList();},[active,sourceId,snapshot.sources]);
 function observe(value:ObjectWorkspaceObject|undefined){observedAt.current=new Date().toISOString();setDetail(value?JSON.parse(JSON.stringify(value)):undefined);}
 function select(handle:ObjectHandle){
  try{const value=adapter.select(handle);setLive(false);if(pick)setTab('data');epoch.current++;lease.current?.dispose();lease.current=undefined;observe(value??undefined);setSource(handle.source);setError('');setImage(undefined);setBusy(false);setCaptureOpen(false);return true;}
  catch(reason){failed(reason);return false;}
 }
 function openRelation(origin:ObjectHandle,relation:ObjectRelation){
  try{
   const {type,target}=relation;
   const exists=adapter.inspect(origin).relations.some(edge=>edge.type===type&&edge.target.source===target.source&&edge.target.id===target.id);
   if(!exists)throw Error('此关系已结束，请刷新对象数据。');
   if(select(adapter.reference(target.source,target.id))&&type==='rendered-by'){
    setRelationOrigin({handle:origin,tab});setTab('data');
   }
  }catch(reason){failed(reason);}
 }
 function returnFromDetail(){
  setLive(false);
  if(relationOrigin&&select(relationOrigin.handle)){setRelationOrigin(undefined);setTab(relationOrigin.tab);return;}
  setRelationOrigin(undefined);adapter.select(null);setDetail(undefined);
 }
 // Read only the selected object; do not refresh inventories, invoke methods or capture pixels.
 useEffect(()=>{
  if(!active||!snapshot.selection){setLive(false);return;}
  if(!live)return;
  const handle=snapshot.selection,view=document.defaultView;
  if(!view)return;
  function sample(){
   if(document.visibilityState==='hidden')return;
   try{observe(adapter.inspect(handle));}catch(reason){setLive(false);failed(reason);}
  }
  sample();const timer=view.setInterval(sample,200);
  return()=>view.clearInterval(timer);
 },[adapter,document,active,live,snapshot.selection]);
 function startPick(){
  if(picking){picker.current?.dispose();picker.current=undefined;setPicking(false);return;}
  if(!pick)return;
  setRelationOrigin(undefined);
  try{setPicking(true);picker.current=pick(id=>{setPicking(false);picker.current=undefined;try{select(adapter.reference(sourceId,id));}catch(reason){failed(reason);}},()=>{setPicking(false);picker.current=undefined;});}catch(reason){setPicking(false);failed(reason);}
 }
 function preview(handle?:ObjectHandle){lease.current?.dispose();lease.current=undefined;if(!handle)return;try{if(adapter.inspect(handle).capabilities.highlight)lease.current=adapter.highlight(handle);}catch(reason){failed(reason);}}
 async function capture(captureKind:ObjectWorkspaceCaptureKind){if(!detail)return;const ticket=++epoch.current;setKind(captureKind);setBusy(true);setImage(undefined);setError('');try{const image=await adapter.capture(detail.handle,captureKind);if(ticket===epoch.current&&current.current)setImage(image);}catch(reason){if(ticket===epoch.current)failed(reason);}finally{if(ticket===epoch.current)setBusy(false);}}
 function context(){if(!detail)throw Error('请先选择对象。');if(tab==='structure'){if(!structureObservation.current)throw Error('结构尚未读取。');return {...objectStructureMaterial(adapter,detail.handle,structureRange,structureObservation.current),object:detail};}return {...adapter.context(detail.handle),capturedAt:observedAt.current,view:tab,object:detail};}
 async function copy(anchor:HTMLElement){try{const value=context();await document.defaultView!.navigator.clipboard.writeText(formatInspectionPanelCopy(value, value.pageUrl) ?? JSON.stringify(value,null,2));copyNotice(anchor,'已复制当前面板');}catch(reason){failed(reason);}}
 async function add(anchor:HTMLElement){try{if(!await onAddResource({...studioResource(document,`inspection-object-${tab}.json`,context()),...(adapter.context(detail!.handle).page?{page:adapter.context(detail!.handle).page}:{})}))throw Error('当前草稿未接纳材料。');copyNotice(anchor,'已加入当前面板内容');}catch(reason){failed(reason);}}
 const selected=detail&&snapshot.selection, scopeLabel=image?.scope==='object'?'对象':image?.scope==='scene'?'整个场景':'当前视口';
 const imageType=/^data:image\/([^;,]+)/.exec(image?.dataUrl??'')?.[1], imageName=`inspection-${image?.scope??'object'}.${imageType==='jpeg'?'jpg':imageType==='svg+xml'?'svg':imageType??'png'}`;
 const pageId = usePageIds();
 const ids = (name: string) => pageId(`${automationArea}-${name}`);
  return <section {...ids('inspector')} className="dv-studio-panel hui-tool-column" data-ui-block="object-data-workspace">
  <ToolPanelTools active={active}>{pick&&<IconButton {...ids('pick')} label="选择画布对象" aria-pressed={picking} onClick={startPick}><Crosshair/></IconButton>}{detail&&(!workspace||workspace.liveObservation)&&<IconButton {...ids('observe-live')} label={live?'暂停实时观察':'开始实时观察'} aria-pressed={live} onClick={()=>{setLive(value=>!value);if(!live)setTab('data');}}>{live?<Pause/>:<Activity/>}</IconButton>}<IconButton {...ids('refresh')} label="刷新对象数据" onClick={()=>{void Promise.resolve(adapter.refresh()).then(()=>{refreshList();if(detail)observe(adapter.inspect(detail.handle));}).catch(failed);}}><RefreshCw/></IconButton></ToolPanelTools>
  {(error||snapshot.error)&&<p role="alert" className="dv-studio-error">{error||snapshot.error?.message}</p>}
  {!selected?<>
   {!sourceFilter&&<select {...ids('source')} className="dv-object-source" aria-label="对象来源" value={sourceId} onChange={event=>{setSource(event.target.value);setSearch('');}}>{visibleSources.map(item=><option key={`${item.id}:${item.generation}`} value={item.id}>{item.label} · {item.id}</option>)}</select>}
   {pick&&<div className="dv-studio-subject"><Button {...ids('browse-pick')} variant="quiet" aria-pressed={picking} onClick={startPick}><Crosshair size={14}/>{picking?'取消定位':'点选页面对象'}</Button><small role="status">{picking?'移到对象查看边界，点击选中 · Esc 取消':'在页面上定位，或展开列表查找'}</small></div>}
   <div className="dv-studio-reader hui-tool-reader"><details {...ids('browser')} open={!pick} className="dv-object-browser"><summary {...ids('browser-toggle')}>浏览对象 · {list?.items.length??0}</summary><input {...ids('search')} className="dv-object-source" aria-label="搜索对象" placeholder="搜索对象…" value={search} onChange={event=>setSearch(event.target.value)}/><div {...ids('list')} className="dv-studio-tree" onPointerLeave={()=>preview()}>{list?.items.filter(item=>`${item.label} ${item.type}`.toLowerCase().includes(search.toLowerCase())).map(item=><button key={item.id} {...ids(`item-${selectorKey(JSON.stringify([sourceId,item.id]))}`)} onPointerEnter={()=>preview(item.handle)} onFocus={()=>preview(item.handle)} onBlur={()=>preview()} onClick={()=>{setRelationOrigin(undefined);select(item.handle);}}><Box/><span>{item.label}</span><small>{item.type}</small></button>)}</div>{!list?.items.length&&<div className="dv-studio-empty">{snapshot.sources.length?'此来源暂无对象':'等待页面发布对象来源'}</div>}{list?.truncated&&<p>仅显示来源返回的前 2000 项</p>}</details></div></>:<>
   <div {...ids('subject')} className="dv-studio-subject dv-object-path"><IconButton {...ids('detail-back')} label={relationOrigin?'返回原对象':'返回对象列表'} onClick={returnFromDetail}><ArrowLeft/></IconButton><strong title={`${detail.handle.source}/${detail.id}`}>{detail.label}</strong>{detail.capabilities.highlight&&<IconButton {...ids('highlight')} label="高亮对象" onClick={()=>preview(detail.handle)}><Eye/></IconButton>}</div>
   <div {...ids('tabs')} className="hui-tool-tabs dv-studio-tabs" role="tablist" aria-label="对象与数据详情">{([['overview','概览'],['data','数据'],['relations','关系'],['structure','结构'],['capabilities','能力']] as const).map(([id,label])=><button key={id} role="tab" {...ids(`tab-${id}`)} aria-controls={ids("reader").id} aria-selected={tab===id} tabIndex={tab===id?0:-1} onKeyDown={navigateInspectionTabs} onClick={()=>setTab(id)}>{label}</button>)}</div>
   <div className="dv-studio-reader hui-tool-reader" role="tabpanel" {...ids("reader")} aria-labelledby={ids(`tab-${tab}`).id} tabIndex={0}>{tab==='overview'?<><dl className="dv-studio-facts"><div><dt>类型</dt><dd>{detail.type}</dd></div><div><dt>来源</dt><dd>{snapshot.sources.find(source=>source.id===detail.handle.source)?.label}</dd></div><div><dt>对象</dt><dd>{detail.id}</dd></div>{detail.revision&&<div><dt>版本</dt><dd>{detail.revision}</dd></div>}</dl>{detail.description?.description&&<p>{detail.description.description}</p>}{detail.gaps.length>0&&<><h3>读取范围</h3><pre>{detail.gaps.join('\n')}</pre></>}</>:tab==='data'?<StudioValues value={detail.data} follow={live}/>:tab==='relations'?<ObjectRelations detail={detail} adapter={adapter} preview={preview} onOpen={openRelation}/>:tab==='structure'?<ObjectStructurePanel document={document} adapter={adapter} handle={detail.handle} active={active} range={structureRange} onRange={setStructureRange} onObserve={observeStructure} select={select}/>:<><h3>已提供的能力</h3><StudioValues value={detail.capabilities}/>{detail.description&&<><h3>原生对象说明</h3><StudioValues value={{type:detail.description.type,basis:detail.description.basis,fields:detail.description.fields}}/><NativeObjectMethods object={detail} document={document}/></>}</>}</div>
   <footer {...ids('actions')} className="dv-studio-actions hui-tool-actions"><IconButton {...ids('copy')} label="复制当前对象面板" onClick={event=>void copy(event.currentTarget)}><Copy/></IconButton>{(detail.capabilities.capture||detail.capabilities.captureScene||detail.capabilities.exportObject)&&<IconButton {...ids('image-open')} ref={camera} label="对象图像" onClick={()=>{setCaptureOpen(true);void capture(detail.capabilities.capture?'capture':detail.capabilities.captureScene?'captureScene':'exportObject');}}><Camera/></IconButton>}<small title={observedAt.current}>{live?'实时 · 200ms':detail.type} · {tab==='data'?'数据':tab==='relations'?'关系':tab==='structure'?`结构 · ${structureRange.depth===null?'全部':structureRange.depth+'层'}`:tab==='capabilities'?'能力':'概览'}</small><IconButton {...ids('add-to-feedback')} variant="primary" label="加入当前对象面板上下文" onClick={event=>void add(event.currentTarget)}><Plus/></IconButton></footer>
  </>}
  <Dialog {...ids('image-dialog')} floating open={captureOpen} onOpenChange={open=>{setCaptureOpen(open);if(!open)epoch.current++;}} title="对象图像" returnFocus={camera.current}><MediaReader className="dv-studio-capture" toolbar={<><nav>{detail&&(['capture','captureScene','exportObject'] as const).filter(kind=>detail.capabilities[kind]).map(item=><Button key={item} {...ids(`image-scope-${item}`)} variant="quiet" aria-pressed={kind===item} onClick={()=>void capture(item)}>{item==='capture'?'对象截图':item==='captureScene'?'场景截图':'导出对象'}</Button>)}</nav></>} footer={<><small>实际范围：{image?scopeLabel:'—'}</small><IconButton {...ids('image-copy')} label="复制对象图像" disabled={!image} onClick={()=>{void(async()=>{try{const data=/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(image!.dataUrl);if(!data)throw Error('该图像不能转换为PNG');const window=document.defaultView!,blob=await contextImagePng(document,{basis:'runtime',capturedAt:image!.capturedAt,mediaType:data[1] as 'image/png',base64:data[2]!});await window.navigator.clipboard.write([new window.ClipboardItem({'image/png':blob})]);}catch(reason){failed(reason);}})();}}><Copy/></IconButton>{image&&<IconLink {...ids('image-download')} label="下载对象图像" href={image.dataUrl} download={imageName}><Download size={14}/></IconLink>}<Button {...ids('image-add-to-feedback')} variant="primary" disabled={!image} onClick={()=>{void(async()=>{try{if(!await onAddResource(imageResource(document,image!,detail?adapter.context(detail.handle).page:undefined)))throw Error('图像未加入草稿');setCaptureOpen(false);}catch(reason){failed(reason);}})();}}><Plus size={13}/>加入反馈</Button></>}>{image?<img src={image.dataUrl} alt={`${scopeLabel}图像`}/>:<div className="dv-studio-empty">{busy?'正在采集…':'未取得图像'}{!busy&&<Button {...ids('image-retry')} onClick={()=>void capture(kind)}>重试</Button>}</div>}{error&&<p role="alert">{error}</p>}{image?.gaps.length? <p>{image.gaps.join('\n')}</p>:null}</MediaReader></Dialog>
 </section>;
}


function ObjectRelations({detail,adapter,preview,onOpen}:{detail:ObjectWorkspaceObject;adapter:ObjectWorkspaceAdapter;preview(handle?:ObjectHandle):void;onOpen(origin:ObjectHandle,relation:ObjectRelation):void}){
 return <div className="dv-object-relations">{detail.relations.map((relation,index)=>{
  const {type,target}=relation, owner=type==='rendered-by';
  const reference=()=>adapter.reference(target.source,target.id);
  let label=target.id, unavailable=false;
  if(owner){
   try{label=adapter.inspect(reference()).label;}catch{unavailable=true;}
  }
  return <Button key={index} variant="quiet" disabled={unavailable} onPointerEnter={()=>{try{preview(reference());}catch{}}} onPointerLeave={()=>preview()} onClick={()=>onOpen(detail.handle,relation)}>
   <Link2 size={12}/><span>{unavailable?'原组件已不可用':label}</span><small>{owner?'由此组件渲染':type} · {target.source}</small>
  </Button>;
 })}{!detail.relations.length&&<div className="dv-studio-empty">此对象未提供关系</div>}</div>;
}

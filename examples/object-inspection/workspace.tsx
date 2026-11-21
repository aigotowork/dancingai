/** @aiPurpose Present a unified object workspace with scoped navigation, capability views and retained per-object work. */
import {useEffect,useRef,useState} from 'react';
import {Button,Badge,Input,Textarea,Dialog} from '@dancingai/ui';
import type {Inspector} from './core/inspector.js';
import {InspectionError,type Json,type Lease,type ObjectRef,type Observation} from './core/contracts.js';

import {MaterialGallery,materialLabel,type Material} from './materials.js';
import {structureRows} from './structure.js';

type Tab='data'|'relations'|'methods'|'materials';
interface ObjectWork {tab:Tab;params:Record<string,string>;versions:Record<string,string>;materials:Material[];activeMaterial?:string;notice:string;uncertain:boolean;result?:Json;}
const identity=(ref:ObjectRef)=>`${ref.scope}/${ref.source}/${ref.generation}/${ref.id}`;
const emptyWork=():ObjectWork=>({tab:'data',params:{},versions:{},materials:[],notice:'',uncertain:false});
const relationNames:Record<string,string>={contains:'包含',uses:'使用', 'located-in':'位于','represented-by':'呈现为','applies-to':'应用于','optional-resource':'可选资源'};
function saveObservation(value:Observation){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='object-observation.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function DataValue({value}:{value:Json}) {
  if(value!==null&&typeof value==='object')return <details className="nested-value"><summary>{Array.isArray(value)?`数组 · ${value.length} 项`:`对象 · ${Object.keys(value).length} 项`}</summary><PropertyList value={value}/></details>;
  return <span className={typeof value==='string'?'string-value':'scalar-value'}>{value===null?'null':String(value)}</span>;
}
function PropertyList({value}:{value:Json}){
  if(value===null||typeof value!=='object')return <DataValue value={value}/>;
  return <dl className="property-list">{Object.entries(value).map(([name,item])=><div key={name}><dt>{name}</dt><dd><DataValue value={item}/></dd></div>)}</dl>;
}
function MethodForm({operation,value,disabled,changed,review,change,execute}:{operation:Observation['operations'][number];value:string;disabled:boolean;changed:boolean;review():void;change(value:string):void;execute():void}){
  const schema=operation.inputSchema as Record<string,Json>,properties=schema&&typeof schema==='object'&&!Array.isArray(schema)?schema.properties:undefined;
  const fields=properties&&typeof properties==='object'&&!Array.isArray(properties)?Object.entries(properties):[];
  let parsed:Record<string,Json>={};try{const result=JSON.parse(value);if(result&&typeof result==='object'&&!Array.isArray(result))parsed=result;}catch{}
  const structured=schema?.type==='object'&&!!properties&&fields.every(([,definition])=>definition&&typeof definition==='object'&&!Array.isArray(definition)&&['number','string','boolean'].includes(String((definition as Record<string,Json>).type)));
  return <section className="method-card"><header><h3>{operation.label}</h3><Badge>{operation.effect==='write'?'修改应用':'只读'}</Badge></header>
    {operation.description&&<p className="muted">{operation.description}</p>}
    {structured&&fields.length===0&&<p className="muted">此方法无需参数。</p>}
    {structured&&fields.length>0&&<div className="method-fields">{fields.map(([key,definition])=>{const field=definition as Record<string,Json>;return <label key={key}>{key}<Input aria-label={`参数 ${key}`} type={field.type==='number'?'number':field.type==='boolean'?'checkbox':'text'} min={typeof field.minimum==='number'?field.minimum:undefined} max={typeof field.maximum==='number'?field.maximum:undefined} checked={field.type==='boolean'?!!parsed[key]:undefined} value={field.type==='boolean'?undefined:String(parsed[key]??'')} disabled={disabled} onChange={event=>{const next=field.type==='boolean'?event.target.checked:field.type==='number'?(event.target.value===''?null:Number(event.target.value)):event.target.value;change(JSON.stringify({...parsed,[key]:next},null,2));}}/></label>;})}</div>}
    <details open={!structured}><summary>原始参数 JSON</summary><Textarea aria-label={`方法参数 ${operation.id}`} value={value} disabled={disabled} onChange={event=>change(event.target.value)}/><pre>{JSON.stringify({input:operation.inputSchema,output:operation.outputSchema??'未声明'},null,2)}</pre></details>
    {changed&&<p className="ended-notice">编辑参数后对象已变化。请核对数据后<Button variant="quiet" disabled={disabled} onClick={review}>按当前版本核对参数</Button></p>}
    <Button disabled={disabled} onClick={execute}>{operation.label}</Button>
  </section>;
}
/** @aiPurpose Inspect every provider through the same object navigation and capability UI. @aiUsage Retains drafts/images by full scoped identity; does not own feedback or application state. */
export function ObjectWorkspace({inspector,onSelection}:{inspector:Inspector;onSelection(value:Observation|undefined):void}){
  const [history,setHistory]=useState<{refs:ObjectRef[];index:number}>({refs:[],index:-1});
  const selected=history.refs[history.index],key=selected?identity(selected):'';
  const [records,setRecords]=useState<Record<string,Observation>>({}),[work,setWork]=useState<Record<string,ObjectWork>>({}),[ended,setEnded]=useState(''),[search,setSearch]=useState(''),[filter,setFilter]=useState(''),[mobileDetail,setMobileDetail]=useState(false),[picking,setPicking]=useState(false),[candidates,setCandidates]=useState<{ref:ObjectRef;label:string;source:string;type:string}[]>([]),[status,setStatus]=useState(''),[pending,setPending]=useState(''),[preview,setPreview]=useState(false),[structure,setStructure]=useState(false),[,tick]=useState(0);
  const materialSerial=useRef(0);
  const highlight=useRef<Lease|undefined>(undefined),busy=useRef(false),alive=useRef(true),directory=useRef<HTMLElement>(null),directoryScroll=useRef(0);
  const observation=records[key],state=work[key]??emptyWork(),sources=inspector.sources(),activeMaterial=state.materials.find(item=>item.id===state.activeMaterial)??state.materials.at(-1);
  const release=()=>{highlight.current?.dispose();highlight.current=undefined;};
  function patch(target:string,value:Partial<ObjectWork>){setWork(previous=>({...previous,[target]:{...(previous[target]??emptyWork()),...value}}));}
  function choose(ref:ObjectRef){release();setEnded('');setStatus('');setPreview(false);directoryScroll.current=directory.current?.scrollTop??0;setMobileDetail(true);setHistory(previous=>{if(previous.refs[previous.index]&&identity(previous.refs[previous.index])===identity(ref))return previous;return {refs:[...previous.refs.slice(0,previous.index+1),ref],index:previous.index+1};});}
  function travel(offset:number){release();setEnded('');setStatus('');setPreview(false);setMobileDetail(true);setHistory(previous=>({...previous,index:previous.index+offset}));}
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;release();};},[]);
  useEffect(()=>{function refresh(){tick(value=>value+1);if(!selected){onSelection(undefined);return;}try{const next=inspector.read(selected);setRecords(previous=>({...previous,[key]:next}));setEnded('');onSelection(next);}catch(error){release();setEnded(String(error));onSelection(undefined);}}refresh();const timer=setInterval(refresh,700);return()=>clearInterval(timer);},[inspector,key]);
  useEffect(()=>{if(!mobileDetail&&directory.current)directory.current.scrollTop=directoryScroll.current;},[mobileDetail]);
  useEffect(()=>{if(!picking)return;
    const suppress=(event:Event)=>{event.preventDefault();event.stopImmediatePropagation();};
    const click=(event:MouseEvent)=>{suppress(event);setPicking(false);const found:typeof candidates=[];const failures:string[]=[];for(const source of inspector.sources().filter(item=>item.hitTest&&(!filter||item.id===filter))){try{const ref=inspector.hitTest(source.id,{x:event.clientX,y:event.clientY});if(ref){const object=inspector.read(ref);found.push({ref,label:object.label,type:object.type,source:source.label});}}catch(error){failures.push(String(error));}}
      if(found.length===1)choose(found[0].ref);else if(found.length>1)setCandidates(found);else setStatus('此处没有命中的对象。');if(failures.length)setStatus(`部分来源读取失败：${failures.join('；')}`);};
    const cancel=(event:KeyboardEvent)=>{if(event.key==='Escape')setPicking(false);};
    document.addEventListener('pointerdown',suppress,true);document.addEventListener('click',click,true);document.addEventListener('keydown',cancel,true);
    return()=>{document.removeEventListener('pointerdown',suppress,true);document.removeEventListener('click',click,true);document.removeEventListener('keydown',cancel,true);};
  },[picking,filter,inspector]);
  async function run(action:()=>Promise<void>|void){if(busy.current)return;busy.current=true;setPending(key);const original=key;try{await action();}catch(error){if(alive.current)patch(original,{notice:error instanceof InspectionError?`${error.code}：${error.message}`:String(error),...(error instanceof InspectionError&&error.code==='OUTCOME_UNKNOWN'?{uncertain:true}:{})});}finally{busy.current=false;if(alive.current)setPending('');}}
  function retainMaterial(observed:Observation,image:Material['image']){
    const target=identity(observed.ref),id=`material-${Date.now()}-${++materialSerial.current}`;
    setWork(previous=>{const current=previous[target]??emptyWork();return {...previous,[target]:{...current,materials:[...current.materials,{id,observation:observed,image,page:{url:location.href,title:document.title}}],activeMaterial:id,tab:'materials',notice:`${materialLabel(image)}已保留。`}};});
  }
  async function collect(kind:'object'|'scene'|'export'){
    if(state.materials.length>=12)throw new InspectionError('LIMIT','当前对象已保留12份材料，请先移除或下载。');
    const observed=inspector.read(observation!.ref);
    const result=kind==='export'?await inspector.exportObject(observed.ref):await inspector.capture(observed.ref,kind);
    if(alive.current)retainMaterial(observed,result.image);
  }
  const groups=sources.filter(source=>!filter||source.id===filter).map(source=>{try{const result=inspector.query(source.id,200);return {source,items:result.items.filter(item=>`${item.label} ${item.type} ${item.id}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())),truncated:result.truncated,error:''};}catch(error){return {source,items:[],truncated:false,error:String(error)};}});
  const total=groups.reduce((count,group)=>count+group.items.length,0),tabs:Tab[]=['data',...(observation?.relations.length?['relations' as const]:[]),...(observation?.operations.length?['methods' as const]:[]),...(state.materials.length?['materials' as const]:[])],tab=tabs.includes(state.tab)?state.tab:'data';
  function resolveLabel(ref:ObjectRef){try{const value=inspector.read(ref);return {label:value.label,type:value.type};}catch{return null;}}
  return <section className="object-workspace" aria-label="对象工作区" data-mobile-detail={mobileDetail}>
    <header className="workspace-toolbar"><div className="document-identity"><span className="live-dot"/>当前页面 <small>{location.host}</small></div><div className="workspace-tools"><Button variant="quiet" disabled={!sources.some(source=>source.hitTest&&(!filter||filter===source.id))} aria-pressed={picking} onClick={()=>{release();setPicking(true);setStatus('请点击应用中的对象，Esc取消。');}}>点选对象</Button><Input aria-label="搜索对象" placeholder="搜索名称、类型或 ID" value={search} onChange={event=>setSearch(event.target.value)}/>{(sources.length>1||!!filter)&&<select aria-label="来源筛选" value={filter} onChange={event=>setFilter(event.target.value)}><option value="">全部来源</option>{filter&&!sources.some(source=>source.id===filter)&&<option value={filter}>原来源已结束</option>}{sources.map(source=><option key={source.id} value={source.id}>{source.label}</option>)}</select>}</div></header>
    {(picking||status)&&<p className="workspace-status" role="status">{status}</p>}
    <div className="workspace-content"><nav className="object-directory" aria-label="对象目录" ref={directory}><header className="directory-heading"><strong>对象</strong><Button variant="quiet" aria-pressed={structure} onClick={()=>setStructure(value=>!value)}>{structure?'结构':'列表'}</Button><small>已加载匹配 {total}</small></header>{groups.map(({source,items,truncated,error})=><section key={source.id}><h2>{source.label}</h2>{(structure&&!search?structureRows(inspector,items).rows:items.map(item=>({item,depth:0,reference:false}))).map(({item,depth,reference},index)=><div className="directory-row" data-depth={Math.min(depth,4)} key={`${item.id}-${index}`}><Button variant="quiet" aria-label={`检查 ${item.label}`} aria-pressed={key===identity(item.ref)} onClick={()=>choose(item.ref)}><span>{reference?'↪ ':depth?'└ ':''}{item.label}</span><small>{item.type}</small></Button></div>)}{structure&&!search&&structureRows(inspector,items).truncated&&<small>结构已截断；可切回列表查找。</small>}{error&&<p role="status">{error}</p>}{truncated&&<small>仅搜索当前已加载的前200项。</small>}</section>)}{total===0&&<p>没有匹配对象。试试其他名称或来源。</p>}</nav>
    <article className="object-reader" aria-label="对象检查"><div className="navigation-actions"><Button className="directory-return" variant="quiet" onClick={()=>setMobileDetail(false)}>返回对象目录</Button><Button variant="quiet" aria-label="后退" disabled={history.index<=0} onClick={()=>travel(-1)}>←</Button><Button variant="quiet" aria-label="前进" disabled={history.index>=history.refs.length-1} onClick={()=>travel(1)}>→</Button><small>{selected?`${history.index+1} / ${history.refs.length}`:'选择检查对象'}</small></div>
    {observation?<><header className="object-heading"><div><small>{observation.ref.source} · {observation.type}</small><h2>{observation.label}</h2></div><Badge>{ended?'对象已结束':'实时'}</Badge></header>{ended&&<p className="ended-notice" role="status">{ended} 保留最后观察；重新注册后请从目录选择新对象。</p>}
    {observation.description&&<p className="muted">{observation.description}</p>}<div className="object-actions">{observation.capabilities.includes('highlight')&&<Button variant="quiet" disabled={!!ended||!!pending} onClick={()=>void run(()=>{release();highlight.current=inspector.highlight(observation.ref);})}>高亮对象</Button>}{observation.capabilities.includes('capture')&&<Button variant="quiet" disabled={!!ended||!!pending} onClick={()=>void run(()=>collect('object'))}>读取截图</Button>}{observation.capabilities.includes('captureScene')&&<Button variant="quiet" disabled={!!ended||!!pending} onClick={()=>void run(()=>collect('scene'))}>整画布截图</Button>}{observation.capabilities.includes('exportObject')&&<Button variant="quiet" disabled={!!ended||!!pending} onClick={()=>void run(()=>collect('export'))}>导出对象 PNG</Button>}<Button variant="quiet" onClick={()=>saveObservation(observation)}>下载观察</Button></div>
    <div role="tablist" aria-label="对象详情" className="object-tabs">{tabs.map(value=><button type="button" key={value} role="tab" id={`object-tab-${value}`} aria-controls={`object-panel-${value}`} aria-selected={value===tab} tabIndex={value===tab?0:-1} onKeyDown={event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const index=event.key==='Home'?0:event.key==='End'?tabs.length-1:(tabs.indexOf(value)+(event.key==='ArrowRight'?1:tabs.length-1))%tabs.length;patch(key,{tab:tabs[index]});document.getElementById(`object-tab-${tabs[index]}`)?.focus();}} onClick={()=>patch(key,{tab:value})}>{value==='data'?'数据':value==='relations'?`关系 · ${observation.relations.length}`:value==='methods'?`方法 · ${observation.operations.length}`:`材料 · ${state.materials.length}`}</button>)}</div>
    <section role="tabpanel" id={`object-panel-${tab}`} aria-labelledby={`object-tab-${tab}`} className="object-tab-content">
      {tab==='data'&&<><PropertyList value={observation.data}/><details><summary>原始观察 JSON</summary><pre>{JSON.stringify(observation,null,2)}</pre></details>{!observation.capabilities.length&&<p className="muted">数据对象，没有已供给的视觉或方法能力。</p>}</>}
      {tab==='relations'&&<div className="relations">{observation.relations.map((relation,index)=>{const target=relation.target&&resolveLabel(relation.target);return <div key={index}><span>{relationNames[relation.type]??relation.type}</span>{target?<Button variant="quiet" onClick={()=>choose(relation.target!)}><span>{target.label}</span><small>{relation.address.source} · {target.type}</small></Button>:<small>未解析：{relation.address.source} / {relation.address.id}</small>}</div>;})}<p className="muted">仅显示来源明确提供的出向关系。</p></div>}
      {tab==='methods'&&observation.operations.map(operation=><MethodForm key={operation.id} operation={operation} value={state.params[operation.id]??'{}'} disabled={!!ended||!!pending||state.uncertain} changed={!!state.versions[operation.id]&&state.versions[operation.id]!==observation.revision} review={()=>patch(key,{versions:{...state.versions,[operation.id]:observation.revision}})} change={value=>patch(key,{params:{...state.params,[operation.id]:value},versions:{...state.versions,[operation.id]:state.versions[operation.id]??observation.revision}})} execute={()=>void run(async()=>{if(state.uncertain)throw new InspectionError('OUTCOME_UNKNOWN','请先核对原业务状态；本实验不支持自动重试。');const input=JSON.parse(state.params[operation.id]??'{}') as Json;const result=await inspector.invoke(observation.ref,operation.id,input,state.versions[operation.id]??observation.revision);if(alive.current)patch(key,{versions:{...state.versions,[operation.id]:inspector.read(observation.ref).revision},result,notice:`方法完成：${operation.label}`});})}/>)}
    {tab==='materials'&&<MaterialGallery materials={state.materials} selected={state.activeMaterial} choose={id=>patch(key,{activeMaterial:id})} preview={()=>setPreview(true)} remove={id=>patch(key,{materials:state.materials.filter(item=>item.id!==id),activeMaterial:undefined})}/>}
    </section>
    {state.result!==undefined&&<section className="method-result" aria-label="方法返回结果"><h3>方法返回结果</h3>{(()=>{
      const result=state.result as unknown as {kind?:string;handle?:ObjectRef};
      if(result&&result.kind==='object'&&result.handle){const label=resolveLabel(result.handle);return <><Badge>活对象句柄</Badge><Button variant="quiet" disabled={!label} onClick={()=>choose(result.handle!)}>检查返回对象 · {label?.label??'对象已结束'}</Button><small>返回对象可继续读取数据、描述方法和调用。</small></>;}
      return <PropertyList value={state.result!}/>;
    })()}</section>}
    {pending===key&&<p role="status">正在执行…</p>}{state.notice&&<p role="status">{state.notice}</p>}
    {state.uncertain&&<p className="ended-notice" role="status">方法结果未确认，已锁定再次执行。请核对应用状态；本实验没有原请求回执恢复能力。</p>}


    {observation.gaps.length>0&&<details><summary>观察缺口</summary>{observation.gaps.map(gap=><p key={gap}>{gap}</p>)}</details>}
    <details className="identity-details"><summary>身份与观察时间</summary><code>{key}</code><p>{observation.capturedAt}</p></details></>:<div className="empty-reader"><h2>从对象开始检查</h2><p>在目录选择一个对象，或点选应用中的画面。地图与配置等非可视对象也可以检查。</p></div>}
    </article></div>
    <Dialog open={candidates.length>0} onOpenChange={open=>{if(!open)setCandidates([]);}} title="选择要检查的对象">{candidates.map(candidate=><Button key={identity(candidate.ref)} variant="quiet" onClick={()=>{choose(candidate.ref);setCandidates([]);}}>{candidate.label} · {candidate.type} · {candidate.source}</Button>)}</Dialog>
    <Dialog open={preview} onOpenChange={setPreview} title="截图原图">{activeMaterial&&<img className={`full-preview ${activeMaterial.image.purpose==='object-export'?'transparent-preview':''}`} src={activeMaterial.image.dataUrl} alt="截图原图"/>}</Dialog>
  </section>;
}

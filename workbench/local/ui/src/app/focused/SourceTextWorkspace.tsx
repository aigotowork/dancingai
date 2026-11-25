/** Exact Source text reads and conditional saves; drafts and literal attempts belong to the host instance. */
import {useEffect,useMemo,useRef,useState} from 'react';
import {localHref,sourceFileHref,useLocalLocation,useLocalNavigate} from './local-navigation';
import {createSourceFilesClient,sourceFilesContract,type SourceFileSaveInput,type SourceFileSaveResult} from '@dancingai/api/local-source';
import {WorkspaceLayout,SubjectLayout,QueueItem,Button,Notice,Textarea,StatusIndicator,RelationLink,Field,Select,CodeBlock,Fact} from '@dancingai/ui';
import {createDraftMemory} from '../../../../../src/experience/draft-memory';
import type {HostConfiguration} from '../../files/composition/configuration';
type Attempt={input:SourceFileSaveInput;result?:SourceFileSaveResult};
type Draft={content:string;version:string;writable:boolean;needsReload?:boolean;attempt?:Attempt};
const drafts=createDraftMemory<Draft>();
type Client=ReturnType<typeof createSourceFilesClient>;
export function SourceTextWorkspace({configuration,instanceId,hasCurrentFeedback}:{configuration:HostConfiguration;instanceId:string;hasCurrentFeedback:boolean}) {
  const location=useLocalLocation(),navigate=useLocalNavigate(),params=new URLSearchParams(location.search),sourceId=params.get('source')??configuration.sources[0]?.id??'',directory=params.get('directory')??'.',path=params.get('path')??'';
  const source=configuration.sources.find(s=>s.id===sourceId),client=useMemo(()=>createSourceFilesClient({origin:window.location.origin,instanceId}),[instanceId]);
  const [listing,setListing]=useState<Awaited<ReturnType<Client['list']>>>(),[error,setError]=useState(''),[evidenceOpen,setEvidenceOpen]=useState(false);
  const go=(change:Record<string,string>)=>navigate('/files?'+new URLSearchParams({source:sourceId,directory,...(path?{path}:{}),...change}));
  useEffect(()=>{let active=true;setListing(undefined);setError('');if(source)void client.list({sourceId,directory}).then(v=>{if(active)setListing(v);},e=>{if(active)setError(String(e));});return()=>{active=false;};},[client,sourceId,directory]);
  const queue=<><div className="local-file-tools"><Field label="文件来源">{p=><Select {...p} value={sourceId} onChange={e=>go({source:e.target.value,directory:'.',path:''})}>{!source&&<option value={sourceId}>原来源未配置</option>}{configuration.sources.map(s=><option key={s.id} value={s.id}>{s.label}{s.writable?'':' · 只读'}</option>)}</Select>}</Field><code>{directory}</code>{directory!=='.'&&<Button variant="quiet" onClick={()=>go({directory:directory.includes('/')?directory.slice(0,directory.lastIndexOf('/')):'.',path:''})}>上一级</Button>}</div>
    {error&&<p role="alert">{error}</p>}{listing?.state==='unavailable'&&<Notice title="来源不可读" tone="warning">{listing.message}</Notice>}{listing?.state==='available'&&<>{!listing.complete&&<p>目录未完整载入</p>}{listing.entries.map(entry=><QueueItem key={entry.path} selected={entry.path===path} title={(entry.kind==='directory'?'▸ ':'')+entry.name} meta={entry.kind==='directory'?'目录':'文件'} onClick={()=>go(entry.kind==='directory'?{directory:entry.path,path:''}:{path:entry.path})}/>)}</>}
  </>;
  return <WorkspaceLayout className="local-source-workspace" queue={queue} queueLabel="来源文件" detailLabel="文件文本与保存" evidenceLabel="反馈与评审" evidenceTriggerLabel="文件反馈" evidenceOpen={evidenceOpen} onEvidenceOpenChange={setEvidenceOpen} evidence={source&&path?<>{hasCurrentFeedback&&<RelationLink href={localHref('/reviews?'+new URLSearchParams({workspace:source.directory,directory:'.',target:path,source:sourceId}))} title="查看此文件反馈与评审" description={path}/>}<RelationLink href={localHref('/recovery?tab=saves')} title="核对本窗口原保存请求"/><StatusIndicator label={source.writable?'来源允许写入':'只读来源'}/></>:null}>
    {!source?<Notice title="原来源未配置"/>:path?<SourceEditor key={JSON.stringify([instanceId,sourceId,path])} client={client} instanceId={instanceId} sourceId={sourceId} path={path} sourceWritable={source.writable}/>:<Notice title="选择来源内文件">文本读取限 UTF-8、1 MiB；不可读文件保留原路径与诊断。</Notice>}
  </WorkspaceLayout>;
}
function frozen(attempt?: Attempt) {
  return !!attempt && (!attempt.result || attempt.result.state === 'unknown');
}

function SourceEditor({client,instanceId,sourceId,path,sourceWritable}:{client:Client;instanceId:string;sourceId:string;path:string;sourceWritable:boolean}) {
  const key=JSON.stringify([instanceId,sourceId,path]),draft=drafts.use(key,()=>({content:'',version:'',writable:false}));
  const readFlight=useRef<object|undefined>(undefined),lookupFlight=useRef(false);
  const [reading,setReading]=useState(false),[checking,setChecking]=useState(false),[error,setError]=useState('');
  const readOnly=!sourceWritable||!draft.writable, blocked=frozen(draft.attempt), result=draft.attempt?.result;

  // A probe can warn about a newer version. Only an explicit, successful reload can replace a loaded draft.
  async function read(mode:'check'|'reload') {
    const original=drafts.get(key);
    if(readFlight.current||frozen(original.attempt))return;
    const flight={};readFlight.current=flight;
    setReading(true);setError('');
    try {
      const value=await client.read({sourceId,path});
      if(readFlight.current!==flight||drafts.get(key)!==original)return;
      if(value.state==='unavailable'){setError(value.message);return;}
      if(!original.version||mode==='reload'){
        drafts.set(key,{...original,content:value.content,version:value.version,writable:value.writable,needsReload:false});
      }else if(original.version!==value.version){
        drafts.set(key,{...original,writable:value.writable,needsReload:true});
      }else if(original.writable!==value.writable){
        drafts.set(key,{...original,writable:value.writable});
      }
    }catch(error){if(readFlight.current===flight)setError(String(error));}
    finally{if(readFlight.current===flight){readFlight.current=undefined;setReading(false);}}
  }
  useEffect(()=>{void read('check');return()=>{readFlight.current=undefined;};},[]);

  async function save(){
    const current=drafts.get(key);
    if(readFlight.current||lookupFlight.current||frozen(current.attempt)||current.needsReload||!current.version||!sourceWritable||!current.writable)return;
    const parsed=sourceFilesContract.save['~orpc'].inputSchema!.safeParse({instanceId,sourceId,path,requestId:crypto.randomUUID(),expectedVersion:current.version,content:current.content});
    if(!parsed.success){setError(parsed.error.message);return;}
    const input=parsed.data;
    setError('');drafts.set(key,{...current,attempt:{input}});
    try{applyReceipt(key,input,await client.save(input));}
    catch(error){applyReceipt(key,input,{state:'unknown',originalRequest:input});setError(String(error));}
  }

  async function checkReceipt() {
    const attempt=drafts.get(key).attempt;
    if(!attempt?.result||readFlight.current||lookupFlight.current)return;
    lookupFlight.current=true;setChecking(true);setError('');
    try{await lookupReceipt(key,client,attempt);}
    catch(error){setError(String(error));}
    finally{lookupFlight.current=false;setChecking(false);}
  }

  return <SubjectLayout header={<div className="local-subject-heading"><div><h2>{path}</h2><StatusIndicator label={readOnly?'只读':'可编辑'}/></div></div>}
    editor={<div className="product-actions">
      <Button variant="primary" disabled={blocked||!draft.version||readOnly||reading||checking||draft.needsReload} onClick={()=>void save()}>保存文件</Button>
      <Button disabled={blocked||checking} pending={reading} onClick={()=>void read('check')}>核对文件版本</Button>
      {draft.needsReload&&<Button disabled={blocked||reading||checking} onClick={()=>void read('reload')}>放弃草稿并读取最新版本</Button>}
      {result&&<Button disabled={reading} pending={checking} onClick={()=>void checkReceipt()}>核对原保存回执</Button>}
    </div>}>
    {error&&<Notice title="文件读取或保存不可用" tone="warning" role="alert">{error}</Notice>}
    {draft.needsReload&&result?.state!=='conflict'&&<Notice title="源文件版本已改变" tone="warning">重读成功前保留草稿。</Notice>}
    {draft.attempt&&<Notice title={result?.state==='saved'?'文件已保存':result?.state==='conflict'?'原保存发生版本冲突':result?.state==='refused'?'保存被拒绝':result?.state==='unknown'?'保存效果未知':'正在保存原文件'} tone={result?.state==='saved'?'success':'warning'}>
      {result?.state==='refused'?result.message:result?.state==='conflict'&&draft.needsReload?'重读成功前保留草稿。':null}<SaveAttemptDetails attempt={draft.attempt}/>
    </Notice>}
    {draft.version&&<Textarea className="local-source-editor" aria-label="文件文本" spellCheck={false} readOnly={blocked||readOnly||reading} value={draft.content}
      onChange={event=>{const current=drafts.get(key);if(!readFlight.current&&!frozen(current.attempt)&&!readOnly)drafts.set(key,{...current,content:event.target.value});}}/>}
  </SubjectLayout>;
}

function applyReceipt(key:string,input:SourceFileSaveInput,result:SourceFileSaveResult){
  const current=drafts.get(key), attempt=current.attempt;
  if(attempt?.input!==input)return;
  const r=result.originalRequest;
  if(r.instanceId!==input.instanceId||r.sourceId!==input.sourceId||r.path!==input.path||r.requestId!==input.requestId||r.expectedVersion!==input.expectedVersion||r.content!==input.content){
    throw Error('原保存回执输入不匹配，保持冻结。');
  }
  // Looking up a previously observed receipt must not roll the current editor back.
  if(attempt.result&&attempt.result.state!=='unknown')return;
  drafts.set(key,{...current,attempt:{input,result},version:result.state==='saved'?result.version:current.version,needsReload:current.needsReload||result.state==='conflict'});
}

async function lookupReceipt(key:string,client:Client,attempt:Attempt){
  const {sourceId,requestId}=attempt.input;
  const lookup=await client.lookupSave({sourceId,requestId});
  if(lookup.state==='found')applyReceipt(key,attempt.input,lookup.result);
  else throw Error(lookup.state==='not-found'?'未找到原回执，不能据此重发。':lookup.message);
}

function SaveAttemptDetails({attempt}:{attempt:Attempt}){
  return <details><summary>原请求与回执</summary><CodeBlock label="原保存资料" value={JSON.stringify(attempt,null,2)}/></details>;
}

export function SourceSaveRecovery({instanceId}:{instanceId:string}){
  const [checking,setChecking]=useState(false),[error,setError]=useState('');
  const client=useMemo(()=>createSourceFilesClient({origin:window.location.origin,instanceId}),[instanceId]);
  const entries=drafts.entries().filter(([,draft])=>draft.attempt?.input.instanceId===instanceId);
  async function check(key:string,attempt:Attempt){
    setChecking(true);setError('');
    try{await lookupReceipt(key,client,attempt);}
    catch(error){setError(String(error));}
    finally{setChecking(false);}
  }
  return <section>{error&&<p role="alert">{error}</p>}{!entries.length?<p>尚无本窗口的源文件保存请求。</p>:
    entries.map(([key,draft])=><SaveRecoveryItem key={key} draftKey={key} initial={draft} checking={checking} onCheck={attempt=>void check(key,attempt)}/>)}</section>;
}

function SaveRecoveryItem({draftKey,initial,checking,onCheck}:{draftKey:string;initial:Draft;checking:boolean;onCheck(attempt:Attempt):void}){
  const {attempt}=drafts.use(draftKey,()=>initial);
  if(!attempt)return null;
  const {sourceId,path,requestId}=attempt.input;
  return <div className="local-save-recovery-item">
    <RelationLink href={sourceFileHref(sourceId,path)} title={path} description={attempt.result?.state??'正在保存'}/>
    <Button disabled={checking||!attempt.result} onClick={()=>onCheck(attempt)}>核对原保存回执</Button>
    <dl><Fact label="原Source">{sourceId}</Fact><Fact label="原请求">{requestId}</Fact></dl>
    <SaveAttemptDetails attempt={attempt}/>
  </div>;
}

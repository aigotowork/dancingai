import {CodeBlock,Fact} from '@dancingai/ui';
/** Exact Source text reads and conditional saves; drafts and literal attempts belong to the host instance. */
import {useEffect,useMemo,useState} from 'react';
import {useLocation,useNavigate} from 'react-router';
import {createSourceFilesClient,sourceFilesContract,type SourceFileSaveInput,type SourceFileSaveResult} from '@dancingai/api/local-source';
import {WorkspaceLayout,SubjectLayout,QueueItem,Button,Notice,Textarea,StatusIndicator,RelationLink,Field,Select} from '@dancingai/ui';
import {createDraftMemory} from '../../../../../src/experience/draft-memory';
import type {HostConfiguration} from '../../files/composition/configuration';
type Draft={content:string;version:string;writable:boolean;attempt?:{input:SourceFileSaveInput;result?:SourceFileSaveResult};message?:string};
const drafts=createDraftMemory<Draft>();
type Client=ReturnType<typeof createSourceFilesClient>;
export function SourceTextWorkspace({configuration,instanceId}:{configuration:HostConfiguration;instanceId:string}) {
  const location=useLocation(),navigate=useNavigate(),params=new URLSearchParams(location.search),sourceId=params.get('source')??configuration.sources[0]?.id??'',directory=params.get('directory')??'.',path=params.get('path')??'';
  const source=configuration.sources.find(s=>s.id===sourceId),client=useMemo(()=>createSourceFilesClient({origin:window.location.origin,instanceId}),[instanceId]);
  const [listing,setListing]=useState<Awaited<ReturnType<Client['list']>>>(),[error,setError]=useState(''),[evidenceOpen,setEvidenceOpen]=useState(false);
  const go=(change:Record<string,string>)=>navigate('/files?'+new URLSearchParams({source:sourceId,directory,...(path?{path}:{}),...change}));
  useEffect(()=>{let active=true;setListing(undefined);setError('');if(source)void client.list({sourceId,directory}).then(v=>{if(active)setListing(v);},e=>{if(active)setError(String(e));});return()=>{active=false;};},[client,sourceId,directory]);
  const queue=<><div className="local-file-tools"><Field label="文件来源">{p=><Select {...p} value={sourceId} onChange={e=>go({source:e.target.value,directory:'.',path:''})}>{configuration.sources.map(s=><option key={s.id} value={s.id}>{s.label}{s.writable?'':' · 只读'}</option>)}</Select>}</Field><code>{directory}</code>{directory!=='.'&&<Button variant="quiet" onClick={()=>go({directory:directory.includes('/')?directory.slice(0,directory.lastIndexOf('/')):'.',path:''})}>上一级</Button>}</div>
    {error&&<p role="alert">{error}</p>}{listing?.state==='unavailable'&&<Notice title="来源不可读" tone="warning">{listing.message}</Notice>}{listing?.state==='available'&&<>{!listing.complete&&<p>目录未完整载入</p>}{listing.entries.map(entry=><QueueItem key={entry.path} selected={entry.path===path} title={(entry.kind==='directory'?'▸ ':'')+entry.name} meta={entry.kind==='directory'?'目录':'文件'} onClick={()=>go(entry.kind==='directory'?{directory:entry.path,path:''}:{path:entry.path})}/>)}</>}
  </>;
  return <WorkspaceLayout className="local-source-workspace" queue={queue} queueLabel="来源文件" detailLabel="文件文本与保存" evidenceLabel="反馈与评审" evidenceTriggerLabel="文件反馈" evidenceOpen={evidenceOpen} onEvidenceOpenChange={setEvidenceOpen} evidence={source&&path?<><RelationLink href={'/reviews?'+new URLSearchParams({workspace:source.directory,directory:'.',target:path,source:sourceId})} title="查看此文件反馈与评审" description={path}/><p>反馈、普通状态与人工核对沿原 Feedback 调用。固定交接从评审入口生成。</p><StatusIndicator label={source.writable?'来源允许写入':'只读来源'}/></>:<p>选择文件后可进入关联反馈与评审。</p>}>
    {!source?<Notice title="原来源未配置"/>:path?<SourceEditor key={JSON.stringify([instanceId,sourceId,path])} client={client} instanceId={instanceId} sourceId={sourceId} path={path} sourceWritable={source.writable}/>:<Notice title="选择来源内文件">文本读取限 UTF-8、1 MiB；不可读文件保留原路径与诊断。</Notice>}
  </WorkspaceLayout>;
}
function SourceEditor({client,instanceId,sourceId,path,sourceWritable}:{client:Client;instanceId:string;sourceId:string;path:string;sourceWritable:boolean}) {
  const key=JSON.stringify([instanceId,sourceId,path]),draft=drafts.use(key,()=>({content:'',version:'',writable:false}));
  const [loading,setLoading]=useState(false),[error,setError]=useState(''),[checking,setChecking]=useState(false);
  const update=(value:Draft)=>drafts.set(key,value);
  async function read(){setLoading(true);setError('');try{const result=await client.read({sourceId,path});if(result.state==='available'){const current=drafts.get(key);if(!current.version)update({...current,content:result.content,version:result.version,writable:result.writable});else if(current.version!==result.version)update({...current,message:'源文件版本已改变；草稿保留。请复制草稿后明确重新读取。'});}else setError(result.message);}catch(e){setError(String(e));}finally{setLoading(false);}}
  useEffect(()=>{void read();},[]);
  const result=draft.attempt?.result,blocked=!!draft.attempt&&(!result||result.state==='unknown');
  async function save(){const current=drafts.get(key);if(blocked||!current.version||!sourceWritable||!current.writable)return;
    const parsed=sourceFilesContract.save['~orpc'].inputSchema!.safeParse({instanceId,sourceId,path,requestId:crypto.randomUUID(),expectedVersion:current.version,content:current.content});
    if(!parsed.success){setError(parsed.error.message);return;}
    update({...current,attempt:{input:parsed.data},message:undefined});
    const result=await client.save(parsed.data);applyReceipt(key,parsed.data,result);
  }
  return <SubjectLayout header={<div className="local-subject-heading"><div><h2>{path}</h2><StatusIndicator label={sourceWritable&&draft.writable?'可编辑':'只读'}/></div><Button pending={loading} onClick={()=>void read()}>核对文件版本</Button></div>} editor={<div className="product-actions"><Button variant="primary" disabled={blocked||!draft.version||!sourceWritable||!draft.writable||loading||result?.state==='conflict'} onClick={()=>void save()}>保存文件</Button>{blocked&&<Button pending={checking} disabled={!result} onClick={()=>void lookupReceipt(key,client,setChecking,setError)}>核对原保存回执</Button>}{result?.state==='conflict'&&<Button onClick={()=>{update({...draft,version:'',message:'已明确放弃旧草稿，重新读取文件。',attempt:undefined});void read();}}>放弃草稿并读取最新版本</Button>}</div>}>
    {error&&<Notice title="文件读取或保存不可用" tone="warning">{error}</Notice>}{draft.message&&<Notice title="原文件版本" tone="warning">{draft.message}</Notice>}
    {draft.attempt&&<Notice title={result?.state==='saved'?'文件已保存':result?.state==='conflict'?'源文件已改变，未保存':result?.state==='refused'?'保存被拒绝':result?.state==='unknown'?'保存效果未知':'正在保存原文件'} tone={result?.state==='saved'?'success':'warning'}>{result?.state==='refused'&&result.message}<details><summary>原请求与回执</summary><pre>{JSON.stringify(draft.attempt,null,2)}</pre></details></Notice>}
    {draft.version&&<Textarea className="local-source-editor" aria-label="文件文本" spellCheck={false} readOnly={blocked||!sourceWritable||!draft.writable} value={draft.content} onChange={e=>update({...draft,content:e.target.value})}/>}
  </SubjectLayout>;
}
function applyReceipt(key:string,input:SourceFileSaveInput,result:SourceFileSaveResult){
  const r=result.originalRequest;
  if(['instanceId','sourceId','path','requestId','expectedVersion','content'].some(field=>r[field as keyof SourceFileSaveInput]!==input[field as keyof SourceFileSaveInput]))throw Error('原保存回执输入不匹配，保持冻结。');
  const current=drafts.get(key);drafts.set(key,{...current,attempt:{input,result},version:result.state==='saved'?result.version:current.version});
}
async function lookupReceipt(key:string,client:Client,busy:(v:boolean)=>void,error:(v:string)=>void){const a=drafts.get(key).attempt;if(!a)return;busy(true);try{const r=await client.lookupSave({sourceId:a.input.sourceId,requestId:a.input.requestId});if(r.state==='found')applyReceipt(key,a.input,r.result);else error(r.state==='not-found'?'未找到原回执；效果仍未知，不允许重发。':r.message);}catch(e){error(String(e));}finally{busy(false);}}
export function SourceSaveRecovery({instanceId}:{instanceId:string}){const [,refresh]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('');const client=useMemo(()=>createSourceFilesClient({origin:window.location.origin,instanceId}),[instanceId]);const entries=drafts.entries().filter(([key,d])=>JSON.parse(key)[0]===instanceId&&d.attempt);return <section><p>仅保留本实例、本窗口实际发出的Source保存。原输入冻结，回执须匹配原身份、路径与版本。</p>{error&&<p role="alert">{error}</p>}{!entries.length?<p>尚无保留的源文件保存请求。</p>:entries.map(([key,d])=><div className="local-save-recovery-item" key={key}><RelationLink href={'/files?'+new URLSearchParams({source:d.attempt!.input.sourceId,path:d.attempt!.input.path})} title={d.attempt!.input.path} description={d.attempt!.result?.state??'pending'}/><Button disabled={busy||!d.attempt!.result} onClick={()=>void lookupReceipt(key,client,setBusy,setError).then(()=>refresh(v=>v+1))}>核对原保存回执</Button><dl><Fact label="原Source">{d.attempt!.input.sourceId}</Fact><Fact label="原路径">{d.attempt!.input.path}</Fact><Fact label="原请求">{d.attempt!.input.requestId}</Fact></dl><details><summary>冻结原输入与回执</summary><CodeBlock label="原保存资料" value={JSON.stringify(d.attempt,null,2)}/></details></div>)}</section>;}

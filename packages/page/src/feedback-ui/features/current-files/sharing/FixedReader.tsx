/** @aiPurpose Read one immutable manifest while keeping byte failures separate from fixed content. */
import {useEffect,useState} from 'react';
import type {FixedFeedbackShareRead} from '@dancingai/feedback/model/sharing';
import {Badge,Button,Notice} from '@dancingai/ui';
import type {FeedbackSharingWorkspaceProps} from './contracts.js';
import {ContentView} from './ContentView.js';
/** @aiPurpose Render fixed originals only, and load selected assets through the public reader. @aiUsage Rebind and remount on authority withdrawal; opening current feedback is a separate host intent. */
export function FixedReader(props:FeedbackSharingWorkspaceProps) {
  const loc=props.location;if(loc.kind!=='fixed')throw new Error('fixed location required');
  const [value,setValue]=useState<FixedFeedbackShareRead>(),[error,setError]=useState(''),[revision,refresh]=useState(0);
  useEffect(()=>{let active=true;setValue(undefined);setError('');void props.client.readShare({address:loc.address,...(loc.digest?{expectedDigest:loc.digest}:{})}).then(result=>{if(!active)return;if(result.ok)setValue(result.value);else setError(result.error.message);}).catch(cause=>{if(active)setError(String(cause));});return()=>{active=false;};},[props.client,loc.address,loc.digest,revision,props.refresh]);
  return <section aria-label="固定内容阅读"><header className="sharing-heading"><div><p>本次明确提交时保留的内容</p><h2>{value?.share.title??'读取固定内容'}</h2></div><Badge tone="info">固定内容</Badge></header><p className="sharing-reading-context">正文与回复保留在本次提交时；“打开当前反馈”进入现在的讨论。</p>{error?<Notice title="固定清单不可读" tone="warning" role="alert">{error}<Button onClick={()=>refresh(r=>r+1)}>重新读取原目的</Button></Notice>:!value?<p role="status">正在读取固定清单…</p>:<><p>{value.share.author??'未署名'} · {value.share.createdAt}</p><ContentView key={value.digest} content={value.share.content} fixed={value} client={props.client} onOpenFeedback={props.onOpenFeedback}/><details><summary>固定来源与原地址</summary><p>{value.share.source}</p><code>{value.address}</code><code>{value.digest}</code><p>离线复制需要清单与同名 .assets 目录。读取到目的文件不代表原未知提交已取得回执。</p></details></>}</section>;
}

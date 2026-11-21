/** @aiPurpose Organize one mutable ordered review without conflating membership edits with fixed submission. */
import {createCompactId} from '@dancingai/ui/dom';
import {useEffect,useRef,useState} from 'react';
import {Button,Field,Input,Textarea,Notice,Badge} from '@dancingai/ui';
import type {CurrentRead,ReviewMember} from '@dancingai/feedback/service';
import type {FeedbackSharingWorkspaceProps} from './contracts.js';
import {useSharingJournal,saved,noEffect} from './journal.js';
import {AttemptResult} from './AttemptResult.js';
function addressOf(member:ReviewMember){return member.read.state==='valid'?member.read.record.address:member.read.state==='invalid'?member.read.document.address:member.read.address;}
/** @aiPurpose Let people create/open reviews, order named candidates and retain missing slots. @aiUsage The parent remounts by original scope and scene; onNavigate is called only while this view remains admitted. */
export function ReviewEditor(props:FeedbackSharingWorkspaceProps & {journalKey:string}) {
  const {client,root,location,candidates,journalKey}=props;
  const address=location.kind==='review'?location.address:undefined;
  const journal=useSharingJournal(journalKey,{title:'',content:'',author:'',members:[]});
  const {value,busy,error}=journal,draft=value.draft;
  const [read,setRead]=useState<CurrentRead>(),[slots,setSlots]=useState<ReviewMember[]>([]),[loading,setLoading]=useState(!!address),[readError,setReadError]=useState(''),[search,setSearch]=useState('');
  const ticket=useRef(0),initialized=useRef(!!draft.title),basis=useRef<string | undefined>(undefined);
  async function refresh(){if(!address)return;const id=++ticket.current;setLoading(true);setReadError('');try{
    const result=await client.read({address});if(!journal.alive.current||id!==ticket.current)return;
    if('error' in result){setReadError(result.error.message);return;}
    const record=result.items[0];setRead(record);
    if(record?.state!=='valid'||record.record.metadata.schema!=='feedback-review'){setReadError('原位置不是可用的评审。请保留原地址，不能替换为其他记录。');return;}
    const members=await client.reviewMembers({address});if(!journal.alive.current||id!==ticket.current)return;
    if('error' in members){setReadError('成员读取失败；不是空评审。');return;}
    setSlots(members.items);if(members.coverage.truncated||members.items.length!==record.record.metadata.members.length){setReadError('成员读取范围不完整，不能用当前部分列表覆盖原评审。请缩小范围或恢复完整读取。');return;}basis.current=JSON.stringify(record.record.metadata.members);
    if(!initialized.current){journal.edit({title:record.record.metadata.description??'未命名评审',content:record.record.content,author:record.record.metadata.author??'',members:members.items.map(addressOf)});initialized.current=true;}
  }catch(cause){if(journal.alive.current&&id===ticket.current)setReadError(String(cause));}finally{if(journal.alive.current&&id===ticket.current)setLoading(false);}}
  useEffect(()=>{void refresh();return()=>{ticket.current++;};},[client,address,props.refresh]);
  const available=candidates&&'items' in candidates?candidates.items.filter(s=>s.schema==='feedback-annotation'):[];
  const candidateError=props.candidatesError??(candidates&&'error' in candidates?candidates.error.message:undefined);
  const rows=available.filter(s=>`${s.description??''} ${s.address}`.toLowerCase().includes(search.toLowerCase()));
  const duplicate=draft.members.some((a,i)=>draft.members.indexOf(a)!==i),frozen=busy||!!value.attempt||!root.writable||!client.binding.writable||!!error||loading||!!readError;
  const titleFor=(a:string)=>available.find(s=>s.address===a)?.description??slots.find(s=>addressOf(s)===a&&s.read.state==='valid')?.read;
  function name(a:string){const found=titleFor(a);return typeof found==='string'?found:found?.state==='valid'?found.record.metadata.description??found.record.content.slice(0,90):'未载入摘要的成员';}
  function change(members:string[]){journal.edit({...draft,members});}
  function move(i:number,offset:number){const members=[...draft.members],current=members[i],next=members[i+offset];if(current===undefined||next===undefined)return;members[i]=next;members[i+offset]=current;change(members);}
  async function save(){if(frozen||duplicate||!draft.title.trim())return;
    if(address){
      setLoading(true);try{const current=await client.read({address});if(!journal.alive.current)return;if('error' in current||current.items[0]?.state!=='valid'||current.items[0].record.metadata.schema!=='feedback-review'||JSON.stringify(current.items[0].record.metadata.members)!==basis.current){setReadError('评审成员已被外部修改。你的排序草稿保留，请重新读取并核对；尚未发出成员写入。');return;}}catch(cause){setReadError(String(cause));return;}finally{if(journal.alive.current)setLoading(false);}
      const input={requestId:createCompactId(),address,members:[...draft.members]};await journal.dispatch({kind:'members',scope:client.binding,input},()=>client.setReviewMembers(input),()=>props.onChanged?.());
    }else{let destination:string;try{destination=value.destination??props.allocateAddress('review');}catch(cause){setReadError(String(cause));return;}if(!journal.retain({...value,destination}))return;const input={requestId:createCompactId(),address:destination,title:draft.title,content:draft.content,members:[...draft.members],...(draft.author.trim()?{author:draft.author}:{})};await journal.dispatch({kind:'create-review',scope:client.binding,input},()=>client.createReview(input),()=>props.onChanged?.());}
  }
  const result=value.attempt?.result,created=result?.state==='returned'&&result.result.ok?'address' in result.result.value?result.result.value.address:undefined:undefined;
  return <section aria-label="评审组织"><header className="sharing-heading"><div><p>可继续编辑的有序意见集合</p><h2>{address?draft.title||'打开评审':'建立评审'}</h2></div><Badge>当前内容</Badge></header>
    {(error||readError)&&<Notice title="评审需要核对" tone="warning" role="alert">{error||readError}{address&&<Button onClick={()=>void refresh()}>重新读取评审</Button>}</Notice>}
    {loading&&<p role="status">正在读取原评审与成员…</p>}
    {!address&&<div className="sharing-fields"><Field label="评审名称">{c=><Input {...c} value={draft.title} disabled={frozen} onChange={e=>journal.edit({...draft,title:e.target.value})}/>}</Field><Field label="评审说明">{c=><Textarea {...c} value={draft.content} disabled={frozen} onChange={e=>journal.edit({...draft,content:e.target.value})}/>}</Field><Field label="记录人（可选）">{c=><Input {...c} value={draft.author} disabled={frozen} onChange={e=>journal.edit({...draft,author:e.target.value})}/>}</Field></div>}
    {address&&read?.state==='valid'&&<><p className="sharing-prose">{read.record.content}</p><details><summary>对照已读取的原成员（{slots.length}）</summary><p>下面的排序草稿会替换这份成员列表。外部改动后请重新读取，再核对要保留的成员。</p><ol>{slots.map((slot,i)=><li key={i}>{name(addressOf(slot))}<code>{addressOf(slot)}</code></li>)}</ol></details></>}
    <div className="sharing-editor-grid"><section><h3>评审成员（{draft.members.length}）</h3>{duplicate&&<Notice title="存在重复成员" tone="warning">评审不接受重复引用。请移除重复槽；直接交接可保留显式重复槽。</Notice>}<ol className="sharing-member-editor">{draft.members.map((a,i)=>{const slot=slots.find(s=>addressOf(s)===a);return <li key={`${i}:${a}`}><strong>{i+1}. {name(a)}</strong>{slot?.read.state==='unavailable'&&<Badge tone="warning">缺失成员</Badge>}<code>{a}</code><div className="sharing-actions"><Button variant="quiet" onClick={()=>props.onOpenFeedback(a)}>打开当前反馈</Button><Button disabled={frozen||i===0} aria-label={`上移成员 ${i+1}`} onClick={()=>move(i,-1)}>上移</Button><Button disabled={frozen||i===draft.members.length-1} aria-label={`下移成员 ${i+1}`} onClick={()=>move(i,1)}>下移</Button><Button disabled={frozen} aria-label={`移除成员 ${i+1}`} onClick={()=>change(draft.members.filter((_,n)=>n!==i))}>移除</Button></div></li>;})}</ol>{!draft.members.length&&<p>从已载入反馈中选择这一轮要讨论的意见。</p>}</section><section><h3>选择反馈</h3><Field label="搜索已载入反馈摘要">{c=><Input {...c} value={search} onChange={e=>setSearch(e.target.value)}/>}</Field><p>{available.length} 条已载入摘要；不包含未载入正文。</p>{props.candidatesLoading&&<p role="status">正在读取候选…</p>}{candidateError&&<Notice title="候选读取失败" tone="warning">{candidateError}</Notice>}{candidates&&'items' in candidates&&<p>{candidates.coverage.complete?'候选读取覆盖当前选定范围':'候选只覆盖部分范围'}{candidates.coverage.truncated?' · 已截断':''}{candidates.observations?.some(o=>o.stale)?' · 观察已过期':''}</p>}<ul className="sharing-candidates">{rows.map(r=><li key={r.address}><strong>{r.description??'未命名反馈'}</strong><code>{r.address}</code><Button disabled={frozen||draft.members.includes(r.address)} onClick={()=>change([...draft.members,r.address])}>加入：{r.description??r.address}</Button></li>)}</ul></section></div>
    <div className="sharing-actions"><Button variant="primary" disabled={frozen||duplicate||!draft.title.trim()} onClick={()=>void save()}>{address?'保存成员顺序':'建立评审'}</Button>{address&&!value.attempt&&!loading&&!readError&&<Button disabled={JSON.stringify(draft.members)!==JSON.stringify(slots.map(addressOf))} onClick={()=>props.onNavigate({kind:'compose',selection:{kind:'review',address},draftKey:`review:${address}`,title:draft.title})}>预览并提交本轮</Button>}</div>
    <AttemptResult attempt={value.attempt} busy={busy}/>{saved(result)&&created&&<div className="sharing-actions"><Button onClick={()=>{if(journal.clearKnown())props.onNavigate({kind:'review',address:created});}}>继续编辑评审</Button><Button variant="primary" onClick={()=>props.onNavigate({kind:'compose',selection:{kind:'review',address:created},draftKey:`review:${created}`,title:draft.title})}>预览并提交本轮</Button></div>}{noEffect(result)&&<Button onClick={()=>journal.clearKnown()}>保留草稿并重新核对</Button>}
    <details><summary>保存范围与原地址</summary><p>{root.label} / {client.binding.directory}</p><code>{address??value.destination??'在明确建立时由宿主分配'}</code><p>成员改动采用当前文件的单写入规则；读取后到提交前没有原子版本锁。</p></details>
  </section>;
}

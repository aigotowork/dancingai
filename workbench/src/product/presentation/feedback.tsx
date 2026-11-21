/** @aiPurpose Prototype geometry and task Blocks; controlled state and SDK effects remain with application. */
import {type ReactNode, type MouseEventHandler} from 'react';
import { ArrowDownWideNarrow, Inbox, Send, X } from 'lucide-react';
import { Dialog, ResponsiveDisclosure } from '@dancingai/ui';
import { PageHeading, SearchField, Button, IconButton, EmptyResult, Status } from './ui';
export interface FeedbackLayoutProps {
  heading?:ReactNode; actions?:ReactNode; toolbar:ReactNode; queue:ReactNode;
  subject?:ReactNode; reading?:ReactNode; composer?:ReactNode; evidence?:ReactNode;
  evidenceOpen?:boolean; dialogs?:ReactNode; detail?:ReactNode; mobilePane?:'queue'|'detail';
}
export function FeedbackLayout({heading,actions,toolbar,queue,subject,reading,composer,evidence,evidenceOpen=false,dialogs,detail,mobilePane}:FeedbackLayoutProps) {
  return <div className="area-page feedback-page" data-active-pane={mobilePane}>{heading??<PageHeading title="反馈处理" actions={actions}/>}<div className="feedback-surface"><header className="collection-toolbar" data-ui-block="feedback-filters">{toolbar}</header><div className={`feedback-columns ${evidenceOpen?'evidence-open':''}`} data-ui-layout="feedback-workspace" data-mobile-pane={mobilePane}>{queue}{detail??<article className="feedback-detail" aria-label="当前反馈">{subject}<div className="discussion-scroll" data-ui-block="feedback-reading">{reading}</div>{composer}</article>}{evidence}</div></div>{dialogs}</div>;
}
export function FeedbackToolbar({tabs,actions,scope}:{tabs:ReactNode;actions?:ReactNode;scope?:ReactNode}) {return <><div className="queue-tabs">{tabs}</div><div className="toolbar-end"><span className="scope-note">{scope}</span>{actions}</div></>}
export function FeedbackQueue({query,onQueryChange,summary,children,filters,footer,clear}:{query:string;onQueryChange:(value:string)=>void;summary:ReactNode;children:ReactNode;filters?:ReactNode;footer?:ReactNode;clear?:()=>void}) {
 return <section className="feedback-queue" aria-label="反馈队列" data-ui-block="feedback-queue"><div className="queue-search"><SearchField value={query} onChange={onQueryChange} placeholder="搜索反馈、组件或编号" label="搜索反馈"/>{filters}<div className="queue-sort"><span role="status">{summary}</span><span><ArrowDownWideNarrow aria-hidden="true"/>最新创建优先</span></div></div><div className="queue-scroll">{children??(clear&&<EmptyResult clear={clear}/>)}</div><footer className="queue-footer">{footer}</footer></section>;
}
export interface FeedbackRowProps {title:string;selected?:boolean;onSelect:MouseEventHandler<HTMLButtonElement>;status:ReactNode;time?:string}
/** @aiPurpose Show only the fields needed to choose a feedback record. Full content belongs to the reader. */
export function FeedbackRow({title,selected,onSelect,status,time}:FeedbackRowProps){return <button type="button" className={`feedback-row ${selected?'selected':''}`} aria-current={selected?'true':undefined} onClick={onSelect}>
  {status}<span className="feedback-row-title">{title}</span>{time&&<time>{time}</time>}
 </button>}

export function FeedbackSubject({id,title,status,byline,actions,more,context}:{id:string;title:string;status:ReactNode;byline?:ReactNode;actions?:ReactNode;more?:ReactNode;context?:ReactNode}){return <header className="subject-heading" data-ui-block="feedback-subject"><h2 title={title}>{title}</h2><div className="subject-byline">{byline}</div><div className="subject-actions">{status}{actions}{more}</div>{context}</header>}
export function FeedbackBody({children,materials}:{children:ReactNode;materials?:ReactNode}){return <section className="feedback-body"><div className="section-caption">问题描述</div>{children}{materials}</section>}
export function FeedbackDiscussion({count,children,meta='按时间正序'}:{count?:number;children:ReactNode;meta?:ReactNode}){return <section className="discussion" data-ui-component="feedback-discussion"><header><h3>讨论与动态 <span>{count}</span></h3><span>{meta}</span></header>{children}</section>}
export function FeedbackComment({author,time,children,materials}:{author:string;time?:string;children:ReactNode;materials?:ReactNode}){return <div className="comment"><span className="avatar avatar-sage">{author.slice(-1)}</span><div><header><strong>{author}</strong><time title={time}>{time}</time></header>{children}{materials}</div></div>}
export interface FeedbackComposerProps {value:string;onChange:(value:string)=>void;onSubmit:()=>void;disabled?:boolean;canSubmit?:boolean;hasAttachments?:boolean;readonly?:boolean;notice?:ReactNode;result?:ReactNode;actions?:ReactNode;materials?:ReactNode;submitLabel?:string}
export function FeedbackComposer({value,onChange,onSubmit,disabled,canSubmit,hasAttachments=false,readonly,notice,result,actions,materials,submitLabel='发送回复'}:FeedbackComposerProps){return <footer className="reply-composer" data-ui-block="feedback-reply">{notice}{readonly?<div className="inline-warning">当前身份只读；可阅读讨论与关联材料。</div>:<><label className="composer-input"><span className="sr-only">回复内容</span><textarea placeholder="回复讨论，补充你的发现…" value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}/></label>{materials&&<div className="composer-materials">{materials}</div>}<div className="composer-toolbar"><div className="composer-tools">{actions}</div><IconButton label={submitLabel} variant="primary" disabled={disabled||canSubmit===false||(!value.trim()&&!hasAttachments)} onClick={onSubmit}><Send/></IconButton></div></>}{result}</footer>}
export function FeedbackEvidence({open,onClose,returnFocus,title='现场与关联',meta,children}:{open:boolean;onClose:()=>void;returnFocus?:HTMLElement | null;title?:string;meta?:ReactNode;children:ReactNode}){
  return <ResponsiveDisclosure open={open} returnFocus={returnFocus} onOpenChange={value=>!value&&onClose()} title={title} breakpoint="--hui-product-evidence-breakpoint" measure="viewport" className="feedback-evidence-disclosure" dialogClassName="evidence-dialog">
    <aside className="evidence-rail" aria-label="关联证据" data-ui-block="feedback-evidence"><header><h2>{title}</h2><IconButton className="rail-close" label="关闭证据检查器" onClick={onClose}><X/></IconButton>{meta&&<span className="mini-label">{meta}</span>}</header><div className="rail-content">{children}</div></aside>
  </ResponsiveDisclosure>;
}
export function FeedbackDisclosure({open,onOpenChange,title,description,children,footer}:{open:boolean;onOpenChange:(open:boolean)=>void;title:string;description?:string;children:ReactNode;footer?:ReactNode}){return <Dialog open={open} onOpenChange={onOpenChange} title={title} description={description} footer={footer}>{children}</Dialog>}
export { Status };

/** @aiPurpose Give the reader a centered feedback illustration for idle, loading and unavailable states. @aiUsage Pass pending only during a read; preserve errors as accessible feedback. */
export function FeedbackEmptyState({pending=false,error,title='选择一条反馈',compact=false}:{pending?:boolean;error?:string;title?:string;compact?:boolean}) {
 return <div className={`feedback-empty-state ${pending?'is-pending':''}`} role={error?'alert':pending?'status':undefined}>
  {compact?<span className="feedback-empty-icon"><Inbox aria-hidden="true"/></span>:<svg className="feedback-empty-art" viewBox="0 0 240 180" fill="none" aria-hidden="true">
   <ellipse cx="120" cy="157" rx="68" ry="7" fill="currentColor" opacity=".06"/>
   <circle cx="120" cy="84" r="68" fill="currentColor" opacity=".045"/>
   <g className="feedback-empty-sheet"><rect x="61" y="35" width="113" height="104" rx="13" fill="var(--hui-surface)" stroke="currentColor" strokeOpacity=".22"/>
    <rect x="78" y="53" width="32" height="6" rx="3" fill="currentColor" opacity=".3"/>
    <path d="M79 76h76M79 90h60M79 104h39" stroke="currentColor" strokeWidth="5" strokeLinecap="round" opacity=".13"/>
   </g>
   <g className="feedback-empty-bubble"><path d="M147 98a10 10 0 0 1 10-10h35a10 10 0 0 1 10 10v22a10 10 0 0 1-10 10h-22l-13 10v-10a10 10 0 0 1-10-10z" fill="var(--hui-surface)" stroke="currentColor" strokeOpacity=".45" strokeWidth="1.5"/>
    <circle cx="163" cy="109" r="2.5" fill="currentColor" opacity=".6"/><circle cx="175" cy="109" r="2.5" fill="currentColor" opacity=".6"/><circle cx="187" cy="109" r="2.5" fill="currentColor" opacity=".6"/>
   </g>
   <path d="M43 89v10m-5-5h10M191 48v8m-4-4h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity=".35"/>
  </svg>}
  <span>{error??(pending?'正在加载反馈…':title)}</span>
 </div>;
}
